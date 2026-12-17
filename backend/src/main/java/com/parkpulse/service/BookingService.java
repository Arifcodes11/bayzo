package com.parkpulse.service;

import com.parkpulse.domain.Booking;
import com.parkpulse.domain.BookingStatus;
import com.parkpulse.domain.ParkingSlot;
import com.parkpulse.domain.Role;
import com.parkpulse.domain.SlotStatus;
import com.parkpulse.domain.User;
import com.parkpulse.dto.BookingDtos.BookingResponse;
import com.parkpulse.dto.BookingDtos.CreateBookingRequest;
import com.parkpulse.dto.BookingDtos.ExtendBookingRequest;
import com.parkpulse.dto.BookingDtos.HoldResponse;
import com.parkpulse.exception.ApiException;
import com.parkpulse.repository.BookingRepository;
import com.parkpulse.repository.ParkingSlotRepository;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;
import org.springframework.transaction.support.TransactionSynchronization;
import org.springframework.transaction.support.TransactionSynchronizationManager;

import java.math.BigDecimal;
import java.security.SecureRandom;
import java.time.Duration;
import java.time.Instant;
import java.util.List;

@Service
public class BookingService {

    private static final List<BookingStatus> BLOCKING_STATUSES =
            List.of(BookingStatus.CONFIRMED, BookingStatus.ACTIVE);
    private static final String CODE_ALPHABET = "ABCDEFGHJKLMNPQRSTUVWXYZ23456789";
    private static final SecureRandom RANDOM = new SecureRandom();

    private final BookingRepository bookingRepository;
    private final ParkingSlotRepository slotRepository;
    private final HoldService holdService;
    private final BookingEventPublisher eventPublisher;

    public BookingService(BookingRepository bookingRepository,
                          ParkingSlotRepository slotRepository,
                          HoldService holdService,
                          BookingEventPublisher eventPublisher) {
        this.bookingRepository = bookingRepository;
        this.slotRepository = slotRepository;
        this.holdService = holdService;
        this.eventPublisher = eventPublisher;
    }

    // ------------------------------------------------------------------ hold

    @Transactional(readOnly = true)
    public HoldResponse hold(User user, Long slotId) {
        ParkingSlot slot = getSlot(slotId);
        if (slot.getStatus() == SlotStatus.MAINTENANCE) {
            throw ApiException.conflict("This slot is under maintenance");
        }
        if (slot.getStatus() == SlotStatus.OCCUPIED) {
            throw ApiException.conflict("This slot is currently occupied");
        }
        Instant now = Instant.now();
        if (bookingRepository.existsOverlapping(slotId, BLOCKING_STATUSES,
                now, now.plusMillis(1), null)) {
            throw ApiException.conflict("This slot is already booked for the current time");
        }
        HoldService.Hold hold = holdService.tryHold(slotId, user.getId())
                .orElseThrow(() -> ApiException.conflict(
                        "This slot is being held by another user. Please try a different slot."));
        return new HoldResponse(hold.holdId(), hold.slotId(), hold.expiresAt());
    }

    // ---------------------------------------------------------------- create

    @Transactional
    public BookingResponse create(User user, CreateBookingRequest request) {
        ParkingSlot slot = getSlot(request.slotId());
        Instant start = request.startTime();
        Instant end = request.endTime();
        Instant now = Instant.now();

        if (!end.isAfter(start)) {
            throw ApiException.badRequest("endTime must be after startTime");
        }
        if (start.isBefore(now.minus(Duration.ofMinutes(5)))) {
            throw ApiException.badRequest("startTime cannot be in the past");
        }
        if (slot.getStatus() == SlotStatus.MAINTENANCE) {
            throw ApiException.conflict("This slot is under maintenance");
        }
        if (slot.getStatus() == SlotStatus.OCCUPIED) {
            throw ApiException.conflict("This slot is currently occupied");
        }
        if (holdService.isHeldByOther(slot.getId(), user.getId())) {
            throw ApiException.conflict(
                    "This slot is being held by another user. Please try a different slot.");
        }
        if (bookingRepository.existsOverlapping(slot.getId(), BLOCKING_STATUSES,
                start, end, null)) {
            throw ApiException.conflict("This slot is already booked for the selected time");
        }

        long billableHours = billableHours(start, end);
        BigDecimal amount = slot.getLot().getPricePerHour()
                .multiply(BigDecimal.valueOf(billableHours));

        Booking booking = new Booking(
                generateBookingCode(),
                user,
                slot,
                request.vehicleNumber().trim().toUpperCase(),
                start,
                end,
                amount);
        bookingRepository.save(booking);

        holdService.release(slot.getId(), user.getId());
        publishAfterCommit("BOOKING_CREATED", booking);
        return BookingResponse.from(booking);
    }

    // ------------------------------------------------------------------ read

    @Transactional(readOnly = true)
    public List<BookingResponse> myBookings(User user) {
        return bookingRepository.findByUserIdOrderByCreatedAtDesc(user.getId()).stream()
                .map(BookingResponse::from)
                .toList();
    }

    @Transactional(readOnly = true)
    public List<BookingResponse> allBookings() {
        return bookingRepository.findAllByOrderByCreatedAtDesc().stream()
                .map(BookingResponse::from)
                .toList();
    }

    // ---------------------------------------------------------------- cancel

    @Transactional
    public BookingResponse cancel(User user, Long bookingId) {
        Booking booking = getBooking(bookingId);
        assertOwnerOrAdmin(user, booking);
        if (booking.getStatus() != BookingStatus.CONFIRMED) {
            throw ApiException.badRequest("Only a confirmed booking can be cancelled");
        }
        if (!booking.getStartTime().isAfter(Instant.now())) {
            throw ApiException.badRequest("This booking has already started and cannot be cancelled");
        }
        booking.setStatus(BookingStatus.CANCELLED);
        bookingRepository.save(booking);
        publishAfterCommit("BOOKING_CANCELLED", booking);
        return BookingResponse.from(booking);
    }

    // ---------------------------------------------------------------- extend

    @Transactional
    public BookingResponse extend(User user, Long bookingId, ExtendBookingRequest request) {
        Booking booking = getBooking(bookingId);
        assertOwnerOrAdmin(user, booking);
        if (booking.getStatus() != BookingStatus.CONFIRMED
                && booking.getStatus() != BookingStatus.ACTIVE) {
            throw ApiException.badRequest("Only a confirmed or active booking can be extended");
        }
        long extraMinutes = Math.round(request.extraHours() * 60);
        if (extraMinutes <= 0) {
            throw ApiException.badRequest("extraHours must be positive");
        }
        Instant newEnd = booking.getEndTime().plus(Duration.ofMinutes(extraMinutes));
        if (bookingRepository.existsOverlapping(booking.getSlot().getId(), BLOCKING_STATUSES,
                booking.getStartTime(), newEnd, booking.getId())) {
            throw ApiException.conflict(
                    "Cannot extend: this slot is booked by someone else after your end time");
        }
        long extraBillableHours = (long) Math.ceil(request.extraHours());
        BigDecimal extraAmount = booking.getSlot().getLot().getPricePerHour()
                .multiply(BigDecimal.valueOf(extraBillableHours));
        booking.setEndTime(newEnd);
        booking.setAmount(booking.getAmount().add(extraAmount));
        bookingRepository.save(booking);
        publishAfterCommit("BOOKING_EXTENDED", booking);
        return BookingResponse.from(booking);
    }

    // ------------------------------------------------------- admin check in/out

    @Transactional
    public BookingResponse checkIn(Long bookingId) {
        Booking booking = getBooking(bookingId);
        if (booking.getStatus() != BookingStatus.CONFIRMED) {
            throw ApiException.badRequest("Only a confirmed booking can be checked in");
        }
        booking.setStatus(BookingStatus.ACTIVE);
        booking.getSlot().setStatus(SlotStatus.OCCUPIED);
        slotRepository.save(booking.getSlot());
        bookingRepository.save(booking);
        publishAfterCommit("BOOKING_CHECKED_IN", booking);
        return BookingResponse.from(booking);
    }

    @Transactional
    public BookingResponse checkOut(Long bookingId) {
        Booking booking = getBooking(bookingId);
        if (booking.getStatus() != BookingStatus.ACTIVE) {
            throw ApiException.badRequest("Only an active booking can be checked out");
        }
        Instant now = Instant.now();
        if (now.isAfter(booking.getEndTime())) {
            long overstayHours = billableHours(booking.getEndTime(), now);
            BigDecimal overstayFee = booking.getSlot().getLot().getPricePerHour()
                    .multiply(BigDecimal.valueOf(overstayHours));
            booking.setAmount(booking.getAmount().add(overstayFee));
        }
        booking.setStatus(BookingStatus.COMPLETED);
        booking.getSlot().setStatus(SlotStatus.AVAILABLE);
        slotRepository.save(booking.getSlot());
        bookingRepository.save(booking);
        publishAfterCommit("BOOKING_CHECKED_OUT", booking);
        return BookingResponse.from(booking);
    }

    // ---------------------------------------------------------------- helpers

    private ParkingSlot getSlot(Long slotId) {
        return slotRepository.findById(slotId)
                .orElseThrow(() -> ApiException.notFound("Parking slot not found"));
    }

    private Booking getBooking(Long bookingId) {
        return bookingRepository.findById(bookingId)
                .orElseThrow(() -> ApiException.notFound("Booking not found"));
    }

    private void assertOwnerOrAdmin(User user, Booking booking) {
        boolean isOwner = booking.getUser().getId().equals(user.getId());
        if (!isOwner && user.getRole() != Role.ADMIN) {
            throw ApiException.forbidden("You do not have access to this booking");
        }
    }

    /** Whole hours, rounded up, minimum 1. */
    static long billableHours(Instant start, Instant end) {
        long minutes = Duration.between(start, end).toMinutes();
        if (Duration.between(start, end).toSeconds() % 60 != 0) {
            minutes++;
        }
        return Math.max(1, (long) Math.ceil(minutes / 60.0));
    }

    private String generateBookingCode() {
        for (int attempt = 0; attempt < 20; attempt++) {
            StringBuilder code = new StringBuilder("PP-");
            for (int i = 0; i < 6; i++) {
                code.append(CODE_ALPHABET.charAt(RANDOM.nextInt(CODE_ALPHABET.length())));
            }
            if (!bookingRepository.existsByBookingCode(code.toString())) {
                return code.toString();
            }
        }
        throw new IllegalStateException("Could not generate a unique booking code");
    }

    /** Publish only after the DB transaction commits, so events never announce rolled-back bookings. */
    private void publishAfterCommit(String eventType, Booking booking) {
        if (TransactionSynchronizationManager.isSynchronizationActive()) {
            TransactionSynchronizationManager.registerSynchronization(
                    new TransactionSynchronization() {
                        @Override
                        public void afterCommit() {
                            eventPublisher.publish(eventType, booking);
                        }
                    });
        } else {
            eventPublisher.publish(eventType, booking);
        }
    }
}
