package com.agrorent.backend.dto;

/**
 * Lightweight pre-lock metadata for booking state transitions.
 * Used to determine equipmentId and perform initial authorization
 * without hydrating full Booking/Farmer entities before acquiring
 * pessimistic locks (equipment lock first, booking lock second).
 */
public record BookingLockMetadata(Long equipmentId, String renterEmail, String ownerEmail) {
}
