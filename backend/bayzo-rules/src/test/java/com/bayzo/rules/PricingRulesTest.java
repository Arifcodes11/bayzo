package com.bayzo.rules;

import org.junit.jupiter.api.Test;

import java.math.BigDecimal;
import java.time.Instant;

import static org.junit.jupiter.api.Assertions.assertEquals;

class PricingRulesTest {

    private static final Instant START = Instant.parse("2026-12-18T10:00:00Z");

    @Test
    void billableHoursRoundsUpWithMinimumOne() {
        assertEquals(1L, PricingRules.billableHours(START, START.plusSeconds(30 * 60)));
        assertEquals(1L, PricingRules.billableHours(START, START.plusSeconds(3600)));
        assertEquals(2L, PricingRules.billableHours(START, START.plusSeconds(90 * 60)));
        assertEquals(3L, PricingRules.billableHours(START, START.plusSeconds(2 * 3600 + 1)));
        assertEquals(1L, PricingRules.billableHours(START, START));
    }

    @Test
    void bookingAmountMultipliesBillableHours() {
        BigDecimal amount = PricingRules.bookingAmount(
                new BigDecimal("60"), START, START.plusSeconds(90 * 60));
        assertEquals(new BigDecimal("120.00"), amount);
    }

    @Test
    void extensionAmountRoundsUpFractionalHours() {
        assertEquals(new BigDecimal("100.00"),
                PricingRules.extensionAmount(new BigDecimal("50"), 1.5));
        assertEquals(BigDecimal.ZERO,
                PricingRules.extensionAmount(new BigDecimal("50"), 0));
    }

    @Test
    void overstayFeeHasGraceThenBillsPerStartedHour() {
        Instant end = START.plusSeconds(2 * 3600);
        BigDecimal price = new BigDecimal("40");
        assertEquals(BigDecimal.ZERO, PricingRules.overstayFee(price, end, end));
        assertEquals(BigDecimal.ZERO,
                PricingRules.overstayFee(price, end, end.plusSeconds(15 * 60)));
        // 16 minutes over -> 1 chargeable minute -> 1 hour
        assertEquals(new BigDecimal("40.00"),
                PricingRules.overstayFee(price, end, end.plusSeconds(16 * 60)));
        // 2h10m over -> 1h55m chargeable -> 2 hours
        assertEquals(new BigDecimal("80.00"),
                PricingRules.overstayFee(price, end, end.plusSeconds(130 * 60)));
    }
}
