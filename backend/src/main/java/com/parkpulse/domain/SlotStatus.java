package com.parkpulse.domain;

/**
 * Stored slot state is only AVAILABLE / OCCUPIED / MAINTENANCE.
 * HELD and BOOKED are computed at read time (active Redis/in-memory hold,
 * or a confirmed booking overlapping "now") and never persisted.
 */
public enum SlotStatus {
    AVAILABLE,
    HELD,
    BOOKED,
    OCCUPIED,
    MAINTENANCE
}
