package com.bayzo.rules;

import org.junit.jupiter.api.Test;

import static org.junit.jupiter.api.Assertions.assertEquals;
import static org.junit.jupiter.api.Assertions.assertTrue;

class DemandScoreTest {

    @Test
    void recommendationPrefersAvailableCheapWellRatedNearby() {
        int great = DemandScore.recommendationScore(18, 20, 30, 4.8, 0.4, null);
        int poor = DemandScore.recommendationScore(1, 20, 110, 3.5, 9.0, null);
        int full = DemandScore.recommendationScore(0, 20, 30, 4.8, 0.4, null);
        assertTrue(great > poor, great + " should beat " + poor);
        assertTrue(great > full);
        assertTrue(great <= 100 && poor >= 0);
    }

    @Test
    void recommendationRespectsBudget() {
        int within = DemandScore.recommendationScore(10, 20, 40, 4.5, null, 100.0);
        int over = DemandScore.recommendationScore(10, 20, 150, 4.5, null, 100.0);
        assertTrue(within > over);
    }

    @Test
    void haversineKnownDistance() {
        // MG Road (12.9758,77.6063) to Koramangala (12.9352,77.6245): ~5 km
        double km = DemandScore.haversineKm(12.9758, 77.6063, 12.9352, 77.6245);
        assertTrue(km > 4.0 && km < 6.0, "expected ~5km, got " + km);
        assertEquals(0.0, DemandScore.haversineKm(12.97, 77.60, 12.97, 77.60), 0.001);
    }

    @Test
    void labelsAndMultipliers() {
        assertEquals("Quiet", DemandScore.demandLabel(10));
        assertEquals("Moderate", DemandScore.demandLabel(50));
        assertEquals("Busy", DemandScore.demandLabel(70));
        assertEquals("Peak", DemandScore.demandLabel(90));
        assertEquals(0.85, DemandScore.suggestedPriceMultiplier(10));
        assertEquals(1.0, DemandScore.suggestedPriceMultiplier(50));
        assertEquals(1.25, DemandScore.suggestedPriceMultiplier(70));
        assertEquals(1.50, DemandScore.suggestedPriceMultiplier(90));
    }

    @Test
    void diurnalPatternPeaksMorningAndEvening() {
        assertTrue(DemandScore.diurnalDemand(9) > DemandScore.diurnalDemand(3));
        assertTrue(DemandScore.diurnalDemand(19) > DemandScore.diurnalDemand(14));
        assertEquals(DemandScore.diurnalDemand(9), DemandScore.diurnalDemand(33));
    }

    @Test
    void forecastBlendsHistoryAndExpectedFreeBays() {
        int noHistory = DemandScore.forecastDemand(9, 0, 0, 20);
        assertEquals(DemandScore.diurnalDemand(9), noHistory);
        int busyHistory = DemandScore.forecastDemand(3, 20, 20, 20);
        assertTrue(busyHistory > DemandScore.diurnalDemand(3));
        assertEquals(20L, DemandScore.expectedFreeBays(0, 20));
        assertEquals(0L, DemandScore.expectedFreeBays(100, 20));
        assertEquals(10L, DemandScore.expectedFreeBays(50, 20));
    }
}
