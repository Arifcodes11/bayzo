package com.bayzo.rules;

import java.math.BigDecimal;
import java.math.RoundingMode;
import java.time.Duration;
import java.time.Instant;

/**
 * Cancellation / refund policy (Java 8, pure logic).
 *
 * <ul>
 *   <li>Cancel 2 hours or more before start: 100% refund.</li>
 *   <li>Cancel less than 2 hours before start: 50% refund.</li>
 *   <li>Cancel at/after start: no refund.</li>
 *   <li>Unpaid bookings (payment never completed) always cancel free;
 *       that case is handled by the caller and never reaches this policy.</li>
 * </ul>
 */
public final class RefundPolicy {

    /** Hours before start at/after which a full refund applies. */
    public static final long FULL_REFUND_HOURS_BEFORE_START = 2L;

    private RefundPolicy() {
    }

    /** Refund fraction in [0, 1] for cancelling at {@code now}. */
    public static double refundFraction(Instant bookingStart, Instant now) {
        if (bookingStart == null || now == null) {
            return 0.0;
        }
        if (!now.isBefore(bookingStart)) {
            return 0.0;
        }
        long minutesUntilStart = Duration.between(now, bookingStart).toMinutes();
        if (minutesUntilStart >= FULL_REFUND_HOURS_BEFORE_START * 60L) {
            return 1.0;
        }
        return 0.5;
    }

    /** Refund amount for a paid amount, rounded to paise (2 dp). */
    public static BigDecimal refundAmount(BigDecimal paidAmount, Instant bookingStart, Instant now) {
        if (paidAmount == null) {
            return BigDecimal.ZERO;
        }
        double fraction = refundFraction(bookingStart, now);
        return paidAmount
                .multiply(BigDecimal.valueOf(fraction))
                .setScale(2, RoundingMode.HALF_UP);
    }

    /** Human-readable policy summary for UI / notifications. */
    public static String describe() {
        return "Full refund when cancelled 2+ hours before start, "
                + "50% refund within 2 hours of start, no refund after start.";
    }
}
