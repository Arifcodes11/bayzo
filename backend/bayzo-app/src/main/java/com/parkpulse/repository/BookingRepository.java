package com.parkpulse.repository;

import com.parkpulse.domain.Booking;
import com.parkpulse.domain.BookingStatus;
import jakarta.persistence.LockModeType;
import org.springframework.data.jpa.repository.JpaRepository;
import org.springframework.data.jpa.repository.Lock;
import org.springframework.data.jpa.repository.Query;
import org.springframework.data.repository.query.Param;

import java.math.BigDecimal;
import java.time.Instant;
import java.util.Collection;
import java.util.List;
import java.util.Optional;

public interface BookingRepository extends JpaRepository<Booking, Long> {

    boolean existsByBookingCode(String bookingCode);

    /** Row lock serialising payment/gate transitions for one booking. */
    @Lock(LockModeType.PESSIMISTIC_WRITE)
    @Query("SELECT b FROM Booking b WHERE b.id = :id")
    Optional<Booking> findByIdForUpdate(@Param("id") Long id);

    @Lock(LockModeType.PESSIMISTIC_WRITE)
    @Query("SELECT b FROM Booking b WHERE LOWER(b.bookingCode) = LOWER(:code)")
    Optional<Booking> findByBookingCodeIgnoreCaseForUpdate(@Param("code") String code);

    Optional<Booking> findByBookingCodeIgnoreCase(String bookingCode);

    List<Booking> findByUserIdOrderByCreatedAtDesc(Long userId);

    List<Booking> findAllByOrderByCreatedAtDesc();

    long countByStatus(BookingStatus status);

    /** Unpaid bookings whose payment window has elapsed (to be expired). */
    List<Booking> findByStatusAndPaymentExpiresAtBefore(BookingStatus status, Instant cutoff);

    /** Confirmed bookings starting in (from, to] that have not been reminded yet. */
    List<Booking> findByStatusAndReminderSentFalseAndStartTimeAfterAndStartTimeLessThanEqual(
            BookingStatus status, Instant from, Instant to);

    /** All bookings for lots owned by the given owner. */
    @Query("""
            SELECT b FROM Booking b
            WHERE b.slot.lot.ownerId = :ownerId
            ORDER BY b.createdAt DESC
            """)
    List<Booking> findByLotOwnerId(@Param("ownerId") Long ownerId);

    /** All bookings for one lot (demand history). */
    @Query("""
            SELECT b FROM Booking b
            WHERE b.slot.lot.id = :lotId
              AND b.status NOT IN (com.parkpulse.domain.BookingStatus.CANCELLED,
                                   com.parkpulse.domain.BookingStatus.EXPIRED)
            """)
    List<Booking> findActiveHistoryByLotId(@Param("lotId") Long lotId);

    /**
     * True if a blocking booking for the slot overlaps [start, end).
     * PENDING_PAYMENT bookings only block while their payment window is
     * still open at {@code now}; expired-unpaid ones never block, so the
     * bay is freed even before the expiry sweep runs.
     */
    @Query("""
            SELECT COUNT(b) > 0 FROM Booking b
            WHERE b.slot.id = :slotId
              AND b.status IN :statuses
              AND b.startTime < :end
              AND b.endTime > :start
              AND b.id <> COALESCE(:excludeId, -1)
              AND (b.status <> com.parkpulse.domain.BookingStatus.PENDING_PAYMENT
                   OR b.paymentExpiresAt IS NULL
                   OR b.paymentExpiresAt > :now)
            """)
    boolean existsOverlapping(@Param("slotId") Long slotId,
                              @Param("statuses") Collection<BookingStatus> statuses,
                              @Param("start") Instant start,
                              @Param("end") Instant end,
                              @Param("excludeId") Long excludeId,
                              @Param("now") Instant now);

    @Query("""
            SELECT COALESCE(SUM(b.amount), 0) FROM Booking b
            WHERE b.status IN (com.parkpulse.domain.BookingStatus.CONFIRMED,
                               com.parkpulse.domain.BookingStatus.ACTIVE,
                               com.parkpulse.domain.BookingStatus.CHECKED_IN,
                               com.parkpulse.domain.BookingStatus.COMPLETED)
            """)
    BigDecimal totalRevenue();

    @Query("""
            SELECT COALESCE(SUM(b.amount), 0) FROM Booking b
            WHERE b.status IN (com.parkpulse.domain.BookingStatus.CONFIRMED,
                               com.parkpulse.domain.BookingStatus.ACTIVE,
                               com.parkpulse.domain.BookingStatus.CHECKED_IN,
                               com.parkpulse.domain.BookingStatus.COMPLETED)
              AND b.createdAt >= :from AND b.createdAt < :to
            """)
    BigDecimal revenueBetween(@Param("from") Instant from, @Param("to") Instant to);
}
