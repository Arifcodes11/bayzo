package com.parkpulse.domain;

public enum BookingStatus {
    /** Created, waiting for UPI payment within the payment window. */
    PENDING_PAYMENT,
    CONFIRMED,
    /** Legacy checked-in state used by the admin check-in endpoint. */
    ACTIVE,
    /** Checked in at the gate via QR scan. */
    CHECKED_IN,
    COMPLETED,
    CANCELLED,
    /** Payment window elapsed without payment; the bay was freed. */
    EXPIRED
}
