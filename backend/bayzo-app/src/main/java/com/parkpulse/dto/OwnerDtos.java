package com.parkpulse.dto;

import com.parkpulse.domain.DeckApplication;
import jakarta.validation.constraints.DecimalMin;
import jakarta.validation.constraints.Max;
import jakarta.validation.constraints.Min;
import jakarta.validation.constraints.NotBlank;
import jakarta.validation.constraints.NotNull;

import java.math.BigDecimal;
import java.time.Instant;
import java.util.List;

public final class OwnerDtos {

    private OwnerDtos() {
    }

    public record CreateDeckRequest(
            @NotBlank(message = "name is required") String name,
            @NotBlank(message = "area is required") String area,
            @NotBlank(message = "address is required") String address,
            Double latitude,
            Double longitude,
            @NotNull(message = "pricePerHour is required")
            @DecimalMin(value = "0", inclusive = false, message = "pricePerHour must be positive")
            BigDecimal pricePerHour,
            List<String> amenities,
            @NotNull(message = "totalBays is required")
            @Min(value = 1, message = "totalBays must be at least 1")
            @Max(value = 500, message = "totalBays must be at most 500")
            Integer totalBays,
            @Min(value = 0, message = "evBays cannot be negative")
            Integer evBays,
            String photoUrl) {
    }

    public record DeckApplicationResponse(
            Long id,
            Long ownerId,
            String ownerName,
            String ownerEmail,
            String name,
            String area,
            String address,
            Double latitude,
            Double longitude,
            BigDecimal pricePerHour,
            List<String> amenities,
            int totalBays,
            int evBays,
            String photoUrl,
            String status,
            Long createdLotId,
            Instant createdAt,
            Instant reviewedAt) {

        public static DeckApplicationResponse from(DeckApplication a) {
            return new DeckApplicationResponse(
                    a.getId(),
                    a.getOwner().getId(),
                    a.getOwner().getName(),
                    a.getOwner().getEmail(),
                    a.getName(), a.getArea(), a.getAddress(),
                    a.getLatitude(), a.getLongitude(),
                    a.getPricePerHour(), a.amenityList(),
                    a.getTotalBays(), a.getEvBays(), a.getPhotoUrl(),
                    a.getStatus().name(), a.getCreatedLotId(),
                    a.getCreatedAt(), a.getReviewedAt());
        }
    }

    /** An owner's live deck with occupancy / revenue / bookings summary. */
    public record OwnerDeckResponse(
            Long id,
            String name,
            String area,
            String address,
            BigDecimal pricePerHour,
            double rating,
            List<String> amenities,
            String openHours,
            Double latitude,
            Double longitude,
            String photoUrl,
            Long ownerId,
            long totalSlots,
            long availableSlots,
            long occupiedSlots,
            double occupancyPercent,
            long totalBookings,
            long activeBookings,
            BigDecimal revenue) {
    }
}
