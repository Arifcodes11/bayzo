package com.parkpulse.repository;

import com.parkpulse.domain.ParkingLot;
import org.springframework.data.jpa.repository.JpaRepository;
import org.springframework.data.jpa.repository.Query;
import org.springframework.data.repository.query.Param;

import java.util.List;

public interface ParkingLotRepository extends JpaRepository<ParkingLot, Long> {

    @Query("""
            SELECT l FROM ParkingLot l
            WHERE (:search IS NULL OR LOWER(l.name) LIKE LOWER(CONCAT('%', :search, '%'))
                   OR LOWER(l.area) LIKE LOWER(CONCAT('%', :search, '%'))
                   OR LOWER(l.address) LIKE LOWER(CONCAT('%', :search, '%')))
              AND (:area IS NULL OR LOWER(l.area) = LOWER(:area))
            ORDER BY l.rating DESC, l.id ASC
            """)
    List<ParkingLot> search(@Param("search") String search, @Param("area") String area);
}
