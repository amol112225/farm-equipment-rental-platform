import React, { useState } from 'react';
import logo from '../../assets/images/agro-rent-logo.webp';
import { useAuth } from '../../context/AuthContext';
import { useLanguage } from '../../context/LanguageContext';
import AuthModal from '../../features/auth/components/AuthModal';
import {
  cancelScheduledPrefetch,
  prefetchHomeEquipment,
  prefetchOwnerDashboard,
  prefetchRenterDashboard,
  schedulePrefetch,
} from '../../services/prefetchService';

/**
 * Navbar component for the Farm Equipment Rental Platform.
 * Integrated with AuthContext, LanguageContext (multilingual selector),
 * and Dashboard navigation triggers.
 */
const Navbar = ({ onOpenMyBookings, onOpenOwnerDashboard, onNavigateToHome, currentPage = 'home' }) => {
  const [isMobileMenuOpen, setIsMobileMenuOpen] = useState(false);
  const [isAuthModalOpen, setIsAuthModalOpen] = useState(false);
  const [authModalMode, setAuthModalMode] = useState('login');

  const { currentFarmer, token, isAuthenticated, isLoading: isAuthLoading, logout } = useAuth();
  const { language, changeLanguage, t, supportedLanguages } = useLanguage();

  const handlePrefetchRenter = () => {
    if (isAuthLoading || !isAuthenticated || !token) return;
    prefetchRenterDashboard({ isAuthenticated, isAuthLoading, token });
  };

  const handlePrefetchOwner = () => {
    if (isAuthLoading || !isAuthenticated || !token) return;
    prefetchOwnerDashboard({
      isAuthenticated,
      isAuthLoading,
      token,
      farmerId: currentFarmer?.id ?? null,
    });
  };

  const openAuth = (mode = 'login') => {
    setAuthModalMode(mode);
    setIsAuthModalOpen(true);
  };

  const handleOpenBookings = () => {
    setIsMobileMenuOpen(false);
    if (isAuthenticated) {
      if (onOpenMyBookings) onOpenMyBookings();
    } else {
      openAuth('login');
    }
  };

  const handleOpenOwnerDashboard = () => {
    setIsMobileMenuOpen(false);
    if (isAuthenticated) {
      if (onOpenOwnerDashboard) onOpenOwnerDashboard();
    } else {
      openAuth('login');
    }
  };

  const handleLogoClick = (e) => {
    e.preventDefault();
    setIsMobileMenuOpen(false);
    if (onNavigateToHome) {
      onNavigateToHome();
    } else {
      window.location.hash = 'home';
    }
  };

  const toggleMobileMenu = () => {
    setIsMobileMenuOpen((prev) => !prev);
  };

  return (
    <>
      <header className="bg-white border-b border-slate-200 sticky top-0 z-50 shadow-xs">
        <nav className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8" aria-label="Main Navigation">
          <div className="flex items-center justify-between h-16">

            {/* 1. Left side: AgriRent Logo & Name */}
            <div className="flex items-center">
              <a
                href="#home"
                onClick={handleLogoClick}
                onMouseEnter={() => {
                  if (currentPage !== 'home') {
                    schedulePrefetch('nav-home', prefetchHomeEquipment);
                  }
                }}
                onMouseLeave={() => cancelScheduledPrefetch('nav-home')}
                onFocus={() => {
                  if (currentPage !== 'home') prefetchHomeEquipment();
                }}
                className="flex items-center gap-3 sm:gap-3.5 group focus:outline-none"
              >
                <img
                  src={logo}
                  alt="AgriRent Logo"
                  width="48"
                  height="48"
                  className="h-10 w-10 sm:h-11 sm:w-11 md:h-12 md:w-12 object-contain shrink-0 aspect-square"
                />
                <div className="flex flex-col justify-center text-left">
                  <span className="text-xl sm:text-2xl font-black tracking-tight text-slate-900 leading-none group-hover:text-slate-800 transition-colors">
                    Agri<span className="text-emerald-600">Rent</span>
                  </span>
                  <span className="text-[10px] sm:text-xs font-semibold text-slate-500 tracking-wider uppercase whitespace-nowrap mt-1 leading-none">
                    {t ? t('common.tagline') : 'Farm Equipment Rental'}
                  </span>
                </div>
              </a>
            </div>

            {/* 2. Middle: Rental Dashboard & Owner Dashboard Links */}
            <div className="hidden md:flex items-center space-x-3">
              <button
                type="button"
                onClick={handleOpenBookings}
                onMouseEnter={() => {
                  if (currentPage !== 'my-bookings') {
                    schedulePrefetch('nav-renter', handlePrefetchRenter);
                  }
                }}
                onMouseLeave={() => cancelScheduledPrefetch('nav-renter')}
                onFocus={() => {
                  if (currentPage !== 'my-bookings') handlePrefetchRenter();
                }}
                className={`px-3.5 py-2 rounded-lg text-sm font-semibold transition-all duration-200 ${currentPage === 'my-bookings'
                  ? 'text-emerald-700 bg-emerald-50 font-bold border border-emerald-200'
                  : 'text-slate-700 hover:text-emerald-700 hover:bg-emerald-50/60'
                  }`}
              >
                {t('nav.rentalDashboard')}
              </button>

              <button
                type="button"
                onClick={handleOpenOwnerDashboard}
                onMouseEnter={() => {
                  if (currentPage !== 'owner-dashboard') {
                    schedulePrefetch('nav-owner', handlePrefetchOwner);
                  }
                }}
                onMouseLeave={() => cancelScheduledPrefetch('nav-owner')}
                onFocus={() => {
                  if (currentPage !== 'owner-dashboard') handlePrefetchOwner();
                }}
                className={`px-3.5 py-2 rounded-lg text-sm font-semibold transition-all duration-200 ${currentPage === 'owner-dashboard'
                  ? 'text-emerald-700 bg-emerald-50 font-bold border border-emerald-200'
                  : 'text-slate-700 hover:text-emerald-700 hover:bg-emerald-50/60'
                  }`}
              >
                {t('nav.ownerDashboard')}
              </button>
            </div>

            {/* 3. Right side: Language Selector + Login / Register / Farmer Profile Actions */}
            <div className="hidden md:flex items-center space-x-3">
              {/* Desktop Language Selector */}
              <div className="flex items-center space-x-1.5 border border-slate-300 rounded-lg px-2.5 py-1.5 bg-slate-50 text-slate-700 text-xs font-semibold focus-within:ring-2 focus-within:ring-emerald-500 focus-within:border-emerald-500 hover:bg-slate-100 transition-colors">
                <span className="text-sm">🌐</span>
                <select
                  id="language-selector-desktop"
                  value={language}
                  onChange={(e) => changeLanguage(e.target.value)}
                  aria-label={t('nav.selectLanguage')}
                  className="bg-transparent border-none text-xs font-bold text-slate-800 focus:outline-none cursor-pointer pr-1"
                >
                  {supportedLanguages.map((lang) => (
                    <option key={lang.code} value={lang.code}>
                      {lang.nativeLabel}
                    </option>
                  ))}
                </select>
              </div>

              {isAuthenticated && currentFarmer ? (
                <div className="flex items-center space-x-3">
                  <div className="px-3 py-1.5 bg-slate-100 border border-slate-200 rounded-lg text-xs font-semibold text-slate-800 flex items-center space-x-1.5">
                    <span className="w-2 h-2 rounded-full bg-emerald-500"></span>
                    <span>{currentFarmer.fullName}</span>
                  </div>

                  <button
                    type="button"
                    onClick={logout}
                    className="px-3 py-1.5 text-xs font-semibold text-slate-600 hover:text-red-700 border border-slate-300 hover:border-red-400 rounded-lg transition-colors"
                  >
                    {t('nav.logOut')}
                  </button>
                </div>
              ) : (
                <div className="flex items-center space-x-2">
                  <button
                    type="button"
                    onClick={() => openAuth('login')}
                    className="px-4 py-2 text-sm font-semibold text-slate-700 hover:text-emerald-700 border border-slate-300 hover:border-emerald-600 rounded-lg transition-all duration-200 hover:bg-emerald-50/50"
                  >
                    {t('nav.logIn')}
                  </button>
                  <button
                    type="button"
                    onClick={() => openAuth('register')}
                    className="px-4 py-2 text-sm font-semibold text-white bg-emerald-600 hover:bg-emerald-700 rounded-lg shadow-xs hover:shadow-sm transition-all duration-200"
                  >
                    {t('nav.register')}
                  </button>
                </div>
              )}
            </div>

            {/* Mobile Hamburger Menu Button */}
            <div className="flex md:hidden items-center space-x-2">
              {/* Mobile Quick Language Toggle */}
              <select
                id="language-selector-mobile-quick"
                value={language}
                onChange={(e) => changeLanguage(e.target.value)}
                aria-label={t('nav.selectLanguage')}
                className="bg-slate-100 border border-slate-300 rounded-lg px-2 py-1.5 text-xs font-bold text-slate-800 focus:outline-none cursor-pointer"
              >
                {supportedLanguages.map((lang) => (
                  <option key={lang.code} value={lang.code}>
                    {lang.nativeLabel}
                  </option>
                ))}
              </select>

              <button
                type="button"
                onClick={toggleMobileMenu}
                className="p-2 rounded-lg text-slate-600 hover:text-emerald-700 hover:bg-slate-100 focus:outline-none focus:ring-2 focus:ring-emerald-500 transition-colors"
                aria-expanded={isMobileMenuOpen}
                aria-label={t('nav.toggleMenu')}
              >
                {isMobileMenuOpen ? (
                  <svg className="w-6 h-6" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                    <path strokeLinecap="round" strokeLinejoin="round" strokeWidth="2" d="M6 18L18 6M6 6l12 12" />
                  </svg>
                ) : (
                  <svg className="w-6 h-6" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                    <path strokeLinecap="round" strokeLinejoin="round" strokeWidth="2" d="M4 6h16M4 12h16M4 18h16" />
                  </svg>
                )}
              </button>
            </div>

          </div>
        </nav>

        {/* Mobile Menu Drawer */}
        {isMobileMenuOpen && (
          <div className="md:hidden bg-white border-b border-slate-200 px-4 pt-2 pb-4 space-y-3 shadow-lg">
            {/* Language Selection in Mobile Drawer */}
            <div className="flex items-center justify-between px-3 py-2 bg-slate-50 border border-slate-200 rounded-xl">
              <span className="text-xs font-bold text-slate-700 flex items-center gap-1.5">
                <span>🌐</span>
                <span>{t('nav.selectLanguage')}</span>
              </span>
              <div className="flex items-center space-x-1.5">
                {supportedLanguages.map((lang) => (
                  <button
                    key={lang.code}
                    type="button"
                    onClick={() => changeLanguage(lang.code)}
                    className={`px-2.5 py-1 rounded-lg text-xs font-bold transition-colors ${language === lang.code
                      ? 'bg-emerald-600 text-white shadow-xs'
                      : 'bg-white text-slate-700 hover:bg-slate-100 border border-slate-200'
                      }`}
                  >
                    {lang.nativeLabel}
                  </button>
                ))}
              </div>
            </div>

            <div className="flex flex-col space-y-2">
              <button
                type="button"
                onClick={handleOpenBookings}
                className={`w-full text-left px-3 py-2 text-base font-semibold rounded-lg ${currentPage === 'my-bookings'
                  ? 'text-emerald-700 bg-emerald-50 font-bold'
                  : 'text-slate-800 hover:bg-emerald-50'
                  }`}
              >
                {t('nav.myBookings')}
              </button>
              <button
                type="button"
                onClick={handleOpenOwnerDashboard}
                className={`w-full text-left px-3 py-2 text-base font-semibold rounded-lg ${currentPage === 'owner-dashboard'
                  ? 'text-emerald-700 bg-emerald-50 font-bold'
                  : 'text-slate-800 hover:bg-emerald-50'
                  }`}
              >
                {t('nav.ownerDashboard')}
              </button>
            </div>

            <div className="pt-3 border-t border-slate-200 flex flex-col space-y-2">
              {isAuthenticated && currentFarmer ? (
                <div className="flex flex-col space-y-2">
                  <div className="px-3 py-2 text-xs font-semibold text-slate-600 bg-slate-100 rounded-lg">
                    {t('nav.loggedInAs')} <strong>{currentFarmer.fullName}</strong>
                  </div>
                  <button
                    type="button"
                    onClick={() => {
                      logout();
                      setIsMobileMenuOpen(false);
                    }}
                    className="w-full text-center px-4 py-2 text-sm font-semibold text-red-600 border border-red-200 rounded-lg hover:bg-red-50"
                  >
                    {t('nav.logOut')}
                  </button>
                </div>
              ) : (
                <div className="flex flex-col space-y-2">
                  <button
                    type="button"
                    onClick={() => {
                      openAuth('login');
                      setIsMobileMenuOpen(false);
                    }}
                    className="w-full text-center px-4 py-2.5 text-sm font-semibold text-slate-700 border border-slate-300 hover:border-emerald-600 hover:text-emerald-700 rounded-lg transition-colors"
                  >
                    {t('nav.logIn')}
                  </button>
                  <button
                    type="button"
                    onClick={() => {
                      openAuth('register');
                      setIsMobileMenuOpen(false);
                    }}
                    className="w-full text-center px-4 py-2.5 text-sm font-semibold text-white bg-emerald-600 hover:bg-emerald-700 rounded-lg shadow-xs transition-colors"
                  >
                    {t('nav.register')}
                  </button>
                </div>
              )}
            </div>
          </div>
        )}
      </header>

      {/* Auth Modal Overlay */}
      <AuthModal
        isOpen={isAuthModalOpen}
        onClose={() => setIsAuthModalOpen(false)}
        initialMode={authModalMode}
      />
    </>
  );
};

export default Navbar;
