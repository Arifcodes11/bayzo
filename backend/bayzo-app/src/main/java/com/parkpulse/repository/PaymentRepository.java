package com.parkpulse.repository;

import com.parkpulse.domain.Payment;
import org.springframework.data.jpa.repository.JpaRepository;

import java.util.List;
import java.util.Optional;

public interface PaymentRepository extends JpaRepository<Payment, Long> {
    Optional<Payment> findFirstByBookingIdOrderByCreatedAtDesc(Long bookingId);
    List<Payment> findAllByOrderByCreatedAtDesc();
    boolean existsByUtrAndBookingIdNot(String utr, Long bookingId);
}
