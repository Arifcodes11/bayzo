package com.parkpulse.dto;

import com.parkpulse.domain.Payment;
import jakarta.validation.constraints.NotBlank;
import jakarta.validation.constraints.Pattern;

import java.math.BigDecimal;
import java.time.Instant;

public final class PaymentDtos {

    private PaymentDtos() {
    }

    public record ConfirmPaymentRequest(
            @NotBlank(message = "utr is required")
            @Pattern(regexp = "^\\d{12}$", message = "UTR must be exactly 12 digits") String utr) {
    }

    /**
     * Payment block embedded in booking responses so the payment screen can
     * render the UPI QR / intent immediately after booking creation.
     * {@code demoMode} is true when no real UPI_VPA is configured.
     */
    public record PaymentInfo(
            Long paymentId,
            String method,
            String status,
            BigDecimal amount,
            String vpa,
            String upiIntent,
            boolean demoMode,
            String utr,
            BigDecimal refundAmount,
            Instant paymentExpiresAt) {
    }

    /** Admin payments list row. */
    public record PaymentResponse(
            Long id,
            Long bookingId,
            String bookingCode,
            String userName,
            String userEmail,
            String lotName,
            BigDecimal amount,
            String method,
            String status,
            String utr,
            BigDecimal refundAmount,
            Instant createdAt,
            Instant updatedAt,
            Instant paidAt) {

        public static PaymentResponse from(Payment p) {
            return new PaymentResponse(
                    p.getId(),
                    p.getBooking().getId(),
                    p.getBooking().getBookingCode(),
                    p.getBooking().getUser().getName(),
                    p.getBooking().getUser().getEmail(),
                    p.getBooking().getSlot().getLot().getName(),
                    p.getAmount(),
                    p.getMethod().name(),
                    p.getStatus().name(),
                    p.getUtr(),
                    p.getRefundAmount(),
                    p.getCreatedAt(),
                    p.getUpdatedAt(),
                    p.getPaidAt());
        }
    }
}
