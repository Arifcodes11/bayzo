package com.parkpulse.service;

import com.fasterxml.jackson.databind.ObjectMapper;
import com.parkpulse.domain.Booking;
import org.slf4j.Logger;
import org.slf4j.LoggerFactory;
import org.springframework.beans.factory.ObjectProvider;
import org.springframework.beans.factory.annotation.Value;
import org.springframework.kafka.core.KafkaTemplate;
import org.springframework.stereotype.Service;

import java.time.Instant;
import java.util.LinkedHashMap;
import java.util.Map;

/**
 * Publishes booking lifecycle events to Kafka when configured.
 * Fully optional and fire-and-forget: if Kafka is absent or down, the event
 * is logged and the booking flow continues unaffected.
 */
@Service
public class BookingEventPublisher {

    private static final Logger log = LoggerFactory.getLogger(BookingEventPublisher.class);

    private final KafkaTemplate<String, String> kafkaTemplate; // null when not configured
    private final ObjectMapper objectMapper;
    private final String topic;

    public BookingEventPublisher(ObjectProvider<KafkaTemplate<String, String>> kafkaProvider,
                                 ObjectMapper objectMapper,
                                 @Value("${parkpulse.kafka-topic:parkpulse.booking-events}") String topic) {
        this.kafkaTemplate = kafkaProvider.getIfAvailable();
        this.objectMapper = objectMapper;
        this.topic = topic;
        log.info("BookingEventPublisher: Kafka {} (topic {})",
                kafkaTemplate != null ? "enabled" : "disabled, events will be logged", topic);
    }

    public void publish(String eventType, Booking booking) {
        try {
            Map<String, Object> event = new LinkedHashMap<>();
            event.put("eventType", eventType);
            event.put("bookingId", booking.getId());
            event.put("bookingCode", booking.getBookingCode());
            event.put("userId", booking.getUser().getId());
            event.put("lotId", booking.getSlot().getLot().getId());
            event.put("slotId", booking.getSlot().getId());
            event.put("slotCode", booking.getSlot().getCode());
            event.put("vehicleNumber", booking.getVehicleNumber());
            event.put("startTime", booking.getStartTime().toString());
            event.put("endTime", booking.getEndTime().toString());
            event.put("amount", booking.getAmount());
            event.put("status", booking.getStatus().name());
            event.put("occurredAt", Instant.now().toString());

            String payload = objectMapper.writeValueAsString(event);

            if (kafkaTemplate == null) {
                log.info("Booking event (Kafka disabled): {}", payload);
                return;
            }
            kafkaTemplate.send(topic, booking.getBookingCode(), payload)
                    .whenComplete((result, ex) -> {
                        if (ex != null) {
                            log.warn("Failed to publish {} event for {}: {}",
                                    eventType, booking.getBookingCode(), ex.getMessage());
                        } else {
                            log.info("Published {} event for {} to {}",
                                    eventType, booking.getBookingCode(), topic);
                        }
                    });
        } catch (Exception e) {
            // Never let event publishing break a booking.
            log.warn("Could not publish {} event for booking {}: {}",
                    eventType, booking.getBookingCode(), e.getMessage());
        }
    }
}
