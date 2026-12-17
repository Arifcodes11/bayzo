package com.parkpulse.config;

import org.slf4j.Logger;
import org.slf4j.LoggerFactory;
import org.springframework.beans.factory.annotation.Value;
import org.springframework.boot.autoconfigure.condition.ConditionalOnExpression;
import org.springframework.context.annotation.Bean;
import org.springframework.context.annotation.Configuration;
import org.springframework.data.redis.connection.RedisStandaloneConfiguration;
import org.springframework.data.redis.connection.lettuce.LettuceClientConfiguration;
import org.springframework.data.redis.connection.lettuce.LettuceConnectionFactory;
import org.springframework.data.redis.core.StringRedisTemplate;

import java.net.URI;
import java.time.Duration;

/**
 * Redis is optional: only created when REDIS_URL is set
 * (e.g. rediss://default:password@host:6379 from Upstash).
 * Without it, HoldService falls back to an in-memory store.
 */
@Configuration
@ConditionalOnExpression("'${parkpulse.redis-url:}' != ''")
public class RedisConfig {

    private static final Logger log = LoggerFactory.getLogger(RedisConfig.class);

    @Bean
    public LettuceConnectionFactory redisConnectionFactory(
            @Value("${parkpulse.redis-url}") String redisUrl) {
        URI uri = URI.create(redisUrl.trim());
        boolean ssl = "rediss".equalsIgnoreCase(uri.getScheme());

        RedisStandaloneConfiguration standalone = new RedisStandaloneConfiguration();
        standalone.setHostName(uri.getHost());
        standalone.setPort(uri.getPort() > 0 ? uri.getPort() : 6379);

        String userInfo = uri.getUserInfo();
        if (userInfo != null && !userInfo.isBlank()) {
            int colon = userInfo.indexOf(':');
            if (colon >= 0) {
                String username = userInfo.substring(0, colon);
                String password = userInfo.substring(colon + 1);
                if (!username.isBlank() && !"default".equals(username)) {
                    standalone.setUsername(username);
                }
                if (!password.isBlank()) {
                    standalone.setPassword(password);
                }
            } else {
                standalone.setPassword(userInfo);
            }
        }

        LettuceClientConfiguration.LettuceClientConfigurationBuilder client =
                LettuceClientConfiguration.builder()
                        .commandTimeout(Duration.ofSeconds(3));
        if (ssl) {
            client.useSsl();
        }

        log.info("Redis configured for slot holds at {}:{} (ssl={})",
                standalone.getHostName(), standalone.getPort(), ssl);
        return new LettuceConnectionFactory(standalone, client.build());
    }

    @Bean
    public StringRedisTemplate stringRedisTemplate(LettuceConnectionFactory connectionFactory) {
        return new StringRedisTemplate(connectionFactory);
    }
}
