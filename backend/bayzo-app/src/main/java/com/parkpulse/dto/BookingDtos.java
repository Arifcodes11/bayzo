package com.parkpulse.dto;

import com.parkpulse.domain.Booking;
import com.parkpulse.domain.BookingStatus;
import com.parkpulse.dto.PaymentDtos.PaymentInfo;
import jakarta.validation.constraints.NotBlank;
import jakarta.validation.constraints.NotNull;
import jakarta.validation.constraints.DecimalMax;
import jakarta.validation.constraints.Pattern;
import jakarta.validation.constraints.Positive;
import jakarta.validation.constraints.Size;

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
            @NotBlank(message = "vehicleNumber is required")
            @Size(max = 20, message = "vehicleNumber is too long")
            @Pattern(regexp = "^[A-Za-z0-9 -]+$", message = "vehicleNumber is invalid")
            String vehicleNumber,
            @NotNull(message = "startTime is required") Instant startTime,
            @NotNull(message = "endTime is required") Instant endTime) {
    }

    public record ExtendBookingRequest(
            @NotNull(message = "extraHours is required")
            @Positive(message = "extraHours must be positive")
            @DecimalMax(value = "24", message = "extraHours must be at most 24") Double extraHours) {
    }

    /**
     * Booking fields (unchanged from Phase 0) plus Phase 1 additions:
     * {@code payment} (UPI QR block, null for legacy bookings without a
     * payment), {@code paymentExpiresAt}, gate timestamps and overstay fee.
     */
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
            String userEmail,
            PaymentInfo payment,
            Instant paymentExpiresAt,
            Instant checkedInAt,
            Instant checkedOutAt,
            BigDecimal overstayFee) {

        public static BookingResponse from(Booking b) {
            return from(b, null);
        }

        public static BookingResponse from(Booking b, PaymentInfo payment) {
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
                    b.getUser().getEmail(),
                    payment,
                    b.getPaymentExpiresAt(),
                    b.getCheckedInAt(),
                    b.getCheckedOutAt(),
                    b.getOverstayFee());
        }
    }
}
