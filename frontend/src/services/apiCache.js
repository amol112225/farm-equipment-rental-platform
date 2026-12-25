/**
 * Lightweight in-memory API cache with TTL expiration, in-flight Promise
 * deduplication, user-scoped isolation, targeted invalidation, and
 * version-guarded race protection (prevents stale responses from overwriting
 * newer invalidations or another user's session).
 */

export const CACHE_TTL = {
  PUBLIC_EQUIPMENT_LIST: 30 * 1000, // 30s — short for browsing & availability freshness
  EQUIPMENT_DETAIL: 60 * 1000,      // 60s
  MY_EQUIPMENT: 60 * 1000,          // 60s
  BOOKINGS: 20 * 1000,              // 20s — short so status changes stay fresh
  REVIEWS_LIST: 60 * 1000,          // 60s
  RATING_SUMMARY: 120 * 1000,       // 2 min — replaces unbounded Promise Map
  REVIEWED_IDS: 60 * 1000,          // 60s
  PROFILE: 120 * 1000,              // 2 min
};

const MAX_CACHE_ENTRIES = 200;   // Prevent unbounded memory growth from dynamic search keys

const entries = new Map();       // fullKey -> { data, expiresAt, version }
const inFlight = new Map();      // fullKey -> { promise, version }
const keyVersions = new Map();   // fullKey -> monotonic integer

function pruneEntriesIfNeeded() {
  if (entries.size < MAX_CACHE_ENTRIES) return;
  const now = Date.now();
  // First pass: remove expired entries
  for (const [key, entry] of entries) {
    if (entry.expiresAt <= now) {
      entries.delete(key);
      if (!inFlight.has(key)) {
        keyVersions.delete(key);
      }
    }
  }
  // Second pass: evict oldest entries (Map preserves insertion/LRU order)
  while (entries.size >= MAX_CACHE_ENTRIES) {
    const oldestKey = entries.keys().next().value;
    entries.delete(oldestKey);
    if (!inFlight.has(oldestKey)) {
      keyVersions.delete(oldestKey);
    }
  }
}

function storeEntry(fullKey, value) {
  if (entries.has(fullKey)) {
    entries.delete(fullKey);
  } else {
    pruneEntriesIfNeeded();
  }
  entries.set(fullKey, value);
}

let currentUserScope = null;     // e.g. "farmer:7" or null for guest
let scopeGeneration = 0;         // incremented whenever user scope changes

function buildFullKey(key, scope) {
  if (scope === 'user') {
    const activeScope = currentUserScope || 'anon';
    return `u:${activeScope}:${key}`;
  }
  if (scope === 'auth') {
    return `a:${key}`;
  }
  return `pub:${key}`;
}

function bumpKeyVersion(fullKey) {
  const next = (keyVersions.get(fullKey) || 0) + 1;
  keyVersions.set(fullKey, next);
  return next;
}

/**
 * Non-cryptographic FNV-1a hex fingerprint so raw JWTs are never stored in cache keys.
 * @param {string} value
 * @returns {string}
 */
export function fingerprintToken(value) {
  if (!value || typeof value !== 'string') return 'none';
  let hash = 0x811c9dc5;
  for (let i = 0; i < value.length; i++) {
    hash ^= value.charCodeAt(i);
    hash = Math.imul(hash, 0x01000193);
  }
  return (hash >>> 0).toString(16).padStart(8, '0');
}

/**
 * Set the active authenticated user scope (e.g. "farmer:123" or null on logout).
 * Changing scope automatically clears all user-scoped and auth-scoped entries
 * so one farmer's data can never leak into another farmer's session.
 * @param {string|null} nextScope
 */
export function setCacheUserScope(nextScope) {
  const normalized = nextScope || null;
  if (normalized === currentUserScope) return;
  clearUserScopedCache();
  currentUserScope = normalized;
}

/**
 * Clear all user-scoped and auth-scoped cache entries and in-flight entries.
 */
export function clearUserScopedCache() {
  scopeGeneration += 1;
  for (const key of Array.from(entries.keys())) {
    if (key.startsWith('u:') || key.startsWith('a:')) {
      entries.delete(key);
      bumpKeyVersion(key);
    }
  }
  for (const key of Array.from(inFlight.keys())) {
    if (key.startsWith('u:') || key.startsWith('a:')) {
      inFlight.delete(key);
      bumpKeyVersion(key);
    }
  }
}

/**
 * Clear all cached entries (intended for tests or full reset).
 */
export function resetAllCaches() {
  scopeGeneration += 1;
  currentUserScope = null;
  entries.clear();
  inFlight.clear();
  keyVersions.clear();
}

/**
 * Read from cache if valid, deduplicate concurrent in-flight requests,
 * or invoke `fetcher()` and cache the resolved value for `ttlMs`.
 * Rejected Promises are never cached and always clean up in-flight state.
 *
 * @template T
 * @param {string} key Logical cache key (without scope prefix)
 * @param {() => Promise<T>} fetcher Async function performing the network call
 * @param {Object} [options]
 * @param {number} [options.ttlMs=30000] Entry TTL in milliseconds
 * @param {'public'|'user'|'auth'} [options.scope='public'] Isolation scope
 * @param {boolean} [options.forceRefresh=false] Bypass cache entry and fetch fresh
 * @returns {Promise<T>}
 */
export function getCachedOrFetch(key, fetcher, options = {}) {
  const { ttlMs = 30 * 1000, scope = 'public', forceRefresh = false } = options;
  const fullKey = buildFullKey(key, scope);
  const now = Date.now();

  if (!forceRefresh) {
    const cached = entries.get(fullKey);
    if (cached && cached.expiresAt > now) {
      // Refresh LRU insertion order on cache hit
      entries.delete(fullKey);
      entries.set(fullKey, cached);
      return Promise.resolve(cached.data);
    }
    if (cached) {
      entries.delete(fullKey);
    }

    const pending = inFlight.get(fullKey);
    if (pending) {
      return pending.promise;
    }
  } else {
    entries.delete(fullKey);
    bumpKeyVersion(fullKey);
  }

  const requestVersion = keyVersions.get(fullKey) || 0;
  const requestScopeGen = scopeGeneration;

  let promise;
  try {
    promise = Promise.resolve(fetcher());
  } catch (err) {
    return Promise.reject(err);
  }

  const wrappedPromise = promise.then(
    (data) => {
      // Only store if neither this key nor the user scope was invalidated while in flight
      const stillSameScope = scope === 'public' || requestScopeGen === scopeGeneration;
      const stillSameVersion = (keyVersions.get(fullKey) || 0) === requestVersion;
      if (stillSameScope && stillSameVersion && ttlMs > 0) {
        storeEntry(fullKey, {
          data,
          expiresAt: Date.now() + ttlMs,
          version: requestVersion,
        });
      }
      const pending = inFlight.get(fullKey);
      if (pending && pending.promise === wrappedPromise) {
        inFlight.delete(fullKey);
      }
      return data;
    },
    (err) => {
      const pending = inFlight.get(fullKey);
      if (pending && pending.promise === wrappedPromise) {
        inFlight.delete(fullKey);
      }
      throw err;
    }
  );

  inFlight.set(fullKey, { promise: wrappedPromise, version: requestVersion });
  return wrappedPromise;
}

/**
 * Seed or update a specific cache entry directly (e.g. after login).
 */
export function setCacheEntry(key, data, options = {}) {
  const { ttlMs = 30 * 1000, scope = 'public' } = options;
  if (ttlMs <= 0) return;
  const fullKey = buildFullKey(key, scope);
  const version = bumpKeyVersion(fullKey);
  inFlight.delete(fullKey);
  storeEntry(fullKey, {
    data,
    expiresAt: Date.now() + ttlMs,
    version,
  });
}

/**
 * Invalidate a single logical cache key.
 */
export function invalidateCacheKey(key, scope = 'public') {
  const fullKey = buildFullKey(key, scope);
  entries.delete(fullKey);
  inFlight.delete(fullKey);
  bumpKeyVersion(fullKey);
}

/**
 * Invalidate all cache entries under a logical key prefix within a scope.
 */
export function invalidateCachePrefix(prefix, scope = 'public') {
  const fullPrefix = buildFullKey(prefix, scope);
  for (const key of Array.from(entries.keys())) {
    if (key.startsWith(fullPrefix)) {
      entries.delete(key);
      bumpKeyVersion(key);
    }
  }
  for (const key of Array.from(inFlight.keys())) {
    if (key.startsWith(fullPrefix)) {
      inFlight.delete(key);
      bumpKeyVersion(key);
    }
  }
}

/**
 * Diagnostic helper for tests.
 */
export function getCacheStats() {
  return {
    entriesCount: entries.size,
    inFlightCount: inFlight.size,
    keyVersionsCount: keyVersions.size,
    maxEntries: MAX_CACHE_ENTRIES,
    currentUserScope,
  };
}
