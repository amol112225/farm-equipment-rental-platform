package com.agrorent.backend.dto;

import java.time.LocalDateTime;

/**
 * Lean projection for review listing queries.
 * Avoids hydrating full Farmer, Equipment, and Booking entities.
 */
public record ReviewSummaryRow(
        Long id,
        Long bookingId,
        Long equipmentId,
        String equipmentName,
        Long reviewerId,
        String reviewerName,
        String reviewerDistrict,
        String reviewerState,
        Long ownerId,
        String ownerName,
        Integer rating,
        String feedback,
        LocalDateTime createdAt
) {
}
