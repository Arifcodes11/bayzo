package com.parkpulse.dto;

import jakarta.validation.constraints.NotBlank;
import jakarta.validation.constraints.Size;

import java.math.BigDecimal;
import java.time.Instant;
import java.util.List;

public final class AiDtos {

    private AiDtos() {
    }

    public record ChatRequest(
            @NotBlank(message = "message is required")
            @Size(max = 500, message = "message is too long") String message) {
    }

    /** @param source "gemini" or "fallback" */
    public record ChatResponse(
            String reply,
            Long suggestedLotId,
            String source) {
    }

    public record RecommendationResponse(
            Long id,
            String name,
            String area,
            String address,
            BigDecimal pricePerHour,
            long totalSlots,
            long availableSlots,
            double rating,
            List<String> amenities,
            String openHours,
            Double latitude,
            Double longitude,
            String photoUrl,
            Long ownerId,
            Double distanceKm,
            int score,
            List<String> reasons) {
    }

    /** One hourly forecast bucket; {@code hour} is 0-23 Asia/Kolkata. */
    public record DemandBucket(
            int hour,
            Instant startsAt,
            int demandScore,
            String label,
            long expectedFreeBays) {
    }

    public record DemandResponse(
            Long lotId,
            String lotName,
            List<DemandBucket> forecast,
            int bestHour,
            int peakHour,
            double suggestedPriceMultiplier) {
    }
}
