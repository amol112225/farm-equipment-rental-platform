package com.agrorent.backend.dto;

/**
 * Minimal equipment metadata projection for rating summaries.
 */
public record EquipmentBasicInfo(Long id, String name, Long ownerId, String ownerName) {
}
