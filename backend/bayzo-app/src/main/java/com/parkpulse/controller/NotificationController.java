package com.parkpulse.controller;

import com.parkpulse.domain.User;
import com.parkpulse.dto.NotificationDtos.NotificationResponse;
import com.parkpulse.service.AuthService;
import com.parkpulse.service.NotificationService;
import org.springframework.security.core.Authentication;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.PathVariable;
import org.springframework.web.bind.annotation.PostMapping;
import org.springframework.web.bind.annotation.RequestMapping;
import org.springframework.web.bind.annotation.RestController;

import java.util.List;
import java.util.Map;

@RestController
@RequestMapping("/api/notifications")
public class NotificationController {

    private final NotificationService notificationService;
    private final AuthService authService;

    public NotificationController(NotificationService notificationService,
                                  AuthService authService) {
        this.notificationService = notificationService;
        this.authService = authService;
    }

    @GetMapping("/my")
    public List<NotificationResponse> my(Authentication authentication) {
        User user = authService.currentUser(authentication);
        return notificationService.myNotifications(user);
    }

    @GetMapping("/unread-count")
    public Map<String, Long> unreadCount(Authentication authentication) {
        User user = authService.currentUser(authentication);
        return Map.of("unread", notificationService.unreadCount(user));
    }

    @PostMapping("/{id}/read")
    public NotificationResponse markRead(@PathVariable Long id,
                                         Authentication authentication) {
        User user = authService.currentUser(authentication);
        return notificationService.markRead(user, id);
    }

    @PostMapping("/read-all")
    public Map<String, Integer> markAllRead(Authentication authentication) {
        User user = authService.currentUser(authentication);
        return Map.of("updated", notificationService.markAllRead(user));
    }
}
