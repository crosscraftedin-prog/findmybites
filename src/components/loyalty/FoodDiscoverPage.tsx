import { useEffect, useMemo, useState } from 'react';
import {
  ArrowLeft,
  ArrowUpRight,
  Clock,
  Compass,
  Gift,
  List,
  LocateFixed,
  Map as MapIcon,
  MapPin,
  Search,
  Sparkles,
  Star,
  Store,
  Wallet,
} from 'lucide-react';
import { haversineKm, type Vendor } from '../../data/vendors';
import {
  FOOD_OUTLET_CATEGORIES,
  classifyFoodOutletCategory,
  type FoodOutletCategory,
  type OutletLoyaltyConfig,
} from '../../data/loyalty';
import { requestBrowserGpsLocation } from '../../utils/geolocation';

interface FoodDiscoverPageProps {
  vendors: Vendor[];
  loyaltyOutlets: Record<string, OutletLoyaltyConfig>;
  featuredVendorIds: string[];
  onBackHome: () => void;
  onOpenOutletPage: (slug: string) => void;
  onOpenWallet: () => void;
  onOpenHowItWorks: () => void;
  onOpenListBusiness: () => void;
}

const DISTANCE_OPTIONS = [
  { label: 'Any distance', km: 0 },
  { label: 'Within 2 km', km: 2 },
  { label: 'Within 5 km', km: 5 },
  { label: 'Within 10 km', km: 10 },
  { label: 'Within 25 km', km: 25 },
];

export function FoodDiscoverPage({
  vendors,
  loyaltyOutlets,
  featuredVendorIds,
  onBackHome,
  onOpenOutletPage,
  onOpenWallet,
  onOpenHowItWorks,
  onOpenListBusiness,
}: FoodDiscoverPageProps) {
  const [searchQuery, setSearchQuery] = useState('');
  const [selectedCategory, setSelectedCategory] = useState<FoodOutletCategory | 'All'>('All');
  const [cityFilter, setCityFilter] = useState('All');
  const [pincodeQuery, setPincodeQuery] = useState('');
  const [onlyWithOffers, setOnlyWithOffers] = useState(false);
  const [maxDistanceKm, setMaxDistanceKm] = useState<number>(0);
  const [viewMode, setViewMode] = useState<'list' | 'map'>('list');
  const [userCoords, setUserCoords] = useState<{ lat: number; lng: number } | null>(null);
  const [gpsStatus, setGpsStatus] = useState<string>('');
  const [selectedMapVendorId, setSelectedMapVendorId] = useState<string | null>(null);

  // STRICT RULE: Only show real, approved, active food businesses (never fake or demo restaurants)
  const realFoodOutlets = useMemo(() => {
    const featuredSet = new Set(featuredVendorIds);
    const nowMs = Date.now();
    return vendors
      .filter((v) => !v.isDemo && v.status === 'active' && v.marketplace === 'food')
      .map((v) => {
        const loyalty = loyaltyOutlets[v.id];
        const foodCategory = loyalty?.foodCategory || classifyFoodOutletCategory(v);
        const activeDeals = (loyalty?.flashDeals || []).filter(
          (d) => d.active && Date.parse(d.endsAtIso) > nowMs
        );
        const activePrograms = (loyalty?.programs || []).filter((p) => p.active);
        const hasGames = Boolean(
          (loyalty?.scratchCampaign?.active && loyalty.scratchCampaign.prizes.length > 0) ||
            (loyalty?.spinCampaign?.active && loyalty.spinCampaign.prizes.length > 0)
        );
        const isFeatured =
          featuredSet.has(v.id) ||
          Boolean(loyalty?.featuredUntilIso && Date.parse(loyalty.featuredUntilIso) > nowMs);
        const distanceKm =
          userCoords && v.lat && v.lng
            ? Math.round(haversineKm(userCoords.lat, userCoords.lng, v.lat, v.lng) * 10) / 10
            : null;
        return {
          vendor: v,
          loyalty,
          foodCategory,
          activeDeals,
          activePrograms,
          hasGames,
          isFeatured,
          distanceKm,
          pincode: loyalty?.pincode || loyalty?.branches?.[0]?.pincode || '',
        };
      });
  }, [vendors, loyaltyOutlets, featuredVendorIds, userCoords]);

  const availableCities = useMemo(() => {
    const set = new Set<string>();
    for (const item of realFoodOutlets) {
      if (item.vendor.city?.trim()) set.add(item.vendor.city.trim());
    }
    return ['All', ...Array.from(set).sort()];
  }, [realFoodOutlets]);

  const filteredOutlets = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    const pin = pincodeQuery.trim().replace(/\D/g, '');
    return realFoodOutlets
      .filter((item) => {
        if (selectedCategory !== 'All' && item.foodCategory !== selectedCategory) return false;
        if (cityFilter !== 'All' && item.vendor.city.toLowerCase() !== cityFilter.toLowerCase()) {
          return false;
        }
        if (pin && !item.pincode.includes(pin) && !(item.loyalty?.address || '').includes(pin)) {
          return false;
        }
        if (
          onlyWithOffers &&
          item.activeDeals.length === 0 &&
          item.activePrograms.length === 0 &&
          !item.hasGames &&
          !item.vendor.promoBanner
        ) {
          return false;
        }
        if (maxDistanceKm > 0 && userCoords) {
          if (item.distanceKm === null || item.distanceKm > maxDistanceKm) return false;
        }
        if (q) {
          const hay = `${item.vendor.name} ${item.vendor.area} ${item.vendor.city} ${item.foodCategory} ${item.vendor.tagline} ${item.pincode} ${(item.vendor.specialties || []).join(' ')}`.toLowerCase();
          if (!hay.includes(q)) return false;
        }
        return true;
      })
      .sort((a, b) => {
        // Featured Spotlight Boosted outlets pinned strictly to top
        if (a.isFeatured !== b.isFeatured) return a.isFeatured ? -1 : 1;
        if (userCoords && a.distanceKm !== null && b.distanceKm !== null) {
          return a.distanceKm - b.distanceKm;
        }
        return (b.activeDeals.length + b.activePrograms.length) - (a.activeDeals.length + a.activePrograms.length);
      });
  }, [
    realFoodOutlets,
    searchQuery,
    selectedCategory,
    cityFilter,
    pincodeQuery,
    onlyWithOffers,
    maxDistanceKm,
    userCoords,
  ]);

  useEffect(() => {
    if (viewMode === 'map' && filteredOutlets.length > 0 && !selectedMapVendorId) {
      setSelectedMapVendorId(filteredOutlets[0].vendor.id);
    }
  }, [viewMode, filteredOutlets, selectedMapVendorId]);

  const handleUseMyLocation = async () => {
    setGpsStatus('Detecting location...');
    try {
      const coords = await requestBrowserGpsLocation();
      setUserCoords({ lat: coords.lat, lng: coords.lng });
      if (maxDistanceKm === 0) setMaxDistanceKm(10);
      setGpsStatus('Showing distance from your GPS');
    } catch {
      setGpsStatus('Location access blocked — browse by city, locality, or PIN code');
    }
  };

  // Compute map viewport bounds for real outlets
  const mapPoints = useMemo(() => {
    const valid = filteredOutlets.filter((o) => Number.isFinite(o.vendor.lat) && Number.isFinite(o.vendor.lng) && o.vendor.lat !== 0);
    if (valid.length === 0) return [];
    const lats = valid.map((o) => o.vendor.lat);
    const lngs = valid.map((o) => o.vendor.lng);
    const minLat = Math.min(...lats) - 0.02;
    const maxLat = Math.max(...lats) + 0.02;
    const minLng = Math.min(...lngs) - 0.02;
    const maxLng = Math.max(...lngs) + 0.02;
    return valid.map((item) => {
      const xPct = maxLng === minLng ? 50 : ((item.vendor.lng - minLng) / (maxLng - minLng)) * 80 + 10;
      const yPct = maxLat === minLat ? 50 : (1 - (item.vendor.lat - minLat) / (maxLat - minLat)) * 76 + 12;
      return { ...item, xPct, yPct };
    });
  }, [filteredOutlets]);

  const selectedMapOutlet =
    filteredOutlets.find((o) => o.vendor.id === selectedMapVendorId) || filteredOutlets[0] || null;

  return (
    <div className="min-h-screen bg-background text-foreground">
      {/* Top Bar */}
      <div className="sticky top-0 z-40 border-b border-border bg-background/95 backdrop-blur-md">
        <div className="mx-auto flex h-16 max-w-[1440px] items-center justify-between gap-4 px-4 sm:px-6 lg:px-8">
          <div className="flex items-center gap-3 min-w-0">
            <button
              type="button"
              onClick={onBackHome}
              className="inline-flex min-h-[40px] cursor-pointer items-center gap-1.5 rounded-lg border border-border bg-card px-3 text-xs font-semibold text-foreground hover:border-brand hover:text-brand whitespace-nowrap shrink-0"
            >
              <ArrowLeft className="size-3.5" aria-hidden="true" />
              <span>FindMyBites</span>
            </button>
            <div className="hidden sm:block truncate">
              <span className="text-sm font-bold text-foreground">Discover Food &amp; Rewards</span>
            </div>
          </div>

          <div className="flex items-center gap-2 shrink-0">
            <button
              type="button"
              onClick={onOpenHowItWorks}
              className="hidden sm:inline-flex min-h-[40px] cursor-pointer items-center rounded-lg px-3 text-xs font-semibold text-muted-foreground hover:bg-accent hover:text-foreground whitespace-nowrap shrink-0"
            >
              How It Works
            </button>
            <button
              type="button"
              onClick={onOpenWallet}
              className="inline-flex min-h-[40px] cursor-pointer items-center gap-1.5 rounded-lg bg-brand px-3.5 text-xs font-semibold text-brand-foreground hover:bg-brand-hover whitespace-nowrap shrink-0"
            >
              <Wallet className="size-3.5" aria-hidden="true" />
              <span>My Wallet</span>
            </button>
          </div>
        </div>
      </div>

      {/* Hero & Search Controls */}
      <div className="border-b border-border bg-card">
        <div className="mx-auto max-w-[1440px] px-4 py-8 sm:px-6 sm:py-10 lg:px-8">
          <div className="flex flex-col gap-6 lg:flex-row lg:items-end lg:justify-between">
            <div className="max-w-2xl">
              <p className="text-xs font-semibold text-brand">
                Zero-Login Public Discovery · Real Verified Food Businesses
              </p>
              <h1 className="mt-2 text-2xl font-extrabold tracking-tight text-foreground sm:text-4xl">
                Discover cafes, bakeries, restaurants &amp; live loyalty rewards near you
              </h1>
              <p className="mt-2 text-sm text-muted-foreground">
                Browse digital QR menus, time-bound flash deals, stamp cards, and scratch-and-win
                rewards from active FindMyBites food partners.
              </p>
            </div>
            <div className="flex flex-wrap items-center gap-2">
              <button
                type="button"
                onClick={handleUseMyLocation}
                className="inline-flex min-h-[44px] cursor-pointer items-center gap-2 rounded-xl border border-border bg-background px-4 text-xs font-semibold text-foreground hover:border-brand hover:text-brand whitespace-nowrap"
              >
                <LocateFixed className="size-4 text-brand" aria-hidden="true" />
                <span>Near Me (GPS)</span>
              </button>
              <div className="inline-flex rounded-xl border border-border bg-secondary p-1">
                <button
                  type="button"
                  onClick={() => setViewMode('list')}
                  className={`inline-flex min-h-[36px] cursor-pointer items-center gap-1.5 rounded-lg px-3 text-xs font-semibold transition-colors whitespace-nowrap ${
                    viewMode === 'list'
                      ? 'bg-background text-foreground shadow-sm'
                      : 'text-muted-foreground hover:text-foreground'
                  }`}
                >
                  <List className="size-3.5" aria-hidden="true" />
                  <span>List</span>
                </button>
                <button
                  type="button"
                  onClick={() => setViewMode('map')}
                  className={`inline-flex min-h-[36px] cursor-pointer items-center gap-1.5 rounded-lg px-3 text-xs font-semibold transition-colors whitespace-nowrap ${
                    viewMode === 'map'
                      ? 'bg-background text-foreground shadow-sm'
                      : 'text-muted-foreground hover:text-foreground'
                  }`}
                >
                  <MapIcon className="size-3.5" aria-hidden="true" />
                  <span>Map</span>
                </button>
              </div>
            </div>
          </div>

          {gpsStatus && (
            <p className="mt-3 text-xs text-muted-foreground">{gpsStatus}</p>
          )}

          {/* Filter Row */}
          <div className="mt-6 grid gap-3 sm:grid-cols-2 lg:grid-cols-12">
            <div className="relative lg:col-span-4">
              <Search
                className="pointer-events-none absolute left-3.5 top-1/2 size-4 -translate-y-1/2 text-muted-foreground"
                aria-hidden="true"
              />
              <input
                type="text"
                value={searchQuery}
                onChange={(e) => setSearchQuery(e.target.value)}
                placeholder="Search cafe, restaurant, bakery, locality..."
                className="h-11 w-full rounded-xl border border-input bg-background pl-10 pr-3 text-sm text-foreground placeholder:text-muted-foreground focus:border-brand focus:outline-none"
              />
            </div>

            <div className="lg:col-span-2">
              <select
                value={cityFilter}
                onChange={(e) => setCityFilter(e.target.value)}
                aria-label="Filter by city"
                className="h-11 w-full rounded-xl border border-input bg-background px-3 text-sm text-foreground focus:border-brand focus:outline-none"
              >
                {availableCities.map((c) => (
                  <option key={c} value={c}>
                    {c === 'All' ? 'All Cities' : c}
                  </option>
                ))}
              </select>
            </div>

            <div className="lg:col-span-2">
              <input
                type="text"
                value={pincodeQuery}
                onChange={(e) => setPincodeQuery(e.target.value.replace(/\D/g, '').slice(0, 6))}
                placeholder="PIN code (e.g. 500072)"
                className="h-11 w-full rounded-xl border border-input bg-background px-3 text-sm text-foreground placeholder:text-muted-foreground focus:border-brand focus:outline-none tabular-nums"
              />
            </div>

            <div className="lg:col-span-2">
              <select
                value={maxDistanceKm}
                onChange={(e) => setMaxDistanceKm(Number(e.target.value))}
                aria-label="Filter by nearby distance"
                className="h-11 w-full rounded-xl border border-input bg-background px-3 text-sm text-foreground focus:border-brand focus:outline-none"
              >
                {DISTANCE_OPTIONS.map((opt) => (
                  <option key={opt.km} value={opt.km}>
                    {opt.label}
                  </option>
                ))}
              </select>
            </div>

            <div className="lg:col-span-2">
              <button
                type="button"
                onClick={() => setOnlyWithOffers((prev) => !prev)}
                className={`inline-flex h-11 w-full cursor-pointer items-center justify-center gap-1.5 rounded-xl border px-3 text-xs font-semibold transition-colors whitespace-nowrap ${
                  onlyWithOffers
                    ? 'border-brand bg-brand-soft text-brand'
                    : 'border-input bg-background text-foreground hover:border-brand'
                }`}
              >
                <Gift className="size-3.5" aria-hidden="true" />
                <span>Live Offers &amp; Rewards</span>
              </button>
            </div>
          </div>

          {/* 7 Food Category Filter Buttons */}
          <div className="mt-4 flex items-center gap-1.5 overflow-x-auto pb-1">
            <button
              type="button"
              onClick={() => setSelectedCategory('All')}
              className={`min-h-[38px] cursor-pointer rounded-lg px-3.5 text-xs font-semibold transition-colors whitespace-nowrap shrink-0 ${
                selectedCategory === 'All'
                  ? 'bg-foreground text-background'
                  : 'bg-secondary text-muted-foreground hover:text-foreground'
              }`}
            >
              All Food Outlets ({realFoodOutlets.length})
            </button>
            {FOOD_OUTLET_CATEGORIES.map((cat) => {
              const count = realFoodOutlets.filter((o) => o.foodCategory === cat).length;
              return (
                <button
                  key={cat}
                  type="button"
                  onClick={() => setSelectedCategory(cat)}
                  className={`min-h-[38px] cursor-pointer rounded-lg px-3.5 text-xs font-semibold transition-colors whitespace-nowrap shrink-0 ${
                    selectedCategory === cat
                      ? 'bg-brand text-brand-foreground'
                      : 'bg-secondary text-muted-foreground hover:text-foreground'
                  }`}
                >
                  {cat} ({count})
                </button>
              );
            })}
          </div>
        </div>
      </div>

      {/* Results Area */}
      <main className="mx-auto max-w-[1440px] px-4 py-8 sm:px-6 lg:px-8">
        <div className="mb-5 flex flex-wrap items-center justify-between gap-2 text-xs text-muted-foreground">
          <span>
            Showing <strong className="text-foreground tabular-nums">{filteredOutlets.length}</strong>{' '}
            verified active food {filteredOutlets.length === 1 ? 'business' : 'businesses'}
          </span>
          {maxDistanceKm > 0 && !userCoords && (
            <button
              type="button"
              onClick={handleUseMyLocation}
              className="cursor-pointer font-semibold text-brand hover:underline"
            >
              Enable GPS to apply the {maxDistanceKm} km radius filter
            </button>
          )}
        </div>

        {filteredOutlets.length === 0 ? (
          <div className="rounded-2xl border border-border bg-card p-10 text-center">
            <Store className="mx-auto size-10 text-muted-foreground" aria-hidden="true" />
            <h2 className="mt-4 text-lg font-bold text-foreground">
              No matching active food outlets found
            </h2>
            <p className="mx-auto mt-2 max-w-md text-sm text-muted-foreground">
              FindMyBites only displays real, approved food establishments — never placeholder or fake
              restaurants. Try clearing your filters or list your cafe, bakery, or restaurant free.
            </p>
            <div className="mt-6 flex flex-wrap items-center justify-center gap-3">
              <button
                type="button"
                onClick={() => {
                  setSearchQuery('');
                  setSelectedCategory('All');
                  setCityFilter('All');
                  setPincodeQuery('');
                  setOnlyWithOffers(false);
                  setMaxDistanceKm(0);
                }}
                className="min-h-[44px] cursor-pointer rounded-xl border border-border bg-background px-4 text-sm font-semibold text-foreground hover:border-brand"
              >
                Reset Filters
              </button>
              <button
                type="button"
                onClick={onOpenListBusiness}
                className="min-h-[44px] cursor-pointer rounded-xl bg-brand px-5 text-sm font-semibold text-brand-foreground hover:bg-brand-hover"
              >
                List Your Food Outlet Free
              </button>
            </div>
          </div>
        ) : viewMode === 'map' ? (
          <div className="grid gap-6 lg:grid-cols-12">
            {/* Interactive Spatial Outlet Map */}
            <div className="relative min-h-[440px] overflow-hidden rounded-2xl border border-border bg-secondary/40 lg:col-span-8">
              <div
                className="absolute inset-0 opacity-25"
                style={{
                  backgroundImage:
                    'radial-gradient(circle at 1px 1px, currentColor 1px, transparent 0)',
                  backgroundSize: '28px 28px',
                }}
              />
              <div className="relative z-10 flex items-center justify-between border-b border-border bg-background/85 px-4 py-3 backdrop-blur-sm">
                <div className="flex items-center gap-2 text-xs font-semibold text-foreground">
                  <Compass className="size-4 text-brand" aria-hidden="true" />
                  <span>Interactive Outlet Map ({mapPoints.length} plotted)</span>
                </div>
                <span className="text-[11px] text-muted-foreground">
                  Tap any pin to inspect menu &amp; rewards
                </span>
              </div>

              <div className="relative h-[390px] w-full">
                {mapPoints.map((pt) => {
                  const isSelected = selectedMapOutlet?.vendor.id === pt.vendor.id;
                  return (
                    <button
                      key={pt.vendor.id}
                      type="button"
                      onClick={() => setSelectedMapVendorId(pt.vendor.id)}
                      style={{ left: `${pt.xPct}%`, top: `${pt.yPct}%` }}
                      className={`absolute -translate-x-1/2 -translate-y-1/2 cursor-pointer rounded-xl border px-2.5 py-1.5 text-left shadow-md transition-transform ${
                        isSelected
                          ? 'z-30 scale-110 border-brand bg-brand text-brand-foreground'
                          : pt.isFeatured
                            ? 'z-20 border-amber-500 bg-card text-foreground hover:scale-105'
                            : 'z-10 border-border bg-card text-foreground hover:scale-105'
                      }`}
                    >
                      <div className="flex items-center gap-1.5 text-xs font-bold whitespace-nowrap">
                        <MapPin className="size-3.5 shrink-0" aria-hidden="true" />
                        <span className="max-w-[140px] truncate">{pt.vendor.name}</span>
                      </div>
                      {pt.distanceKm !== null && (
                        <div className="text-[10px] opacity-85 tabular-nums">
                          {pt.distanceKm} km away
                        </div>
                      )}
                    </button>
                  );
                })}
              </div>
            </div>

            {/* Selected Outlet Preview Sidebar */}
            <div className="lg:col-span-4">
              {selectedMapOutlet && (
                <div className="rounded-2xl border border-border bg-card p-5">
                  <div className="aspect-[16/10] overflow-hidden rounded-xl bg-secondary">
                    <img
                      src={selectedMapOutlet.vendor.image}
                      alt={selectedMapOutlet.vendor.name}
                      referrerPolicy="no-referrer"
                      className="h-full w-full object-cover"
                    />
                  </div>
                  <div className="mt-4">
                    <p className="text-xs text-muted-foreground">
                      {selectedMapOutlet.foodCategory} · {selectedMapOutlet.vendor.area || selectedMapOutlet.vendor.city}
                      {selectedMapOutlet.distanceKm !== null ? ` · ${selectedMapOutlet.distanceKm} km` : ''}
                    </p>
                    <h3 className="mt-1 text-lg font-bold text-foreground">
                      {selectedMapOutlet.vendor.name}
                    </h3>
                    <p className="mt-1 text-xs leading-relaxed text-muted-foreground line-clamp-2">
                      {selectedMapOutlet.vendor.tagline || selectedMapOutlet.vendor.description}
                    </p>
                    <div className="mt-4 flex flex-col gap-2">
                      <button
                        type="button"
                        onClick={() => onOpenOutletPage(selectedMapOutlet.vendor.slug)}
                        className="inline-flex min-h-[44px] w-full cursor-pointer items-center justify-center gap-2 rounded-xl bg-brand px-4 text-sm font-semibold text-brand-foreground hover:bg-brand-hover"
                      >
                        <span>Open Menu &amp; Rewards Page</span>
                        <ArrowUpRight className="size-4" aria-hidden="true" />
                      </button>
                      <a
                        href={
                          selectedMapOutlet.loyalty?.googleMapsUrl ||
                          selectedMapOutlet.vendor.googleMapsUrl ||
                          `https://www.google.com/maps/search/?api=1&query=${encodeURIComponent(
                            `${selectedMapOutlet.vendor.name} ${selectedMapOutlet.vendor.area} ${selectedMapOutlet.vendor.city}`
                          )}`
                        }
                        target="_blank"
                        rel="noopener noreferrer"
                        className="inline-flex min-h-[40px] w-full items-center justify-center gap-1.5 rounded-xl border border-border bg-background px-4 text-xs font-semibold text-foreground hover:border-brand hover:text-brand"
                      >
                        <MapPin className="size-3.5" aria-hidden="true" />
                        <span>Google Maps Directions</span>
                      </a>
                    </div>
                  </div>
                </div>
              )}
            </div>
          </div>
        ) : (
          <div className="grid gap-6 sm:grid-cols-2 lg:grid-cols-3">
            {filteredOutlets.map((item) => {
              const { vendor, loyalty, foodCategory, activeDeals, activePrograms, hasGames, isFeatured, distanceKm } = item;
              return (
                <article
                  key={vendor.id}
                  className={`group flex flex-col overflow-hidden rounded-2xl border bg-card transition-all hover:-translate-y-0.5 hover:shadow-md ${
                    isFeatured ? 'border-brand/60' : 'border-border'
                  }`}
                >
                  <button
                    type="button"
                    onClick={() => onOpenOutletPage(vendor.slug)}
                    className="relative aspect-[16/10] w-full cursor-pointer overflow-hidden bg-secondary text-left"
                  >
                    <img
                      src={vendor.image}
                      alt={vendor.name}
                      loading="lazy"
                      referrerPolicy="no-referrer"
                      className="h-full w-full object-cover transition-transform duration-300 group-hover:scale-[1.03]"
                    />
                    <div className="absolute inset-0 bg-gradient-to-t from-black/65 via-black/15 to-transparent" />
                    <div className="absolute bottom-3 left-3.5 right-3.5 flex items-end justify-between gap-2 text-white">
                      <span className="text-xs font-medium text-white/90">
                        {isFeatured ? 'Featured Spotlight · ' : ''}
                        {foodCategory}
                      </span>
                      {distanceKm !== null && (
                        <span className="font-mono text-xs font-semibold text-white tabular-nums">
                          {distanceKm} km
                        </span>
                      )}
                    </div>
                  </button>

                  <div className="flex flex-1 flex-col justify-between p-5">
                    <div>
                      <div className="flex items-start justify-between gap-2">
                        <button
                          type="button"
                          onClick={() => onOpenOutletPage(vendor.slug)}
                          className="cursor-pointer text-left text-base font-bold text-foreground hover:text-brand"
                        >
                          {vendor.name}
                        </button>
                        {vendor.reviewCount > 0 && (
                          <span className="inline-flex items-center gap-1 text-xs font-semibold text-foreground tabular-nums shrink-0">
                            <Star className="size-3.5 fill-amber-400 text-amber-400" aria-hidden="true" />
                            {vendor.rating.toFixed(1)}
                          </span>
                        )}
                      </div>

                      <p className="mt-1 text-xs text-muted-foreground">
                        {vendor.area || vendor.city}, {vendor.city}
                        {loyalty?.hours ? ` · ${loyalty.hours}` : ''}
                      </p>

                      {(activeDeals.length > 0 || activePrograms.length > 0 || hasGames) && (
                        <div className="mt-3 space-y-1.5 border-t border-border pt-3 text-xs">
                          {activeDeals[0] && (
                            <p className="flex items-center gap-1.5 font-semibold text-brand">
                              <Clock className="size-3.5 shrink-0" aria-hidden="true" />
                              <span className="truncate">
                                Flash Deal: {activeDeals[0].discountLabel} — {activeDeals[0].title}
                              </span>
                            </p>
                          )}
                          {activePrograms[0] && (
                            <p className="flex items-center gap-1.5 text-foreground">
                              <Sparkles className="size-3.5 shrink-0 text-emerald-600 dark:text-emerald-400" aria-hidden="true" />
                              <span className="truncate">
                                {activePrograms[0].title} · {activePrograms[0].rewardTitle}
                              </span>
                            </p>
                          )}
                          {hasGames && (
                            <p className="text-muted-foreground">
                              Scratch &amp; Win / Spin-the-Wheel rewards live
                            </p>
                          )}
                        </div>
                      )}
                    </div>

                    <div className="mt-4 flex items-center justify-between gap-2 border-t border-border pt-3.5">
                      <span className="text-xs text-muted-foreground tabular-nums">
                        {(vendor.products || []).length} menu items
                      </span>
                      <button
                        type="button"
                        onClick={() => onOpenOutletPage(vendor.slug)}
                        className="inline-flex min-h-[38px] cursor-pointer items-center gap-1 text-xs font-semibold text-brand hover:underline whitespace-nowrap"
                      >
                        <span>View Menu &amp; Rewards</span>
                        <ArrowUpRight className="size-3.5" aria-hidden="true" />
                      </button>
                    </div>
                  </div>
                </article>
              );
            })}
          </div>
        )}
      </main>
    </div>
  );
}
