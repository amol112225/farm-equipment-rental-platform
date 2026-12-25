package com.agrorent.backend.dto;

/**
 * Typed aggregate projection for review count and average rating queries.
 */
public record RatingAggregate(Long count, Double averageRating) {

    public long safeCount() {
        return count != null ? count : 0L;
    }

    public double roundedAverage() {
        if (averageRating == null || safeCount() == 0L) {
            return 0.0;
        }
        return Math.round(averageRating * 10.0) / 10.0;
    }
}
