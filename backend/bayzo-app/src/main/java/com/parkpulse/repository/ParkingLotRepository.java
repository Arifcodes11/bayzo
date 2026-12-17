package com.parkpulse.repository;

import com.parkpulse.domain.ParkingLot;
import org.springframework.data.jpa.repository.JpaRepository;
import org.springframework.data.jpa.repository.Query;
import org.springframework.data.repository.query.Param;

import java.util.List;

public interface ParkingLotRepository extends JpaRepository<ParkingLot, Long> {

    // Empty string means "no filter". (Nullable params break on PostgreSQL:
    // the driver types a null bind as bytea and LOWER(bytea) does not exist.)
    @Query("""
            SELECT l FROM ParkingLot l
            WHERE (:search = '' OR LOWER(l.name) LIKE LOWER(CONCAT('%', :search, '%'))
                   OR LOWER(l.area) LIKE LOWER(CONCAT('%', :search, '%'))
                   OR LOWER(l.address) LIKE LOWER(CONCAT('%', :search, '%')))
              AND (:area = '' OR LOWER(l.area) = LOWER(:area))
            ORDER BY l.rating DESC, l.id ASC
            """)
    List<ParkingLot> search(@Param("search") String search, @Param("area") String area);

    List<ParkingLot> findByOwnerIdOrderByIdAsc(Long ownerId);
}
