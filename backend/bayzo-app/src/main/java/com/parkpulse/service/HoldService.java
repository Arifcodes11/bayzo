package com.parkpulse.service;

import org.slf4j.Logger;
import org.slf4j.LoggerFactory;
import org.springframework.beans.factory.ObjectProvider;
import org.springframework.data.redis.core.StringRedisTemplate;
import org.springframework.stereotype.Service;

import java.time.Duration;
import java.time.Instant;
import java.util.Optional;
import java.util.UUID;
import java.util.concurrent.ConcurrentHashMap;

/**
 * Five-minute slot holds.
 *
 * When REDIS_URL is configured, holds live in Redis
 * (key {@code hold:slot:{slotId}}, TTL 5 minutes, SET NX semantics so two
 * users racing for the same slot cannot both win). Otherwise an in-memory
 * ConcurrentHashMap fallback is used so local/dev and tests need zero config.
 * Redis errors degrade gracefully to the in-memory store instead of failing
 * the request.
 */
@Service
public class HoldService {

    private static final Logger log = LoggerFactory.getLogger(HoldService.class);
    public static final Duration HOLD_TTL = Duration.ofMinutes(5);

    public record Hold(String holdId, Long slotId, Long userId, Instant expiresAt) {
    }

    private final StringRedisTemplate redis; // null when REDIS_URL is not set
    private final ConcurrentHashMap<Long, Hold> memoryHolds = new ConcurrentHashMap<>();

    public HoldService(ObjectProvider<StringRedisTemplate> redisProvider) {
        this.redis = redisProvider.getIfAvailable();
        log.info("HoldService using {} store", redis != null ? "Redis" : "in-memory");
    }

    private String key(Long slotId) {
        return "hold:slot:" + slotId;
    }

    private String encode(Hold hold) {
        return hold.userId() + ":" + hold.holdId() + ":" + hold.expiresAt().toEpochMilli();
    }

    private Optional<Hold> decode(Long slotId, String value) {
        if (value == null || value.isBlank()) {
            return Optional.empty();
        }
        try {
            String[] parts = value.split(":", 3);
            Hold hold = new Hold(parts[1], slotId, Long.parseLong(parts[0]),
                    Instant.ofEpochMilli(Long.parseLong(parts[2])));
            return hold.expiresAt().isAfter(Instant.now()) ? Optional.of(hold) : Optional.empty();
        } catch (Exception e) {
            return Optional.empty();
        }
    }

    /**
     * Tries to hold the slot for the user.
     *
     * @return the hold (new, or the user's existing one), or empty if another
     *         user currently holds the slot
     */
    public Optional<Hold> tryHold(Long slotId, Long userId) {
        Hold candidate = new Hold(UUID.randomUUID().toString(), slotId, userId,
                Instant.now().plus(HOLD_TTL));

        if (redis != null) {
            try {
                Boolean set = redis.opsForValue()
                        .setIfAbsent(key(slotId), encode(candidate), HOLD_TTL);
                if (Boolean.TRUE.equals(set)) {
                    return Optional.of(candidate);
                }
                Optional<Hold> existing = getHold(slotId);
                if (existing.isPresent() && existing.get().userId().equals(userId)) {
                    return existing;
                }
                if (existing.isEmpty()) {
                    // Expired between SET NX and GET: try once more.
                    Boolean retry = redis.opsForValue()
                            .setIfAbsent(key(slotId), encode(candidate), HOLD_TTL);
                    if (Boolean.TRUE.equals(retry)) {
                        return Optional.of(candidate);
                    }
                }
                return Optional.empty();
            } catch (Exception e) {
                log.warn("Redis hold failed for slot {}, falling back to in-memory: {}",
                        slotId, e.getMessage());
            }
        }
        return tryHoldInMemory(candidate);
    }

    private Optional<Hold> tryHoldInMemory(Hold candidate) {
        Instant now = Instant.now();
        Hold result = memoryHolds.compute(candidate.slotId(), (slotId, existing) -> {
            if (existing == null || !existing.expiresAt().isAfter(now)) {
                return candidate;
            }
            return existing;
        });
        return result.userId().equals(candidate.userId())
                ? Optional.of(result)
                : Optional.empty();
    }

    public Optional<Hold> getHold(Long slotId) {
        if (redis != null) {
            try {
                return decode(slotId, redis.opsForValue().get(key(slotId)));
            } catch (Exception e) {
                log.warn("Redis hold lookup failed for slot {}: {}", slotId, e.getMessage());
            }
        }
        Hold hold = memoryHolds.get(slotId);
        if (hold == null) {
            return Optional.empty();
        }
        if (!hold.expiresAt().isAfter(Instant.now())) {
            memoryHolds.remove(slotId, hold);
            return Optional.empty();
        }
        return Optional.of(hold);
    }

    public boolean isHeld(Long slotId) {
        return getHold(slotId).isPresent();
    }

    public boolean isHeldByOther(Long slotId, Long userId) {
        return getHold(slotId)
                .map(hold -> !hold.userId().equals(userId))
                .orElse(false);
    }

    /** Releases the hold only if it belongs to this user. */
    public void release(Long slotId, Long userId) {
        if (redis != null) {
            try {
                getHold(slotId)
                        .filter(hold -> hold.userId().equals(userId))
                        .ifPresent(hold -> redis.delete(key(slotId)));
            } catch (Exception e) {
                log.warn("Redis hold release failed for slot {}: {}", slotId, e.getMessage());
            }
        }
        memoryHolds.computeIfPresent(slotId,
                (id, hold) -> hold.userId().equals(userId) ? null : hold);
    }
}
