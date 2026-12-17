package com.parkpulse.service;

import com.bayzo.notify.ResendEmailClient;
import com.parkpulse.domain.Notification;
import com.parkpulse.domain.User;
import com.parkpulse.dto.NotificationDtos.NotificationResponse;
import com.parkpulse.exception.ApiException;
import com.parkpulse.repository.NotificationRepository;
import org.slf4j.Logger;
import org.slf4j.LoggerFactory;
import org.springframework.scheduling.annotation.Async;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;
import org.springframework.transaction.support.TransactionSynchronization;
import org.springframework.transaction.support.TransactionSynchronizationManager;

import java.util.List;
import java.util.concurrent.CompletableFuture;

/**
 * In-app notifications plus best-effort email (Resend when configured,
 * log-only otherwise). Notification creation never fails the caller's
 * request: persistence errors are caught, email is async fire-and-forget.
 */
@Service
public class NotificationService {

    private static final Logger log = LoggerFactory.getLogger(NotificationService.class);

    private final NotificationRepository notificationRepository;
    private final ResendEmailClient emailClient;

    public NotificationService(NotificationRepository notificationRepository,
                               ResendEmailClient emailClient) {
        this.notificationRepository = notificationRepository;
        this.emailClient = emailClient;
    }

    /**
     * Create an in-app notification and queue an email. Safe to call inside
     * another transaction; the email is only sent after commit.
     */
    @Transactional
    public void notify(User user, String type, String title, String message, Long bookingId) {
        try {
            notificationRepository.save(new Notification(user, type, title, message, bookingId));
        } catch (Exception e) {
            log.warn("Could not persist {} notification for {}: {}",
                    type, user.getEmail(), e.getMessage());
        }
        String to = user.getEmail();
        Runnable sendEmail = () -> sendEmailAsync(to, title, message);
        if (TransactionSynchronizationManager.isSynchronizationActive()) {
            TransactionSynchronizationManager.registerSynchronization(
                    new TransactionSynchronization() {
                        @Override
                        public void afterCommit() {
                            sendEmail.run();
                        }
                    });
        } else {
            sendEmail.run();
        }
    }

    @Async
    public CompletableFuture<Void> sendEmailAsync(String to, String subject, String body) {
        try {
            emailClient.send(to, subject, body + "\n\n- Bayzo");
        } catch (Exception e) {
            log.warn("Email notification failed for {}: {}", to, e.getMessage());
        }
        return CompletableFuture.completedFuture(null);
    }

    @Transactional(readOnly = true)
    public List<NotificationResponse> myNotifications(User user) {
        return notificationRepository.findByUserIdOrderByCreatedAtDesc(user.getId()).stream()
                .map(NotificationResponse::from)
                .toList();
    }

    @Transactional(readOnly = true)
    public long unreadCount(User user) {
        return notificationRepository.countByUserIdAndReadFalse(user.getId());
    }

    @Transactional
    public NotificationResponse markRead(User user, Long notificationId) {
        Notification notification = notificationRepository.findById(notificationId)
                .orElseThrow(() -> ApiException.notFound("Notification not found"));
        if (!notification.getUser().getId().equals(user.getId())) {
            throw ApiException.forbidden("You do not have access to this notification");
        }
        notification.setRead(true);
        notificationRepository.save(notification);
        return NotificationResponse.from(notification);
    }

    @Transactional
    public int markAllRead(User user) {
        return notificationRepository.markAllRead(user.getId());
    }
}
