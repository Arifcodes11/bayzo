package com.parkpulse.domain;

/**
 * USER is the legacy driver role (existing accounts); DRIVER is what new
 * self-registrations get. They are equivalent everywhere. OWNER runs parking
 * decks; ADMIN is never self-registered.
 */
public enum Role {
    USER,
    DRIVER,
    OWNER,
    ADMIN;

    public boolean isDriver() {
        return this == USER || this == DRIVER;
    }
}
