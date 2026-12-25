/**
 * Phase 4 Frontend Caching & API Request Optimization Tests
 * Run with: node --test scripts/test-api-cache.js
 */

import test, { beforeEach } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { registerHooks } from 'node:module';
import { fileURLToPath } from 'node:url';

// Vite allows extensionless relative imports; resolve them cleanly inside Node ESM tests.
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
  fingerprintToken,
  getCacheStats,
  getCachedOrFetch,
  invalidateCacheKey,
  invalidateCachePrefix,
  resetAllCaches,
  setCacheUserScope,
} = await import('../src/services/apiCache.js');

const {
  fetchPublicEquipment,
  fetchEquipmentById,
  fetchMyEquipment,
  createEquipment,
  updateEquipment,
  deleteEquipment,
} = await import('../src/services/equipmentService.js');

const {
  fetchMyBookings,
  fetchOwnerBookings,
  checkAvailability,
  createBooking,
  approveOwnerBooking,
  rejectOwnerBooking,
  cancelBooking,
  completeOwnerBooking,
} = await import('../src/services/bookingService.js');

const {
  fetchEquipmentReviews,
  fetchEquipmentRatingSummary,
  fetchOwnerReviews,
  fetchOwnerRatingSummary,
  fetchMyReviewedBookingIds,
  checkReviewEligibility,
  submitReview,
} = await import('../src/services/reviewService.js');

const { getCurrentFarmer, seedCurrentFarmerCache } = await import('../src/services/authService.js');

const __dirname = path.dirname(fileURLToPath(import.meta.url));

function mockFetch(handler) {
  const calls = [];
  globalThis.fetch = async (url, init = {}) => {
    calls.push({ url: String(url), method: init.method || 'GET', body: init.body, headers: init.headers });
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
  resetAllCaches();
  setCacheUserScope('farmer:1');
});

test('1. Cache hit reuses valid entry and keeps different keys separate', async () => {
  const calls = mockFetch((url) => ({ body: { success: true, data: [{ url }] } }));

  const first = await fetchPublicEquipment({ keyword: 'tractor', category: 'Tractors' });
  const second = await fetchPublicEquipment({ keyword: 'tractor', category: 'Tractors' });
  const differentFilter = await fetchPublicEquipment({ keyword: 'harvester' });

  assert.deepEqual(first, second);
  assert.notEqual(first.data[0].url, differentFilter.data[0].url);
  assert.equal(calls.length, 2, 'Identical filter must hit cache; different filter must fetch');
});

test('2. TTL expiration triggers a fresh fetch', async () => {
  let count = 0;
  const fetcher = async () => ({ seq: ++count });

  const first = await getCachedOrFetch('ttl-key', fetcher, { ttlMs: 30, scope: 'public' });
  const hit = await getCachedOrFetch('ttl-key', fetcher, { ttlMs: 30, scope: 'public' });
  assert.equal(first.seq, 1);
  assert.equal(hit.seq, 1);

  await new Promise((resolve) => setTimeout(resolve, 45));
  const afterExpiry = await getCachedOrFetch('ttl-key', fetcher, { ttlMs: 30, scope: 'public' });
  assert.equal(afterExpiry.seq, 2);
});

test('3. In-flight Promise deduplication merges concurrent identical requests', async () => {
  let fetches = 0;
  let resolveFetch;
  const fetcher = () => {
    fetches += 1;
    return new Promise((resolve) => {
      resolveFetch = resolve;
    });
  };

  const p1 = getCachedOrFetch('dedup-key', fetcher, { ttlMs: 5000, scope: 'public' });
  const p2 = getCachedOrFetch('dedup-key', fetcher, { ttlMs: 5000, scope: 'public' });
  assert.equal(fetches, 1, 'Concurrent calls must share one in-flight request');

  resolveFetch({ ok: true });
  const [r1, r2] = await Promise.all([p1, p2]);
  assert.deepEqual(r1, { ok: true });
  assert.deepEqual(r2, { ok: true });
  assert.equal(getCacheStats().inFlightCount, 0);
});

test('4. Failed requests are never cached and clean up in-flight state', async () => {
  let attempts = 0;
  mockFetch(() => {
    attempts += 1;
    if (attempts === 1) {
      return { status: 500, body: { success: false, message: 'Server boom' } };
    }
    return { status: 200, body: { success: true, data: { id: 42 } } };
  });

  await assert.rejects(() => fetchEquipmentById(42), /Server boom/);
  assert.equal(getCacheStats().inFlightCount, 0);

  const retry = await fetchEquipmentById(42);
  assert.equal(retry.data.id, 42);
  assert.equal(attempts, 2);
});

test('5. Race protection: stale in-flight response cannot overwrite cache after invalidation', async () => {
  let resolveFirst;
  let callNum = 0;
  const p1 = getCachedOrFetch(
    'race-key',
    () => {
      callNum += 1;
      if (callNum === 1) {
        return new Promise((resolve) => {
          resolveFirst = resolve;
        });
      }
      return Promise.resolve({ version: 'fresh' });
    },
    { ttlMs: 5000, scope: 'public' }
  );

  // Invalidate while p1 is still in flight
  invalidateCacheKey('race-key', 'public');
  const p2 = await getCachedOrFetch('race-key', () => Promise.resolve({ version: 'fresh' }), {
    ttlMs: 5000,
    scope: 'public',
  });
  assert.deepEqual(p2, { version: 'fresh' });

  // Now p1 resolves with stale data
  resolveFirst({ version: 'stale' });
  await p1;

  // Cache must still hold the fresh value, NOT the stale value
  const readBack = await getCachedOrFetch('race-key', () => Promise.reject(new Error('should hit cache')), {
    ttlMs: 5000,
    scope: 'public',
  });
  assert.deepEqual(readBack, { version: 'fresh' });
});

test('6. Auth identity change and logout isolate and clear user-scoped + auth-scoped caches', async () => {
  const token1 = 'jwt.farmer.one';
  const token2 = 'jwt.farmer.two';

  const calls = mockFetch((url) => {
    if (url.endsWith('/farmers/me')) {
      return { body: { success: true, data: { id: calls.length } } };
    }
    if (url.endsWith('/bookings/my')) {
      return { body: { success: true, data: [{ owner: getCacheStats().currentUserScope }] } };
    }
    return { body: { success: true, data: [] } };
  });

  // Fingerprint never contains raw token
  assert.ok(!fingerprintToken(token1).includes('farmer'));

  seedCurrentFarmerCache(token1, { id: 1, fullName: 'Farmer One' });
  const prof1 = await getCurrentFarmer(token1);
  assert.equal(prof1.data.fullName, 'Farmer One');
  const bookings1 = await fetchMyBookings(token1);
  assert.equal(bookings1.data[0].owner, 'farmer:1');
  assert.equal(calls.length, 1);

  // Switch authenticated farmer
  setCacheUserScope('farmer:2');
  const bookings2 = await fetchMyBookings(token2);
  assert.equal(bookings2.data[0].owner, 'farmer:2');
  assert.equal(calls.length, 2, 'New user must not receive previous user bookings');

  // Logout clears user & auth entries
  clearUserScopedCache();
  setCacheUserScope(null);
  assert.equal(getCacheStats().entriesCount, 0);
  assert.equal(getCacheStats().currentUserScope, null);
});

test('7. Equipment mutations invalidate affected caches only on success', async () => {
  const calls = mockFetch((url, init) => {
    if (init.method === 'PUT' && url.includes('/equipment/999')) {
      return { status: 403, body: { success: false, message: 'Forbidden' } };
    }
    return { body: { success: true, data: { id: 10 } } };
  });

  await fetchPublicEquipment({});
  await fetchEquipmentById(10);
  await fetchMyEquipment('tok');
  assert.equal(calls.length, 3);

  // Failed mutation must NOT invalidate caches
  await assert.rejects(() => updateEquipment(999, { name: 'Bad' }, 'tok'), /Forbidden/);
  await fetchPublicEquipment({});
  await fetchEquipmentById(10);
  await fetchMyEquipment('tok');
  assert.equal(calls.length, 4, 'Only the failed PUT should have fired; caches remain intact');

  // Successful create invalidates list + my
  await createEquipment({ name: 'New Tractor' }, 'tok');
  await fetchPublicEquipment({});
  await fetchMyEquipment('tok');
  assert.equal(calls.length, 7);

  // Successful update invalidates list + detail + my
  await updateEquipment(10, { name: 'Edited Tractor' }, 'tok');
  await fetchEquipmentById(10);
  assert.equal(calls.length, 9);

  // Successful delete invalidates list + detail + my
  await deleteEquipment(10, 'tok');
  await fetchEquipmentById(10);
  assert.equal(calls.length, 11);
});

test('8. Booking mutations invalidate booking + equipment caches; checkAvailability is never cached', async () => {
  const calls = mockFetch((url) => {
    if (url.includes('/check-availability')) {
      return { body: { success: true, data: { available: calls.length % 2 === 1 } } };
    }
    return { body: { success: true, data: { id: 50, equipmentId: 10 } } };
  });

  // checkAvailability must ALWAYS hit server
  await checkAvailability(10, '2026-12-30T10:00:00', 2, 'tok');
  await checkAvailability(10, '2026-12-30T10:00:00', 2, 'tok');
  assert.equal(calls.length, 2);

  await fetchMyBookings('tok');
  await fetchOwnerBookings('tok', 'ALL');
  await fetchPublicEquipment({});
  await fetchEquipmentById(10);
  assert.equal(calls.length, 6);

  await createBooking({ equipmentId: 10 }, 'tok');
  await fetchMyBookings('tok');
  await fetchOwnerBookings('tok', 'ALL');
  await fetchEquipmentById(10);
  assert.equal(calls.length, 10, 'createBooking must invalidate bookings and equipment detail');

  await approveOwnerBooking(50, 'tok');
  await fetchOwnerBookings('tok', 'ALL');
  assert.equal(calls.length, 12);

  await rejectOwnerBooking(50, 'tok');
  await fetchMyBookings('tok');
  assert.equal(calls.length, 14);

  await cancelBooking(50, 'tok');
  await fetchPublicEquipment({});
  assert.equal(calls.length, 16);

  await completeOwnerBooking(50, 'tok');
  await fetchMyBookings('tok');
  assert.equal(calls.length, 18);
});

test('9. Review caching keeps equipment and owner entries separate; submitReview invalidates all related keys', async () => {
  const calls = mockFetch(() => ({ body: { success: true, data: { equipmentId: 10, ownerId: 7 } } }));

  await fetchEquipmentReviews(10);
  await fetchEquipmentReviews(10);
  await fetchEquipmentRatingSummary(10);
  await fetchEquipmentRatingSummary(10);
  await fetchOwnerReviews(7);
  await fetchOwnerRatingSummary(7);
  await fetchMyReviewedBookingIds('tok');
  await fetchPublicEquipment({});
  await fetchMyEquipment('tok');
  assert.equal(calls.length, 7, 'Repeated review calls must hit cache');

  // checkReviewEligibility is NEVER cached
  await checkReviewEligibility(50, 'tok');
  await checkReviewEligibility(50, 'tok');
  assert.equal(calls.length, 9);

  // submitReview invalidates equipment reviews, equipment summary, owner reviews, owner summary, list, my equipment, reviewed ids
  await submitReview({ bookingId: 50, equipmentId: 10, rating: 5 }, 'tok');
  await fetchEquipmentReviews(10);
  await fetchEquipmentRatingSummary(10);
  await fetchOwnerReviews(7);
  await fetchOwnerRatingSummary(7);
  await fetchMyReviewedBookingIds('tok');
  await fetchPublicEquipment({});
  await fetchMyEquipment('tok');
  assert.equal(calls.length, 17, 'All 7 invalidated caches must refetch after submitReview');
});

test('10. Language translation function t is excluded from fetch useCallback deps', () => {
  const files = [
    '../src/pages/Home.jsx',
    '../src/features/booking/components/MyBookingsModal.jsx',
    '../src/features/dashboard/components/OwnerDashboardModal.jsx',
    '../src/features/equipment/components/MyEquipmentModal.jsx',
  ];

  for (const rel of files) {
    const src = fs.readFileSync(path.resolve(__dirname, rel), 'utf8');
    // Match the fetch useCallback dependency array in each component
    const matches = src.match(/}, \[[^\]]*\b(?:token|searchTerm|activeFilter)\b[^\]]*\]\);/g) || [];
    assert.ok(matches.length > 0, `Expected fetch useCallback deps in ${rel}`);
    for (const depLine of matches) {
      assert.ok(!/\bt\b/.test(depLine), `${rel} must not depend on t in fetch callback: ${depLine}`);
    }
  }
});

test('11. invalidateCachePrefix clears matching keys without touching unrelated prefixes', async () => {
  let a = 0;
  let b = 0;
  await getCachedOrFetch('bookings:my', async () => ++a, { ttlMs: 5000, scope: 'user' });
  await getCachedOrFetch('equipment:my', async () => ++b, { ttlMs: 5000, scope: 'user' });

  invalidateCachePrefix('bookings:', 'user');
  const nextA = await getCachedOrFetch('bookings:my', async () => ++a, { ttlMs: 5000, scope: 'user' });
  const nextB = await getCachedOrFetch('equipment:my', async () => ++b, { ttlMs: 5000, scope: 'user' });

  assert.equal(nextA, 2);
  assert.equal(nextB, 1);
});

test('12. Cache stays bounded at maxEntries and evicts oldest entries (LRU)', async () => {
  const max = getCacheStats().maxEntries;
  for (let i = 0; i < max + 25; i++) {
    await getCachedOrFetch(`search:${i}`, async () => i, { ttlMs: 60_000, scope: 'public' });
  }
  const stats = getCacheStats();
  assert.equal(stats.entriesCount, max, 'Cache size must not exceed maxEntries');
  assert.ok(stats.keyVersionsCount <= max, 'keyVersions map must not grow unboundedly');

  // Oldest key (search:0) should have been evicted and re-fetched
  let refetched = false;
  await getCachedOrFetch('search:0', async () => { refetched = true; return 0; }, {
    ttlMs: 60_000,
    scope: 'public',
  });
  assert.equal(refetched, true, 'Oldest entry should have been evicted');

  // Newest key should still be cached
  let newestRefetched = false;
  const newestKey = `search:${max + 24}`;
  await getCachedOrFetch(newestKey, async () => { newestRefetched = true; return -1; }, {
    ttlMs: 60_000,
    scope: 'public',
  });
  assert.equal(newestRefetched, false, 'Newest entry should remain cached');
});
