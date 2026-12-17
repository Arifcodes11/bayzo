package com.parkpulse.dto;

import com.parkpulse.domain.Role;
import com.parkpulse.domain.User;
import jakarta.validation.constraints.Email;
import jakarta.validation.constraints.NotBlank;
import jakarta.validation.constraints.Size;

public final class AuthDtos {

    private AuthDtos() {
    }

    public record SignupRequest(
            @NotBlank(message = "name is required") String name,
            @NotBlank(message = "email is required")
            @Email(message = "email must be valid") String email,
            @NotBlank(message = "password is required")
            @Size(min = 6, message = "password must be at least 6 characters") String password,
            String phone,
            /** Optional: "DRIVER" (default) or "OWNER". ADMIN can never self-register. */
            String role) {
    }

    public record LoginRequest(
            @NotBlank(message = "email is required")
            @Email(message = "email must be valid") String email,
            @NotBlank(message = "password is required") String password) {
    }

    public record UserResponse(Long id, String name, String email, Role role, String phone) {
        public static UserResponse from(User user) {
            return new UserResponse(user.getId(), user.getName(), user.getEmail(),
                    user.getRole(), user.getPhone());
        }
    }

    public record AuthResponse(String token, UserResponse user) {
    }
}
