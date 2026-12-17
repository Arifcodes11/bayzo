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
import org.springframework.transaction.annotation.Transactional;

@Service
public class AuthService {

    private final UserRepository userRepository;
    private final PasswordEncoder passwordEncoder;
    private final AuthenticationManager authenticationManager;
    private final JwtService jwtService;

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
        try {
            authenticationManager.authenticate(
                    new UsernamePasswordAuthenticationToken(email, request.password()));
        } catch (BadCredentialsException e) {
            throw ApiException.unauthorized("Invalid email or password");
        }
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
