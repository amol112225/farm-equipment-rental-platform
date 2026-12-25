import React, { useState, useEffect, useCallback, useRef } from 'react';
import Navbar from '../components/layout/Navbar';
import HomeSearch from '../components/home/HomeSearch';
import EquipmentCard from '../features/equipment/components/EquipmentCard';
import BookingModal from '../components/home/BookingModal';
import { fetchPublicEquipment } from '../services/equipmentService';
import { useAuth } from '../context/AuthContext';
import { useLanguage } from '../context/LanguageContext';

/**
 * Home Page Component for AgroRent Platform
 * Integrated with Spring Boot REST API for public equipment browsing,
 * rental booking creation, equipment management, and multilingual translations.
 */
const Home = ({ isActive = true, onNavigateToOwnerDashboard, onNavigateToMyBookings }) => {
  useAuth();
  const { t } = useLanguage();
  const tRef = useRef(t);
  tRef.current = t;
  const needsRefreshOnActivateRef = useRef(false);

  // Search & Filter State
  const [searchTerm, setSearchTerm] = useState('');
  const [locationSearch, setLocationSearch] = useState('');
  const [activeCategory, setActiveCategory] = useState('All Categories');

  // Equipment Data & Loading State
  const [equipmentList, setEquipmentList] = useState([]);
  const [isLoading, setIsLoading] = useState(true);
  const [apiError, setApiError] = useState('');

  // Modals and Notices State
  const [selectedEquipment, setSelectedEquipment] = useState(null);
  const [initialShowReviews, setInitialShowReviews] = useState(false);
  const [toastMessage, setToastMessage] = useState(null);
  const hasLoadedInitialRef = useRef(false);

  /**
   * Fetch public equipment from backend API with active search parameters.
   */
  const loadEquipment = useCallback(async () => {
    setIsLoading(true);
    setApiError('');
    try {
      const response = await fetchPublicEquipment({
        keyword: searchTerm,
        category: activeCategory,
        location: locationSearch,
      });
      setEquipmentList(response.data || []);
    } catch (err) {
      setApiError(err.message || tRef.current('common.serverError'));
    } finally {
      setIsLoading(false);
    }
  }, [searchTerm, activeCategory, locationSearch]);

  // Fetch immediately on initial mount (0ms delay); debounce only subsequent filter typing.
  useEffect(() => {
    if (!hasLoadedInitialRef.current) {
      hasLoadedInitialRef.current = true;
      loadEquipment();
      return;
    }

    const handler = setTimeout(() => {
      loadEquipment();
    }, 300);

    return () => clearTimeout(handler);
  }, [loadEquipment]);

  // Automatically refresh equipment cards when a new review is submitted.
  // If Home is hidden (kept mounted persistently), defer refresh until it becomes active again.
  useEffect(() => {
    const handleReviewSubmitted = () => {
      if (isActive) {
        loadEquipment();
      } else {
        needsRefreshOnActivateRef.current = true;
      }
    };
    window.addEventListener('agrorent:review-submitted', handleReviewSubmitted);
    return () => {
      window.removeEventListener('agrorent:review-submitted', handleReviewSubmitted);
    };
  }, [isActive, loadEquipment]);

  useEffect(() => {
    if (isActive && needsRefreshOnActivateRef.current) {
      needsRefreshOnActivateRef.current = false;
      loadEquipment();
    }
  }, [isActive, loadEquipment]);

  const handleResetFilters = () => {
    setSearchTerm('');
    setLocationSearch('');
    setActiveCategory('All Categories');
  };

  const handleBookingConfirm = (createdBooking) => {
    setSelectedEquipment(null);
    setInitialShowReviews(false);
    const status = createdBooking?.status?.toUpperCase();
    const bookingId = createdBooking?.id ? `#${createdBooking.id}` : '';

    let msg;
    if (status === 'APPROVED') {
      msg = t('home.bookingApprovedToast', { id: bookingId });
    } else if (status === 'PENDING') {
      msg = t('home.bookingPendingToast', { id: bookingId });
    } else {
      msg = t('home.bookingSubmittedToast', { id: bookingId });
    }

    setToastMessage(msg);
    setTimeout(() => {
      setToastMessage(null);
    }, 5000);
  };

  const handleSelectEquipmentToRent = (item, openReviews = false) => {
    setInitialShowReviews(openReviews);
    setSelectedEquipment(item);
  };

  return (
    <div className="min-h-screen bg-slate-50 flex flex-col font-sans">
      {/* Header Navigation */}
      <Navbar
        currentPage="home"
        onOpenMyBookings={onNavigateToMyBookings}
        onOpenOwnerDashboard={onNavigateToOwnerDashboard}
        onNavigateToHome={() => {}}
      />

      {/* Confirmation Toast */}
      {toastMessage && (
        <div className="bg-emerald-600 text-white text-center py-3 px-4 font-semibold text-sm shadow-md sticky top-16 z-40 animate-in fade-in">
          {toastMessage}
        </div>
      )}

      {/* Main Search & Location Selection */}
      <HomeSearch
        searchTerm={searchTerm}
        onSearchChange={setSearchTerm}
        locationSearch={locationSearch}
        onLocationChange={setLocationSearch}
        activeCategory={activeCategory}
        onCategoryChange={setActiveCategory}
        onResetFilters={handleResetFilters}
      />

      {/* Area 3: All Equipment */}
      <main id="browse" className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 py-8 flex-grow w-full space-y-8">
        <section className="space-y-6">
          <div className="border-b border-slate-200 pb-4">
            <h2 className="text-2xl font-bold text-slate-900 tracking-tight">
              {t('home.allEquipmentHeading')}
            </h2>
          </div>

          {/* API Loading Spinner */}
          {isLoading ? (
            <div className="py-16 text-center text-slate-500 space-y-3">
              <div className="animate-spin inline-block w-8 h-8 border-3 border-emerald-600 border-t-transparent rounded-full"></div>
              <p className="text-sm font-medium">{t('home.fetchingEquipment')}</p>
            </div>
          ) : apiError ? (
            /* API Error Banner */
            <div className="bg-red-50 border border-red-200 rounded-2xl p-8 text-center max-w-lg mx-auto space-y-3">
              <div className="text-3xl">⚠️</div>
              <h3 className="text-base font-bold text-red-900">{t('home.connectionError')}</h3>
              <p className="text-xs text-red-700">{apiError}</p>
              <button
                type="button"
                onClick={loadEquipment}
                className="inline-flex items-center px-4 py-2 bg-red-600 text-white font-semibold text-xs rounded-xl hover:bg-red-700 transition-colors cursor-pointer"
              >
                {t('home.retryConnecting')}
              </button>
            </div>
          ) : equipmentList.length > 0 ? (
            /* Live Equipment Grid */
            <div className="grid grid-cols-1 sm:grid-cols-2 md:grid-cols-3 lg:grid-cols-4 gap-6">
              {equipmentList.map((item) => (
                <EquipmentCard
                  key={item.id}
                  id={item.id}
                  equipmentId={item.id}
                  image={item.imageUrl}
                  images={item.images || []}
                  name={item.name}
                  category={item.category}
                  price={item.price}
                  priceUnit={item.priceUnit}
                  bookingType={item.bookingType}
                  distance={item.location}
                  ownerId={item.ownerId}
                  ownerName={item.ownerName}
                  rating={item.rating ?? item.ownerRating}
                  totalReviews={item.totalReviews ?? item.ownerTotalReviews}
                  ownerRating={item.ownerRating}
                  ownerTotalReviews={item.ownerTotalReviews}
                  onSelect={() => handleSelectEquipmentToRent(item, false)}
                  onViewReviews={() => handleSelectEquipmentToRent(item, true)}
                />
              ))}
            </div>
          ) : (
            /* Empty State */
            <div className="bg-white rounded-2xl border border-slate-200 p-10 text-center max-w-md mx-auto space-y-3">
              <div className="text-3xl">🌾</div>
              <h3 className="text-base font-bold text-slate-900">{t('home.noEquipmentFound')}</h3>
              <p className="text-xs text-slate-500">
                {t('home.noEquipmentFoundDesc')}
              </p>
              <button
                onClick={handleResetFilters}
                className="inline-flex items-center px-4 py-2 bg-emerald-600 text-white font-semibold text-xs rounded-xl hover:bg-emerald-700 transition-colors cursor-pointer"
              >
                {t('home.clearAllFilters')}
              </button>
            </div>
          )}
        </section>
      </main>

      {/* Modals */}
      {selectedEquipment && (
        <BookingModal
          equipment={selectedEquipment}
          initialShowReviews={initialShowReviews}
          onClose={() => {
            setSelectedEquipment(null);
            setInitialShowReviews(false);
          }}
          onConfirm={handleBookingConfirm}
        />
      )}

      {/* Footer */}
      <footer className="bg-slate-900 text-slate-400 py-8 px-4 border-t border-slate-800 mt-12">
        <div className="max-w-7xl mx-auto flex flex-col sm:flex-row items-center justify-between gap-4 text-xs sm:text-sm">
          <p>{t('home.footerCopyright', { year: new Date().getFullYear() })}</p>
          <div className="flex space-x-6">
            <a href="#home" className="hover:text-white transition-colors">{t('home.footerHome')}</a>
            <a href="#browse" className="hover:text-white transition-colors">{t('home.footerBrowse')}</a>
          </div>
        </div>
      </footer>
    </div>
  );
};

export default Home;
