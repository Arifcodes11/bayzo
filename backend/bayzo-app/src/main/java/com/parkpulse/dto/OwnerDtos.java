package com.parkpulse.dto;

import com.parkpulse.domain.DeckApplication;
import jakarta.validation.constraints.DecimalMin;
import jakarta.validation.constraints.Max;
import jakarta.validation.constraints.Min;
import jakarta.validation.constraints.NotBlank;
import jakarta.validation.constraints.DecimalMax;
import jakarta.validation.constraints.NotNull;
import jakarta.validation.constraints.Pattern;
import jakarta.validation.constraints.Size;

import java.math.BigDecimal;
import java.time.Instant;
import java.util.List;

public final class OwnerDtos {

    private OwnerDtos() {
    }

    public record CreateDeckRequest(
            @NotBlank(message = "name is required")
            @Size(max = 120, message = "name is too long") String name,
            @NotBlank(message = "area is required")
            @Size(max = 80, message = "area is too long") String area,
            @NotBlank(message = "address is required")
            @Size(max = 250, message = "address is too long") String address,
            @Min(value = -90, message = "latitude is invalid")
            @Max(value = 90, message = "latitude is invalid") Double latitude,
            @Min(value = -180, message = "longitude is invalid")
            @Max(value = 180, message = "longitude is invalid") Double longitude,
            @NotNull(message = "pricePerHour is required")
            @DecimalMin(value = "0", inclusive = false, message = "pricePerHour must be positive")
            @DecimalMax(value = "100000", message = "pricePerHour is too high")
            BigDecimal pricePerHour,
            @Size(max = 12, message = "too many amenities")
            List<@Size(max = 40, message = "amenity is too long") String> amenities,
            @NotNull(message = "totalBays is required")
            @Min(value = 1, message = "totalBays must be at least 1")
            @Max(value = 500, message = "totalBays must be at most 500")
            Integer totalBays,
            @Min(value = 0, message = "evBays cannot be negative")
            Integer evBays,
            @Size(max = 500, message = "photoUrl is too long")
            @Pattern(regexp = "^https://[^\\s]+$", message = "photoUrl must be an https URL")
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
            @Min(value = -90, message = "latitude is invalid")
            @Max(value = 90, message = "latitude is invalid") Double latitude,
            @Min(value = -180, message = "longitude is invalid")
            @Max(value = 180, message = "longitude is invalid") Double longitude,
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
            @Min(value = -90, message = "latitude is invalid")
            @Max(value = 90, message = "latitude is invalid") Double latitude,
            @Min(value = -180, message = "longitude is invalid")
            @Max(value = 180, message = "longitude is invalid") Double longitude,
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
