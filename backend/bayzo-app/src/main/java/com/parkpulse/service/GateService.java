package com.parkpulse.service;

import com.parkpulse.domain.Booking;
import com.parkpulse.domain.BookingStatus;
import com.parkpulse.domain.Role;
import com.parkpulse.domain.SlotStatus;
import com.parkpulse.domain.User;
import com.parkpulse.dto.GateDtos.ScanResponse;
import com.parkpulse.exception.ApiException;
import com.parkpulse.repository.BookingRepository;
import com.parkpulse.repository.ParkingSlotRepository;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;

import java.math.BigDecimal;
import java.time.Instant;

/**
 * Gate QR scanner. Payload format: {@code bookingCode|vehicleNumber|slotCode}
 * (the same qrPayload issued with every booking). Scanning toggles
 * check-in (CONFIRMED -&gt; CHECKED_IN) and check-out (-&gt; COMPLETED, with
 * overstay fee from the Java 8 pricing rules). Admins can scan any deck;
 * owners only their own.
 */
@Service
public class GateService {

    private final BookingRepository bookingRepository;
    private final ParkingSlotRepository slotRepository;
    private final BookingService bookingService;
    private final NotificationService notificationService;
    private final BookingEventPublisher eventPublisher;

    public GateService(BookingRepository bookingRepository,
                       ParkingSlotRepository slotRepository,
                       BookingService bookingService,
                       NotificationService notificationService,
                       BookingEventPublisher eventPublisher) {
        this.bookingRepository = bookingRepository;
        this.slotRepository = slotRepository;
        this.bookingService = bookingService;
        this.notificationService = notificationService;
        this.eventPublisher = eventPublisher;
    }

    @Transactional
    public ScanResponse scan(User scanner, String qrPayload) {
        String[] parts = qrPayload == null ? new String[0] : qrPayload.trim().split("\\|", -1);
        if (parts.length != 3 || parts[0].isBlank()
                || parts[1].isBlank() || parts[2].isBlank()) {
            throw ApiException.badRequest(
                    "Invalid QR payload. Expected bookingCode|vehicleNumber|slotCode.");
        }
        String bookingCode = parts[0].trim();
        Booking booking = bookingRepository.findByBookingCodeIgnoreCaseForUpdate(bookingCode)
                .orElseThrow(() -> ApiException.notFound(
                        "No booking found for code " + bookingCode));

        if (!booking.getVehicleNumber().equalsIgnoreCase(parts[1].trim())) {
            throw ApiException.badRequest(
                    "Vehicle number on QR does not match booking " + bookingCode);
        }
        if (!booking.getSlot().getCode().equalsIgnoreCase(parts[2].trim())) {
            throw ApiException.badRequest(
                    "Bay on QR does not match booking " + bookingCode);
        }

        if (scanner.getRole() == Role.OWNER) {
            Long lotOwnerId = booking.getSlot().getLot().getOwnerId();
            if (lotOwnerId == null || !lotOwnerId.equals(scanner.getId())) {
                throw ApiException.forbidden(
                        "This booking is for a deck you do not own");
            }
        } else if (scanner.getRole() != Role.ADMIN) {
            throw ApiException.forbidden("Gate scanning requires an admin or owner account");
        }

        return switch (booking.getStatus()) {
            case CONFIRMED -> checkIn(booking);
            case CHECKED_IN, ACTIVE -> checkOut(booking);
            case PENDING_PAYMENT -> throw ApiException.badRequest(
                    "Booking " + bookingCode + " is not paid yet. "
                            + "Ask the driver to complete UPI payment first.");
            case COMPLETED -> throw ApiException.badRequest(
                    "Booking " + bookingCode + " is already completed");
            case CANCELLED -> throw ApiException.badRequest(
                    "Booking " + bookingCode + " was cancelled");
            case EXPIRED -> throw ApiException.badRequest(
                    "Booking " + bookingCode + " expired without payment");
        };
    }

    private ScanResponse checkIn(Booking booking) {
        Instant now = Instant.now();
        if (now.isBefore(booking.getStartTime().minus(java.time.Duration.ofHours(1)))) {
            throw ApiException.badRequest(
                    "Too early: check-in opens 1 hour before the booking start time");
        }
        if (now.isAfter(booking.getEndTime())) {
            throw ApiException.badRequest(
                    "This booking has already ended; it can no longer be checked in");
        }
        booking.setStatus(BookingStatus.CHECKED_IN);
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
        return response(booking, "CHECK_IN", BigDecimal.ZERO,
                "Welcome! " + booking.getUser().getName() + " checked in to bay "
                        + booking.getSlot().getCode() + " at "
                        + booking.getSlot().getLot().getName() + ".");
    }

    private ScanResponse checkOut(Booking booking) {
        BigDecimal overstayFee = bookingService.applyCheckout(booking);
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
        String message = overstayFee.signum() > 0
                ? "Checked out. Overstay fee of Rs " + overstayFee.toPlainString()
                        + " applies. Drive safe!"
                : "Checked out. No overstay fee. Drive safe!";
        return response(booking, "CHECK_OUT", overstayFee, message);
    }

    private ScanResponse response(Booking booking, String action,
                                  BigDecimal overstayFee, String message) {
        return new ScanResponse(
                booking.getBookingCode(),
                booking.getUser().getName(),
                booking.getVehicleNumber(),
                booking.getSlot().getLot().getName(),
                booking.getSlot().getCode(),
                booking.getStatus(),
                action,
                overstayFee,
                message);
    }
}
