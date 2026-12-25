package com.agrorent.backend.dto;

import java.math.BigDecimal;
import java.time.LocalDateTime;

/**
 * Lean projection for equipment listing and detail queries.
 * Avoids hydrating full Farmer owner entities (password hash, email, phone, address).
 */
public record EquipmentSummaryRow(
        Long id,
        String name,
        String category,
        String description,
        BigDecimal price,
        String priceUnit,
        String bookingType,
        String location,
        String imageUrl,
        Boolean isAvailable,
        Long ownerId,
        String ownerName,
        LocalDateTime createdAt,
        LocalDateTime updatedAt
) {
}
