package com.bayzo.rules;

import java.math.BigDecimal;
import java.math.RoundingMode;
import java.time.Duration;
import java.time.Instant;

/**
 * Pure pricing rules (Java 8, no framework dependencies).
 *
 * <p>Parking is billed per started hour, minimum one hour. Overstay past the
 * booked end time gets a short grace period, then is billed per started hour
 * at the lot's hourly price.
 */
public final class PricingRules {

    /** Minutes of free overstay before the overstay fee starts accruing. */
    public static final long OVERSTAY_GRACE_MINUTES = 15L;

    private PricingRules() {
    }

    /** Whole hours between start and end, rounded up, minimum 1. */
    public static long billableHours(Instant start, Instant end) {
        if (start == null || end == null || !end.isAfter(start)) {
            return 1L;
        }
        long seconds = Duration.between(start, end).getSeconds();
        long hours = (seconds + 3599L) / 3600L;
        return Math.max(1L, hours);
    }

    /** Price for a booking window at the given hourly rate. */
    public static BigDecimal bookingAmount(BigDecimal pricePerHour, Instant start, Instant end) {
        if (pricePerHour == null) {
            return BigDecimal.ZERO;
        }
        return pricePerHour
                .multiply(BigDecimal.valueOf(billableHours(start, end)))
                .setScale(2, RoundingMode.HALF_UP);
    }

    /** Price for extending a booking by a (possibly fractional) number of hours. */
    public static BigDecimal extensionAmount(BigDecimal pricePerHour, double extraHours) {
        if (pricePerHour == null || extraHours <= 0) {
            return BigDecimal.ZERO;
        }
        long billable = Math.max(1L, (long) Math.ceil(extraHours));
        return pricePerHour
                .multiply(BigDecimal.valueOf(billable))
                .setScale(2, RoundingMode.HALF_UP);
    }

    /**
     * Overstay fee for checking out at {@code checkoutTime} when the booking
     * was due to end at {@code bookedEnd}. Zero inside the grace period,
     * otherwise one hourly rate per started overstay hour (grace deducted).
     */
    public static BigDecimal overstayFee(BigDecimal pricePerHour, Instant bookedEnd,
                                         Instant checkoutTime) {
        if (pricePerHour == null || bookedEnd == null || checkoutTime == null
                || !checkoutTime.isAfter(bookedEnd)) {
            return BigDecimal.ZERO;
        }
        long overstayMinutes = Duration.between(bookedEnd, checkoutTime).toMinutes();
        if (overstayMinutes <= OVERSTAY_GRACE_MINUTES) {
            return BigDecimal.ZERO;
        }
        long chargeableMinutes = overstayMinutes - OVERSTAY_GRACE_MINUTES;
        long hours = (chargeableMinutes + 59L) / 60L;
        return pricePerHour
                .multiply(BigDecimal.valueOf(Math.max(1L, hours)))
                .setScale(2, RoundingMode.HALF_UP);
    }
}
