/**
 * Authentication API Service
 * Handles REST requests to Spring Boot backend for Farmer Registration, Login, and Profile verification.
 */

import { API_BASE_URL, handleResponse } from './api';
import {
  CACHE_TTL,
  fingerprintToken,
  getCachedOrFetch,
  setCacheEntry,
} from './apiCache';

/**
 * Register a new Farmer account.
 * @param {Object} farmerData { fullName, email, password, phone, village, district, state }
 * @returns {Promise<Object>} ApiResponse<FarmerResponse>
 */
export async function registerFarmer(farmerData) {
  const response = await fetch(`${API_BASE_URL}/farmers/register`, {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
    },
    body: JSON.stringify(farmerData),
  });

  return handleResponse(response);
}

/**
 * Authenticate Farmer credentials and obtain JWT Bearer Token.
 * @param {Object} credentials { email, password }
 * @returns {Promise<Object>} ApiResponse<LoginResponse>
 */
export async function loginFarmer(credentials) {
  const response = await fetch(`${API_BASE_URL}/farmers/login`, {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
    },
    body: JSON.stringify(credentials),
  });

  return handleResponse(response);
}

/**
 * Fetch authenticated Farmer profile using JWT Bearer Token.
 * Cached briefly under a non-reversible token fingerprint (raw JWT is never stored).
 * Failed/401 responses are never cached.
 * @param {string} token Bearer JWT Token
 * @param {Object} [options]
 * @param {boolean} [options.forceRefresh=false]
 * @returns {Promise<Object>} ApiResponse<FarmerResponse>
 */
export async function getCurrentFarmer(token, options = {}) {
  const key = `auth:me:${fingerprintToken(token)}`;
  return getCachedOrFetch(
    key,
    async () => {
      const response = await fetch(`${API_BASE_URL}/farmers/me`, {
        method: 'GET',
        headers: {
          'Content-Type': 'application/json',
          'Authorization': `Bearer ${token}`,
        },
      });

      return handleResponse(response);
    },
    {
      ttlMs: CACHE_TTL.PROFILE,
      scope: 'auth',
      forceRefresh: Boolean(options?.forceRefresh),
    }
  );
}

/**
 * Seed the profile cache immediately after login to avoid an immediate redundant /farmers/me fetch.
 * @param {string} token
 * @param {Object} farmerProfile
 */
export function seedCurrentFarmerCache(token, farmerProfile) {
  if (!token || !farmerProfile) return;
  const key = `auth:me:${fingerprintToken(token)}`;
  setCacheEntry(key, { success: true, data: farmerProfile }, { ttlMs: CACHE_TTL.PROFILE, scope: 'auth' });
}
