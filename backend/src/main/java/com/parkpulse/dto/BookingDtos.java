package com.parkpulse.dto;

import com.parkpulse.domain.Booking;
import com.parkpulse.domain.BookingStatus;
import jakarta.validation.constraints.NotBlank;
import jakarta.validation.constraints.NotNull;
import jakarta.validation.constraints.Positive;

import java.math.BigDecimal;
import java.time.Instant;

public final class BookingDtos {

    private BookingDtos() {
    }

    public record HoldRequest(
            @NotNull(message = "slotId is required") Long slotId) {
    }

    public record HoldResponse(String holdId, Long slotId, Instant expiresAt) {
    }

    public record CreateBookingRequest(
            @NotNull(message = "slotId is required") Long slotId,
            @NotBlank(message = "vehicleNumber is required") String vehicleNumber,
            @NotNull(message = "startTime is required") Instant startTime,
            @NotNull(message = "endTime is required") Instant endTime) {
    }

    public record ExtendBookingRequest(
            @NotNull(message = "extraHours is required")
            @Positive(message = "extraHours must be positive") Double extraHours) {
    }

    public record BookingResponse(
            Long id,
            String bookingCode,
            Long lotId,
            String lotName,
            Long slotId,
            String slotCode,
            String vehicleNumber,
            Instant startTime,
            Instant endTime,
            BigDecimal amount,
            BookingStatus status,
            String qrPayload,
            Instant createdAt,
            String userName,
            String userEmail) {

        public static BookingResponse from(Booking b) {
            String qrPayload = b.getBookingCode() + "|" + b.getVehicleNumber() + "|" + b.getSlot().getCode();
            return new BookingResponse(
                    b.getId(),
                    b.getBookingCode(),
                    b.getSlot().getLot().getId(),
                    b.getSlot().getLot().getName(),
                    b.getSlot().getId(),
                    b.getSlot().getCode(),
                    b.getVehicleNumber(),
                    b.getStartTime(),
                    b.getEndTime(),
                    b.getAmount(),
                    b.getStatus(),
                    qrPayload,
                    b.getCreatedAt(),
                    b.getUser().getName(),
                    b.getUser().getEmail());
        }
    }
}
