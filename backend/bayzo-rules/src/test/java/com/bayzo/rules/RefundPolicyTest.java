package com.bayzo.rules;

import org.junit.jupiter.api.Test;

import java.math.BigDecimal;
import java.time.Instant;

import static org.junit.jupiter.api.Assertions.assertEquals;

class RefundPolicyTest {

    private static final Instant START = Instant.parse("2026-12-18T10:00:00Z");
    private static final BigDecimal PAID = new BigDecimal("200");

    @Test
    void fullRefundTwoOrMoreHoursBeforeStart() {
        assertEquals(1.0, RefundPolicy.refundFraction(START, START.minusSeconds(3 * 3600)));
        assertEquals(1.0, RefundPolicy.refundFraction(START, START.minusSeconds(2 * 3600)));
        assertEquals(new BigDecimal("200.00"),
                RefundPolicy.refundAmount(PAID, START, START.minusSeconds(5 * 3600)));
    }

    @Test
    void halfRefundWithinTwoHoursOfStart() {
        assertEquals(0.5, RefundPolicy.refundFraction(START, START.minusSeconds(3600)));
        assertEquals(0.5, RefundPolicy.refundFraction(START, START.minusSeconds(60)));
        assertEquals(new BigDecimal("100.00"),
                RefundPolicy.refundAmount(PAID, START, START.minusSeconds(30 * 60)));
    }

    @Test
    void noRefundAtOrAfterStart() {
        assertEquals(0.0, RefundPolicy.refundFraction(START, START));
        assertEquals(0.0, RefundPolicy.refundFraction(START, START.plusSeconds(3600)));
        assertEquals(new BigDecimal("0.00"),
                RefundPolicy.refundAmount(PAID, START, START.plusSeconds(3600)));
    }
}
