package com.parkpulse.service;

import com.parkpulse.domain.Booking;
import com.parkpulse.domain.BookingStatus;
import com.parkpulse.repository.BookingRepository;
import org.slf4j.Logger;
import org.slf4j.LoggerFactory;
import org.springframework.scheduling.annotation.Scheduled;
import org.springframework.stereotype.Component;
import org.springframework.transaction.annotation.Transactional;

import java.time.Duration;
import java.time.Instant;
import java.time.ZoneId;
import java.time.format.DateTimeFormatter;
import java.util.List;

/**
 * Best-effort background jobs: expire unpaid bookings past their payment
 * window, and remind drivers about bookings starting within the hour.
 * Failures are logged and never affect request handling.
 */
@Component
public class ScheduledJobs {

    private static final Logger log = LoggerFactory.getLogger(ScheduledJobs.class);
    private static final DateTimeFormatter TIME_FORMAT =
            DateTimeFormatter.ofPattern("h:mm a").withZone(ZoneId.of("Asia/Kolkata"));

    private final BookingService bookingService;
    private final BookingRepository bookingRepository;
    private final NotificationService notificationService;

    public ScheduledJobs(BookingService bookingService,
                         BookingRepository bookingRepository,
                         NotificationService notificationService) {
        this.bookingService = bookingService;
        this.bookingRepository = bookingRepository;
        this.notificationService = notificationService;
    }

    @Scheduled(fixedDelay = 60_000, initialDelay = 30_000)
    public void expireUnpaidBookings() {
        try {
            bookingService.expireStalePendingPayments();
        } catch (Exception e) {
            log.warn("Payment expiry sweep failed: {}", e.getMessage());
        }
    }

    @Scheduled(fixedDelay = 300_000, initialDelay = 45_000)
    @Transactional
    public void sendStartReminders() {
        try {
            Instant now = Instant.now();
            List<Booking> upcoming = bookingRepository
                    .findByStatusAndReminderSentFalseAndStartTimeAfterAndStartTimeLessThanEqual(
                            BookingStatus.CONFIRMED, now, now.plus(Duration.ofHours(1)));
            for (Booking booking : upcoming) {
                booking.setReminderSent(true);
                bookingRepository.save(booking);
                notificationService.notify(booking.getUser(), "REMINDER",
                        "Your parking starts soon",
                        "Booking " + booking.getBookingCode() + " at "
                                + booking.getSlot().getLot().getName() + ", bay "
                                + booking.getSlot().getCode() + " starts at "
                                + TIME_FORMAT.format(booking.getStartTime())
                                + ". Keep your QR code ready for the gate.",
                        booking.getId());
            }
            if (!upcoming.isEmpty()) {
                log.info("Sent {} booking start reminder(s)", upcoming.size());
            }
        } catch (Exception e) {
            log.warn("Reminder sweep failed: {}", e.getMessage());
        }
    }
}
