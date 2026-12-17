package com.parkpulse.service;

import org.slf4j.Logger;
import org.slf4j.LoggerFactory;
import org.springframework.boot.autoconfigure.condition.ConditionalOnExpression;
import org.springframework.kafka.annotation.KafkaListener;
import org.springframework.stereotype.Component;

/**
 * Logs booking events from Kafka. Only active when Kafka is configured.
 * In a larger system this is where notifications/analytics would hook in;
 * nothing critical is stored here.
 */
@Component
@ConditionalOnExpression("'${parkpulse.kafka-bootstrap-servers:}' != ''")
public class BookingEventConsumer {

    private static final Logger log = LoggerFactory.getLogger(BookingEventConsumer.class);

    @KafkaListener(topics = "${parkpulse.kafka-topic:parkpulse.booking-events}",
            groupId = "parkpulse-backend")
    public void onBookingEvent(String payload) {
        log.info("Consumed booking event: {}", payload);
    }
}
