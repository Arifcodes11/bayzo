package com.parkpulse.dto;

import com.parkpulse.domain.Role;
import com.parkpulse.domain.User;
import jakarta.validation.constraints.Email;
import jakarta.validation.constraints.NotBlank;
import jakarta.validation.constraints.Pattern;
import jakarta.validation.constraints.Size;

public final class AuthDtos {

    private AuthDtos() {
    }

    public record SignupRequest(
            @NotBlank(message = "name is required")
            @Size(max = 80, message = "name is too long") String name,
            @NotBlank(message = "email is required")
            @Email(message = "email must be valid") String email,
            @NotBlank(message = "password is required")
            @Size(min = 8, max = 72, message = "password must be 8-72 characters")
            @Pattern(regexp = "^(?=.*[A-Za-z])(?=.*\\d).+$",
                    message = "password must contain a letter and a number") String password,
            @Size(max = 20, message = "phone is too long")
            @Pattern(regexp = "^[+0-9][0-9 ()-]*$", message = "phone is invalid") String phone,
            /** Optional: "DRIVER" (default) or "OWNER". ADMIN can never self-register. */
            String role) {
    }

    public record LoginRequest(
            @NotBlank(message = "email is required")
            @Email(message = "email must be valid") String email,
            @NotBlank(message = "password is required")
            @Size(max = 72, message = "password is too long") String password) {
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
