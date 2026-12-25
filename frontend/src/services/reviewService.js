import { API_BASE_URL, handleResponse } from './api';
import {
  CACHE_TTL,
  getCachedOrFetch,
  invalidateCacheKey,
  invalidateCachePrefix,
} from './apiCache';

/**
 * Service module for Equipment and Owner Ratings & Reviews API communication.
 * Uses the shared TTL-backed apiCache with in-flight deduplication and targeted invalidation.
 */

/**
 * Submit a star rating and optional feedback for a completed booking.
 *
 * @param {Object} payload - { bookingId: number, rating: number, feedback?: string, equipmentId?: number }
 * @param {string} token - Authenticated renter JWT token
 * @returns {Promise<any>}
 */
export async function submitReview(payload, token) {
  const response = await fetch(`${API_BASE_URL}/reviews`, {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      Authorization: `Bearer ${token}`,
    },
    body: JSON.stringify(payload),
  });

  const json = await handleResponse(response);

  const equipmentId = json?.data?.equipmentId ?? payload?.equipmentId ?? null;
  const ownerId = json?.data?.ownerId ?? null;

  // Invalidate equipment-specific caches
  if (equipmentId !== null && equipmentId !== undefined) {
    invalidateCacheKey(`reviews:equipment:${equipmentId}`, 'public');
    invalidateCacheKey(`reviews:equipment-summary:${equipmentId}`, 'public');
    invalidateCacheKey(`equipment:detail:${equipmentId}`, 'public');
  } else {
    invalidateCachePrefix('reviews:equipment', 'public');
  }

  // Invalidate owner-wide caches
  if (ownerId !== null && ownerId !== undefined) {
    invalidateCacheKey(`reviews:owner:${ownerId}`, 'public');
    invalidateCacheKey(`reviews:owner-summary:${ownerId}`, 'public');
  } else {
    invalidateCachePrefix('reviews:owner', 'public');
  }

  // Refresh listing cards and current user's reviewed-booking IDs + own equipment ratings
  invalidateCachePrefix('equipment:list', 'public');
  invalidateCacheKey('equipment:my', 'user');
  invalidateCacheKey('reviews:my:reviewed-ids', 'user');

  if (typeof window !== 'undefined') {
    window.dispatchEvent(
      new CustomEvent('agrorent:review-submitted', {
        detail: {
          ownerId,
          equipmentId,
          bookingId: payload?.bookingId,
        },
      })
    );
  }

  return json;
}

/**
 * Fetch all reviews for a specific equipment item.
 *
 * @param {number} equipmentId
 * @param {Object} [options] { forceRefresh }
 * @returns {Promise<any>}
 */
export async function fetchEquipmentReviews(equipmentId, options = {}) {
  return getCachedOrFetch(
    `reviews:equipment:${equipmentId}`,
    async () => {
      const response = await fetch(`${API_BASE_URL}/reviews/equipment/${equipmentId}`, {
        method: 'GET',
        headers: {
          'Content-Type': 'application/json',
        },
      });

      return handleResponse(response);
    },
    {
      ttlMs: CACHE_TTL.REVIEWS_LIST,
      scope: 'public',
      forceRefresh: Boolean(options?.forceRefresh),
    }
  );
}

/**
 * Fetch rating summary (average score and total reviews) for a specific equipment item.
 *
 * @param {number} equipmentId
 * @param {boolean} [useCache=true]
 * @returns {Promise<any>}
 */
export async function fetchEquipmentRatingSummary(equipmentId, useCache = true) {
  return getCachedOrFetch(
    `reviews:equipment-summary:${equipmentId}`,
    async () => {
      const response = await fetch(`${API_BASE_URL}/reviews/equipment/${equipmentId}/summary`, {
        method: 'GET',
        headers: {
          'Content-Type': 'application/json',
        },
      });

      return handleResponse(response);
    },
    {
      ttlMs: CACHE_TTL.RATING_SUMMARY,
      scope: 'public',
      forceRefresh: !useCache,
    }
  );
}

/**
 * Fetch all reviews received by a specific equipment owner across all their equipment.
 *
 * @param {number} ownerId
 * @param {Object} [options] { forceRefresh }
 * @returns {Promise<any>}
 */
export async function fetchOwnerReviews(ownerId, options = {}) {
  return getCachedOrFetch(
    `reviews:owner:${ownerId}`,
    async () => {
      const response = await fetch(`${API_BASE_URL}/reviews/owner/${ownerId}`, {
        method: 'GET',
        headers: {
          'Content-Type': 'application/json',
        },
      });

      return handleResponse(response);
    },
    {
      ttlMs: CACHE_TTL.REVIEWS_LIST,
      scope: 'public',
      forceRefresh: Boolean(options?.forceRefresh),
    }
  );
}

/**
 * Fetch rating summary (average score and total reviews) for an equipment owner.
 *
 * @param {number} ownerId
 * @param {boolean} [useCache=true]
 * @returns {Promise<any>}
 */
export async function fetchOwnerRatingSummary(ownerId, useCache = true) {
  return getCachedOrFetch(
    `reviews:owner-summary:${ownerId}`,
    async () => {
      const response = await fetch(`${API_BASE_URL}/reviews/owner/${ownerId}/summary`, {
        method: 'GET',
        headers: {
          'Content-Type': 'application/json',
        },
      });

      return handleResponse(response);
    },
    {
      ttlMs: CACHE_TTL.RATING_SUMMARY,
      scope: 'public',
      forceRefresh: !useCache,
    }
  );
}

/**
 * Check review eligibility for a specific booking.
 * Intentionally NOT cached so eligibility always reflects current server state.
 *
 * @param {number} bookingId
 * @param {string} token
 * @returns {Promise<any>}
 */
export async function checkReviewEligibility(bookingId, token) {
  const response = await fetch(`${API_BASE_URL}/reviews/eligibility/${bookingId}`, {
    method: 'GET',
    headers: {
      'Content-Type': 'application/json',
      Authorization: `Bearer ${token}`,
    },
  });

  return handleResponse(response);
}

/**
 * Retrieve list of booking IDs already reviewed by the authenticated renter.
 * User-scoped cache invalidated automatically after submitReview().
 *
 * @param {string} token
 * @param {Object} [options] { forceRefresh }
 * @returns {Promise<any>}
 */
export async function fetchMyReviewedBookingIds(token, options = {}) {
  return getCachedOrFetch(
    'reviews:my:reviewed-ids',
    async () => {
      const response = await fetch(`${API_BASE_URL}/reviews/my/reviewed-booking-ids`, {
        method: 'GET',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${token}`,
        },
      });

      return handleResponse(response);
    },
    {
      ttlMs: CACHE_TTL.REVIEWED_IDS,
      scope: 'user',
      forceRefresh: Boolean(options?.forceRefresh),
    }
  );
}
