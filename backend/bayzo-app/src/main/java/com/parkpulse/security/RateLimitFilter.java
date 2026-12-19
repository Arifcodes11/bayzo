package com.parkpulse.security;

import jakarta.servlet.FilterChain;
import jakarta.servlet.ServletException;
import jakarta.servlet.http.HttpServletRequest;
import jakarta.servlet.http.HttpServletResponse;
import org.springframework.http.HttpStatus;
import org.springframework.http.MediaType;
import org.springframework.stereotype.Component;
import org.springframework.web.filter.OncePerRequestFilter;

import java.io.IOException;
import java.time.Instant;
import java.util.Map;
import java.util.concurrent.ConcurrentHashMap;

/**
 * Lightweight in-memory per-IP rate limiting for abuse-prone endpoints
 * (auth, gate scan, payment confirmation). Single-instance free-tier
 * deployment, so an in-memory fixed window is proportionate; move to
 * Redis if the API ever scales horizontally. Login additionally has a
 * per-account failed-attempt lockout in AuthService.
 */
@Component
public class RateLimitFilter extends OncePerRequestFilter {

    private record Rule(int limit, long windowMs) {
    }

    private static final Map<String, Rule> RULES = Map.of(
            "/api/auth/login", new Rule(20, 5 * 60_000L),
            "/api/auth/signup", new Rule(20, 60 * 60_000L),
            "/api/gate/scan", new Rule(60, 60_000L),
            "/api/payments", new Rule(20, 5 * 60_000L));

    private final Map<String, long[]> windows = new ConcurrentHashMap<>();

    @Override
    protected void doFilterInternal(HttpServletRequest request, HttpServletResponse response,
                                    FilterChain filterChain) throws ServletException, IOException {
        Rule rule = ruleFor(request);
        if (rule != null && !allow(rule, request)) {
            response.setStatus(HttpStatus.TOO_MANY_REQUESTS.value());
            response.setContentType(MediaType.APPLICATION_JSON_VALUE);
            response.setHeader("Retry-After", String.valueOf(rule.windowMs() / 1000));
            response.getWriter().write(
                    "{\"error\":\"Too Many Requests\",\"message\":\"Too many attempts. "
                            + "Please wait and try again.\",\"status\":429,\"timestamp\":\""
                            + Instant.now() + "\"}");
            return;
        }
        filterChain.doFilter(request, response);
    }

    private Rule ruleFor(HttpServletRequest request) {
        if (!"POST".equalsIgnoreCase(request.getMethod())) {
            return null;
        }
        String path = request.getRequestURI();
        for (Map.Entry<String, Rule> entry : RULES.entrySet()) {
            if (path.equals(entry.getKey()) || path.startsWith(entry.getKey() + "/")) {
                return entry.getValue();
            }
        }
        return null;
    }

    private boolean allow(Rule rule, HttpServletRequest request) {
        long now = System.currentTimeMillis();
        long windowId = now / rule.windowMs();
        String key = request.getRequestURI() + "|" + clientIp(request);
        long[] window = windows.compute(key, (k, existing) -> {
            if (existing == null || existing[0] != windowId) {
                return new long[]{windowId, 1};
            }
            existing[1]++;
            return existing;
        });
        if (windows.size() > 10_000) {
            windows.entrySet().removeIf(e -> e.getValue()[0] != windowId);
        }
        return window[1] <= rule.limit();
    }

    private String clientIp(HttpServletRequest request) {
        // Render terminates TLS and sets X-Forwarded-For; take the first hop.
        String forwarded = request.getHeader("X-Forwarded-For");
        if (forwarded != null && !forwarded.isBlank()) {
            return forwarded.split(",")[0].trim();
        }
        return request.getRemoteAddr();
    }
}
