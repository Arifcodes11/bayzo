package com.parkpulse;

import org.springframework.boot.SpringApplication;
import org.springframework.boot.autoconfigure.SpringBootApplication;
import org.springframework.boot.autoconfigure.data.redis.RedisAutoConfiguration;
import org.springframework.boot.autoconfigure.data.redis.RedisRepositoriesAutoConfiguration;
import org.springframework.boot.autoconfigure.kafka.KafkaAutoConfiguration;
import org.springframework.scheduling.annotation.EnableAsync;
import org.springframework.scheduling.annotation.EnableScheduling;

/**
 * ParkPulse backend.
 *
 * Redis and Kafka auto-configuration are excluded on purpose: both are
 * optional integrations that are only wired up when REDIS_URL /
 * KAFKA_BOOTSTRAP_SERVERS are provided (see RedisConfig / KafkaConfig).
 * The app must start and serve bookings with neither configured.
 */
@EnableScheduling
@EnableAsync
@SpringBootApplication(exclude = {
        RedisAutoConfiguration.class,
        RedisRepositoriesAutoConfiguration.class,
        KafkaAutoConfiguration.class
})
public class ParkPulseApplication {

    public static void main(String[] args) {
        SpringApplication.run(ParkPulseApplication.class, args);
    }
}
