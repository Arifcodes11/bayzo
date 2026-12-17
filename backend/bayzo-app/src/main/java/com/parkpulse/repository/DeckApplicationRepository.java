package com.parkpulse.repository;

import com.parkpulse.domain.DeckApplication;
import org.springframework.data.jpa.repository.JpaRepository;

import java.util.List;

public interface DeckApplicationRepository extends JpaRepository<DeckApplication, Long> {
    List<DeckApplication> findAllByOrderByCreatedAtDesc();
    List<DeckApplication> findByOwnerIdOrderByCreatedAtDesc(Long ownerId);
}
