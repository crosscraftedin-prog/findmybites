import { FormEvent, useEffect, useMemo, useState } from 'react';
import type { User } from 'firebase/auth';
import {
  ArrowLeft,
  CheckCircle2,
  Clock,
  ExternalLink,
  Flag,
  Gift,
  Heart,
  MapPin,
  MessageCircle,
  Navigation,
  Phone,
  QrCode,
  Sparkles,
  Star,
  Ticket,
  UtensilsCrossed,
  Wallet,
} from 'lucide-react';
import { formatMoney, type CurrencyCode, type Vendor, type VendorReview } from '../../data/vendors';
import {
  classifyFoodOutletCategory,
  createDefaultOutletLoyaltyConfig,
  type DirectoryReportReason,
  type OutletLoyaltyConfig,
} from '../../data/loyalty';
import {
  fetchPublicOutletLoyalty,
  getWalletBearerToken,
  joinOutletLoyaltyCard,
  redeemPointsCatalogReward,
  requestOutletStamp,
  submitDirectoryListingReport,
  toggleFollowOutlet,
} from '../../services/loyaltyService';
import { createReviewInCloud, subscribeVendorReviews } from '../../services/firestoreService';

interface OutletPublicPageProps {
  vendor: Vendor;
  initialLoyalty?: OutletLoyaltyConfig;
  currency: CurrencyCode;
  authUser: User | null;
  onBackDiscover: () => void;
  onOpenWalletForOutlet: (vendorSlug: string) => void;
  onRequestSignIn: () => void;
  onToast: (msg: string) => void;
}

function formatCountdown(endsAtIso: string, nowMs: number): string {
  const diff = Math.max(0, Date.parse(endsAtIso) - nowMs);
  if (diff <= 0) return 'Expired';
  const hrs = Math.floor(diff / 3600_000);
  const mins = Math.floor((diff % 3600_000) / 60_000);
  const secs = Math.floor((diff % 60_000) / 1000);
  return `${String(hrs).padStart(2, '0')}h ${String(mins).padStart(2, '0')}m ${String(secs).padStart(2, '0')}s`;
}

function haversineKm(lat1: number, lng1: number, lat2: number, lng2: number): number {
  const toRad = (deg: number) => (deg * Math.PI) / 180;
  const dLat = toRad(lat2 - lat1);
  const dLng = toRad(lng2 - lng1);
  const a =
    Math.sin(dLat / 2) ** 2 +
    Math.cos(toRad(lat1)) * Math.cos(toRad(lat2)) * Math.sin(dLng / 2) ** 2;
  return 6371 * 2 * Math.atan2(Math.sqrt(a), Math.sqrt(1 - a));
}

export function OutletPublicPage({
  vendor,
  initialLoyalty,
  currency,
  authUser,
  onBackDiscover,
  onOpenWalletForOutlet,
  onRequestSignIn,
  onToast,
}: OutletPublicPageProps) {
  const [loyalty, setLoyalty] = useState<OutletLoyaltyConfig>(
    () =>
      initialLoyalty ||
      createDefaultOutletLoyaltyConfig({
        id: vendor.id,
        slug: vendor.slug,
        name: vendor.name,
        city: vendor.city,
        area: vendor.area,
        category: vendor.category,
        tagline: vendor.tagline,
        specialties: vendor.specialties,
        googleMapsUrl: vendor.googleMapsUrl,
        googleReviewUrl: vendor.googleReviewUrl,
        whatsappNumber: vendor.whatsappNumber,
      })
  );
  const [nowMs, setNowMs] = useState(() => Date.now());
  const [scanTab, setScanTab] = useState<'all' | 'rewards' | 'menu' | 'reviews'>('all');
  const [selectedBranchId, setSelectedBranchId] = useState<string>(
    () => initialLoyalty?.branches?.[0]?.id || 'main'
  );
  const [detectedDistanceKm, setDetectedDistanceKm] = useState<number | null>(null);
  const [detectingBranch, setDetectingBranch] = useState(false);
  const [stampBillInr, setStampBillInr] = useState('');
  const [requestingStamp, setRequestingStamp] = useState(false);
  const [stampRequestedDone, setStampRequestedDone] = useState(false);

  const [selectedMenuTab, setSelectedMenuTab] = useState<string>('All');
  const [vegFilter, setVegFilter] = useState<'all' | 'veg' | 'non-veg'>('all');
  const [following, setFollowing] = useState(false);
  const [joining, setJoining] = useState(false);

  // Reviews
  const [reviews, setReviews] = useState<VendorReview[]>([]);
  const [reviewRating, setReviewRating] = useState(5);
  const [reviewText, setReviewText] = useState('');
  const [submittingReview, setSubmittingReview] = useState(false);

  // Points Reward Catalogue & Listing Report
  const [redeemingRewardId, setRedeemingRewardId] = useState<string | null>(null);
  const [reportOpen, setReportOpen] = useState(false);
  const [reportReason, setReportReason] = useState<DirectoryReportReason>('wrong_menu_or_price');
  const [reportDetails, setReportDetails] = useState('');
  const [reportContact, setReportContact] = useState('');
  const [submittingReport, setSubmittingReport] = useState(false);
  const [reportSubmitted, setReportSubmitted] = useState(false);

  useEffect(() => {
    let active = true;
    fetchPublicOutletLoyalty(vendor.slug)
      .then((res) => {
        if (active && res.outlet) setLoyalty(res.outlet);
      })
      .catch(() => {
        // Keep default config
      });
    const unsubReviews = subscribeVendorReviews(vendor.id, (list) => {
      if (active) setReviews(list);
    });
    const timer = window.setInterval(() => setNowMs(Date.now()), 1000);
    return () => {
      active = false;
      unsubReviews();
      window.clearInterval(timer);
    };
  }, [vendor.id, vendor.slug]);

  const foodCategory = loyalty.foodCategory || classifyFoodOutletCategory(vendor);
  const activeFlashDeals = useMemo(
    () =>
      (loyalty.flashDeals || []).filter(
        (d) => d.active && Number.isFinite(Date.parse(d.endsAtIso)) && Date.parse(d.endsAtIso) > nowMs
      ),
    [loyalty.flashDeals, nowMs]
  );

  const activePrograms = useMemo(
    () => (loyalty.programs || []).filter((p) => p.active),
    [loyalty.programs]
  );

  const activeRewardCatalogue = useMemo(
    () =>
      (loyalty.rewardCatalogue || []).filter(
        (r) => r.active && r.stockRemaining !== 0
      ),
    [loyalty.rewardCatalogue]
  );

  const menuSections = useMemo(() => {
    const sections = new Set<string>();
    for (const p of vendor.products || []) {
      sections.add(p.menuSection?.trim() || 'Menu Specials');
    }
    return ['All', ...Array.from(sections)];
  }, [vendor.products]);

  const filteredProducts = useMemo(() => {
    return (vendor.products || []).filter((p) => {
      const sec = p.menuSection?.trim() || 'Menu Specials';
      if (selectedMenuTab !== 'All' && sec !== selectedMenuTab) return false;
      if (vegFilter === 'veg' && p.foodType === 'non-veg') {
        return false;
      }
      if (vegFilter === 'non-veg' && p.foodType !== 'non-veg') return false;
      return true;
    });
  }, [vendor.products, selectedMenuTab, vegFilter]);

  const whatsappDigits = (loyalty.phone || vendor.whatsappNumber || '').replace(/\D/g, '');
  const googleMapsDirectionsUrl =
    loyalty.googleMapsUrl ||
    vendor.googleMapsUrl ||
    `https://www.google.com/maps/search/?api=1&query=${encodeURIComponent(
      `${vendor.name} ${loyalty.address || vendor.area} ${vendor.city}`
    )}`;
  const googleReviewLink = loyalty.googleReviewUrl || vendor.googleReviewUrl || googleMapsDirectionsUrl;

  const activeBranch = useMemo(() => {
    const branches = loyalty.branches || [];
    return branches.find((b) => b.id === selectedBranchId) || branches[0] || null;
  }, [loyalty.branches, selectedBranchId]);

  const handleDetectNearestBranch = () => {
    const branchesWithCoords = (loyalty.branches || []).filter(
      (b) => typeof b.lat === 'number' && typeof b.lng === 'number'
    );
    if (branchesWithCoords.length === 0) {
      onToast('Select your branch from the dropdown — GPS coordinates have not been added yet.');
      return;
    }
    if (!navigator.geolocation) {
      onToast('Geolocation is not supported on this browser.');
      return;
    }
    setDetectingBranch(true);
    navigator.geolocation.getCurrentPosition(
      (pos) => {
        let nearest = branchesWithCoords[0];
        let minKm = haversineKm(pos.coords.latitude, pos.coords.longitude, nearest.lat!, nearest.lng!);
        for (const b of branchesWithCoords.slice(1)) {
          const dist = haversineKm(pos.coords.latitude, pos.coords.longitude, b.lat!, b.lng!);
          if (dist < minKm) {
            minKm = dist;
            nearest = b;
          }
        }
        setSelectedBranchId(nearest.id);
        setDetectedDistanceKm(Math.round(minKm * 10) / 10);
        setDetectingBranch(false);
        onToast(`GPS matched nearest branch: ${nearest.name} (${minKm.toFixed(1)} km away)`);
      },
      () => {
        setDetectingBranch(false);
        onToast('Location access denied — you can pick your branch manually.');
      },
      { enableHighAccuracy: true, timeout: 8000 }
    );
  };

  const handleRequestStampAtCounter = async () => {
    if (!getWalletBearerToken()) {
      onToast('Sign in with WhatsApp OTP first to request your stamp.');
      onOpenWalletForOutlet(vendor.slug);
      return;
    }
    setRequestingStamp(true);
    try {
      const billVal = stampBillInr.trim() ? Number(stampBillInr) : undefined;
      await requestOutletStamp({
        vendorId: vendor.id,
        branchId: activeBranch?.id,
        stampsRequested: 1,
        billAmountInr: billVal && billVal > 0 ? billVal : undefined,
      });
      setStampRequestedDone(true);
      setStampBillInr('');
      onToast(
        `Stamp request sent to ${activeBranch?.name || vendor.name}'s counter! Cashier can approve in 1 tap.`
      );
    } catch (err) {
      onToast(err instanceof Error ? err.message : 'Could not send stamp request.');
    } finally {
      setRequestingStamp(false);
    }
  };

  const handleJoinRewards = async () => {
    if (!getWalletBearerToken()) {
      onOpenWalletForOutlet(vendor.slug);
      return;
    }
    setJoining(true);
    try {
      await joinOutletLoyaltyCard(vendor.id);
      setFollowing(true);
      onToast(`Joined ${vendor.name} Rewards! Opening your wallet.`);
      onOpenWalletForOutlet(vendor.slug);
    } catch (err) {
      onToast(err instanceof Error ? err.message : 'Could not join loyalty card.');
    } finally {
      setJoining(false);
    }
  };

  const handleToggleFollow = async () => {
    if (!getWalletBearerToken()) {
      onToast('Sign in to your WhatsApp Wallet to follow outlets.');
      onOpenWalletForOutlet(vendor.slug);
      return;
    }
    try {
      const res = await toggleFollowOutlet(vendor.id);
      setFollowing(res.following);
      onToast(res.following ? `Following ${vendor.name}` : `Unfollowed ${vendor.name}`);
    } catch (err) {
      onToast(err instanceof Error ? err.message : 'Could not update follow status.');
    }
  };

  const handleReviewSubmit = async (e: FormEvent) => {
    e.preventDefault();
    if (!authUser) {
      onRequestSignIn();
      return;
    }
    if (reviewText.trim().length < 6) {
      onToast('Please write a short review (at least 6 characters).');
      return;
    }
    setSubmittingReview(true);
    try {
      await createReviewInCloud(vendor.id, authUser, {
        rating: reviewRating,
        eventType: foodCategory,
        comment: reviewText.trim(),
      });
      setReviewText('');
      onToast('Thank you! Your verified review has been published.');
    } catch (err) {
      onToast(err instanceof Error ? err.message : 'Could not submit review.');
    } finally {
      setSubmittingReview(false);
    }
  };

  const handleRedeemCatalogReward = async (rewardId: string, title: string) => {
    if (!getWalletBearerToken()) {
      onToast('Sign in to your WhatsApp Wallet first to redeem points rewards.');
      onOpenWalletForOutlet(vendor.slug);
      return;
    }
    setRedeemingRewardId(rewardId);
    try {
      const res = await redeemPointsCatalogReward({ vendorId: vendor.id, rewardId });
      onToast(`Redeemed "${title}"! Voucher ${res.voucher.code} saved in your Wallet.`);
      const refreshed = await fetchPublicOutletLoyalty(vendor.slug);
      if (refreshed.outlet) setLoyalty(refreshed.outlet);
    } catch (err) {
      onToast(err instanceof Error ? err.message : 'Could not redeem points reward.');
    } finally {
      setRedeemingRewardId(null);
    }
  };

  const handleSubmitListingReport = async (e: FormEvent) => {
    e.preventDefault();
    if (reportDetails.trim().length < 8) {
      onToast('Please share a brief note (at least 8 characters).');
      return;
    }
    setSubmittingReport(true);
    try {
      await submitDirectoryListingReport({
        vendorId: vendor.id,
        vendorSlug: vendor.slug,
        vendorName: vendor.name,
        reason: reportReason,
        details: reportDetails.trim(),
        reporterContact: reportContact.trim() || undefined,
      });
      setReportSubmitted(true);
      setReportDetails('');
      setReportContact('');
      onToast('Thank you! Your report has been sent to the FindMyBites moderation team.');
    } catch (err) {
      onToast(err instanceof Error ? err.message : 'Could not submit listing report.');
    } finally {
      setSubmittingReport(false);
    }
  };

  return (
    <div className="min-h-screen bg-background text-foreground">
      {/* Top Bar */}
      <div className="sticky top-0 z-40 border-b border-border bg-background/95 backdrop-blur-md">
        <div className="mx-auto flex h-16 max-w-[1280px] items-center justify-between gap-4 px-4 sm:px-6 lg:px-8">
          <button
            type="button"
            onClick={onBackDiscover}
            className="inline-flex min-h-[40px] cursor-pointer items-center gap-1.5 rounded-lg border border-border bg-card px-3 text-xs font-semibold text-foreground hover:border-brand hover:text-brand whitespace-nowrap shrink-0"
          >
            <ArrowLeft className="size-3.5" aria-hidden="true" />
            <span>Discover Outlets</span>
          </button>

          <div className="flex items-center gap-2 shrink-0">
            <button
              type="button"
              onClick={handleToggleFollow}
              className={`inline-flex min-h-[40px] cursor-pointer items-center gap-1.5 rounded-lg border px-3 text-xs font-semibold transition-colors whitespace-nowrap shrink-0 ${
                following
                  ? 'border-rose-500/40 bg-rose-500/10 text-rose-600 dark:text-rose-400'
                  : 'border-border bg-card text-foreground hover:border-brand'
              }`}
            >
              <Heart className={`size-3.5 ${following ? 'fill-current' : ''}`} aria-hidden="true" />
              <span>{following ? 'Following' : 'Follow Outlet'}</span>
            </button>
            <button
              type="button"
              onClick={() => onOpenWalletForOutlet(vendor.slug)}
              className="inline-flex min-h-[40px] cursor-pointer items-center gap-1.5 rounded-lg bg-brand px-3.5 text-xs font-semibold text-brand-foreground hover:bg-brand-hover whitespace-nowrap shrink-0"
            >
              <Wallet className="size-3.5" aria-hidden="true" />
              <span>Open Wallet</span>
            </button>
          </div>
        </div>
      </div>

      {/* Outlet Hero Header */}
      <section className="relative border-b border-border bg-card">
        <div className="relative h-56 w-full overflow-hidden bg-secondary sm:h-72">
          <img
            src={vendor.image}
            alt={vendor.name}
            referrerPolicy="no-referrer"
            className="h-full w-full object-cover"
          />
          <div className="absolute inset-0 bg-gradient-to-t from-black/80 via-black/35 to-transparent" />
          <div className="absolute bottom-5 left-0 right-0 mx-auto max-w-[1280px] px-4 sm:px-6 lg:px-8">
            <div className="flex items-end gap-4">
              {vendor.logo ? (
                <img
                  src={vendor.logo}
                  alt={`${vendor.name} logo`}
                  referrerPolicy="no-referrer"
                  className="size-16 rounded-2xl border-2 border-white/80 bg-white p-1.5 object-contain shadow-md sm:size-20"
                />
              ) : (
                <div className="grid size-16 place-items-center rounded-2xl border-2 border-white/80 bg-brand text-brand-foreground shadow-md sm:size-20">
                  <UtensilsCrossed className="size-7" aria-hidden="true" />
                </div>
              )}
              <div className="min-w-0 text-white">
                <p className="text-xs font-medium text-white/85">
                  {foodCategory} · {vendor.area || vendor.city}, {vendor.city}
                  {loyalty.pincode ? ` - ${loyalty.pincode}` : ''}
                </p>
                <h1 className="mt-0.5 truncate text-2xl font-extrabold tracking-tight sm:text-3xl">
                  {vendor.name}
                </h1>
              </div>
            </div>
          </div>
        </div>

        {/* Essential Outlet Details Bar */}
        <div className="mx-auto flex max-w-[1280px] flex-wrap items-center justify-between gap-4 px-4 py-4 sm:px-6 lg:px-8">
          <div className="flex flex-wrap items-center gap-x-5 gap-y-2 text-xs text-muted-foreground">
            <span className="inline-flex items-center gap-1.5">
              <MapPin className="size-3.5 text-brand" aria-hidden="true" />
              <span>{loyalty.address || `${vendor.area || vendor.city}, ${vendor.city}`}</span>
            </span>
            {loyalty.hours && (
              <span className="inline-flex items-center gap-1.5">
                <Clock className="size-3.5 text-brand" aria-hidden="true" />
                <span>{loyalty.hours}</span>
              </span>
            )}
            {whatsappDigits && (
              <a
                href={`tel:+${whatsappDigits.startsWith('91') ? whatsappDigits : `91${whatsappDigits}`}`}
                className="inline-flex items-center gap-1.5 font-medium text-foreground hover:text-brand"
              >
                <Phone className="size-3.5 text-brand" aria-hidden="true" />
                <span className="tabular-nums">+{whatsappDigits.startsWith('91') ? whatsappDigits : `91${whatsappDigits}`}</span>
              </a>
            )}
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <a
              href={googleMapsDirectionsUrl}
              target="_blank"
              rel="noopener noreferrer"
              className="inline-flex min-h-[40px] items-center gap-1.5 rounded-xl border border-border bg-background px-3.5 text-xs font-semibold text-foreground hover:border-brand hover:text-brand whitespace-nowrap"
            >
              <MapPin className="size-3.5 text-brand" aria-hidden="true" />
              <span>Directions</span>
              <ExternalLink className="size-3" aria-hidden="true" />
            </a>
            {whatsappDigits && (
              <a
                href={`https://wa.me/${whatsappDigits.startsWith('91') ? whatsappDigits : `91${whatsappDigits}`}?text=${encodeURIComponent(
                  `Hi ${vendor.name}, I saw your menu on FindMyBites and would like to order / book a table.`
                )}`}
                target="_blank"
                rel="noopener noreferrer"
                className="inline-flex min-h-[40px] items-center gap-1.5 rounded-xl bg-emerald-600 px-3.5 text-xs font-semibold text-white hover:bg-emerald-700 whitespace-nowrap"
              >
                <MessageCircle className="size-3.5" aria-hidden="true" />
                <span>WhatsApp Order / Book</span>
              </a>
            )}
          </div>
        </div>
      </section>

      {/* Unified Druto-style QR Scan Bar: GPS Branch Selector + Instant Section Tabs */}
      <div className="border-b border-border bg-card/60">
        <div className="mx-auto flex max-w-[1280px] flex-wrap items-center justify-between gap-3 px-4 py-3 sm:px-6 lg:px-8">
          <div className="flex flex-wrap items-center gap-2 text-xs">
            <span className="inline-flex items-center gap-1 font-semibold text-foreground">
              <MapPin className="size-3.5 text-brand" aria-hidden="true" />
              <span>Branch:</span>
            </span>
            {(loyalty.branches || []).length > 1 ? (
              <select
                value={activeBranch?.id || 'main'}
                onChange={(e) => {
                  setSelectedBranchId(e.target.value);
                  setDetectedDistanceKm(null);
                }}
                className="h-8 rounded-lg border border-input bg-background px-2.5 text-xs font-semibold text-foreground"
              >
                {loyalty.branches.map((b) => (
                  <option key={b.id} value={b.id}>
                    {b.name} ({b.locality})
                  </option>
                ))}
              </select>
            ) : (
              <span className="font-medium text-muted-foreground">
                {activeBranch?.name || `${vendor.name} — Main Outlet`}
              </span>
            )}
            {detectedDistanceKm !== null && (
              <span className="font-mono text-[11px] font-semibold text-emerald-700 dark:text-emerald-400">
                · {detectedDistanceKm} km away
              </span>
            )}
            {(loyalty.branches || []).some(
              (b) => typeof b.lat === 'number' && typeof b.lng === 'number'
            ) && (
              <button
                type="button"
                disabled={detectingBranch}
                onClick={handleDetectNearestBranch}
                className="inline-flex cursor-pointer items-center gap-1 rounded-lg border border-border bg-background px-2.5 py-1 text-[11px] font-semibold text-foreground hover:border-brand hover:text-brand"
              >
                <Navigation className="size-3 text-brand" aria-hidden="true" />
                <span>{detectingBranch ? 'Locating...' : 'Auto-Detect Branch'}</span>
              </button>
            )}
          </div>

          <div className="inline-flex items-center gap-1 rounded-xl border border-border bg-secondary p-1 text-xs">
            {(
              [
                { id: 'all', label: 'All' },
                { id: 'rewards', label: 'Stamps & Scratch' },
                { id: 'menu', label: 'Digital Menu' },
                { id: 'reviews', label: 'Reviews' },
              ] as const
            ).map((t) => (
              <button
                key={t.id}
                type="button"
                onClick={() => setScanTab(t.id)}
                className={`min-h-[32px] cursor-pointer rounded-lg px-3 font-semibold transition-colors whitespace-nowrap ${
                  scanTab === t.id
                    ? 'bg-background text-foreground shadow-sm'
                    : 'text-muted-foreground hover:text-foreground'
                }`}
              >
                {t.label}
              </button>
            ))}
          </div>
        </div>
      </div>

      <main className="mx-auto max-w-[1280px] space-y-10 px-4 py-8 sm:px-6 lg:px-8">
        {/* Active Offers & Time-Bound Flash Deals */}
        {(scanTab === 'all' || scanTab === 'rewards') && activeFlashDeals.length > 0 && (
          <section>
            <div className="flex items-center justify-between gap-2">
              <h2 className="text-lg font-bold text-foreground">Live Time-Bound Flash Deals</h2>
              <span className="text-xs text-muted-foreground">Auto-expires when countdown hits zero</span>
            </div>
            <div className="mt-4 grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
              {activeFlashDeals.map((deal) => (
                <div
                  key={deal.id}
                  className="flex flex-col justify-between rounded-2xl border border-brand-border bg-brand-soft/35 p-5"
                >
                  <div>
                    <div className="flex items-center justify-between gap-2">
                      <span className="font-mono text-sm font-extrabold text-brand">
                        {deal.discountLabel}
                      </span>
                      <span className="inline-flex items-center gap-1 font-mono text-xs font-semibold text-foreground tabular-nums">
                        <Clock className="size-3.5 text-brand" aria-hidden="true" />
                        {formatCountdown(deal.endsAtIso, nowMs)}
                      </span>
                    </div>
                    <h3 className="mt-2 text-base font-bold text-foreground">{deal.title}</h3>
                    {deal.description && (
                      <p className="mt-1 text-xs leading-relaxed text-muted-foreground">
                        {deal.description}
                      </p>
                    )}
                  </div>
                  <div className="mt-4 flex items-center justify-between border-t border-brand-border/60 pt-3 text-xs">
                    {deal.code ? (
                      <span className="font-mono font-bold text-foreground">Code: {deal.code}</span>
                    ) : (
                      <span className="text-muted-foreground">Show at counter</span>
                    )}
                    <button
                      type="button"
                      onClick={handleJoinRewards}
                      className="cursor-pointer font-semibold text-brand hover:underline"
                    >
                      Claim in Wallet
                    </button>
                  </div>
                </div>
              ))}
            </div>
          </section>
        )}

        {/* Active Loyalty Programmes & Play & Win + 1-Tap Counter Stamp Request */}
        {(scanTab === 'all' || scanTab === 'rewards') && (
        <section className="rounded-2xl border border-border bg-card p-6">
          <div className="flex flex-col gap-4 sm:flex-row sm:items-center sm:justify-between">
            <div>
              <p className="text-xs font-semibold text-brand">
                Digital Rewards · No App Download Required
              </p>
              <h2 className="mt-1 text-xl font-bold text-foreground">
                Loyalty Cards, Stamps &amp; Instant Win Rewards
              </h2>
            </div>
            <div className="flex flex-wrap items-center gap-2">
              <button
                type="button"
                disabled={joining}
                onClick={handleJoinRewards}
                className="inline-flex min-h-[44px] cursor-pointer items-center justify-center gap-2 rounded-xl bg-brand px-5 text-sm font-semibold text-brand-foreground hover:bg-brand-hover disabled:opacity-60 whitespace-nowrap"
              >
                <QrCode className="size-4" aria-hidden="true" />
                <span>{joining ? 'Joining...' : 'Join & Earn Rewards'}</span>
              </button>
            </div>
          </div>

          {/* 1-Tap Request Stamp at Counter Bar */}
          <div className="mt-4 flex flex-col gap-3 rounded-xl border border-brand-border bg-brand-soft/25 p-4 sm:flex-row sm:items-center sm:justify-between">
            <div>
              <p className="text-xs font-bold text-foreground">
                At the counter right now? Request your stamp in 1 tap
              </p>
              <p className="text-[11px] text-muted-foreground">
                Sends a live verification ping to {activeBranch?.name || vendor.name}&apos;s cashier
                so your stamp lands in your wallet immediately.
              </p>
            </div>
            <div className="flex flex-wrap items-center gap-2">
              <input
                type="number"
                min={0}
                value={stampBillInr}
                onChange={(e) => setStampBillInr(e.target.value)}
                placeholder="Bill ₹ (optional)"
                className="h-10 w-32 rounded-lg border border-input bg-background px-2.5 font-mono text-xs text-foreground"
              />
              <button
                type="button"
                disabled={requestingStamp || stampRequestedDone}
                onClick={handleRequestStampAtCounter}
                className="inline-flex min-h-[40px] cursor-pointer items-center gap-1.5 rounded-xl bg-foreground px-4 text-xs font-semibold text-background hover:opacity-90 disabled:opacity-60 whitespace-nowrap"
              >
                <CheckCircle2 className="size-3.5" aria-hidden="true" />
                <span>
                  {stampRequestedDone
                    ? 'Sent to Counter Queue'
                    : requestingStamp
                      ? 'Sending...'
                      : 'Request +1 Stamp'}
                </span>
              </button>
            </div>
          </div>

          <div className="mt-5 grid gap-4 md:grid-cols-2 lg:grid-cols-3">
            {activePrograms.length === 0 &&
            !loyalty.scratchCampaign?.active &&
            !loyalty.spinCampaign?.active ? (
              <div className="rounded-xl border border-border bg-background p-5 md:col-span-2 lg:col-span-3">
                <p className="text-sm font-semibold text-foreground">
                  Join {vendor.name}&apos;s Digital Wallet Club
                </p>
                <p className="mt-1 text-xs text-muted-foreground">
                  Save this outlet to your FindMyBites WhatsApp Wallet to receive digital stamp cards,
                  birthday treats, and flash deals the moment they go live.
                </p>
              </div>
            ) : (
              <>
                {activePrograms.map((prog) => (
                  <div
                    key={prog.id}
                    className="rounded-xl border border-border bg-background p-4"
                  >
                    <p className="text-xs font-medium text-brand capitalize">
                      {prog.type.replace('_', ' ')} Programme
                    </p>
                    <h3 className="mt-1 text-base font-bold text-foreground">{prog.title}</h3>
                    <p className="mt-1 text-xs text-muted-foreground">{prog.description}</p>
                    <div className="mt-3 border-t border-border pt-3 text-xs">
                      <span className="font-semibold text-foreground">Reward: </span>
                      <span className="text-emerald-700 dark:text-emerald-400 font-semibold">
                        {prog.rewardTitle}
                      </span>
                      <span className="text-muted-foreground tabular-nums">
                        {' '}
                        (at {prog.targetCount} {prog.type === 'points' ? 'pts' : prog.type})
                      </span>
                    </div>
                  </div>
                ))}

                {loyalty.scratchCampaign?.active && (
                  <div className="rounded-xl border border-border bg-background p-4">
                    <div className="flex items-center gap-1.5 text-xs font-semibold text-brand">
                      <Ticket className="size-3.5" aria-hidden="true" />
                      <span>Scratch &amp; Win Live</span>
                    </div>
                    <h3 className="mt-1 text-base font-bold text-foreground">
                      {loyalty.scratchCampaign.title}
                    </h3>
                    <p className="mt-1 text-xs text-muted-foreground">
                      {loyalty.scratchCampaign.subtitle || 'Scratch your digital card in the wallet for instant verified vouchers.'}
                    </p>
                    <button
                      type="button"
                      onClick={() => onOpenWalletForOutlet(vendor.slug)}
                      className="mt-3 cursor-pointer text-xs font-semibold text-brand hover:underline"
                    >
                      Play in Wallet →
                    </button>
                  </div>
                )}

                {loyalty.spinCampaign?.active && (
                  <div className="rounded-xl border border-border bg-background p-4">
                    <div className="flex items-center gap-1.5 text-xs font-semibold text-brand">
                      <Sparkles className="size-3.5" aria-hidden="true" />
                      <span>Spin-the-Wheel Live</span>
                    </div>
                    <h3 className="mt-1 text-base font-bold text-foreground">
                      {loyalty.spinCampaign.title}
                    </h3>
                    <p className="mt-1 text-xs text-muted-foreground">
                      {loyalty.spinCampaign.subtitle || 'Spin the wheel in your FindMyBites Wallet for server-verified rewards.'}
                    </p>
                    <button
                      type="button"
                      onClick={() => onOpenWalletForOutlet(vendor.slug)}
                      className="mt-3 cursor-pointer text-xs font-semibold text-brand hover:underline"
                    >
                      Spin in Wallet →
                    </button>
                  </div>
                )}
              </>
            )}
          </div>

          {/* Points Reward Catalogue */}
          {activeRewardCatalogue.length > 0 && (
            <div className="mt-6 border-t border-border pt-5">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div>
                  <h3 className="text-base font-bold text-foreground">
                    Points Reward Catalogue
                  </h3>
                  <p className="text-xs text-muted-foreground">
                    Redeem your points directly for instant counter vouchers
                  </p>
                </div>
                <span className="text-xs font-semibold text-brand">
                  {activeRewardCatalogue.length} perks available
                </span>
              </div>
              <div className="mt-3 grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
                {activeRewardCatalogue.map((item) => (
                  <div
                    key={item.id}
                    className="flex flex-col justify-between rounded-xl border border-border bg-background p-4"
                  >
                    <div>
                      <div className="flex items-center justify-between gap-2 text-xs">
                        <span className="font-semibold text-emerald-700 dark:text-emerald-400">
                          {item.valueLabel}
                        </span>
                        <span className="font-mono font-extrabold text-brand tabular-nums">
                          {item.pointsCost} pts
                        </span>
                      </div>
                      <h4 className="mt-1 text-sm font-bold text-foreground">{item.title}</h4>
                      {item.description && (
                        <p className="mt-0.5 text-xs text-muted-foreground">{item.description}</p>
                      )}
                    </div>
                    <button
                      type="button"
                      disabled={redeemingRewardId === item.id}
                      onClick={() => handleRedeemCatalogReward(item.id, item.title)}
                      className="mt-3 inline-flex min-h-[36px] w-full cursor-pointer items-center justify-center gap-1.5 rounded-lg bg-foreground px-3 text-xs font-semibold text-background hover:opacity-90 disabled:opacity-50"
                    >
                      <Gift className="size-3.5" aria-hidden="true" />
                      <span>
                        {redeemingRewardId === item.id
                          ? 'Redeeming...'
                          : `Redeem for ${item.pointsCost} pts`}
                      </span>
                    </button>
                  </div>
                ))}
              </div>
            </div>
          )}
        </section>
        )}

        {/* Digital QR Menu / Food Catalogue */}
        {(scanTab === 'all' || scanTab === 'menu') && (
        <section>
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div>
              <h2 className="text-xl font-bold text-foreground">Digital QR Menu &amp; Specials</h2>
              <p className="text-xs text-muted-foreground">
                Browse prices, Veg / Non-Veg indicators, and tap to order directly on WhatsApp
              </p>
            </div>
            <div className="inline-flex rounded-xl border border-border bg-secondary p-1 text-xs">
              {(['all', 'veg', 'non-veg'] as const).map((mode) => (
                <button
                  key={mode}
                  type="button"
                  onClick={() => setVegFilter(mode)}
                  className={`min-h-[34px] cursor-pointer rounded-lg px-3 font-semibold transition-colors whitespace-nowrap ${
                    vegFilter === mode
                      ? 'bg-background text-foreground shadow-sm'
                      : 'text-muted-foreground hover:text-foreground'
                  }`}
                >
                  {mode === 'all' ? 'All Items' : mode === 'veg' ? 'Veg / Eggless' : 'Non-Veg'}
                </button>
              ))}
            </div>
          </div>

          {menuSections.length > 2 && (
            <div className="mt-4 flex items-center gap-1.5 overflow-x-auto pb-1">
              {menuSections.map((sec) => (
                <button
                  key={sec}
                  type="button"
                  onClick={() => setSelectedMenuTab(sec)}
                  className={`min-h-[36px] cursor-pointer rounded-lg px-3.5 text-xs font-semibold transition-colors whitespace-nowrap shrink-0 ${
                    selectedMenuTab === sec
                      ? 'bg-foreground text-background'
                      : 'bg-secondary text-muted-foreground hover:text-foreground'
                  }`}
                >
                  {sec}
                </button>
              ))}
            </div>
          )}

          {filteredProducts.length === 0 ? (
            <div className="mt-4 rounded-2xl border border-border bg-card p-8 text-center text-sm text-muted-foreground">
              No menu items match this filter yet. Tap WhatsApp Order above to ask {vendor.name} for today&apos;s specials.
            </div>
          ) : (
            <div className="mt-5 grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
              {filteredProducts.map((item) => {
                const isNonVeg = item.foodType === 'non-veg';
                const orderMsg = `Hi ${vendor.name}, I'd like to order "${item.name}" from your FindMyBites QR Menu.`;
                return (
                  <div
                    key={item.id}
                    className="flex gap-3.5 rounded-2xl border border-border bg-card p-4"
                  >
                    {item.image && (
                      <img
                        src={item.image}
                        alt={item.name}
                        loading="lazy"
                        referrerPolicy="no-referrer"
                        className="size-24 shrink-0 rounded-xl object-cover bg-secondary"
                      />
                    )}
                    <div className="flex min-w-0 flex-1 flex-col justify-between">
                      <div>
                        <div className="flex items-center gap-2 text-[11px] font-semibold">
                          <span
                            className={`inline-block size-2.5 rounded-xs border ${
                              isNonVeg
                                ? 'border-rose-600 bg-rose-600'
                                : 'border-emerald-600 bg-emerald-600'
                            }`}
                            aria-hidden="true"
                          />
                          <span className={isNonVeg ? 'text-rose-600 dark:text-rose-400' : 'text-emerald-700 dark:text-emerald-400'}>
                            {isNonVeg ? 'Non-Veg' : 'Veg'}
                          </span>
                          {item.menuSection && (
                            <span className="text-muted-foreground truncate">· {item.menuSection}</span>
                          )}
                        </div>
                        <h3 className="mt-1 truncate text-sm font-bold text-foreground">
                          {item.name}
                        </h3>
                        {item.description && (
                          <p className="mt-0.5 line-clamp-2 text-xs text-muted-foreground">
                            {item.description}
                          </p>
                        )}
                      </div>
                      <div className="mt-2.5 flex items-center justify-between gap-2">
                        <span className="font-mono text-sm font-bold text-foreground tabular-nums">
                          {item.priceUsd > 0 ? formatMoney(item.priceUsd, currency) : 'Ask price'}
                        </span>
                        {whatsappDigits && (
                          <a
                            href={`https://wa.me/${whatsappDigits.startsWith('91') ? whatsappDigits : `91${whatsappDigits}`}?text=${encodeURIComponent(orderMsg)}`}
                            target="_blank"
                            rel="noopener noreferrer"
                            className="inline-flex min-h-[34px] items-center gap-1 rounded-lg bg-secondary px-2.5 text-xs font-semibold text-foreground hover:bg-brand hover:text-brand-foreground whitespace-nowrap"
                          >
                            <MessageCircle className="size-3" aria-hidden="true" />
                            <span>Order</span>
                          </a>
                        )}
                      </div>
                    </div>
                  </div>
                );
              })}
            </div>
          )}
        </section>
        )}

        {/* Google Review Booster & Verified In-App Reviews */}
        {(scanTab === 'all' || scanTab === 'reviews') && (
        <section className="grid gap-6 rounded-2xl border border-border bg-card p-6 lg:grid-cols-12">
          <div className="lg:col-span-5">
            <p className="text-xs font-semibold text-brand">Google Review Booster</p>
            <h2 className="mt-1 text-xl font-bold text-foreground">
              Loved your visit to {vendor.name}?
            </h2>
            <p className="mt-2 text-xs leading-relaxed text-muted-foreground">
              Share your experience on Google Maps to help fellow diners discover local food gems,
              and post a verified FindMyBites review below.
            </p>
            <a
              href={googleReviewLink}
              target="_blank"
              rel="noopener noreferrer"
              className="mt-4 inline-flex min-h-[44px] items-center gap-2 rounded-xl bg-foreground px-4 text-xs font-semibold text-background hover:opacity-90 whitespace-nowrap"
            >
              <Star className="size-4 fill-amber-400 text-amber-400" aria-hidden="true" />
              <span>Write a Google Maps Review</span>
              <ExternalLink className="size-3.5" aria-hidden="true" />
            </a>

            <form onSubmit={handleReviewSubmit} className="mt-6 space-y-3 border-t border-border pt-5">
              <p className="text-xs font-semibold text-foreground">Post Verified FindMyBites Review</p>
              <div className="flex items-center gap-1">
                {[1, 2, 3, 4, 5].map((star) => (
                  <button
                    key={star}
                    type="button"
                    onClick={() => setReviewRating(star)}
                    aria-label={`Rate ${star} stars`}
                    className="cursor-pointer p-1"
                  >
                    <Star
                      className={`size-5 ${
                        star <= reviewRating
                          ? 'fill-amber-400 text-amber-400'
                          : 'text-muted-foreground/40'
                      }`}
                    />
                  </button>
                ))}
              </div>
              <textarea
                rows={3}
                value={reviewText}
                onChange={(e) => setReviewText(e.target.value)}
                placeholder="What did you try? Coffee, cakes, service, ambience..."
                className="w-full rounded-xl border border-input bg-background p-3 text-xs text-foreground placeholder:text-muted-foreground focus:border-brand focus:outline-none"
              />
              <button
                type="submit"
                disabled={submittingReview}
                className="inline-flex min-h-[40px] cursor-pointer items-center gap-1.5 rounded-xl bg-brand px-4 text-xs font-semibold text-brand-foreground hover:bg-brand-hover disabled:opacity-60"
              >
                <Gift className="size-3.5" aria-hidden="true" />
                <span>{submittingReview ? 'Publishing...' : authUser ? 'Submit Review' : 'Sign In to Review'}</span>
              </button>
            </form>
          </div>

          <div className="space-y-3 lg:col-span-7">
            <h3 className="text-sm font-bold text-foreground">
              Verified Diner Reviews ({reviews.length})
            </h3>
            {reviews.length === 0 ? (
              <div className="rounded-xl border border-border bg-background p-6 text-xs text-muted-foreground">
                Be the first diner to review {vendor.name} on FindMyBites.
              </div>
            ) : (
              <div className="space-y-3">
                {reviews.slice(0, 6).map((rev) => (
                  <div
                    key={rev.id}
                    className="rounded-xl border border-border bg-background p-4"
                  >
                    <div className="flex items-center justify-between gap-2 text-xs">
                      <span className="font-semibold text-foreground">{rev.author}</span>
                      <span className="inline-flex items-center gap-1 font-mono font-semibold text-amber-500 tabular-nums">
                        <Star className="size-3.5 fill-amber-400" aria-hidden="true" />
                        {rev.rating.toFixed(1)}
                      </span>
                    </div>
                    <p className="mt-1.5 text-xs leading-relaxed text-muted-foreground">
                      {rev.comment}
                    </p>
                  </div>
                ))}
              </div>
            )}
          </div>
        </section>
        )}

        {/* Directory Listing Quality / Report Issue Footer */}
        <section className="rounded-2xl border border-border bg-card p-5">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div className="flex items-center gap-2 text-xs text-muted-foreground">
              <Flag className="size-3.5 text-muted-foreground shrink-0" aria-hidden="true" />
              <span>
                Spot an outdated menu price, wrong address, or closed outlet? Let our moderation team know.
              </span>
            </div>
            <button
              type="button"
              onClick={() => {
                setReportOpen((prev) => !prev);
                setReportSubmitted(false);
              }}
              className="inline-flex min-h-[34px] cursor-pointer items-center gap-1.5 rounded-lg border border-border bg-background px-3 text-xs font-semibold text-foreground hover:border-brand hover:text-brand whitespace-nowrap"
            >
              <Flag className="size-3" aria-hidden="true" />
              <span>{reportOpen ? 'Close Report Form' : 'Report Listing Issue'}</span>
            </button>
          </div>

          {reportOpen && (
            reportSubmitted ? (
              <p className="mt-4 rounded-xl border border-emerald-500/30 bg-emerald-500/10 p-3 text-xs font-semibold text-emerald-700 dark:text-emerald-300">
                Report received! Thank you for helping keep FindMyBites listings accurate.
              </p>
            ) : (
              <form onSubmit={handleSubmitListingReport} className="mt-4 grid gap-3 border-t border-border pt-4 sm:grid-cols-2">
                <div>
                  <label className="block text-[11px] font-semibold text-muted-foreground">
                    Issue Category
                  </label>
                  <select
                    value={reportReason}
                    onChange={(e) => setReportReason(e.target.value as DirectoryReportReason)}
                    className="mt-1 h-9 w-full rounded-lg border border-input bg-background px-2.5 text-xs text-foreground"
                  >
                    <option value="wrong_menu_or_price">Incorrect Menu or Prices</option>
                    <option value="permanently_closed">Outlet Permanently Closed</option>
                    <option value="wrong_location_or_phone">Wrong Address or Phone</option>
                    <option value="fake_or_spam">Fake or Spam Listing</option>
                    <option value="inappropriate_content">Inappropriate Content</option>
                  </select>
                </div>
                <div>
                  <label className="block text-[11px] font-semibold text-muted-foreground">
                    Your Email or Phone (optional)
                  </label>
                  <input
                    type="text"
                    value={reportContact}
                    onChange={(e) => setReportContact(e.target.value)}
                    placeholder="Optional contact for follow-up"
                    className="mt-1 h-9 w-full rounded-lg border border-input bg-background px-2.5 text-xs text-foreground"
                  />
                </div>
                <div className="sm:col-span-2">
                  <label className="block text-[11px] font-semibold text-muted-foreground">
                    Details
                  </label>
                  <textarea
                    rows={2}
                    required
                    value={reportDetails}
                    onChange={(e) => setReportDetails(e.target.value)}
                    placeholder="Tell us what needs updating or review..."
                    className="mt-1 w-full rounded-xl border border-input bg-background p-2.5 text-xs text-foreground"
                  />
                </div>
                <div className="sm:col-span-2 flex justify-end">
                  <button
                    type="submit"
                    disabled={submittingReport}
                    className="inline-flex min-h-[38px] cursor-pointer items-center gap-1.5 rounded-xl bg-foreground px-4 text-xs font-semibold text-background hover:opacity-90 disabled:opacity-50"
                  >
                    <Flag className="size-3.5" aria-hidden="true" />
                    <span>{submittingReport ? 'Submitting...' : 'Submit Listing Report'}</span>
                  </button>
                </div>
              </form>
            )
          )}
        </section>
      </main>
    </div>
  );
}
