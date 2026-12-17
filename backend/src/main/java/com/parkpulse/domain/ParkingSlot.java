package com.parkpulse.domain;

import jakarta.persistence.Column;
import jakarta.persistence.Entity;
import jakarta.persistence.EnumType;
import jakarta.persistence.Enumerated;
import jakarta.persistence.FetchType;
import jakarta.persistence.GeneratedValue;
import jakarta.persistence.GenerationType;
import jakarta.persistence.Id;
import jakarta.persistence.JoinColumn;
import jakarta.persistence.ManyToOne;
import jakarta.persistence.Table;

@Entity
@Table(name = "parking_slots")
public class ParkingSlot {

    @Id
    @GeneratedValue(strategy = GenerationType.IDENTITY)
    private Long id;

    @ManyToOne(fetch = FetchType.EAGER)
    @JoinColumn(name = "lot_id", nullable = false)
    private ParkingLot lot;

    @Column(nullable = false)
    private String code;

    @Column(nullable = false)
    private String floor;

    @Enumerated(EnumType.STRING)
    @Column(nullable = false)
    private SlotType type;

    /** Persisted state only: AVAILABLE, OCCUPIED or MAINTENANCE. */
    @Enumerated(EnumType.STRING)
    @Column(nullable = false)
    private SlotStatus status = SlotStatus.AVAILABLE;

    public ParkingSlot() {
    }

    public ParkingSlot(ParkingLot lot, String code, String floor, SlotType type, SlotStatus status) {
        this.lot = lot;
        this.code = code;
        this.floor = floor;
        this.type = type;
        this.status = status;
    }

    public Long getId() { return id; }
    public ParkingLot getLot() { return lot; }
    public void setLot(ParkingLot lot) { this.lot = lot; }
    public String getCode() { return code; }
    public void setCode(String code) { this.code = code; }
    public String getFloor() { return floor; }
    public void setFloor(String floor) { this.floor = floor; }
    public SlotType getType() { return type; }
    public void setType(SlotType type) { this.type = type; }
    public SlotStatus getStatus() { return status; }
    public void setStatus(SlotStatus status) { this.status = status; }
}
