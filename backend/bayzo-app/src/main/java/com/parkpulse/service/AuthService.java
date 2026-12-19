package com.parkpulse.service;

import com.parkpulse.domain.Role;
import com.parkpulse.domain.User;
import com.parkpulse.dto.AuthDtos.AuthResponse;
import com.parkpulse.dto.AuthDtos.LoginRequest;
import com.parkpulse.dto.AuthDtos.SignupRequest;
import com.parkpulse.dto.AuthDtos.UserResponse;
import com.parkpulse.exception.ApiException;
import com.parkpulse.repository.UserRepository;
import com.parkpulse.security.JwtService;
import org.springframework.security.authentication.AuthenticationManager;
import org.springframework.security.authentication.BadCredentialsException;
import org.springframework.security.authentication.UsernamePasswordAuthenticationToken;
import org.springframework.security.core.Authentication;
import org.springframework.security.crypto.password.PasswordEncoder;
import org.springframework.stereotype.Service;
import org.springframework.http.HttpStatus;
import org.springframework.transaction.annotation.Transactional;

import java.util.Map;
import java.util.concurrent.ConcurrentHashMap;

@Service
public class AuthService {

    private final UserRepository userRepository;
    private final PasswordEncoder passwordEncoder;
    private final AuthenticationManager authenticationManager;
    private final JwtService jwtService;

    /** Failed-login lockout: 5 failures locks the account for 15 minutes. */
    private static final int MAX_FAILED_LOGINS = 5;
    private static final long LOCKOUT_MS = 15 * 60_000L;
    private final Map<String, long[]> loginFailures = new ConcurrentHashMap<>();

    public AuthService(UserRepository userRepository,
                       PasswordEncoder passwordEncoder,
                       AuthenticationManager authenticationManager,
                       JwtService jwtService) {
        this.userRepository = userRepository;
        this.passwordEncoder = passwordEncoder;
        this.authenticationManager = authenticationManager;
        this.jwtService = jwtService;
    }

    @Transactional
    public AuthResponse signup(SignupRequest request) {
        String email = request.email().trim().toLowerCase();
        if (userRepository.existsByEmailIgnoreCase(email)) {
            throw ApiException.conflict("An account with this email already exists");
        }
        User user = new User(
                request.name().trim(),
                email,
                passwordEncoder.encode(request.password()),
                request.phone(),
                parseSelfRegisterRole(request.role()));
        userRepository.save(user);
        return new AuthResponse(jwtService.generateToken(user), UserResponse.from(user));
    }

    /**
     * Self-registration role: DRIVER by default (legacy "USER" also accepted
     * and stored as DRIVER), OWNER on request. ADMIN can never self-register.
     */
    static Role parseSelfRegisterRole(String role) {
        if (role == null || role.isBlank()) {
            return Role.DRIVER;
        }
        switch (role.trim().toUpperCase()) {
            case "DRIVER":
            case "USER":
                return Role.DRIVER;
            case "OWNER":
                return Role.OWNER;
            default:
                throw ApiException.badRequest(
                        "role must be DRIVER or OWNER");
        }
    }

    @Transactional(readOnly = true)
    public AuthResponse login(LoginRequest request) {
        String email = request.email().trim().toLowerCase();
        long[] failures = loginFailures.get(email);
        if (failures != null && failures[0] >= MAX_FAILED_LOGINS
                && System.currentTimeMillis() - failures[1] < LOCKOUT_MS) {
            throw new ApiException(HttpStatus.TOO_MANY_REQUESTS,
                    "Too many failed login attempts. Please try again in 15 minutes.");
        }
        try {
            authenticationManager.authenticate(
                    new UsernamePasswordAuthenticationToken(email, request.password()));
        } catch (BadCredentialsException e) {
            loginFailures.compute(email, (k, existing) -> {
                long now = System.currentTimeMillis();
                if (existing == null || now - existing[1] >= LOCKOUT_MS) {
                    return new long[]{1, now};
                }
                existing[0]++;
                existing[1] = now;
                return existing;
            });
            throw ApiException.unauthorized("Invalid email or password");
        }
        loginFailures.remove(email);
        User user = userRepository.findByEmailIgnoreCase(email)
                .orElseThrow(() -> ApiException.unauthorized("Invalid email or password"));
        return new AuthResponse(jwtService.generateToken(user), UserResponse.from(user));
    }

    @Transactional(readOnly = true)
    public UserResponse me(Authentication authentication) {
        return UserResponse.from(currentUser(authentication));
    }

    @Transactional(readOnly = true)
    public User currentUser(Authentication authentication) {
        if (authentication == null || authentication.getName() == null) {
            throw ApiException.unauthorized("Authentication required");
        }
        return userRepository.findByEmailIgnoreCase(authentication.getName())
                .orElseThrow(() -> ApiException.unauthorized("Authentication required"));
    }
}
