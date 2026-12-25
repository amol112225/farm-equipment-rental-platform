/**
 * Phase 5 Persistent Navigation & Intelligent Prefetching Tests
 * Run with: node --test scripts/test-prefetch.js
 */

import test, { beforeEach, afterEach } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { registerHooks } from 'node:module';
import { fileURLToPath } from 'node:url';

registerHooks({
  resolve(specifier, context, nextResolve) {
    if (specifier.startsWith('./') && !path.extname(specifier)) {
      return nextResolve(`${specifier}.js`, context);
    }
    return nextResolve(specifier, context);
  },
});

const {
  clearUserScopedCache,
  getCacheStats,
  resetAllCaches,
  setCacheUserScope,
} = await import('../src/services/apiCache.js');

const { fetchPublicEquipment, fetchMyEquipment } = await import('../src/services/equipmentService.js');
const { fetchMyBookings, fetchOwnerBookings } = await import('../src/services/bookingService.js');
const {
  fetchMyReviewedBookingIds,
  fetchOwnerRatingSummary,
  fetchOwnerReviews,
} = await import('../src/services/reviewService.js');

const {
  cancelAllScheduledPrefetches,
  cancelScheduledPrefetch,
  prefetchHomeEquipment,
  prefetchOwnerDashboard,
  prefetchRenterDashboard,
  schedulePrefetch,
} = await import('../src/services/prefetchService.js');

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const originalNavigatorDescriptor = Object.getOwnPropertyDescriptor(globalThis, 'navigator');

function setMockNavigator(value) {
  Object.defineProperty(globalThis, 'navigator', {
    configurable: true,
    writable: true,
    value,
  });
}

function mockFetch(handler) {
  const calls = [];
  globalThis.fetch = async (url, init = {}) => {
    calls.push({ url: String(url), method: init.method || 'GET' });
    const result = await handler(String(url), init, calls.length);
    const status = result.status ?? 200;
    return {
      ok: status >= 200 && status < 300,
      status,
      json: async () => result.body,
    };
  };
  return calls;
}

beforeEach(() => {
  cancelAllScheduledPrefetches();
  resetAllCaches();
  setCacheUserScope('farmer:7');
  setMockNavigator({ connection: { saveData: false, effectiveType: '4g' } });
});

afterEach(() => {
  cancelAllScheduledPrefetches();
  if (originalNavigatorDescriptor) {
    Object.defineProperty(globalThis, 'navigator', originalNavigatorDescriptor);
  }
});

test('1. Authenticated prefetch does not run before auth restoration or when unauthenticated', async () => {
  const calls = mockFetch(() => ({ body: { success: true, data: [] } }));

  await prefetchRenterDashboard({ isAuthenticated: true, isAuthLoading: true, token: 'tok' });
  await prefetchRenterDashboard({ isAuthenticated: false, isAuthLoading: false, token: null });
  await prefetchOwnerDashboard({ isAuthenticated: true, isAuthLoading: true, token: 'tok', farmerId: 7 });
  await prefetchOwnerDashboard({ isAuthenticated: false, isAuthLoading: false, token: null, farmerId: 7 });

  assert.equal(calls.length, 0);
});

test('2. Prefetched renter data is reused directly and never calls availability/eligibility', async () => {
  const calls = mockFetch(() => ({ body: { success: true, data: [] } }));

  await prefetchRenterDashboard({ isAuthenticated: true, isAuthLoading: false, token: 'tok' });
  assert.equal(calls.length, 2);
  assert.ok(calls.some((c) => c.url.endsWith('/bookings/my')));
  assert.ok(calls.some((c) => c.url.endsWith('/reviews/my/reviewed-booking-ids')));
  assert.ok(calls.every((c) => !c.url.includes('check-availability') && !c.url.includes('eligibility')));

  // Repeated hover + destination mount reuse cache -> 0 new calls
  await prefetchRenterDashboard({ isAuthenticated: true, isAuthLoading: false, token: 'tok' });
  await fetchMyBookings('tok');
  await fetchMyReviewedBookingIds('tok');
  assert.equal(calls.length, 2);
});

test('3. Prefetched owner data is reused directly and skips repeated hover requests', async () => {
  const calls = mockFetch(() => ({ body: { success: true, data: [] } }));

  await prefetchOwnerDashboard({ isAuthenticated: true, isAuthLoading: false, token: 'tok', farmerId: 7 });
  assert.equal(calls.length, 4);
  assert.ok(calls.some((c) => c.url.endsWith('/equipment/my')));
  assert.ok(calls.some((c) => c.url.endsWith('/bookings/owner')));
  assert.ok(calls.some((c) => c.url.endsWith('/reviews/owner/7/summary')));
  assert.ok(calls.some((c) => c.url.endsWith('/reviews/owner/7')));

  await prefetchOwnerDashboard({ isAuthenticated: true, isAuthLoading: false, token: 'tok', farmerId: 7 });
  await fetchMyEquipment('tok');
  await fetchOwnerBookings('tok', 'ALL');
  await fetchOwnerRatingSummary(7);
  await fetchOwnerReviews(7);
  assert.equal(calls.length, 4);
});

test('4. Home prefetch reuses exact public equipment cache key', async () => {
  const calls = mockFetch(() => ({ body: { success: true, data: [{ id: 1 }] } }));

  await prefetchHomeEquipment();
  const data = await fetchPublicEquipment({});
  assert.equal(data.data[0].id, 1);
  assert.equal(calls.length, 1);
});

test('5. Concurrent prefetch and normal fetch are deduplicated', async () => {
  let resolveFetch;
  const calls = mockFetch(() => new Promise((resolve) => { resolveFetch = resolve; }));

  const p1 = prefetchHomeEquipment();
  const p2 = fetchPublicEquipment({});
  assert.equal(calls.length, 1);

  resolveFetch({ body: { success: true, data: [{ id: 9 }] } });
  await Promise.all([p1, p2]);
  assert.equal(calls.length, 1);
});

test('6. Failed prefetch resolves silently and never caches rejected state', async () => {
  let attempt = 0;
  mockFetch(() => {
    attempt += 1;
    if (attempt <= 2) return { status: 500, body: { success: false, message: 'down' } };
    return { status: 200, body: { success: true, data: [{ id: 5 }] } };
  });

  // Must NOT throw
  await prefetchRenterDashboard({ isAuthenticated: true, isAuthLoading: false, token: 'tok' });
  assert.equal(getCacheStats().inFlightCount, 0);

  // Subsequent normal fetch retries cleanly
  const res = await fetchMyBookings('tok');
  assert.equal(res.data[0].id, 5);
});

test('7. Hover delay cancels accidental quick pointer sweeps', async () => {
  let triggered = 0;
  schedulePrefetch('sweep-test', async () => { triggered += 1; }, 40);
  cancelScheduledPrefetch('sweep-test');
  await new Promise((r) => setTimeout(r, 60));
  assert.equal(triggered, 0);

  schedulePrefetch('intent-test', async () => { triggered += 1; }, 20);
  await new Promise((r) => setTimeout(r, 40));
  assert.equal(triggered, 1);
});

test('8. Save-Data and slow 2g connections skip prefetching', async () => {
  const calls = mockFetch(() => ({ body: { success: true, data: [] } }));

  setMockNavigator({ connection: { saveData: true, effectiveType: '4g' } });
  await prefetchHomeEquipment();
  await prefetchRenterDashboard({ isAuthenticated: true, isAuthLoading: false, token: 'tok' });
  assert.equal(calls.length, 0);

  setMockNavigator({ connection: { saveData: false, effectiveType: '2g' } });
  await prefetchHomeEquipment();
  assert.equal(calls.length, 0);
});

test('9. Logout and account switching clear and isolate prefetched data', async () => {
  const calls = mockFetch(() => ({
    body: { success: true, data: [{ scope: getCacheStats().currentUserScope }] },
  }));

  await prefetchRenterDashboard({ isAuthenticated: true, isAuthLoading: false, token: 'tok1' });
  assert.equal(calls.length, 2);

  // Switch user
  setCacheUserScope('farmer:8');
  const next = await fetchMyBookings('tok2');
  assert.equal(next.data[0].scope, 'farmer:8');
  assert.equal(calls.length, 3);

  // Logout
  clearUserScopedCache();
  setCacheUserScope(null);
  assert.equal(getCacheStats().entriesCount, 0);
});

test('10. App.jsx uses lazy persistent mounting with hidden+inert and user-keyed dashboards', () => {
  const appSrc = fs.readFileSync(path.resolve(__dirname, '../src/App.jsx'), 'utf8');
  assert.ok(appSrc.includes('visitedPages'), 'Must lazily track visited pages');
  assert.ok(appSrc.includes('hidden={!isOwnerActive}'), 'Inactive owner dashboard must be hidden');
  assert.ok(appSrc.includes('inert={!isOwnerActive'), 'Inactive owner dashboard must be inert');
  assert.ok(appSrc.includes('aria-hidden={!isOwnerActive}'), 'Inactive owner dashboard must be aria-hidden');
  assert.ok(appSrc.includes('key={activeUserKey}'), 'Dashboards must be keyed by authenticated user');
  assert.ok(appSrc.includes('hashchange'), 'Hash-based navigation must be preserved');
});
