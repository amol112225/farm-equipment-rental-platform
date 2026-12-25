/**
 * Controlled API Prefetch Service (Phase 5)
 *
 * Reuses existing service functions and Phase 4 apiCache.js directly:
 * - Zero duplicate caches.
 * - Identical cache keys, TTLs, user-scope isolation, and in-flight deduplication.
 * - Never prefetches mutations, booking availability checks, or review eligibility checks.
 * - Never prefetches authenticated data before auth restoration completes.
 * - Respects Save-Data and slow connections (2g / slow-2g).
 * - Silently ignores prefetch errors so navigation is never blocked.
 */

import { fetchPublicEquipment, fetchMyEquipment } from './equipmentService';
import { fetchMyBookings, fetchOwnerBookings } from './bookingService';
import {
  fetchMyReviewedBookingIds,
  fetchOwnerRatingSummary,
  fetchOwnerReviews,
} from './reviewService';

export const PREFETCH_HOVER_DELAY_MS = 120;

const pendingTimers = new Map();

function shouldSkipPrefetchForNetwork() {
  if (typeof navigator === 'undefined') return false;
  const conn = navigator.connection || navigator.mozConnection || navigator.webkitConnection;
  if (!conn) return false;
  if (conn.saveData) return true;
  const effectiveType = typeof conn.effectiveType === 'string' ? conn.effectiveType.toLowerCase() : '';
  return effectiveType === 'slow-2g' || effectiveType === '2g';
}

function runSafely(task) {
  try {
    const promise = task();
    if (promise && typeof promise.catch === 'function') {
      return promise.catch(() => undefined);
    }
    return Promise.resolve(undefined);
  } catch {
    return Promise.resolve(undefined);
  }
}

/**
 * Cancel a scheduled hover prefetch (e.g. when pointer leaves before the delay).
 * @param {string} key
 */
export function cancelScheduledPrefetch(key) {
  const timerId = pendingTimers.get(key);
  if (timerId !== undefined) {
    clearTimeout(timerId);
    pendingTimers.delete(key);
  }
}

/**
 * Cancel all pending hover prefetch timers.
 */
export function cancelAllScheduledPrefetches() {
  for (const timerId of pendingTimers.values()) {
    clearTimeout(timerId);
  }
  pendingTimers.clear();
}

/**
 * Schedule a prefetch after a short hover delay to ignore accidental pointer sweeps.
 * @param {string} key
 * @param {() => Promise<unknown>} fn
 * @param {number} [delayMs=PREFETCH_HOVER_DELAY_MS]
 */
export function schedulePrefetch(key, fn, delayMs = PREFETCH_HOVER_DELAY_MS) {
  if (shouldSkipPrefetchForNetwork()) return;
  cancelScheduledPrefetch(key);
  const timerId = setTimeout(() => {
    pendingTimers.delete(key);
    runSafely(fn);
  }, delayMs);
  pendingTimers.set(key, timerId);
}

/**
 * Prefetch public home equipment listing.
 * Reuses exact key/TTL from fetchPublicEquipment({}).
 */
export function prefetchHomeEquipment() {
  if (shouldSkipPrefetchForNetwork()) return Promise.resolve(undefined);
  return runSafely(() => fetchPublicEquipment({}));
}

/**
 * Prefetch data required by RenterDashboard.
 * Strictly guarded by auth restoration and valid token.
 * @param {{ isAuthenticated: boolean, isAuthLoading: boolean, token: string|null }} auth
 */
export function prefetchRenterDashboard(auth) {
  if (!auth || auth.isAuthLoading || !auth.isAuthenticated || !auth.token) {
    return Promise.resolve(undefined);
  }
  if (shouldSkipPrefetchForNetwork()) return Promise.resolve(undefined);

  const { token } = auth;
  return Promise.all([
    runSafely(() => fetchMyBookings(token)),
    runSafely(() => fetchMyReviewedBookingIds(token)),
  ]);
}

/**
 * Prefetch data required by OwnerDashboard.
 * Strictly guarded by auth restoration, valid token, and current farmer ID.
 * @param {{ isAuthenticated: boolean, isAuthLoading: boolean, token: string|null, farmerId: number|string|null }} auth
 */
export function prefetchOwnerDashboard(auth) {
  if (!auth || auth.isAuthLoading || !auth.isAuthenticated || !auth.token) {
    return Promise.resolve(undefined);
  }
  if (shouldSkipPrefetchForNetwork()) return Promise.resolve(undefined);

  const { token, farmerId } = auth;
  const tasks = [
    runSafely(() => fetchMyEquipment(token)),
    runSafely(() => fetchOwnerBookings(token, 'ALL')),
  ];

  if (farmerId !== null && farmerId !== undefined) {
    tasks.push(runSafely(() => fetchOwnerRatingSummary(farmerId)));
    tasks.push(runSafely(() => fetchOwnerReviews(farmerId)));
  }

  return Promise.all(tasks);
}
