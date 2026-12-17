package com.bayzo.rules;

/**
 * Demand / recommendation scoring (Java 8, pure logic).
 *
 * <p>{@link #recommendationScore} ranks lots for a driver (higher = better
 * pick) from availability, price, rating and optional distance.
 * {@link #demandLabel} and {@link #suggestedPriceMultiplier} interpret a
 * 0-100 demand forecast score.
 */
public final class DemandScore {

    private DemandScore() {
    }

    /**
     * Recommendation score 0-100 (higher is a better recommendation).
     *
     * @param availableBays currently free bays
     * @param totalBays     total bays in the lot
     * @param pricePerHour  hourly price in INR
     * @param rating        lot rating, 0-5
     * @param distanceKm    distance from the driver, or {@code null}/negative if unknown
     * @param maxPrice      driver's budget ceiling, or {@code null}/non-positive if none
     */
    public static int recommendationScore(long availableBays, long totalBays,
                                          double pricePerHour, double rating,
                                          Double distanceKm, Double maxPrice) {
        double score = 0.0;

        // Availability: up to 40 points. No free bays is a hard near-zero.
        if (totalBays > 0 && availableBays > 0) {
            double ratio = Math.min(1.0, (double) availableBays / (double) totalBays);
            score += 15.0 + 25.0 * ratio;
        }

        // Price: up to 25 points. Cheaper is better; relative to budget when given.
        if (maxPrice != null && maxPrice.doubleValue() > 0) {
            double ratio = pricePerHour / maxPrice.doubleValue();
            score += ratio >= 1.0 ? 2.0 : 25.0 * (1.0 - ratio) + 5.0;
        } else {
            // Absolute scale: Rs 20/hr or less is excellent, Rs 120/hr is poor.
            double clamped = Math.max(20.0, Math.min(120.0, pricePerHour));
            score += 25.0 * (1.0 - (clamped - 20.0) / 100.0);
        }

        // Rating: up to 20 points.
        double clampedRating = Math.max(0.0, Math.min(5.0, rating));
        score += 20.0 * (clampedRating / 5.0);

        // Distance: up to 15 points when known, neutral 8 when unknown.
        if (distanceKm != null && distanceKm.doubleValue() >= 0) {
            double d = distanceKm.doubleValue();
            score += d <= 0.5 ? 15.0 : Math.max(0.0, 15.0 - (d - 0.5) * 2.0);
        } else {
            score += 8.0;
        }

        int rounded = (int) Math.round(score);
        if (rounded < 0) {
            return 0;
        }
        return Math.min(100, rounded);
    }

    /** Great-circle distance in kilometres between two coordinates. */
    public static double haversineKm(double lat1, double lng1, double lat2, double lng2) {
        double earthRadiusKm = 6371.0;
        double dLat = Math.toRadians(lat2 - lat1);
        double dLng = Math.toRadians(lng2 - lng1);
        double a = Math.sin(dLat / 2) * Math.sin(dLat / 2)
                + Math.cos(Math.toRadians(lat1)) * Math.cos(Math.toRadians(lat2))
                * Math.sin(dLng / 2) * Math.sin(dLng / 2);
        return earthRadiusKm * 2 * Math.atan2(Math.sqrt(a), Math.sqrt(1 - a));
    }

    /** Label for a 0-100 demand score. */
    public static String demandLabel(int demandScore) {
        if (demandScore >= 80) {
            return "Peak";
        }
        if (demandScore >= 60) {
            return "Busy";
        }
        if (demandScore >= 35) {
            return "Moderate";
        }
        return "Quiet";
    }

    /**
     * Suggested dynamic-pricing multiplier for a demand score:
     * discount when quiet, premium when peak. Range 0.85 - 1.50.
     */
    public static double suggestedPriceMultiplier(int demandScore) {
        if (demandScore >= 80) {
            return 1.50;
        }
        if (demandScore >= 60) {
            return 1.25;
        }
        if (demandScore >= 35) {
            return 1.0;
        }
        return 0.85;
    }

    /**
     * Seeded diurnal demand pattern (0-100) by hour of day (0-23, local time),
     * used to seed forecasts before enough booking history exists.
     * Two humps: morning office rush and evening peak.
     */
    public static int diurnalDemand(int hourOfDay) {
        int[] pattern = {
                12, 8, 6, 5, 6, 10,   // 00-05 night
                22, 42, 68, 82, 78, 70, // 06-11 morning rush
                66, 62, 58, 60, 66, 78, // 12-17 afternoon build-up
                88, 92, 84, 66, 44, 26  // 18-23 evening peak then taper
        };
        int hour = ((hourOfDay % 24) + 24) % 24;
        return pattern[hour];
    }

    /**
     * Blend the diurnal pattern with observed booking history for an hour.
     *
     * @param hourOfDay        local hour 0-23
     * @param historicalCount  bookings historically starting in this hour at the lot
     * @param maxHistorical    largest hourly historical count at the lot (0 if none)
     * @param totalBays        lot capacity, used to scale history when max is small
     */
    public static int forecastDemand(int hourOfDay, long historicalCount,
                                     long maxHistorical, long totalBays) {
        int base = diurnalDemand(hourOfDay);
        if (maxHistorical <= 0) {
            return base;
        }
        double historyRatio = Math.min(1.0, (double) historicalCount / (double) maxHistorical);
        double historyScore = historyRatio * 100.0;
        // Trust history more once there is a meaningful sample.
        double historyWeight = maxHistorical >= 10 ? 0.55 : 0.35;
        double blended = base * (1.0 - historyWeight) + historyScore * historyWeight;
        int rounded = (int) Math.round(blended);
        return Math.max(0, Math.min(100, rounded));
    }

    /** Expected free bays given a demand score and lot capacity. */
    public static long expectedFreeBays(int demandScore, long totalBays) {
        if (totalBays <= 0) {
            return 0L;
        }
        double occupiedRatio = Math.max(0.0, Math.min(1.0, demandScore / 100.0));
        return Math.round(totalBays * (1.0 - occupiedRatio));
    }
}
