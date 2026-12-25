/**
 * Booking API Service
 * Handles REST requests to Spring Boot backend for equipment rental bookings,
 * renter booking retrieval, cancellation, and advisory availability checks.
 */

import { API_BASE_URL, handleResponse } from './api';
import {
  CACHE_TTL,
  getCachedOrFetch,
  invalidateCacheKey,
  invalidateCachePrefix,
} from './apiCache';

function invalidateBookingAndAvailabilityCaches(equipmentId = null) {
  invalidateCachePrefix('bookings:', 'user');
  invalidateCachePrefix('equipment:list', 'public');
  if (equipmentId !== null && equipmentId !== undefined) {
    invalidateCacheKey(`equipment:detail:${equipmentId}`, 'public');
  }
}

/**
 * Create a new equipment rental booking request.
 * @param {Object} data { equipmentId, startDateTime, duration, notes, bookingMode }
 * @param {string} token Bearer JWT token
 * @returns {Promise<Object>} ApiResponse<BookingResponse>
 */
export async function createBooking(data, token) {
  const response = await fetch(`${API_BASE_URL}/bookings`, {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      'Authorization': `Bearer ${token}`,
    },
    body: JSON.stringify(data),
  });

  const json = await handleResponse(response);
  invalidateBookingAndAvailabilityCaches(json?.data?.equipmentId ?? data?.equipmentId ?? null);
  return json;
}

/**
 * Fetch all bookings created by the authenticated farmer.
 * User-scoped cache with short TTL so booking statuses remain fresh.
 * @param {string} token Bearer JWT token
 * @param {Object} [options] { forceRefresh }
 * @returns {Promise<Object>} ApiResponse<List<BookingResponse>>
 */
export async function fetchMyBookings(token, options = {}) {
  return getCachedOrFetch(
    'bookings:my',
    async () => {
      const response = await fetch(`${API_BASE_URL}/bookings/my`, {
        method: 'GET',
        headers: {
          'Content-Type': 'application/json',
          'Authorization': `Bearer ${token}`,
        },
      });

      return handleResponse(response);
    },
    {
      ttlMs: CACHE_TTL.BOOKINGS,
      scope: 'user',
      forceRefresh: Boolean(options?.forceRefresh),
    }
  );
}

/**
 * Fetch single booking details by ID owned by the renter.
 * @param {number|string} id
 * @param {string} token Bearer JWT token
 * @param {Object} [options] { forceRefresh }
 * @returns {Promise<Object>} ApiResponse<BookingResponse>
 */
export async function fetchBookingById(id, token, options = {}) {
  return getCachedOrFetch(
    `bookings:renter:${id}`,
    async () => {
      const response = await fetch(`${API_BASE_URL}/bookings/${id}`, {
        method: 'GET',
        headers: {
          'Content-Type': 'application/json',
          'Authorization': `Bearer ${token}`,
        },
      });

      return handleResponse(response);
    },
    {
      ttlMs: CACHE_TTL.BOOKINGS,
      scope: 'user',
      forceRefresh: Boolean(options?.forceRefresh),
    }
  );
}

/**
 * Cancel an active or pending booking owned by the renter.
 * @param {number|string} id
 * @param {string} token Bearer JWT token
 * @returns {Promise<Object>} ApiResponse<BookingResponse>
 */
export async function cancelBooking(id, token) {
  const response = await fetch(`${API_BASE_URL}/bookings/${id}/cancel`, {
    method: 'PUT',
    headers: {
      'Content-Type': 'application/json',
      'Authorization': `Bearer ${token}`,
    },
  });

  const json = await handleResponse(response);
  invalidateBookingAndAvailabilityCaches(json?.data?.equipmentId ?? null);
  return json;
}

/**
 * Advisory check for equipment availability during a given time period.
 * @param {number|string} equipmentId
 * @param {string} startDateTime ISO string
 * @param {number} duration
 * @param {string} token Bearer JWT token
 * @returns {Promise<Object>} ApiResponse<{ equipmentId, available }>
 */
export async function checkAvailability(equipmentId, startDateTime, duration, token) {
  const queryParams = new URLSearchParams({
    equipmentId: equipmentId.toString(),
    startDateTime: startDateTime,
    duration: duration.toString(),
  });

  const response = await fetch(`${API_BASE_URL}/bookings/check-availability?${queryParams.toString()}`, {
    method: 'GET',
    headers: {
      'Content-Type': 'application/json',
      'Authorization': `Bearer ${token}`,
    },
  });

  return handleResponse(response);
}

/**
 * Fetch all equipment bookings owned by the authenticated farmer.
 * @param {string} token Bearer JWT token
 * @param {string} [statusFilter] Optional status filter (e.g. 'PENDING', 'APPROVED', 'REJECTED', 'CANCELLED', 'COMPLETED')
 * @param {Object} [options] { forceRefresh }
 * @returns {Promise<Object>} ApiResponse<List<BookingResponse>>
 */
export async function fetchOwnerBookings(token, statusFilter, options = {}) {
  const normalizedStatus = statusFilter && statusFilter.toUpperCase() !== 'ALL'
    ? statusFilter.toUpperCase()
    : 'ALL';
  let url = `${API_BASE_URL}/bookings/owner`;
  if (normalizedStatus !== 'ALL') {
    url += `?status=${encodeURIComponent(normalizedStatus)}`;
  }

  return getCachedOrFetch(
    `bookings:owner:${normalizedStatus}`,
    async () => {
      const response = await fetch(url, {
        method: 'GET',
        headers: {
          'Content-Type': 'application/json',
          'Authorization': `Bearer ${token}`,
        },
      });

      return handleResponse(response);
    },
    {
      ttlMs: CACHE_TTL.BOOKINGS,
      scope: 'user',
      forceRefresh: Boolean(options?.forceRefresh),
    }
  );
}

/**
 * Fetch single booking details by ID owned by the equipment owner.
 * @param {number|string} id
 * @param {string} token Bearer JWT token
 * @param {Object} [options] { forceRefresh }
 * @returns {Promise<Object>} ApiResponse<BookingResponse>
 */
export async function fetchOwnerBookingById(id, token, options = {}) {
  return getCachedOrFetch(
    `bookings:owner-detail:${id}`,
    async () => {
      const response = await fetch(`${API_BASE_URL}/bookings/owner/${id}`, {
        method: 'GET',
        headers: {
          'Content-Type': 'application/json',
          'Authorization': `Bearer ${token}`,
        },
      });

      return handleResponse(response);
    },
    {
      ttlMs: CACHE_TTL.BOOKINGS,
      scope: 'user',
      forceRefresh: Boolean(options?.forceRefresh),
    }
  );
}

/**
 * Approve a pending rental booking for equipment owned by the authenticated farmer.
 * @param {number|string} id
 * @param {string} token Bearer JWT token
 * @returns {Promise<Object>} ApiResponse<BookingResponse>
 */
export async function approveOwnerBooking(id, token) {
  const response = await fetch(`${API_BASE_URL}/bookings/${id}/approve`, {
    method: 'PUT',
    headers: {
      'Content-Type': 'application/json',
      'Authorization': `Bearer ${token}`,
    },
  });

  const json = await handleResponse(response);
  invalidateBookingAndAvailabilityCaches(json?.data?.equipmentId ?? null);
  return json;
}

/**
 * Reject a pending rental booking for equipment owned by the authenticated farmer.
 * @param {number|string} id
 * @param {string} token Bearer JWT token
 * @returns {Promise<Object>} ApiResponse<BookingResponse>
 */
export async function rejectOwnerBooking(id, token) {
  const response = await fetch(`${API_BASE_URL}/bookings/${id}/reject`, {
    method: 'PUT',
    headers: {
      'Content-Type': 'application/json',
      'Authorization': `Bearer ${token}`,
    },
  });

  const json = await handleResponse(response);
  invalidateBookingAndAvailabilityCaches(json?.data?.equipmentId ?? null);
  return json;
}

/**
 * Mark an approved rental booking as completed for equipment owned by the authenticated farmer.
 * @param {number|string} id
 * @param {string} token Bearer JWT token
 * @returns {Promise<Object>} ApiResponse<BookingResponse>
 */
export async function completeOwnerBooking(id, token) {
  const response = await fetch(`${API_BASE_URL}/bookings/${id}/complete`, {
    method: 'PUT',
    headers: {
      'Content-Type': 'application/json',
      'Authorization': `Bearer ${token}`,
    },
  });

  const json = await handleResponse(response);
  invalidateBookingAndAvailabilityCaches(json?.data?.equipmentId ?? null);
  return json;
}

