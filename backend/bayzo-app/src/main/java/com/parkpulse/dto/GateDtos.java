package com.parkpulse.dto;

import com.parkpulse.domain.BookingStatus;
import jakarta.validation.constraints.NotBlank;

import java.math.BigDecimal;

public final class GateDtos {

    private GateDtos() {
    }

    public record ScanRequest(
            @NotBlank(message = "qrPayload is required") String qrPayload) {
    }

    /**
     * @param action CHECK_IN or CHECK_OUT
     * @param status booking status after the scan
     */
    public record ScanResponse(
            String bookingCode,
            String driverName,
            String vehicleNumber,
            String lotName,
            String slotCode,
            BookingStatus status,
            String action,
            BigDecimal overstayFee,
            String message) {
    }
}
