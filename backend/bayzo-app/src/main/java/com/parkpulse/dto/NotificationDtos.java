package com.parkpulse.dto;

import com.parkpulse.domain.Notification;

import java.time.Instant;

public final class NotificationDtos {

    private NotificationDtos() {
    }

    public record NotificationResponse(
            Long id,
            String type,
            String title,
            String message,
            Long bookingId,
            boolean read,
            Instant createdAt) {

        public static NotificationResponse from(Notification n) {
            return new NotificationResponse(
                    n.getId(), n.getType(), n.getTitle(), n.getMessage(),
                    n.getBookingId(), n.isRead(), n.getCreatedAt());
        }
    }
}
