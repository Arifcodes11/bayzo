package com.parkpulse.repository;

import com.parkpulse.domain.ParkingSlot;
import org.springframework.data.jpa.repository.JpaRepository;

import java.util.List;

public interface ParkingSlotRepository extends JpaRepository<ParkingSlot, Long> {
    List<ParkingSlot> findByLotIdOrderByFloorAscCodeAsc(Long lotId);
    long countByLotId(Long lotId);
}
