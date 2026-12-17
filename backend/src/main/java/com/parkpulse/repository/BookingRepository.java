package com.parkpulse.repository;

import com.parkpulse.domain.Booking;
import com.parkpulse.domain.BookingStatus;
import org.springframework.data.jpa.repository.JpaRepository;
import org.springframework.data.jpa.repository.Query;
import org.springframework.data.repository.query.Param;

import java.math.BigDecimal;
import java.time.Instant;
import java.util.Collection;
import java.util.List;

public interface BookingRepository extends JpaRepository<Booking, Long> {

    boolean existsByBookingCode(String bookingCode);

    List<Booking> findByUserIdOrderByCreatedAtDesc(Long userId);

    List<Booking> findAllByOrderByCreatedAtDesc();

    long countByStatus(BookingStatus status);

    /** True if a CONFIRMED/ACTIVE booking for the slot overlaps [start, end). */
    @Query("""
            SELECT COUNT(b) > 0 FROM Booking b
            WHERE b.slot.id = :slotId
              AND b.status IN :statuses
              AND b.startTime < :end
              AND b.endTime > :start
              AND (:excludeId IS NULL OR b.id <> :excludeId)
            """)
    boolean existsOverlapping(@Param("slotId") Long slotId,
                              @Param("statuses") Collection<BookingStatus> statuses,
                              @Param("start") Instant start,
                              @Param("end") Instant end,
                              @Param("excludeId") Long excludeId);

    @Query("""
            SELECT COALESCE(SUM(b.amount), 0) FROM Booking b
            WHERE b.status <> com.parkpulse.domain.BookingStatus.CANCELLED
            """)
    BigDecimal totalRevenue();

    @Query("""
            SELECT COALESCE(SUM(b.amount), 0) FROM Booking b
            WHERE b.status <> com.parkpulse.domain.BookingStatus.CANCELLED
              AND b.createdAt >= :from AND b.createdAt < :to
            """)
    BigDecimal revenueBetween(@Param("from") Instant from, @Param("to") Instant to);
}
