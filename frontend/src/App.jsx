import React, { useState, useEffect, useCallback, Suspense, lazy } from 'react';
import Home from './pages/Home';
import { AuthProvider, useAuth } from './context/AuthContext';
import { LanguageProvider } from './context/LanguageContext';
import { cancelAllScheduledPrefetches } from './services/prefetchService';
import './App.css';

// Code-split secondary dashboards so initial Home load skips ~130 KB of dashboard source.
const OwnerDashboard = lazy(() => import('./pages/OwnerDashboard'));
const RenterDashboard = lazy(() => import('./pages/RenterDashboard'));

function resolvePageFromHash(hash) {
  if (hash === '#owner-dashboard') return 'owner-dashboard';
  if (hash === '#my-bookings' || hash === '#renter-dashboard') return 'my-bookings';
  return 'home';
}

function RouteLoadingFallback() {
  return (
    <div className="min-h-screen bg-slate-50 flex items-center justify-center p-6">
      <div className="text-center space-y-3 text-slate-500">
        <div className="animate-spin inline-block w-8 h-8 border-3 border-emerald-600 border-t-transparent rounded-full" />
        <p className="text-sm font-medium">Loading dashboard...</p>
      </div>
    </div>
  );
}

class ChunkErrorBoundary extends React.Component {
  constructor(props) {
    super(props);
    this.state = { hasError: false };
  }

  static getDerivedStateFromError() {
    return { hasError: true };
  }

  render() {
    if (this.state.hasError) {
      return (
        <div className="min-h-screen bg-slate-50 flex items-center justify-center p-6">
          <div className="bg-white border border-slate-200 rounded-2xl p-8 max-w-md w-full text-center space-y-3 shadow-xs">
            <h2 className="text-lg font-bold text-slate-900">Unable to load view</h2>
            <p className="text-sm text-slate-600">
              Please check your connection and try reloading the page.
            </p>
            <button
              type="button"
              onClick={() => window.location.reload()}
              className="px-4 py-2 bg-emerald-600 hover:bg-emerald-700 text-white text-sm font-semibold rounded-lg cursor-pointer"
            >
              Reload
            </button>
          </div>
        </div>
      );
    }
    return this.props.children;
  }
}

/**
 * Lazy-mounted Persistent View Host
 * Preserves existing hash-based navigation while keeping previously visited
 * sections mounted (hidden + inert) so local state and scroll/tab context survive
 * switching. Authenticated dashboard instances are keyed by farmer ID and cleared
 * whenever authentication identity changes or the user logs out.
 */
function AppShell() {
  const { isAuthenticated, currentFarmer } = useAuth();
  const activeUserKey = isAuthenticated && currentFarmer?.id ? `farmer:${currentFarmer.id}` : 'anon';

  const [currentPage, setCurrentPage] = useState(() => resolvePageFromHash(window.location.hash));
  const [visitedPages, setVisitedPages] = useState(() => new Set([resolvePageFromHash(window.location.hash)]));
  const [mountedForUser, setMountedForUser] = useState(activeUserKey);

  // When auth identity changes (logout / login / account switch), drop mounted
  // authenticated dashboards so one farmer's React state can never leak to another.
  useEffect(() => {
    if (mountedForUser !== activeUserKey) {
      cancelAllScheduledPrefetches();
      setMountedForUser(activeUserKey);
      setVisitedPages(new Set([currentPage]));
    }
  }, [activeUserKey, mountedForUser, currentPage]);

  useEffect(() => {
    const handleHashChange = () => {
      const nextPage = resolvePageFromHash(window.location.hash);
      setCurrentPage(nextPage);
      setVisitedPages((prev) => {
        if (prev.has(nextPage)) return prev;
        const next = new Set(prev);
        next.add(nextPage);
        return next;
      });
    };

    window.addEventListener('hashchange', handleHashChange);
    return () => window.removeEventListener('hashchange', handleHashChange);
  }, []);

  const navigateToPage = useCallback((page, hash) => {
    window.location.hash = hash;
    setCurrentPage(page);
    setVisitedPages((prev) => {
      if (prev.has(page)) return prev;
      const next = new Set(prev);
      next.add(page);
      return next;
    });
    window.scrollTo({ top: 0, behavior: 'smooth' });
  }, []);

  const navigateToOwnerDashboard = useCallback(
    () => navigateToPage('owner-dashboard', 'owner-dashboard'),
    [navigateToPage]
  );

  const navigateToMyBookings = useCallback(
    () => navigateToPage('my-bookings', 'my-bookings'),
    [navigateToPage]
  );

  const navigateToHome = useCallback(
    () => navigateToPage('home', 'home'),
    [navigateToPage]
  );

  const isHomeActive = currentPage === 'home';
  const isOwnerActive = currentPage === 'owner-dashboard';
  const isRenterActive = currentPage === 'my-bookings';

  // Ensure unvisited dashboards stay unmounted; only mount once visited.
  const shouldMountHome = visitedPages.has('home') || isHomeActive;
  const shouldMountOwner =
    mountedForUser === activeUserKey && (visitedPages.has('owner-dashboard') || isOwnerActive);
  const shouldMountRenter =
    mountedForUser === activeUserKey && (visitedPages.has('my-bookings') || isRenterActive);

  return (
    <div className="App">
      {shouldMountHome && (
        <div hidden={!isHomeActive} aria-hidden={!isHomeActive} inert={!isHomeActive || undefined}>
          <Home
            isActive={isHomeActive}
            onNavigateToOwnerDashboard={navigateToOwnerDashboard}
            onNavigateToMyBookings={navigateToMyBookings}
          />
        </div>
      )}

      {shouldMountOwner && (
        <div hidden={!isOwnerActive} aria-hidden={!isOwnerActive} inert={!isOwnerActive || undefined}>
          <ChunkErrorBoundary>
            <Suspense fallback={<RouteLoadingFallback />}>
              <OwnerDashboard
                key={activeUserKey}
                isActive={isOwnerActive}
                onNavigateToHome={navigateToHome}
                onNavigateToMyBookings={navigateToMyBookings}
              />
            </Suspense>
          </ChunkErrorBoundary>
        </div>
      )}

      {shouldMountRenter && (
        <div hidden={!isRenterActive} aria-hidden={!isRenterActive} inert={!isRenterActive || undefined}>
          <ChunkErrorBoundary>
            <Suspense fallback={<RouteLoadingFallback />}>
              <RenterDashboard
                key={activeUserKey}
                isActive={isRenterActive}
                onNavigateToHome={navigateToHome}
                onNavigateToOwnerDashboard={navigateToOwnerDashboard}
              />
            </Suspense>
          </ChunkErrorBoundary>
        </div>
      )}
    </div>
  );
}

/**
 * Root Application Component with Lightweight Persistent Hash Navigation
 */
function App() {
  return (
    <LanguageProvider>
      <AuthProvider>
        <AppShell />
      </AuthProvider>
    </LanguageProvider>
  );
}

export default App;
