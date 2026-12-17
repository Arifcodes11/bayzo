package com.parkpulse.dto;

import java.math.BigDecimal;

public final class AdminDtos {

    private AdminDtos() {
    }

    public record AdminStatsResponse(
            long totalLots,
            long totalSlots,
            long availableSlots,
            long totalBookings,
            long activeBookings,
            BigDecimal todayRevenue,
            BigDecimal totalRevenue,
            long totalUsers) {
    }
}
