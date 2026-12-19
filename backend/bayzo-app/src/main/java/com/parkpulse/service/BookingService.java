package com.parkpulse.service;

import com.bayzo.rules.PricingRules;
import com.parkpulse.domain.Booking;
import com.parkpulse.domain.BookingStatus;
import com.parkpulse.domain.Payment;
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
import org.slf4j.Logger;
import org.slf4j.LoggerFactory;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;

import java.math.BigDecimal;
import java.security.SecureRandom;
import java.time.Duration;
import java.time.Instant;
import java.util.List;

@Service
public class BookingService {

    private static final Logger log = LoggerFactory.getLogger(BookingService.class);

    /**
     * Statuses that block a bay. PENDING_PAYMENT blocks only inside its
     * payment window (enforced in the overlap query), so an unpaid expiry
     * frees the bay immediately.
     */
    static final List<BookingStatus> BLOCKING_STATUSES = List.of(
            BookingStatus.PENDING_PAYMENT,
            BookingStatus.CONFIRMED,
            BookingStatus.ACTIVE,
            BookingStatus.CHECKED_IN);

    private static final String CODE_ALPHABET = "ABCDEFGHJKLMNPQRSTUVWXYZ23456789";
    private static final SecureRandom RANDOM = new SecureRandom();

    private final BookingRepository bookingRepository;
    private final ParkingSlotRepository slotRepository;
    private final HoldService holdService;
    private final BookingEventPublisher eventPublisher;
    private final PaymentService paymentService;
    private final NotificationService notificationService;

    public BookingService(BookingRepository bookingRepository,
                          ParkingSlotRepository slotRepository,
                          HoldService holdService,
                          BookingEventPublisher eventPublisher,
                          PaymentService paymentService,
                          NotificationService notificationService) {
        this.bookingRepository = bookingRepository;
        this.slotRepository = slotRepository;
        this.holdService = holdService;
        this.eventPublisher = eventPublisher;
        this.paymentService = paymentService;
        this.notificationService = notificationService;
    }

    // ------------------------------------------------------------------ hold

    @Transactional
    public HoldResponse hold(User user, Long slotId) {
        expireStalePendingPayments();
        ParkingSlot slot = getSlot(slotId);
        if (slot.getStatus() == SlotStatus.MAINTENANCE) {
            throw ApiException.conflict("This slot is under maintenance");
        }
        if (slot.getStatus() == SlotStatus.OCCUPIED) {
            throw ApiException.conflict("This slot is currently occupied");
        }
        Instant now = Instant.now();
        if (bookingRepository.existsOverlapping(slotId, BLOCKING_STATUSES,
                now, now.plusMillis(1), null, now)) {
            throw ApiException.conflict("This slot is already booked for the current time");
        }
        HoldService.Hold hold = holdService.tryHold(slotId, user.getId())
                .orElseThrow(() -> ApiException.conflict(
                        "This slot is being held by another user. Please try a different slot."));
        return new HoldResponse(hold.holdId(), hold.slotId(), hold.expiresAt());
    }

    // ---------------------------------------------------------------- create

    /**
     * Create a booking in PENDING_PAYMENT with a 10-minute UPI payment
     * window. The response embeds the payment block (UPI intent for the QR
     * screen); confirming payment flips the booking to CONFIRMED.
     */
    @Transactional
    public BookingResponse create(User user, CreateBookingRequest request) {
        expireStalePendingPayments();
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
        if (start.isAfter(now.plus(Duration.ofDays(30)))) {
            throw ApiException.badRequest("Bookings open at most 30 days ahead");
        }
        if (Duration.between(start, end).compareTo(Duration.ofDays(7)) > 0) {
            throw ApiException.badRequest("A booking can be at most 7 days long");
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
                start, end, null, now)) {
            throw ApiException.conflict("This slot is already booked for the selected time");
        }

        BigDecimal amount = PricingRules.bookingAmount(
                slot.getLot().getPricePerHour(), start, end);

        Booking booking = new Booking(
                generateBookingCode(),
                user,
                slot,
                request.vehicleNumber().trim().toUpperCase(),
                start,
                end,
                amount);
        booking.setStatus(BookingStatus.PENDING_PAYMENT);
        booking.setPaymentExpiresAt(now.plus(Duration.ofMinutes(
                PaymentService.PAYMENT_WINDOW_MINUTES)));
        bookingRepository.save(booking);

        Payment payment = paymentService.createForBooking(booking);

        holdService.release(slot.getId(), user.getId());
        eventPublisher.publishAfterCommit("BOOKING_CREATED", booking);
        return BookingResponse.from(booking, paymentService.info(booking, payment));
    }

    // ------------------------------------------------------------------ read

    @Transactional
    public List<BookingResponse> myBookings(User user) {
        expireStalePendingPayments();
        return bookingRepository.findByUserIdOrderByCreatedAtDesc(user.getId()).stream()
                .map(b -> BookingResponse.from(b, paymentService.infoFor(b)))
                .toList();
    }

    @Transactional
    public List<BookingResponse> allBookings() {
        expireStalePendingPayments();
        return bookingRepository.findAllByOrderByCreatedAtDesc().stream()
                .map(b -> BookingResponse.from(b, paymentService.infoFor(b)))
                .toList();
    }

    // ---------------------------------------------------------------- cancel

    /**
     * Cancel a booking. Unpaid (PENDING_PAYMENT) cancels free. Paid
     * bookings refund per the Java 8 RefundPolicy (full 2h+ before start,
     * 50% within 2h, none after start).
     */
    @Transactional
    public BookingResponse cancel(User user, Long bookingId) {
        expireStalePendingPayments();
        Booking booking = getBooking(bookingId);
        assertOwnerOrAdmin(user, booking);
        if (booking.getStatus() != BookingStatus.PENDING_PAYMENT
                && booking.getStatus() != BookingStatus.CONFIRMED) {
            throw ApiException.badRequest(
                    "Only a pending-payment or confirmed booking can be cancelled");
        }
        BigDecimal refund = paymentService.refundOnCancel(booking);
        booking.setStatus(BookingStatus.CANCELLED);
        bookingRepository.save(booking);
        String refundNote = refund.signum() > 0
                ? " A refund of Rs " + refund.toPlainString() + " applies."
                : "";
        notificationService.notify(booking.getUser(), "BOOKING_CANCELLED",
                "Booking cancelled",
                "Your booking " + booking.getBookingCode() + " at "
                        + booking.getSlot().getLot().getName() + " (bay "
                        + booking.getSlot().getCode() + ") has been cancelled."
                        + refundNote,
                booking.getId());
        eventPublisher.publishAfterCommit("BOOKING_CANCELLED", booking);
        return BookingResponse.from(booking, paymentService.infoFor(booking));
    }

    // ---------------------------------------------------------------- extend

    @Transactional
    public BookingResponse extend(User user, Long bookingId, ExtendBookingRequest request) {
        Booking booking = getBooking(bookingId);
        getSlot(booking.getSlot().getId()); // lock bay row against racing creates
        assertOwnerOrAdmin(user, booking);
        if (booking.getStatus() != BookingStatus.CONFIRMED
                && booking.getStatus() != BookingStatus.ACTIVE
                && booking.getStatus() != BookingStatus.CHECKED_IN) {
            throw ApiException.badRequest("Only a confirmed or active booking can be extended");
        }
        long extraMinutes = Math.round(request.extraHours() * 60);
        if (extraMinutes <= 0) {
            throw ApiException.badRequest("extraHours must be positive");
        }
        Instant newEnd = booking.getEndTime().plus(Duration.ofMinutes(extraMinutes));
        if (bookingRepository.existsOverlapping(booking.getSlot().getId(), BLOCKING_STATUSES,
                booking.getStartTime(), newEnd, booking.getId(), Instant.now())) {
            throw ApiException.conflict(
                    "Cannot extend: this slot is booked by someone else after your end time");
        }
        BigDecimal extraAmount = PricingRules.extensionAmount(
                booking.getSlot().getLot().getPricePerHour(), request.extraHours());
        booking.setEndTime(newEnd);
        booking.setAmount(booking.getAmount().add(extraAmount));
        bookingRepository.save(booking);
        eventPublisher.publishAfterCommit("BOOKING_EXTENDED", booking);
        return BookingResponse.from(booking, paymentService.infoFor(booking));
    }

    // ------------------------------------------------------- admin check in/out

    @Transactional
    public BookingResponse checkIn(Long bookingId) {
        Booking booking = getBooking(bookingId);
        if (booking.getStatus() != BookingStatus.CONFIRMED) {
            throw ApiException.badRequest("Only a confirmed booking can be checked in");
        }
        booking.setStatus(BookingStatus.ACTIVE);
        booking.setCheckedInAt(Instant.now());
        booking.getSlot().setStatus(SlotStatus.OCCUPIED);
        slotRepository.save(booking.getSlot());
        bookingRepository.save(booking);
        notificationService.notify(booking.getUser(), "CHECK_IN",
                "Checked in",
                "You are checked in at " + booking.getSlot().getLot().getName()
                        + ", bay " + booking.getSlot().getCode()
                        + ". Booking " + booking.getBookingCode() + ".",
                booking.getId());
        eventPublisher.publishAfterCommit("BOOKING_CHECKED_IN", booking);
        return BookingResponse.from(booking, paymentService.infoFor(booking));
    }

    @Transactional
    public BookingResponse checkOut(Long bookingId) {
        Booking booking = getBooking(bookingId);
        if (booking.getStatus() != BookingStatus.ACTIVE
                && booking.getStatus() != BookingStatus.CHECKED_IN) {
            throw ApiException.badRequest("Only an active booking can be checked out");
        }
        BigDecimal overstayFee = applyCheckout(booking);
        notificationService.notify(booking.getUser(), "CHECK_OUT",
                "Checked out",
                "You have checked out of " + booking.getSlot().getLot().getName()
                        + ", bay " + booking.getSlot().getCode() + ". Booking "
                        + booking.getBookingCode() + "."
                        + (overstayFee.signum() > 0
                                ? " Overstay fee: Rs " + overstayFee.toPlainString() + "."
                                : ""),
                booking.getId());
        eventPublisher.publishAfterCommit("BOOKING_CHECKED_OUT", booking);
        return BookingResponse.from(booking, paymentService.infoFor(booking));
    }

    /** Shared checkout: overstay fee via Java 8 rules, complete, free the bay. */
    BigDecimal applyCheckout(Booking booking) {
        Instant now = Instant.now();
        BigDecimal overstayFee = PricingRules.overstayFee(
                booking.getSlot().getLot().getPricePerHour(), booking.getEndTime(), now);
        if (overstayFee.signum() > 0) {
            booking.setAmount(booking.getAmount().add(overstayFee));
        }
        booking.setOverstayFee(overstayFee);
        booking.setCheckedOutAt(now);
        booking.setStatus(BookingStatus.COMPLETED);
        booking.getSlot().setStatus(SlotStatus.AVAILABLE);
        slotRepository.save(booking.getSlot());
        bookingRepository.save(booking);
        return overstayFee;
    }

    // ---------------------------------------------------------------- expiry

    /**
     * Lazily expire unpaid bookings past their payment window. Called on
     * booking reads/creates and by the scheduled sweep; the overlap query
     * already ignores expired-unpaid bookings, so this is bookkeeping +
     * notifications, never a correctness dependency.
     */
    @Transactional
    public int expireStalePendingPayments() {
        List<Booking> stale = bookingRepository.findByStatusAndPaymentExpiresAtBefore(
                BookingStatus.PENDING_PAYMENT, Instant.now());
        for (Booking booking : stale) {
            try {
                paymentService.expireBooking(booking);
            } catch (Exception e) {
                log.warn("Could not expire booking {}: {}",
                        booking.getBookingCode(), e.getMessage());
            }
        }
        if (!stale.isEmpty()) {
            log.info("Expired {} unpaid booking(s) past their payment window", stale.size());
        }
        return stale.size();
    }

    // ---------------------------------------------------------------- helpers

    private ParkingSlot getSlot(Long slotId) {
        // Pessimistic row lock: concurrent creates for the same bay
        // serialise here, so the overlap check below cannot race.
        return slotRepository.findByIdForUpdate(slotId)
                .orElseThrow(() -> ApiException.notFound("Parking slot not found"));
    }

    Booking getBooking(Long bookingId) {
        return bookingRepository.findById(bookingId)
                .orElseThrow(() -> ApiException.notFound("Booking not found"));
    }

    private void assertOwnerOrAdmin(User user, Booking booking) {
        boolean isOwner = booking.getUser().getId().equals(user.getId());
        if (!isOwner && user.getRole() != Role.ADMIN) {
            throw ApiException.forbidden("You do not have access to this booking");
        }
    }

    /** Whole hours, rounded up, minimum 1. Delegates to the Java 8 rules module. */
    static long billableHours(Instant start, Instant end) {
        return PricingRules.billableHours(start, end);
    }

    private String generateBookingCode() {
        for (int attempt = 0; attempt < 20; attempt++) {
            StringBuilder code = new StringBuilder("BZ-");
            for (int i = 0; i < 6; i++) {
                code.append(CODE_ALPHABET.charAt(RANDOM.nextInt(CODE_ALPHABET.length())));
            }
            if (!bookingRepository.existsByBookingCode(code.toString())) {
                return code.toString();
            }
        }
        throw new IllegalStateException("Could not generate a unique booking code");
    }
}
