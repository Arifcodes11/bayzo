package com.parkpulse.dto;

import com.parkpulse.domain.ParkingLot;
import com.parkpulse.domain.ParkingSlot;
import com.parkpulse.domain.SlotStatus;
import com.parkpulse.domain.SlotType;
import jakarta.validation.constraints.DecimalMin;
import jakarta.validation.constraints.NotBlank;
import jakarta.validation.constraints.NotNull;

import java.math.BigDecimal;
import java.util.List;

public final class LotDtos {

    private LotDtos() {
    }

    public record SlotResponse(Long id, String code, String floor, SlotType type, SlotStatus status) {
        public static SlotResponse from(ParkingSlot slot, SlotStatus computedStatus) {
            return new SlotResponse(slot.getId(), slot.getCode(), slot.getFloor(),
                    slot.getType(), computedStatus);
        }
    }

    public record LotResponse(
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
            Long ownerId) {

        public static LotResponse from(ParkingLot lot, long totalSlots, long availableSlots) {
            return new LotResponse(lot.getId(), lot.getName(), lot.getArea(), lot.getAddress(),
                    lot.getPricePerHour(), totalSlots, availableSlots, lot.getRating(),
                    lot.amenityList(), lot.getOpenHours(),
                    lot.getLatitude(), lot.getLongitude(), lot.getPhotoUrl(), lot.getOwnerId());
        }
    }

    public record LotDetailResponse(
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
            List<SlotResponse> slots) {

        public static LotDetailResponse from(ParkingLot lot, long availableSlots,
                                             List<SlotResponse> slots) {
            return new LotDetailResponse(lot.getId(), lot.getName(), lot.getArea(), lot.getAddress(),
                    lot.getPricePerHour(), slots.size(), availableSlots, lot.getRating(),
                    lot.amenityList(), lot.getOpenHours(),
                    lot.getLatitude(), lot.getLongitude(), lot.getPhotoUrl(), lot.getOwnerId(),
                    slots);
        }
    }

    public record CreateLotRequest(
            @NotBlank(message = "name is required") String name,
            @NotBlank(message = "area is required") String area,
            @NotBlank(message = "address is required") String address,
            @NotNull(message = "pricePerHour is required")
            @DecimalMin(value = "0", inclusive = false, message = "pricePerHour must be positive")
            BigDecimal pricePerHour,
            List<String> amenities,
            Double rating,
            String openHours) {
    }

    public record CreateSlotRequest(
            @NotBlank(message = "code is required") String code,
            @NotBlank(message = "floor is required") String floor,
            @NotNull(message = "type is required") SlotType type,
            SlotStatus status) {
    }
}
