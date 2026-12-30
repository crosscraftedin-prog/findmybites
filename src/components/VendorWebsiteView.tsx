import { FormEvent, useEffect, useMemo, useRef, useState } from 'react';
import type { User } from 'firebase/auth';
import { FindMyBitesSocialLinks } from './FindMyBitesSocialLinks';
import {
  ArrowLeft,
  BadgeCheck,
  BookOpen,
  Cake,
  Check,
  ChevronRight,
  Clock,
  Cookie,
  Copy,
  Crown,
  Edit3,
  ExternalLink,
  Eye,
  Flag,
  Globe2,
  Heart,
  Image as ImageIcon,
  Instagram,
  KeyRound,
  LayoutGrid,
  Link2,
  List,
  LogIn,
  MapPin,
  MessageCircle,
  Minus,
  Navigation,
  Package,
  PauseCircle,
  Plus,
  QrCode,
  Share2,
  ShieldCheck,
  ShoppingBag,
  Sparkles,
  Star,
  Trash2,
  UtensilsCrossed,
  X,
} from 'lucide-react';
import { buildBrandThemeCssVars } from '../utils/brandColorExtractor';
import {
  BookingEnquiry,
  CloudVendorMetric,
  CurrencyCode,
  SiteSettings,
  Vendor,
  VendorProduct,
  VendorProductVariant,
  VendorReview,
  buildWhatsAppUrl,
  formatMoney,
  getBalloonColorSwatchHex,
  getCustomBuilderModeConfig,
  getEffectiveProductColorOptions,
  getVendorAllCategories,
  getVendorCoverageLabel,
  getVendorCoveredStatesList,
  getVendorLocationSwitcherOptions,
  getVendorQuickTags,
  getVendorStartingPriceLabel,
  getVendorStartingPriceUnit,
  isCustomBuilderActive,
  isPaidPlanTier,
  isVendorFssaiVerified,
  localizeProductNameForLocation,
  sanitizeSafeHttpUrl,
  suggestBuilderModeForCategory,
  vendorCoversState,
} from '../data/vendors';
import {
  createReviewInCloud,
  deleteReviewInCloud,
  replyToReviewInCloud,
  reportStoreInCloud,
  subscribeVendorMetric,
  subscribeVendorReviews,
} from '../services/firestoreService';
import { STORE_REPORT_REASONS } from '../utils/vendorValidation';
import { DirectOrderCheckoutModal } from './DirectOrderCheckoutModal';
import { FoodTypeBadge, FoodTypeIcon } from './FoodTypeBadge';
import { ProductShareModal } from './ProductShareModal';
import { PromoCardModal } from './PromoCardModal';
import { QrPosterModal } from './QrPosterModal';
import { ShopBuyNowModal } from './ShopBuyNowModal';
import {
  StorefrontDesktopSidebar,
  StorefrontMobileFilterControls,
} from './StorefrontFilterSidebar';
import { VendorCustomBoxBuilder } from './VendorCustomBoxBuilder';
import {
  ComposedCookieBoxPayload,
  CookieBoxBuilder,
} from './CookieBoxBuilder';
import {
  ComposedSnackBoxPayload,
  SnackBoxBuilder,
} from './SnackBoxBuilder';
import { CustomCakeBuilder } from './CustomCakeBuilder';
import {
  ComposedCustomCakePayload,
  vendorHasCustomCakeDesigner,
} from '../utils/cakeDesigner';
import { LetterTileMenuBoard } from './TactileStorefrontElements';
import {
  getVendorCookieFlavors,
  isCookieFocusedStore,
  vendorHasCookieBoxBuilder,
} from '../utils/cookieBox';
import {
  getVendorSnackBoxItems,
  isSnackBoxFocusedStore,
  vendorHasSnackBoxBuilder,
} from '../utils/snackBox';
import { humanizeSeoSegment, slugifySeoSegment } from '../utils/seoDirectory';
import {
  computeVendorStartingPriceUsd,
  filterPublicVendorProducts,
  getConfirmedAdvanceNoticeHours,
  getEffectiveVendorDescription,
  getEffectiveVendorTagline,
  getSpecificServiceAreas,
  isProductPriceUnconfirmed,
  isVendorVerified,
} from '../utils/vendorCatalogRules';
import {
  isGenericFallbackCoords,
  normalizeLocationDisplay,
} from '../utils/locationNormalization';
import {
  DEFAULT_STOREFRONT_FILTER_STATE,
  type StorefrontFilterState,
  type StorefrontSortKey,
  buildStorefrontCategories,
  buildStorefrontDietaryTags,
  buildStorefrontPriceBuckets,
  countActiveStorefrontFilters,
  filterAndSortStorefrontProducts,
  shouldShowStorefrontSidebar,
} from '../utils/storefrontCatalog';

const STATE_SLUGS_SKIP_LOCALITY = new Set([
  'telangana',
  'andhra-pradesh',
  'maharashtra',
  'karnataka',
  'tamil-nadu',
  'uttar-pradesh',
  'delhi-ncr',
  'kerala',
  'west-bengal',
  'gujarat',
  'rajasthan',
]);

export interface VendorMetrics {
  views: number;
  whatsappClicks: number;
}

interface VendorWebsiteViewProps {
  vendor: Vendor | null;
  currency: CurrencyCode;
  isSaved: boolean;
  metrics?: VendorMetrics;
  browsingLocation?: string;
  selectedState?: string;
  onChangeSelectedState?: (nextState: string) => void;
  user?: User | null;
  canEdit?: boolean;
  onSignIn?: () => Promise<void>;
  onEditStorefront?: (vendor: Vendor) => void;
  onOpenBioLink?: (vendor: Vendor) => void;
  onNavigateSeoPath?: (path: string) => void;
  relatedVendors?: Vendor[];
  onSelectVendor?: (vendor: Vendor) => void;
  onClose: () => void;
  onToggleSave: (vendorId: string) => void;
  onCreateBooking: (booking: BookingEnquiry) => void;
  onOpenBookings: () => void;
  onTrackWhatsAppClick?: (vendorId: string) => void;
  onTrackShare?: (vendorId: string) => void;
  razorpayLive?: boolean;
  siteSettings?: SiteSettings;
  leadModeActive?: boolean;
  allowDirectOrderingOnLeadMode?: boolean;
  onGetQuote?: (vendor: Vendor, prefillItem?: string, productId?: string) => void;
  onClaimStore?: (vendor: Vendor) => void;
}

export function VendorWebsiteView({
  vendor: rawVendor,
  currency,
  isSaved,
  metrics,
  browsingLocation,
  selectedState,
  onChangeSelectedState,
  user,
  canEdit = false,
  onSignIn,
  onEditStorefront,
  onOpenBioLink,
  onNavigateSeoPath,
  relatedVendors = [],
  onSelectVendor,
  onClose,
  onToggleSave,
  onCreateBooking,
  onOpenBookings,
  onTrackWhatsAppClick,
  onTrackShare,
  razorpayLive = false,
  siteSettings,
  leadModeActive = false,
  allowDirectOrderingOnLeadMode = false,
  onGetQuote,
  onClaimStore,
}: VendorWebsiteViewProps) {
  const vendor = useMemo<Vendor | null>(() => {
    if (!rawVendor) return null;
    const publicProducts = filterPublicVendorProducts(rawVendor.products);
    const computedStartingPriceUsd = computeVendorStartingPriceUsd({ products: publicProducts });
    return {
      ...rawVendor,
      products: publicProducts,
      startingPriceUsd: computedStartingPriceUsd,
    };
  }, [rawVendor]);
  const confirmedAdvanceNoticeHours = getConfirmedAdvanceNoticeHours(vendor?.orderingConfig);
  const [selectedProductId, setSelectedProductId] = useState<string>('');
  const [activeLocationLabel, setActiveLocationLabel] = useState<string>('');
  const lastInternalStateRef = useRef<string | null>(null);
  const [selectedVariants, setSelectedVariants] = useState<Record<string, string>>({});
  const [buyNowTarget, setBuyNowTarget] = useState<{
    product: VendorProduct;
    variantIndex?: number;
  } | null>(null);
  const [selectedColorsByProduct, setSelectedColorsByProduct] = useState<Record<string, string[]>>({});
  const [catalogView, setCatalogView] = useState<
    'builder' | 'cookie-box' | 'snack-box' | 'cake-designer' | 'catalog'
  >('catalog');
  const [customCookieBoxes, setCustomCookieBoxes] = useState<
    Array<{
      key: string;
      product: VendorProduct;
      displayName: string;
      unitPriceUsd: number;
      qty: number;
      minQty?: number;
    }>
  >([]);
  const [showIndividualInPackages, setShowIndividualInPackages] = useState(false);
  const [catalogFilters, setCatalogFilters] = useState<StorefrontFilterState>(
    DEFAULT_STOREFRONT_FILTER_STATE
  );
  const [mobileFilterOpen, setMobileFilterOpen] = useState(false);
  const [menuDisplayStyle, setMenuDisplayStyle] = useState<'grid' | 'board'>('grid');
  const [qrMenuMode, setQrMenuMode] = useState<boolean>(false);
  const [checkoutOpen, setCheckoutOpen] = useState<boolean>(false);
  const [basket, setBasket] = useState<Record<string, number>>({});
  const [qtyDrafts, setQtyDrafts] = useState<Record<string, string>>({});
  const [basketExpanded, setBasketExpanded] = useState(false);
  const [qrOpen, setQrOpen] = useState(false);
  const [promoCardOpen, setPromoCardOpen] = useState(false);
  const [shareProductTarget, setShareProductTarget] = useState<{
    product: VendorProduct;
    variant: VendorProductVariant | null;
  } | null>(null);
  const [lightboxImg, setLightboxImg] = useState<string | null>(null);
  const [copiedLink, setCopiedLink] = useState(false);
  const [customerName, setCustomerName] = useState('');
  const [customerEmail, setCustomerEmail] = useState('');
  const [eventDate, setEventDate] = useState('2026-12-18');
  const [guests, setGuests] = useState(80);
  const [notes, setNotes] = useState('');
  const [submittedRef, setSubmittedRef] = useState<string | null>(null);

  // Cloud reviews & live metrics
  const [cloudReviews, setCloudReviews] = useState<VendorReview[]>([]);
  const [reviewsLoaded, setReviewsLoaded] = useState(false);
  const [cloudMetric, setCloudMetric] = useState<CloudVendorMetric | null>(null);
  const [reviewRating, setReviewRating] = useState(5);
  const [reviewEventType, setReviewEventType] = useState('Birthday Party');
  const [reviewOrderRef, setReviewOrderRef] = useState('');
  const [reviewToken, setReviewToken] = useState('');
  const [reviewAuthorName, setReviewAuthorName] = useState('');
  const [reviewAuthorPhone, setReviewAuthorPhone] = useState('');
  const [reviewComment, setReviewComment] = useState('');
  const [submittingReview, setSubmittingReview] = useState(false);
  const [reviewStatus, setReviewStatus] = useState<string | null>(null);
  const [reviewError, setReviewError] = useState<string | null>(null);
  const [replyingReviewId, setReplyingReviewId] = useState<string | null>(null);
  const [replyDraft, setReplyDraft] = useState('');
  const [submittingReply, setSubmittingReply] = useState(false);
  const [replyFeedback, setReplyFeedback] = useState<Record<string, string>>({});
  const [reportOpen, setReportOpen] = useState(false);
  const [reportReason, setReportReason] = useState<string>(STORE_REPORT_REASONS[0]);
  const [reportDetails, setReportDetails] = useState('');
  const [reportContact, setReportContact] = useState('');
  const [reportSubmitting, setReportSubmitting] = useState(false);
  const [reportDone, setReportDone] = useState(false);
  const [reportError, setReportError] = useState<string | null>(null);

  useEffect(() => {
    if (vendor) {
      const params =
        typeof window !== 'undefined' ? new URLSearchParams(window.location.search) : null;
      const itemParam = params?.get('item') ?? null;
      const locParam = params?.get('location')?.trim() || params?.get('state')?.trim() || '';
      const menuModeParam = params?.get('menu') === '1' || params?.get('mode') === 'menu';
      const deepLinkedProduct = itemParam
        ? vendor.products.find((p) => p.id === itemParam)
        : undefined;

      const resolvedInitialLoc =
        locParam ||
        (selectedState && selectedState !== 'All' && vendorCoversState(vendor, selectedState)
          ? selectedState
          : browsingLocation?.split(',')[0]?.trim() || vendor.city || vendor.state);
      setActiveLocationLabel(resolvedInitialLoc);

      const viewParam = params?.get('view')?.trim().toLowerCase() || '';
      const usesVisualSnackBox = isSnackBoxFocusedStore(vendor);
      setSelectedProductId(deepLinkedProduct?.id ?? vendor.products[0]?.id ?? '');
      setCatalogView(
        viewParam === 'cake-designer' && vendorHasCustomCakeDesigner(vendor)
          ? 'cake-designer'
          : viewParam === 'cookie-box' && vendorHasCookieBoxBuilder(vendor)
            ? 'cookie-box'
            : viewParam === 'snack-box' && vendorHasSnackBoxBuilder(vendor)
              ? 'snack-box'
              : deepLinkedProduct || menuModeParam
                ? 'catalog'
                : usesVisualSnackBox
                  ? 'snack-box'
                  : isCustomBuilderActive(vendor) && vendor.products.some((p) => !p.isPackage)
                    ? 'builder'
                    : isCookieFocusedStore(vendor)
                      ? 'cookie-box'
                      : 'catalog'
      );
      setCatalogFilters(DEFAULT_STOREFRONT_FILTER_STATE);
      setMobileFilterOpen(false);
      setMenuDisplayStyle('grid');
      setShowIndividualInPackages(Boolean(deepLinkedProduct && !deepLinkedProduct.isPackage));
      setQrMenuMode(menuModeParam);
      setCheckoutOpen(false);
      setSelectedVariants({});
      setSelectedColorsByProduct({});
      setBasket({});
      setCustomCookieBoxes([]);
      setQtyDrafts({});
      setBasketExpanded(false);
      setQrOpen(false);
      setPromoCardOpen(false);
      setShareProductTarget(null);
      setLightboxImg(null);
      setSubmittedRef(null);
      setCopiedLink(false);
      setNotes('');
      const reviewRefParam = params?.get('reviewRef')?.trim() || '';
      const reviewTokenParam = params?.get('reviewToken')?.trim() || '';
      setReviewComment('');
      setReviewOrderRef(reviewRefParam);
      setReviewToken(reviewTokenParam);
      setReviewAuthorName('');
      setReviewStatus(null);
      setReviewError(null);
      setReplyingReviewId(null);
      setReplyDraft('');
      setReplyFeedback({});
      setReportOpen(false);
      setReportReason(STORE_REPORT_REASONS[0]);
      setReportDetails('');
      setReportContact('');
      setReportDone(false);
      setReportError(null);

      if (deepLinkedProduct) {
        const scrollTimer = window.setTimeout(() => {
          const el = document.getElementById(`vendor-product-${deepLinkedProduct.id}`);
          el?.scrollIntoView({ behavior: 'smooth', block: 'center' });
        }, 220);
        return () => window.clearTimeout(scrollTimer);
      }
      if (reviewTokenParam || (typeof window !== 'undefined' && window.location.hash === '#reviews')) {
        const scrollTimer = window.setTimeout(() => {
          const el = document.getElementById('reviews');
          el?.scrollIntoView({ behavior: 'smooth', block: 'start' });
        }, 260);
        return () => window.clearTimeout(scrollTimer);
      }
    }
  }, [vendor]);

  // Keep storefront display location in sync when user changes global State filter externally
  useEffect(() => {
    if (!vendor) return;
    if (lastInternalStateRef.current && selectedState === lastInternalStateRef.current) {
      lastInternalStateRef.current = null;
      return;
    }
    if (selectedState && selectedState !== 'All' && vendorCoversState(vendor, selectedState)) {
      setActiveLocationLabel(selectedState);
    } else if (selectedState === 'All') {
      setActiveLocationLabel(vendor.city || vendor.state);
    }
  }, [vendor, selectedState]);

  useEffect(() => {
    if (!vendor) {
      setCloudReviews([]);
      setReviewsLoaded(false);
      setCloudMetric(null);
      return;
    }
    setReviewsLoaded(false);
    const unsubRev = subscribeVendorReviews(vendor.id, (rows) => {
      setCloudReviews(rows);
      setReviewsLoaded(true);
    });
    const unsubMet = subscribeVendorMetric(vendor.id, setCloudMetric);
    return () => {
      unsubRev();
      unsubMet();
    };
  }, [vendor]);

  useEffect(() => {
    if (!vendor) return;
    const handleKey = (e: KeyboardEvent) => {
      if (
        e.key === 'Escape' &&
        !qrOpen &&
        !promoCardOpen &&
        !shareProductTarget &&
        !lightboxImg &&
        !checkoutOpen
      ) {
        onClose();
      }
    };
    window.addEventListener('keydown', handleKey);
    return () => window.removeEventListener('keydown', handleKey);
  }, [vendor, qrOpen, promoCardOpen, shareProductTarget, lightboxImg, checkoutOpen, onClose]);

  // Vendor structured data (JSON-LD) is managed centrally by useSeoMeta.ts to avoid duplicates.

  const getProductMinQty = (product?: VendorProduct): number =>
    product?.isPackage && product.minOrderQty && product.minOrderQty > 1
      ? Math.max(1, Math.min(5000, Math.round(product.minOrderQty)))
      : 1;

  const basketItems = useMemo(() => {
    if (!vendor) return [];
    const items: Array<{
      key: string;
      product: VendorProduct;
      variantLabel?: string;
      unitPriceUsd: number;
      displayName: string;
      qty: number;
      minQty: number;
    }> = [];
    for (const [key, rawQty] of Object.entries(basket)) {
      if (!rawQty || rawQty <= 0) continue;
      const [prodId, varId] = key.split('::');
      const product = vendor.products.find((p) => p.id === prodId);
      if (!product) continue;
      const minQty = getProductMinQty(product);
      const qty = Math.max(minQty, Math.round(rawQty));
      const variant = varId ? product.variants?.find((v) => v.id === varId) : undefined;
      const unitPriceUsd = variant ? variant.priceUsd : product.priceUsd;
      const localizedBaseName = localizeProductNameForLocation(
        product.name,
        activeLocationLabel || vendor.city
      );
      const chosenColors = selectedColorsByProduct[product.id] ?? [];
      const colorTag = chosenColors.length > 0 ? ` [Colors: ${chosenColors.join(', ')}]` : '';
      const displayName = variant
        ? `${localizedBaseName} (${variant.label})${colorTag}`
        : `${localizedBaseName}${colorTag}`;
      items.push({
        key,
        product,
        variantLabel: variant?.label,
        unitPriceUsd,
        displayName,
        qty,
        minQty,
      });
    }
    for (const box of customCookieBoxes) {
      if (box.qty <= 0) continue;
      items.push({
        key: box.key,
        product: box.product,
        unitPriceUsd: box.unitPriceUsd,
        displayName: box.displayName,
        qty: box.qty,
        minQty: box.minQty ?? 1,
      });
    }
    return items;
  }, [vendor, basket, customCookieBoxes, activeLocationLabel, selectedColorsByProduct]);

  const basketTotalCount = useMemo(
    () => basketItems.reduce((sum, item) => sum + item.qty, 0),
    [basketItems]
  );

  const basketTotalUsd = useMemo(
    () => basketItems.reduce((sum, item) => sum + item.unitPriceUsd * item.qty, 0),
    [basketItems]
  );

  if (!vendor) return null;

  const hideDirectWhatsApp = leadModeActive || !vendor.whatsappNumber?.trim();
  const allowDirectOrder = !hideDirectWhatsApp || allowDirectOrderingOnLeadMode;
  const locationOptions = getVendorLocationSwitcherOptions(vendor);
  const effectiveLocationLabel = activeLocationLabel || vendor.city || vendor.state;
  const handleSelectStoreLocation = (nextValue: string) => {
    setActiveLocationLabel(nextValue);
    const matchedState =
      locationOptions.states.find((s) => s.value === nextValue)?.stateName ||
      locationOptions.cities.find((c) => c.value === nextValue)?.stateName;
    if (matchedState && onChangeSelectedState) {
      lastInternalStateRef.current = matchedState;
      onChangeSelectedState(matchedState);
    }
  };

  const activeProduct: VendorProduct | undefined =
    vendor.products.find((p) => p.id === selectedProductId) ?? vendor.products[0];
  const activeProductVariant = activeProduct?.variants?.length
    ? activeProduct.variants.find((v) => v.id === selectedVariants[activeProduct.id]) ??
      activeProduct.variants[0]
    : undefined;
  const activeProductLocalizedName = activeProduct
    ? localizeProductNameForLocation(activeProduct.name, effectiveLocationLabel)
    : '';
  const activeProductColors = activeProduct ? selectedColorsByProduct[activeProduct.id] ?? [] : [];
  const activeProductColorSuffix =
    activeProductColors.length > 0 ? ` [Colors: ${activeProductColors.join(', ')}]` : '';
  const activeProductLabel = activeProduct
    ? activeProductVariant
      ? `${activeProductLocalizedName} (${activeProductVariant.label})${activeProductColorSuffix}`
      : `${activeProductLocalizedName}${activeProductColorSuffix}`
    : '';
  const activeProductPriceUsd = activeProduct
    ? activeProductVariant
      ? activeProductVariant.priceUsd
      : activeProduct.priceUsd
    : 0;

  const quickTags = getVendorQuickTags(vendor);
  const shareUrl = `findmybites.com/v/${vendor.slug}`;
  const isFoodBuyNowStore = vendor.marketplace !== 'party';

  const openBuyNowForProduct = (product?: VendorProduct, preferredVariantId?: string) => {
    const target = product ?? activeProduct ?? vendor.products[0];
    if (target) {
      const variants = target.variants && target.variants.length > 0 ? target.variants : [];
      const chosenId = preferredVariantId ?? selectedVariants[target.id];
      const idx = chosenId ? variants.findIndex((v) => v.id === chosenId) : 0;
      setBuyNowTarget({ product: target, variantIndex: idx >= 0 ? idx : 0 });
      return;
    }
    onGetQuote?.(vendor, vendor.category);
  };

  const getMinQtyForBasketKey = (basketKey: string): number => {
    const prodId = basketKey.split('::')[0];
    const product = vendor.products.find((p) => p.id === prodId);
    return getProductMinQty(product);
  };

  const updateBasketQty = (basketKey: string, delta: number) => {
    if (basketKey.startsWith('cookie-box::') || basketKey.startsWith('snack-box::')) {
      setCustomCookieBoxes((prev) =>
        prev
          .map((box) => {
            if (box.key !== basketKey) return box;
            const minQ = box.minQty ?? 1;
            const nextQty = delta < 0 && minQ > 1 ? Math.max(minQ, box.qty + delta) : box.qty + delta;
            return { ...box, qty: Math.min(5000, Math.max(0, nextQty)) };
          })
          .filter((box) => box.qty > 0)
      );
      return;
    }
    const minQty = getMinQtyForBasketKey(basketKey);
    setBasket((prev) => {
      const currentQty = prev[basketKey] ?? 0;
      if (currentQty === 0) {
        if (delta <= 0) return prev;
        return { ...prev, [basketKey]: Math.min(5000, Math.max(minQty, delta)) };
      }
      if (delta < 0) {
        if (minQty > 1) {
          const clamped = Math.max(minQty, currentQty + delta);
          return { ...prev, [basketKey]: clamped };
        }
        const nextQty = Math.max(0, currentQty + delta);
        if (nextQty === 0) {
          const next = { ...prev };
          delete next[basketKey];
          return next;
        }
        return { ...prev, [basketKey]: nextQty };
      }
      return { ...prev, [basketKey]: Math.min(5000, Math.max(minQty, currentQty + delta)) };
    });
    setQtyDrafts((prev) => {
      if (!(basketKey in prev)) return prev;
      const next = { ...prev };
      delete next[basketKey];
      return next;
    });
  };

  const setBasketQtyExact = (basketKey: string, rawValue: number) => {
    if (basketKey.startsWith('cookie-box::') || basketKey.startsWith('snack-box::')) {
      setCustomCookieBoxes((prev) =>
        prev.map((box) => {
          if (box.key !== basketKey) return box;
          const minQ = box.minQty ?? 1;
          const clamped = Math.max(minQ, Math.min(5000, Math.round(rawValue || minQ)));
          return { ...box, qty: clamped };
        })
      );
      return;
    }
    const minQty = getMinQtyForBasketKey(basketKey);
    const clamped = Math.max(minQty, Math.min(5000, Math.round(rawValue || minQty)));
    setBasket((prev) => ({ ...prev, [basketKey]: clamped }));
    setQtyDrafts((prev) => {
      if (!(basketKey in prev)) return prev;
      const next = { ...prev };
      delete next[basketKey];
      return next;
    });
  };

  const removeBasketItem = (basketKey: string) => {
    if (basketKey.startsWith('cookie-box::') || basketKey.startsWith('snack-box::')) {
      setCustomCookieBoxes((prev) => prev.filter((box) => box.key !== basketKey));
      return;
    }
    setBasket((prev) => {
      const next = { ...prev };
      delete next[basketKey];
      return next;
    });
    setQtyDrafts((prev) => {
      if (!(basketKey in prev)) return prev;
      const next = { ...prev };
      delete next[basketKey];
      return next;
    });
  };

  const handleAddComposedCookieBox = (payload: ComposedCookieBoxPayload) => {
    const key = `cookie-box::${payload.boxSize}::${payload.displayName}`;
    setCustomCookieBoxes((prev) => {
      const existing = prev.find((b) => b.key === key);
      if (existing) {
        return prev.map((b) => (b.key === key ? { ...b, qty: Math.min(200, b.qty + 1) } : b));
      }
      return [
        ...prev,
        {
          key,
          product: payload.referenceProduct,
          displayName: payload.displayName,
          unitPriceUsd: payload.totalUsd,
          qty: 1,
          minQty: 1,
        },
      ];
    });
    setBasketExpanded(true);
  };

  const handleAddComposedSnackBox = (payload: ComposedSnackBoxPayload) => {
    const key = `snack-box::${payload.boxSize}::${payload.displayName}`;
    setCustomCookieBoxes((prev) => {
      const existing = prev.find((b) => b.key === key);
      if (existing) {
        return prev.map((b) =>
          b.key === key ? { ...b, qty: Math.min(5000, b.qty + payload.boxCount) } : b
        );
      }
      return [
        ...prev,
        {
          key,
          product: payload.referenceProduct,
          displayName: payload.displayName,
          unitPriceUsd: payload.perBoxUsd,
          qty: payload.boxCount,
          minQty: payload.boxCount,
        },
      ];
    });
    setBasketExpanded(true);
  };

  const handleAddComposedCustomCake = (payload: ComposedCustomCakePayload) => {
    if (payload.estimatedUsd === null || payload.estimatedUsd <= 0) return;
    const key = `custom-cake::${payload.flavour.id}::${payload.weight.id}::${payload.shape.id}::${payload.design.id}::${payload.eggless ? 'eggless' : 'egg'}::${payload.cakeText || 'none'}`;
    setCustomCookieBoxes((prev) => {
      const existing = prev.find((b) => b.key === key);
      if (existing) {
        return prev.map((b) => (b.key === key ? { ...b, qty: Math.min(20, b.qty + 1) } : b));
      }
      return [
        ...prev,
        {
          key,
          product: {
            ...payload.referenceProduct,
            name: payload.displayName,
            description: payload.summaryNotes,
          },
          displayName: payload.displayName,
          unitPriceUsd: payload.estimatedUsd!,
          qty: 1,
          minQty: 1,
        },
      ];
    });
    setBasketExpanded(true);
  };

  const buildBasketWhatsAppMessage = () => {
    const lines = basketItems.map(({ product, displayName, unitPriceUsd, qty }) => {
      const foodLabel =
        product.foodType === 'veg'
          ? ' [Veg]'
          : product.foodType === 'non-veg'
            ? ' [Non-Veg]'
            : '';
      const includesText =
        product.isPackage && product.includedItems && product.includedItems.length > 0
          ? ` (Includes: ${product.includedItems.join(', ')})`
          : '';
      return `• ${qty}× ${displayName}${foodLabel} (${formatMoney(unitPriceUsd * qty, currency)})${includesText}`;
    });
    return [
      `Hi ${vendor.name}, I'd like to order from your FindMyBites storefront (${shareUrl}):`,
      '',
      ...lines,
      '',
      `Estimated Total: ${formatMoney(basketTotalUsd, currency)}`,
      effectiveLocationLabel ? `Delivery Region: ${effectiveLocationLabel}` : '',
      `Event Date: ${eventDate} · Guests: ${guests}`,
      notes.trim() ? `Notes: ${notes.trim()}` : '',
      'Please confirm availability and next steps!',
    ]
      .filter(Boolean)
      .join('\n');
  };

  const handleCopyUrl = () => {
    navigator.clipboard?.writeText(`https://www.${shareUrl}`).catch(() => {});
    setCopiedLink(true);
    window.setTimeout(() => setCopiedLink(false), 2500);
  };

  const handleSubmit = (e: FormEvent) => {
    e.preventDefault();
    if (hideDirectWhatsApp) return;
    if (!activeProduct || !customerName.trim() || !customerEmail.trim()) return;

    const packageSummary =
      basketItems.length > 0
        ? basketItems.map((i) => `${i.qty}× ${i.displayName}`).join(', ')
        : activeProductLabel;

    const estimatedUsd = basketItems.length > 0 ? basketTotalUsd : activeProductPriceUsd;

    const refCode = `FMB-${Math.floor(1000 + Math.random() * 9000)}`;
    const newBooking: BookingEnquiry = {
      id: `${Date.now()}`,
      reference: refCode,
      vendorId: vendor.id,
      vendorName: vendor.name,
      vendorCity: `${vendor.city}, ${vendor.country}`,
      vendorCategory: vendor.category,
      packageName: packageSummary,
      estimatedUsd,
      eventDate,
      guests,
      customerName: customerName.trim(),
      customerEmail: customerEmail.trim(),
      notes: notes.trim(),
      createdAt: new Date().toLocaleDateString('en-US', {
        month: 'short',
        day: 'numeric',
        year: 'numeric',
      }),
      status: 'Confirmed Enquiry',
    };

    onCreateBooking(newBooking);
    setSubmittedRef(refCode);
  };

  const handleReviewSubmit = async (e: FormEvent) => {
    e.preventDefault();
    const hasInviteToken = reviewToken.trim().length > 0;
    if (!user && !hasInviteToken) {
      await onSignIn?.();
      return;
    }
    if (hasInviteToken) {
      const resolvedAuthor = (reviewAuthorName || user?.displayName || '').trim();
      if (resolvedAuthor.length < 2) {
        setReviewError('Please enter your name (at least 2 characters) to submit a review.');
        return;
      }
      const phoneDigits = reviewAuthorPhone.replace(/\D+/g, '');
      if (phoneDigits.length < 10 || phoneDigits.length > 15) {
        setReviewError(
          'Please enter the 10-digit mobile / WhatsApp number used for your order (kept private for moderation only).'
        );
        return;
      }
    }
    if (!hasInviteToken && reviewOrderRef.trim().length < 3) {
      setReviewError(
        'Please enter your FindMyBites order or booking reference (or open the verified review link sent after your order).'
      );
      return;
    }
    if (reviewComment.trim().length < 10) {
      setReviewError('Please write at least 10 characters about your order experience.');
      return;
    }
    setSubmittingReview(true);
    setReviewStatus(null);
    setReviewError(null);
    try {
      await createReviewInCloud(vendor.id, user ?? null, {
        rating: reviewRating,
        eventType: reviewEventType,
        comment: reviewComment.trim(),
        orderReference: reviewOrderRef.trim() || undefined,
        reviewToken: hasInviteToken ? reviewToken.trim() : undefined,
        authorName: reviewAuthorName.trim() || (!user ? undefined : user.displayName || undefined),
        reviewerPhone: hasInviteToken ? reviewAuthorPhone.trim() : undefined,
      });
      setReviewComment('');
      setReviewRating(5);
      setReviewAuthorPhone('');
      if (!hasInviteToken) {
        setReviewOrderRef('');
      }
      setReviewStatus(
        'Submitted for moderation — your customer review will appear publicly once approved by FindMyBites.'
      );
    } catch (err) {
      setReviewError(
        err instanceof Error && err.message
          ? err.message
          : 'Could not submit review right now. Please check your order reference and try again.'
      );
    } finally {
      setSubmittingReview(false);
    }
  };

  const handleDeleteReview = async (reviewId: string) => {
    await deleteReviewInCloud(reviewId);
    setReviewStatus('Review removed.');
  };

  const handleReplySubmit = async (e: FormEvent, reviewId: string) => {
    e.preventDefault();
    const trimmed = replyDraft.trim();
    if (trimmed.length < 3) return;
    setSubmittingReply(true);
    try {
      await replyToReviewInCloud(reviewId, trimmed);
      setReplyingReviewId(null);
      setReplyDraft('');
      setReplyFeedback((prev) => ({
        ...prev,
        [reviewId]: 'Your public reply has been posted.',
      }));
    } catch (err) {
      setReplyFeedback((prev) => ({
        ...prev,
        [reviewId]:
          err instanceof Error && err.message
            ? err.message
            : 'Could not post reply right now. Please try again.',
      }));
    } finally {
      setSubmittingReply(false);
    }
  };

  // Use approved cloud reviews as the single authoritative source once loaded (prevents double-counting)
  const approvedCloudReviews = cloudReviews.filter((r) => !r.status || r.status === 'approved');
  const mergedReviews = approvedCloudReviews;
  const effectiveReviewCount = reviewsLoaded ? approvedCloudReviews.length : vendor.reviewCount;
  const effectiveRating =
    effectiveReviewCount === 0
      ? 0
      : reviewsLoaded
        ? Number(
            (
              approvedCloudReviews.reduce((s, r) => s + r.rating, 0) / approvedCloudReviews.length
            ).toFixed(2)
          )
        : vendor.rating;

  const displayViews = Math.max(metrics?.views ?? 0, cloudMetric?.views ?? 0);
  const displayWaClicks = Math.max(metrics?.whatsappClicks ?? 0, cloudMetric?.whatsappClicks ?? 0);

  const isPaid = vendor.planTier === 'business' || vendor.planTier === 'pro';
  const isOrderingPaused = vendor.orderingConfig?.acceptingOrders === false;
  const safeGoogleMapsUrl =
    (vendor.googleMapsUrl ? sanitizeSafeHttpUrl(vendor.googleMapsUrl) : null) ||
    (!isGenericFallbackCoords(vendor.lat, vendor.lng)
      ? `https://www.google.com/maps/search/?api=1&query=${encodeURIComponent(
          `${vendor.lat},${vendor.lng}`
        )}`
      : null);
  const safeGoogleReviewUrl = vendor.googleReviewUrl
    ? sanitizeSafeHttpUrl(vendor.googleReviewUrl)
    : null;

  return (
    <div
      data-ecosystem={vendor.marketplace === 'party' ? 'PIMPMYPARTY' : 'FINDMYBITES'}
      style={buildBrandThemeCssVars(vendor.orderingConfig?.brandAccentColor)}
      className="fixed inset-0 z-50 overflow-y-auto overflow-x-hidden overscroll-x-none bg-background pb-[env(safe-area-inset-bottom)] text-foreground"
      role="dialog"
      aria-modal="true"
      aria-label={`${vendor.name} one-page vendor website`}
    >
      {/* Standalone Brand Website Top Bar (3-zone contract: Wordmark — Nav Links — Primary CTA) */}
      <header className="sticky top-0 z-20 border-b border-border bg-background/95 backdrop-blur-md">
        <div className="mx-auto flex h-16 max-w-7xl items-center justify-between gap-8 px-4 sm:px-6 lg:px-8">
          {/* Zone 1: Single-line Brand Wordmark */}
          <button
            type="button"
            onClick={() => {
              const container = document.getElementById('vendor-storefront-top');
              if (container) {
                container.scrollIntoView({ behavior: 'smooth', block: 'start' });
              }
            }}
            className="max-w-[190px] cursor-pointer truncate text-left text-lg font-extrabold tracking-tight text-foreground transition-colors hover:text-brand whitespace-nowrap shrink-0 sm:max-w-[280px]"
          >
            {vendor.name}
          </button>

          {/* Zone 2: Clean single-line Website Navigation Links */}
          <nav
            aria-label={`${vendor.name} website navigation`}
            className="hidden items-center gap-7 text-sm font-medium text-muted-foreground md:flex"
          >
            <button
              type="button"
              onClick={() => {
                setQrMenuMode(false);
                document
                  .getElementById('vendor-products')
                  ?.scrollIntoView({ behavior: 'smooth', block: 'start' });
              }}
              className="cursor-pointer transition-colors hover:text-foreground hover:underline underline-offset-4 whitespace-nowrap shrink-0"
            >
              {vendor.marketplace === 'party' ? 'Packages' : 'Menu'}
            </button>
            <button
              type="button"
              onClick={() => {
                setQrMenuMode(false);
                document
                  .getElementById('vendor-about')
                  ?.scrollIntoView({ behavior: 'smooth', block: 'start' });
              }}
              className="cursor-pointer transition-colors hover:text-foreground hover:underline underline-offset-4 whitespace-nowrap shrink-0"
            >
              About
            </button>
            <button
              type="button"
              onClick={() => {
                setQrMenuMode(false);
                document
                  .getElementById('reviews')
                  ?.scrollIntoView({ behavior: 'smooth', block: 'start' });
              }}
              className="cursor-pointer transition-colors hover:text-foreground hover:underline underline-offset-4 whitespace-nowrap shrink-0"
            >
              Reviews
            </button>
            <button
              type="button"
              onClick={() => {
                setQrMenuMode(false);
                document
                  .getElementById('vendor-enquiry-form')
                  ?.scrollIntoView({ behavior: 'smooth', block: 'start' });
              }}
              className="cursor-pointer transition-colors hover:text-foreground hover:underline underline-offset-4 whitespace-nowrap shrink-0"
            >
              Contact
            </button>
          </nav>

          {/* Zone 3: Single Primary Action */}
          <div className="flex items-center gap-2 shrink-0">
            {hideDirectWhatsApp ? (
              <button
                type="button"
                onClick={() =>
                  isFoodBuyNowStore
                    ? openBuyNowForProduct(activeProduct, activeProductVariant?.id)
                    : onGetQuote?.(vendor, vendor.category)
                }
                className="inline-flex h-10 cursor-pointer items-center gap-1.5 rounded-lg bg-brand px-4 text-xs font-bold text-brand-foreground shadow-sm transition-colors hover:bg-brand-hover whitespace-nowrap shrink-0"
              >
                {isFoodBuyNowStore ? (
                  <>
                    <ShoppingBag className="size-4" aria-hidden="true" />
                    <span>Buy Now</span>
                  </>
                ) : (
                  <>
                    <MessageCircle className="size-4" aria-hidden="true" />
                    <span>Get quote</span>
                  </>
                )}
              </button>
            ) : (
              <a
                href={buildWhatsAppUrl(vendor)}
                target="_blank"
                rel="noopener noreferrer"
                onClick={() => onTrackWhatsAppClick?.(vendor.id)}
                className="inline-flex h-10 items-center gap-1.5 rounded-lg bg-[#25D366] px-4 text-xs font-bold text-white shadow-sm transition-colors hover:bg-[#1ebe5d] whitespace-nowrap shrink-0"
              >
                <MessageCircle className="size-4" aria-hidden="true" />
                <span>WhatsApp</span>
              </a>
            )}
          </div>
        </div>
      </header>

      {/* Non-Sticky Storefront Utility Strip (Back, Location Switcher, Sharing & Owner Tools) */}
      <div id="vendor-storefront-top" className="border-b border-border/80 bg-muted/35">
        <div className="mx-auto flex max-w-7xl flex-wrap items-center justify-between gap-x-4 gap-y-2 px-4 py-2 text-xs sm:px-6 lg:px-8">
          <div className="flex flex-wrap items-center gap-3">
            <button
              type="button"
              onClick={onClose}
              className="inline-flex cursor-pointer items-center gap-1 font-semibold text-muted-foreground transition-colors hover:text-foreground whitespace-nowrap shrink-0"
            >
              <ArrowLeft className="size-3.5" aria-hidden="true" />
              <span>FindMyBites Directory</span>
            </button>

            <span aria-hidden="true" className="text-border">
              /
            </span>

            {/* Live State / City Location Switcher — updates product titles dynamically */}
            <label
              className="inline-flex items-center gap-1 text-xs font-semibold text-foreground"
              title="Switch state or city to update localized product names & delivery availability"
            >
              <MapPin className="size-3.5 shrink-0 text-brand" aria-hidden="true" />
              <select
                aria-label="Select state or city"
                value={effectiveLocationLabel}
                onChange={(e) => handleSelectStoreLocation(e.target.value)}
                className="max-w-[140px] cursor-pointer bg-transparent pr-1 text-xs font-semibold text-foreground focus:outline-none sm:max-w-[180px]"
              >
                {!locationOptions.states.some((s) => s.value === effectiveLocationLabel) &&
                  !locationOptions.cities.some((c) => c.value === effectiveLocationLabel) && (
                    <option value={effectiveLocationLabel}>{effectiveLocationLabel}</option>
                  )}
                {locationOptions.states.length > 0 && (
                  <optgroup label={locationOptions.isMultiState ? 'States Covered' : 'State'}>
                    {locationOptions.states.map((st) => (
                      <option key={`st-${st.value}`} value={st.value}>
                        {st.label}
                      </option>
                    ))}
                  </optgroup>
                )}
                {locationOptions.cities.length > 0 && (
                  <optgroup label="Cities & Areas">
                    {locationOptions.cities.map((ct) => (
                      <option key={`ct-${ct.value}`} value={ct.value}>
                        {ct.label}
                      </option>
                    ))}
                  </optgroup>
                )}
              </select>
            </label>

            <span aria-hidden="true" className="hidden text-border lg:inline">
              ·
            </span>

            <button
              type="button"
              onClick={handleCopyUrl}
              className="hidden cursor-pointer items-center gap-1.5 text-muted-foreground transition-colors hover:text-foreground lg:inline-flex"
              title={`Copy storefront link (${shareUrl})`}
            >
              <Globe2 className="size-3.5 text-brand" aria-hidden="true" />
              <span className="max-w-[220px] truncate font-mono text-[11px]">{shareUrl}</span>
              {copiedLink ? (
                <Check className="size-3.5 text-emerald-600" aria-hidden="true" />
              ) : (
                <Copy className="size-3" aria-hidden="true" />
              )}
            </button>
          </div>

          <div className="flex flex-wrap items-center gap-x-4 gap-y-1.5">
            {canEdit && onEditStorefront && rawVendor && (
              <button
                type="button"
                onClick={() => onEditStorefront(rawVendor)}
                className="inline-flex cursor-pointer items-center gap-1 font-bold text-brand hover:underline whitespace-nowrap shrink-0"
              >
                <Edit3 className="size-3.5" aria-hidden="true" />
                <span>Edit Storefront</span>
              </button>
            )}
            <button
              type="button"
              onClick={() => onToggleSave(vendor.id)}
              className="inline-flex cursor-pointer items-center gap-1 font-medium text-muted-foreground transition-colors hover:text-foreground whitespace-nowrap shrink-0"
            >
              <Heart
                className={`size-3.5 ${isSaved ? 'fill-brand text-brand' : ''}`}
                aria-hidden="true"
              />
              <span>{isSaved ? 'Saved' : 'Save'}</span>
            </button>
            <button
              type="button"
              onClick={() => {
                setQrMenuMode((prev) => !prev);
                setCatalogView('catalog');
              }}
              className={`inline-flex cursor-pointer items-center gap-1 font-medium transition-colors whitespace-nowrap shrink-0 ${
                qrMenuMode ? 'font-bold text-brand' : 'text-muted-foreground hover:text-foreground'
              }`}
              title="Switch between Full Storefront and Clean QR Menu view"
            >
              <BookOpen className="size-3.5" aria-hidden="true" />
              <span>{qrMenuMode ? 'Full Site' : 'QR Menu'}</span>
            </button>
            {onOpenBioLink && (
              <button
                type="button"
                onClick={() => onOpenBioLink(vendor)}
                className="hidden cursor-pointer items-center gap-1 font-medium text-muted-foreground transition-colors hover:text-foreground sm:inline-flex whitespace-nowrap shrink-0"
                title="Open short FindMyBites Link-in-Bio page"
              >
                <Link2 className="size-3.5" aria-hidden="true" />
                <span>Bio Link</span>
              </button>
            )}
            <button
              type="button"
              onClick={() => setPromoCardOpen(true)}
              className="hidden cursor-pointer items-center gap-1 font-medium text-muted-foreground transition-colors hover:text-foreground sm:inline-flex whitespace-nowrap shrink-0"
            >
              <Instagram className="size-3.5" aria-hidden="true" />
              <span>Story Card</span>
            </button>
            <button
              type="button"
              onClick={() => setQrOpen(true)}
              className="inline-flex cursor-pointer items-center gap-1 font-medium text-muted-foreground transition-colors hover:text-foreground whitespace-nowrap shrink-0"
            >
              <QrCode className="size-3.5" aria-hidden="true" />
              <span>QR Poster</span>
            </button>
          </div>
        </div>
      </div>

      {canEdit && onEditStorefront && rawVendor && (
        <div className="border-b border-brand-border bg-brand-soft/80">
          <div className="mx-auto flex max-w-7xl flex-wrap items-center justify-between gap-2 px-4 py-2.5 text-xs sm:px-6 lg:px-8">
            <span className="font-semibold text-foreground">
              You manage this storefront — update cover, logo, online ordering &amp; UPI, promo codes, products or GPS pin anytime.
            </span>
            <button
              type="button"
              onClick={() => onEditStorefront(rawVendor)}
              className="inline-flex cursor-pointer items-center gap-1.5 rounded-lg bg-brand px-3.5 py-1.5 text-xs font-bold text-brand-foreground hover:bg-brand-hover"
            >
              <Edit3 className="size-3.5" aria-hidden="true" />
              Edit Details &amp; Products
            </button>
          </div>
        </div>
      )}

      {/* Clean Distraction-Free QR Menu Header OR Full Storefront Hero */}
      {qrMenuMode ? (
        <section className="border-b border-border bg-card">
          <div className="mx-auto flex max-w-7xl flex-wrap items-center justify-between gap-4 px-4 py-5 sm:px-6 lg:px-8">
            <div className="flex items-center gap-3">
              {vendor.logo ? (
                <img
                  src={vendor.logo}
                  alt={`${vendor.name} logo - ${vendor.category} in ${vendor.area}, ${vendor.city}`}
                  width={48}
                  height={48}
                  decoding="async"
                  className="size-12 shrink-0 rounded-xl border border-border bg-white p-1 object-contain"
                />
              ) : (
                <img
                  src={vendor.image}
                  alt={`${vendor.name} - ${vendor.category} in ${vendor.area}, ${vendor.city}`}
                  width={48}
                  height={48}
                  decoding="async"
                  className="size-12 shrink-0 rounded-xl border border-border object-cover"
                />
              )}
              <div>
                <div className="flex flex-wrap items-center gap-1.5">
                  <h1 className="text-lg font-extrabold text-foreground sm:text-xl">
                    {vendor.name}
                  </h1>
                  {isVendorVerified(vendor) && (
                    <span
                      className="inline-flex items-center gap-1 rounded-full bg-emerald-500/15 px-2 py-0.5 text-[11px] font-bold text-emerald-700 dark:text-emerald-300"
                      title={
                        isVendorFssaiVerified(vendor)
                          ? `Phone verified · FSSAI ${vendor.orderingConfig?.fssaiNumber}`
                          : 'Verified vendor'
                      }
                    >
                      <BadgeCheck className="size-3.5 text-[#25D366]" aria-hidden="true" />
                      {isVendorFssaiVerified(vendor) ? 'Verified · FSSAI' : 'Verified'}
                    </span>
                  )}
                </div>
                <p className="text-xs text-muted-foreground">
                  {vendor.category} · {vendor.city} ·{' '}
                  {allowDirectOrder ? 'Digital QR Menu & Online Ordering' : 'Digital QR Menu'}
                </p>
                {(vendor.ownerName || vendor.ownerPhoto) && (
                  <div className="mt-1 flex items-center gap-1.5 text-xs text-muted-foreground">
                    {vendor.ownerPhoto && (
                      <img
                        src={vendor.ownerPhoto}
                        alt={vendor.ownerName ? `${vendor.ownerName} — ${vendor.name}` : `${vendor.name} owner`}
                        width={20}
                        height={20}
                        loading="lazy"
                        decoding="async"
                        referrerPolicy="no-referrer"
                        className="size-5 shrink-0 rounded-full border border-border object-cover"
                      />
                    )}
                    {vendor.ownerName && (
                      <span>
                        {vendor.marketplace !== 'party' && /(baker|cake|dessert)/i.test(vendor.category || '')
                          ? 'Baked by'
                          : 'By'}{' '}
                        <strong className="font-semibold text-foreground">{vendor.ownerName}</strong>
                      </span>
                    )}
                  </div>
                )}
              </div>
            </div>
            <div className="flex flex-wrap items-center gap-2">
              {confirmedAdvanceNoticeHours !== null ? (
                <span className="inline-flex items-center gap-1 text-xs font-semibold text-muted-foreground">
                  <Clock className="size-3.5 text-brand" aria-hidden="true" />
                  {confirmedAdvanceNoticeHours}h advance notice
                </span>
              ) : null}
              {vendor.claimStatus === 'pending' && onClaimStore && (
                <button
                  type="button"
                  onClick={() => onClaimStore(vendor)}
                  className="inline-flex min-h-[44px] sm:min-h-[34px] cursor-pointer items-center gap-1.5 rounded-lg bg-amber-500 px-3 py-1.5 text-xs font-extrabold text-neutral-950 hover:bg-amber-400"
                >
                  <KeyRound className="size-3.5" aria-hidden="true" />
                  Claim This Store
                </button>
              )}
              <button
                type="button"
                onClick={() => setQrMenuMode(false)}
                className="cursor-pointer rounded-lg border border-border bg-background px-3 py-1.5 text-xs font-semibold text-foreground hover:border-brand hover:text-brand"
              >
                View Full Storefront
              </button>
            </div>
          </div>
        </section>
      ) : (
      <section className="relative overflow-hidden border-b border-border bg-[#0A0A0A]">
        <img
          src={vendor.image}
          alt={`${vendor.name} - ${vendor.category} in ${vendor.area}, ${vendor.city}`}
          width={1200}
          height={630}
          fetchPriority="high"
          decoding="async"
          referrerPolicy="no-referrer"
          className="absolute inset-0 h-full w-full object-cover opacity-55"
        />
        <div className="absolute inset-0 bg-gradient-to-t from-[#1A100B]/94 via-[#23150E]/66 to-[#190F0A]/32" />

        <div className="relative mx-auto max-w-7xl px-4 py-12 sm:px-6 lg:px-8 lg:py-16">
          {/* Semantic Breadcrumb Navigation (mirrors BreadcrumbList JSON-LD) */}
          {(() => {
            const cityDisplay = humanizeSeoSegment(vendor.city || 'Hyderabad');
            const areaDisplay = humanizeSeoSegment(vendor.area || '');
            const citySlug = slugifySeoSegment(cityDisplay);
            const areaSlug = slugifySeoSegment(areaDisplay);
            const catSlug = slugifySeoSegment(vendor.category);
            const isBaker =
              vendor.marketplace !== 'party' &&
              (vendor.category.toLowerCase().includes('baker') ||
                vendor.category.toLowerCase().includes('cake') ||
                vendor.category.toLowerCase().includes('dessert'));
            const localityHref =
              areaSlug && areaSlug !== citySlug && !STATE_SLUGS_SKIP_LOCALITY.has(areaSlug)
                ? `/${citySlug}/${areaSlug}/${isBaker ? 'custom-cakes' : catSlug}`
                : null;

            return (
              <nav
                aria-label="Breadcrumb"
                className="mb-4 flex flex-wrap items-center gap-1.5 text-xs text-white/75"
              >
                <a
                  href="/"
                  onClick={(e) => {
                    e.preventDefault();
                    onClose();
                  }}
                  className="font-semibold hover:text-white"
                >
                  Home
                </a>
                <ChevronRight className="size-3.5 text-white/50" aria-hidden="true" />
                <a
                  href={`/city/${citySlug}`}
                  onClick={(e) => {
                    if (onNavigateSeoPath) {
                      e.preventDefault();
                      onNavigateSeoPath(`/city/${citySlug}`);
                    }
                  }}
                  className="font-semibold hover:text-white"
                >
                  {cityDisplay}
                </a>
                {localityHref && areaDisplay && (
                  <>
                    <ChevronRight className="size-3.5 text-white/50" aria-hidden="true" />
                    <a
                      href={localityHref}
                      onClick={(e) => {
                        if (onNavigateSeoPath) {
                          e.preventDefault();
                          onNavigateSeoPath(localityHref);
                        }
                      }}
                      className="font-semibold hover:text-white"
                    >
                      {areaDisplay}
                    </a>
                  </>
                )}
                <ChevronRight className="size-3.5 text-white/50" aria-hidden="true" />
                <a
                  href={`/${citySlug}/${catSlug}`}
                  onClick={(e) => {
                    if (onNavigateSeoPath) {
                      e.preventDefault();
                      onNavigateSeoPath(`/${citySlug}/${catSlug}`);
                    }
                  }}
                  className="font-semibold hover:text-white"
                >
                  {vendor.category}
                </a>
                <ChevronRight className="size-3.5 text-white/50" aria-hidden="true" />
                <span className="font-bold text-white">{vendor.name}</span>
              </nav>
            );
          })()}

          <div className="max-w-3xl">
            <div className="flex flex-wrap items-center gap-2 text-xs text-white/90">
              {vendor.isDemo && (
                <span className="inline-flex items-center rounded-full bg-amber-400 px-2.5 py-1 text-[11px] font-extrabold uppercase tracking-wider text-neutral-950">
                  DEMO
                </span>
              )}
              {isPaid && vendor.claimStatus !== 'pending' && (
                <span className="inline-flex items-center gap-1 rounded-full bg-brand px-2.5 py-1 font-bold text-brand-foreground">
                  <Crown className="size-3" aria-hidden="true" />
                  Business Partner
                </span>
              )}
              {vendor.claimStatus === 'pending' && (
                <div className="inline-flex flex-wrap items-center gap-2">
                  <span className="inline-flex items-center gap-1 rounded-full border border-white/25 bg-white/10 px-2.5 py-1 text-[11px] font-semibold text-white/90 backdrop-blur-md">
                    Unclaimed listing · Owner claim pending
                  </span>
                  {onClaimStore && (
                    <button
                      type="button"
                      onClick={() => onClaimStore(vendor)}
                      className="inline-flex min-h-[44px] sm:min-h-[32px] cursor-pointer items-center gap-1.5 rounded-full bg-amber-400 px-3.5 py-1 text-xs font-extrabold text-neutral-950 shadow-md transition-colors hover:bg-amber-300"
                    >
                      <KeyRound className="size-3.5" aria-hidden="true" />
                      Own this business? Claim Store
                    </button>
                  )}
                </div>
              )}
              <span className="font-semibold">{getVendorAllCategories(vendor).join(' · ')}</span>
              <span aria-hidden="true">·</span>
              <span className="inline-flex items-center gap-1">
                <MapPin className="size-3.5" aria-hidden="true" />
                {(() => {
                  const cleanArea = normalizeLocationDisplay(vendor.area || '');
                  const cleanCity = normalizeLocationDisplay(vendor.city || '') || humanizeSeoSegment(vendor.city || '');
                  const cleanState = normalizeLocationDisplay(vendor.state || '') || humanizeSeoSegment(vendor.state || '');
                  const placeParts = [
                    cleanArea && cleanArea.toLowerCase() !== cleanCity.toLowerCase() ? cleanArea : '',
                    cleanCity,
                    cleanState,
                  ].filter(Boolean);
                  return `${placeParts.join(', ')} · ${vendor.country}`;
                })()}
              </span>
              {(() => {
                const covBadge = getVendorCoverageLabel(vendor, effectiveLocationLabel);
                return covBadge ? (
                  <span className="inline-flex items-center gap-1 rounded-full bg-indigo-500/90 px-2.5 py-0.5 text-[11px] font-bold text-white">
                    <Globe2 className="size-3" aria-hidden="true" />
                    {covBadge}
                  </span>
                ) : null;
              })()}
            </div>

            <div className="mt-3 flex flex-wrap items-center gap-3">
              {vendor.logo && (
                <img
                  src={vendor.logo}
                  alt={`${vendor.name} logo - ${vendor.category} in ${humanizeSeoSegment(vendor.area || '')}, ${humanizeSeoSegment(vendor.city || '')}`}
                  width={64}
                  height={64}
                  decoding="async"
                  className="size-14 shrink-0 rounded-2xl border-2 border-[#F5E6D6]/40 bg-white p-1.5 object-contain shadow-lg sm:size-16"
                />
              )}
              <h1
                className="text-3xl font-bold tracking-tight text-[#FFFBF6] sm:text-5xl lg:text-[3.25rem] lg:leading-[1.08]"
                style={{ fontFamily: 'var(--font-editorial)' }}
              >
                {vendor.name}
              </h1>
              {isVendorVerified(vendor) && (
                <span
                  className="inline-flex items-center gap-1.5 text-xs font-semibold text-[#D6E89C]"
                  title={
                    isVendorFssaiVerified(vendor)
                      ? `Identity, menu & FSSAI Lic. ${vendor.orderingConfig?.fssaiNumber} confirmed by FindMyBites`
                      : 'Identity & menu confirmed by FindMyBites'
                  }
                >
                  <BadgeCheck className="size-4 shrink-0 text-[#C8DB82]" aria-hidden="true" />
                  <span>
                    {isVendorFssaiVerified(vendor)
                      ? `Verified · FSSAI ${vendor.orderingConfig?.fssaiNumber}`
                      : 'Verified Store'}
                  </span>
                </span>
              )}
            </div>

            {(vendor.ownerName || vendor.ownerPhoto) && (
              <div className="mt-3 flex items-center gap-2.5 text-sm text-white/85">
                {vendor.ownerPhoto && (
                  <img
                    src={vendor.ownerPhoto}
                    alt={vendor.ownerName ? `${vendor.ownerName} — ${vendor.name}` : `${vendor.name} owner`}
                    width={32}
                    height={32}
                    loading="lazy"
                    decoding="async"
                    referrerPolicy="no-referrer"
                    className="size-8 shrink-0 rounded-full border border-white/35 object-cover shadow-sm"
                  />
                )}
                {vendor.ownerName && (
                  <span>
                    {vendor.marketplace !== 'party' && /(baker|cake|dessert)/i.test(vendor.category || '')
                      ? 'Baked by'
                      : 'By'}{' '}
                    <strong className="font-semibold text-white">{vendor.ownerName}</strong>
                  </span>
                )}
              </div>
            )}

            {(() => {
              const cleanTagline = getEffectiveVendorTagline(vendor);
              return cleanTagline ? (
                <p className="mt-3 text-base leading-relaxed text-white/85 sm:text-lg">
                  {cleanTagline}
                </p>
              ) : null;
            })()}

            <div className="mt-4 flex flex-wrap items-center gap-2.5">
              {isPaid && vendor.orderingConfig?.festivalPreorderOpen && (
                <div className="inline-flex items-center gap-2 rounded-xl border border-amber-300/45 bg-gradient-to-r from-[#241913]/95 to-[#4A2B16]/95 px-3.5 py-2 text-xs font-extrabold text-white shadow-md backdrop-blur-md">
                  <Sparkles className="size-4 shrink-0 text-amber-300" aria-hidden="true" />
                  <span>
                    {(vendor.orderingConfig.festivalName === 'Christmas'
                      ? 'New Year'
                      : vendor.orderingConfig.festivalName) || 'New Year'}{' '}
                    Pre-Orders Open — Book Your Slot Early!
                  </span>
                </div>
              )}
              {vendor.promoBanner && (
                <div className="inline-flex items-center gap-2 rounded-xl border border-amber-300/40 bg-amber-400/20 px-3.5 py-2 text-xs font-bold text-amber-100 backdrop-blur-md">
                  <Sparkles className="size-4 shrink-0 text-amber-300" aria-hidden="true" />
                  <span>Special Offer: {vendor.promoBanner}</span>
                </div>
              )}
            </div>

            <div className="mt-5 flex flex-wrap items-center gap-x-5 gap-y-2 text-sm text-white/85">
              {effectiveReviewCount > 0 ? (
                <span className="inline-flex items-center gap-1.5">
                  <Star className="size-4 fill-amber-400 text-amber-400" aria-hidden="true" />
                  <strong className="font-mono text-white">{effectiveRating.toFixed(2)}</strong>
                  <span>
                    ({effectiveReviewCount} verified{' '}
                    {effectiveReviewCount === 1 ? 'review' : 'reviews'})
                  </span>
                </span>
              ) : (
                <span className="inline-flex items-center rounded-full border border-emerald-300/45 bg-emerald-500/25 px-2.5 py-0.5 text-xs font-bold text-emerald-100">
                  New on FindMyBites
                </span>
              )}
              <span className="inline-flex items-center gap-1.5">
                <ShieldCheck className="size-4 text-[#25D366]" aria-hidden="true" />
                {vendor.responseTime}
              </span>
              {vendor.startingPriceUsd > 0 && (
                <span className="font-mono text-white">
                  Starting {formatMoney(vendor.startingPriceUsd, currency)}{' '}
                  <span className="font-sans text-xs font-medium text-white/80">
                    {getVendorStartingPriceUnit(vendor)}
                  </span>
                </span>
              )}
            </div>

            <div className="mt-7 flex flex-wrap gap-3">
              {hideDirectWhatsApp ? (
                <button
                  type="button"
                  onClick={() =>
                    isFoodBuyNowStore
                      ? openBuyNowForProduct(activeProduct, activeProductVariant?.id)
                      : onGetQuote?.(vendor, vendor.category)
                  }
                  className="inline-flex cursor-pointer items-center gap-2 rounded-xl bg-brand px-6 py-3 text-sm font-bold text-brand-foreground shadow-lg transition-transform hover:scale-[1.02] hover:bg-brand-hover"
                >
                  {isFoodBuyNowStore ? (
                    <>
                      <ShoppingBag className="size-5" aria-hidden="true" />
                      Buy Now
                    </>
                  ) : (
                    <>
                      <MessageCircle className="size-5" aria-hidden="true" />
                      Get quote
                    </>
                  )}
                </button>
              ) : (
                <a
                  href={buildWhatsAppUrl(
                    vendor,
                    effectiveLocationLabel
                      ? `Hi ${vendor.name}, I found your storefront on FindMyBites (${shareUrl}). Location: ${effectiveLocationLabel}. I'd love to discuss an order!`
                      : undefined
                  )}
                  target="_blank"
                  rel="noopener noreferrer"
                  onClick={() => onTrackWhatsAppClick?.(vendor.id)}
                  className="inline-flex items-center gap-2 rounded-xl bg-[#25D366] px-6 py-3 text-sm font-bold text-white shadow-lg transition-transform hover:scale-[1.02] hover:bg-[#1ebe5d]"
                >
                  <MessageCircle className="size-5" aria-hidden="true" />
                  Talk Directly on WhatsApp
                </a>
              )}
              {vendor.products.length > 0 && (
                <a
                  href="#vendor-products"
                  className="inline-flex items-center gap-2 rounded-xl border border-white/25 bg-white/10 px-5 py-3 text-sm font-semibold text-white backdrop-blur-md transition-colors hover:bg-white/20"
                >
                  <ShoppingBag className="size-4" aria-hidden="true" />
                  {allowDirectOrder
                    ? `Build Order (${vendor.products.length} Items)`
                    : `View Menu (${vendor.products.length} Items)`}
                </a>
              )}
              <button
                type="button"
                onClick={() => setPromoCardOpen(true)}
                className="inline-flex cursor-pointer items-center gap-2 rounded-xl border border-white/25 bg-white/10 px-4 py-3 text-sm font-semibold text-white backdrop-blur-md transition-colors hover:bg-white/20"
              >
                <Instagram className="size-4" aria-hidden="true" />
                Share Story Card
              </button>
              <button
                type="button"
                onClick={() => setQrOpen(true)}
                className="inline-flex cursor-pointer items-center gap-2 rounded-xl border border-white/25 bg-white/10 px-4 py-3 text-sm font-semibold text-white backdrop-blur-md transition-colors hover:bg-white/20"
              >
                <QrCode className="size-4" aria-hidden="true" />
                QR Menu Poster
              </button>
              {safeGoogleMapsUrl && (
                <a
                  href={safeGoogleMapsUrl}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="inline-flex items-center gap-2 rounded-xl border border-white/25 bg-white/10 px-4 py-3 text-sm font-semibold text-white backdrop-blur-md transition-colors hover:bg-white/20"
                >
                  <Navigation className="size-4" aria-hidden="true" />
                  Directions
                </a>
              )}
              {safeGoogleReviewUrl && (
                <a
                  href={safeGoogleReviewUrl}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="inline-flex items-center gap-2 rounded-xl border border-white/25 bg-white/10 px-4 py-3 text-sm font-semibold text-white backdrop-blur-md transition-colors hover:bg-white/20"
                >
                  <Star className="size-4 text-amber-300" aria-hidden="true" />
                  Google Reviews
                </a>
              )}
            </div>
          </div>
        </div>
      </section>
      )}

      {/* Main One-Page Storefront Content */}
      <main className={`mx-auto max-w-7xl px-4 pb-36 sm:px-6 lg:px-8 ${qrMenuMode ? 'space-y-8 py-6' : 'space-y-14 py-12'}`}>
        {isOrderingPaused && (
          <div className="flex flex-wrap items-center justify-between gap-3 rounded-2xl border border-amber-500/40 bg-amber-500/10 px-4 py-3 text-xs text-amber-900 dark:text-amber-200">
            <div className="flex items-center gap-2">
              <PauseCircle className="size-4 shrink-0 text-amber-600 dark:text-amber-400" aria-hidden="true" />
              <span>
                <strong>Online orders are currently paused</strong> — {vendor.name} is temporarily not accepting new online checkout orders.{' '}
                {hideDirectWhatsApp
                  ? 'You can still browse the menu or submit a quote request for future dates.'
                  : 'You can still browse the menu or message on WhatsApp for future dates.'}
              </span>
            </div>
          </div>
        )}

        {/* About + Service Areas */}
        {!qrMenuMode && (
        <section id="vendor-about" className="grid grid-cols-1 gap-8 border-b border-border pb-10 lg:grid-cols-12">
          <div className="lg:col-span-8">
            <h2 className="text-xl font-extrabold text-foreground">About {vendor.name}</h2>
            <p className="mt-3 text-sm leading-relaxed text-muted-foreground sm:text-base">
              {getEffectiveVendorDescription(vendor)}
            </p>
            {(vendor.ownerName || vendor.ownerPhoto) && (() => {
              const isBakerProfile =
                vendor.marketplace !== 'party' &&
                /(baker|cake|dessert)/i.test(vendor.category || '');
              const displayName = vendor.ownerName?.trim() || vendor.name;
              const initials = displayName
                .split(/\s+/)
                .filter(Boolean)
                .slice(0, 2)
                .map((part) => part[0]?.toUpperCase() || '')
                .join('');
              return (
                <div className="mt-4 flex items-center gap-3.5 rounded-2xl border border-border bg-muted/35 p-3.5">
                  {vendor.ownerPhoto ? (
                    <img
                      src={vendor.ownerPhoto}
                      alt={`${displayName} — ${isBakerProfile ? 'Baker & Owner' : 'Owner'} of ${vendor.name}`}
                      width={56}
                      height={56}
                      loading="lazy"
                      decoding="async"
                      referrerPolicy="no-referrer"
                      className="size-14 shrink-0 rounded-full border border-border object-cover"
                    />
                  ) : (
                    <div
                      aria-hidden="true"
                      className="grid size-14 shrink-0 place-items-center rounded-full border border-brand-border bg-brand-soft text-base font-extrabold text-brand"
                    >
                      {initials || 'B'}
                    </div>
                  )}
                  <div className="min-w-0">
                    <p className="text-[11px] font-bold uppercase tracking-wider text-muted-foreground">
                      {isBakerProfile ? 'Meet the Baker' : 'Meet the Owner'}
                    </p>
                    <p className="truncate text-sm font-extrabold text-foreground">
                      {displayName}
                    </p>
                    <p className="text-xs text-muted-foreground">
                      {isBakerProfile ? 'Head Baker & Owner' : 'Founder & Owner'} · {vendor.name}
                    </p>
                  </div>
                </div>
              );
            })()}
            {(() => {
              const oc = vendor.orderingConfig;
              const pills: string[] = [];
              if (confirmedAdvanceNoticeHours !== null) {
                pills.push(`Pre-order: ${confirmedAdvanceNoticeHours}h advance notice`);
              }
              if (typeof oc?.deliveryFeeUsd === 'number') {
                pills.push(
                  oc.deliveryFeeUsd === 0
                    ? 'Free local delivery'
                    : `Delivery fee: ${formatMoney(oc.deliveryFeeUsd, currency)}`
                );
              }
              if (typeof oc?.minOrderUsd === 'number' && oc.minOrderUsd > 0) {
                pills.push(`Min. order: ${formatMoney(oc.minOrderUsd, currency)}`);
              }
              if (oc?.pickupEnabled !== false && oc?.deliveryEnabled !== false) {
                pills.push('Delivery & Pickup');
              } else if (oc?.pickupEnabled !== false) {
                pills.push('Pickup only');
              } else if (oc?.deliveryEnabled !== false) {
                pills.push('Delivery available');
              }
              if (pills.length === 0) return null;
              return (
                <div className="mt-4 flex flex-wrap gap-2">
                  {pills.map((label) => (
                    <span
                      key={label}
                      className="inline-flex items-center gap-1 rounded-lg border border-border bg-muted/50 px-2.5 py-1 text-xs font-semibold text-foreground"
                    >
                      {label}
                    </span>
                  ))}
                </div>
              );
            })()}
            {getVendorAllCategories(vendor).length > 1 && (
              <div className="mt-4 flex flex-wrap items-center gap-1.5">
                <span className="text-xs font-semibold text-foreground">Categories:</span>
                {getVendorAllCategories(vendor).map((cat) => (
                  <span
                    key={cat}
                    className="rounded-md border border-brand-border bg-brand-soft px-2 py-0.5 text-[11px] font-semibold text-brand"
                  >
                    {cat}
                  </span>
                ))}
              </div>
            )}
            <p className="mt-4 text-xs text-muted-foreground">
              <span className="font-semibold text-foreground">Specialties: </span>
              {vendor.specialties.join(' · ')}
            </p>
            {quickTags.length > 0 && (
              <div className="mt-4 flex flex-wrap gap-2">
                {quickTags.map((tag) => (
                  <span
                    key={tag}
                    className="rounded-md border border-border bg-muted/60 px-2.5 py-1 text-[11px] font-semibold text-foreground"
                  >
                    {tag}
                  </span>
                ))}
              </div>
            )}
          </div>
          <div className="space-y-4 lg:col-span-4">
            {/* Dedicated Starting Price Card */}
            {vendor.startingPriceUsd > 0 && (() => {
              const priceUnit = getVendorStartingPriceUnit(vendor);
              const priceLabel = getVendorStartingPriceLabel(vendor);
              const secondaryUsd = vendor.orderingConfig?.secondaryStartingPriceUsd;
              const secondaryUnit =
                vendor.orderingConfig?.secondaryStartingPriceUnit?.trim() || priceUnit;
              const secondaryLabel =
                vendor.orderingConfig?.secondaryStartingPriceLabel?.trim() || 'Non-Veg Price';
              return (
                <div className="overflow-hidden rounded-2xl border border-border bg-card shadow-xs">
                  <div className="flex items-center justify-between border-b border-border px-5 py-3.5">
                    <h3 className="text-sm font-extrabold text-foreground">Starting Price</h3>
                    <span className="text-[11px] font-semibold text-emerald-700 dark:text-emerald-400">
                      Storefront Menu
                    </span>
                  </div>
                  <div className="divide-y divide-border px-5">
                    <div className="flex items-baseline justify-between gap-3 py-3.5">
                      <div className="flex items-baseline gap-1.5">
                        <span className="font-mono text-xl font-extrabold tabular-nums text-brand">
                          {formatMoney(vendor.startingPriceUsd, currency)}
                        </span>
                        <span className="text-xs font-semibold text-brand/80">{priceUnit}</span>
                      </div>
                      <span className="text-xs font-medium text-muted-foreground">{priceLabel}</span>
                    </div>
                    {secondaryUsd && secondaryUsd > 0 ? (
                      <div className="flex items-baseline justify-between gap-3 py-3.5">
                        <div className="flex items-baseline gap-1.5">
                          <span className="font-mono text-xl font-extrabold tabular-nums text-brand">
                            {formatMoney(secondaryUsd, currency)}
                          </span>
                          <span className="text-xs font-semibold text-brand/80">
                            {secondaryUnit}
                          </span>
                        </div>
                        <span className="text-xs font-medium text-muted-foreground">
                          {secondaryLabel}
                        </span>
                      </div>
                    ) : null}
                  </div>
                  <div
                    className={`grid gap-2 border-t border-border bg-muted/20 p-3.5 ${
                      vendor.products.length > 0 ? 'grid-cols-2' : 'grid-cols-1'
                    }`}
                  >
                    {hideDirectWhatsApp ? (
                      <button
                        type="button"
                        onClick={() =>
                          isFoodBuyNowStore
                            ? openBuyNowForProduct(activeProduct, activeProductVariant?.id)
                            : onGetQuote?.(vendor, vendor.category)
                        }
                        className="inline-flex cursor-pointer items-center justify-center gap-1.5 rounded-xl bg-brand px-3 py-2.5 text-xs font-bold text-brand-foreground shadow-xs transition-colors hover:bg-brand-hover"
                      >
                        {isFoodBuyNowStore ? (
                          <>
                            <ShoppingBag className="size-3.5" aria-hidden="true" />
                            Buy Now
                          </>
                        ) : (
                          <>
                            <MessageCircle className="size-3.5" aria-hidden="true" />
                            Get quote
                          </>
                        )}
                      </button>
                    ) : (
                      <a
                        href={buildWhatsAppUrl(
                          vendor,
                          `Hi ${vendor.name}, I saw your Starting Price (${formatMoney(vendor.startingPriceUsd, currency)} ${priceUnit}) on FindMyBites (${shareUrl}). Please share availability & package details.`
                        )}
                        target="_blank"
                        rel="noopener noreferrer"
                        onClick={() => onTrackWhatsAppClick?.(vendor.id)}
                        className="inline-flex items-center justify-center gap-1.5 rounded-xl bg-[#25D366] px-3 py-2.5 text-xs font-bold text-white shadow-xs transition-colors hover:bg-[#1ebe5d]"
                      >
                        <MessageCircle className="size-3.5" aria-hidden="true" />
                        {vendor.products.length > 0 ? 'Send Message' : 'Send Message on WhatsApp'}
                      </a>
                    )}
                    {vendor.products.length > 0 && (
                      <a
                        href="#vendor-products"
                        className="inline-flex items-center justify-center gap-1.5 rounded-xl bg-brand px-3 py-2.5 text-xs font-bold text-brand-foreground shadow-xs transition-colors hover:bg-brand-hover"
                      >
                        <ShoppingBag className="size-3.5" aria-hidden="true" />
                        {vendor.marketplace === 'party' ? 'View Packages' : 'View Menu'}
                      </a>
                    )}
                  </div>
                </div>
              );
            })()}

            <div className="rounded-2xl border border-border bg-card p-5">
              <h3 className="text-xs font-bold uppercase tracking-wide text-muted-foreground">
                Areas We Serve in {normalizeLocationDisplay(vendor.city)}
              </h3>
              <p className="mt-2.5 text-sm leading-relaxed text-foreground">
                {(() => {
                  const specific = getSpecificServiceAreas(vendor);
                  if (specific.length > 0) return specific.join(' · ');
                  return [
                    normalizeLocationDisplay(vendor.area),
                    normalizeLocationDisplay(vendor.city),
                  ]
                    .filter(Boolean)
                    .join(', ');
                })()}
              </p>
              {safeGoogleMapsUrl && (
                <div className="mt-3">
                  <a
                    href={safeGoogleMapsUrl}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="inline-flex items-center gap-1.5 rounded-lg border border-border bg-muted/40 px-3 py-1.5 text-xs font-bold text-foreground transition-colors hover:border-brand hover:text-brand"
                  >
                    <Navigation className="size-3.5 text-brand" aria-hidden="true" />
                    Open in Google Maps
                  </a>
                </div>
              )}
              {(vendor.allStatesCoverage || (vendor.serviceStates && vendor.serviceStates.length > 0)) && (
                <div className="mt-4 border-t border-border pt-3.5">
                  <p className="flex items-center gap-1.5 text-xs font-bold uppercase tracking-wide text-indigo-700 dark:text-indigo-300">
                    <Globe2 className="size-3.5" aria-hidden="true" />
                    {vendor.allStatesCoverage
                      ? vendor.country === 'India'
                        ? 'Pan-India Coverage'
                        : `All ${vendor.country} Coverage`
                      : `Multi-State Delivery (${getVendorCoveredStatesList(vendor).length} States)`}
                  </p>
                  {vendor.allStatesCoverage ? (
                    <p className="mt-1.5 text-xs leading-relaxed text-muted-foreground">
                      Available across all states &amp; major cities in {vendor.country} via our
                      verified fulfillment network (HQ: {vendor.city}, {vendor.state}).
                    </p>
                  ) : (
                    <div className="mt-2 flex flex-wrap gap-1">
                      {getVendorCoveredStatesList(vendor).map((st) => (
                        <span
                          key={st}
                          className="rounded-md border border-indigo-500/30 bg-indigo-500/10 px-2 py-0.5 text-[11px] font-semibold text-indigo-800 dark:text-indigo-200"
                        >
                          {st}
                        </span>
                      ))}
                    </div>
                  )}
                </div>
              )}
              <div className="mt-4 border-t border-border pt-4 text-xs text-muted-foreground">
                {hideDirectWhatsApp ? (
                  isFoodBuyNowStore ? (
                    <>
                      <p className="font-semibold text-foreground">Order via FindMyBites</p>
                      <p className="mt-0.5 leading-relaxed">
                        Tap <strong>Buy Now</strong> on any item to send your order straight to FindMyBites WhatsApp.
                      </p>
                    </>
                  ) : (
                    <>
                      <p className="font-semibold text-foreground">FindMyBites Quote Request</p>
                      <p className="mt-0.5 leading-relaxed">
                        Use <strong>Get quote</strong> to share your date and requirement through FindMyBites.
                      </p>
                    </>
                  )
                ) : (
                  <>
                    <p className="font-semibold text-foreground">Direct WhatsApp Hotline</p>
                    <p className="mt-0.5 font-mono">+{vendor.whatsappNumber}</p>
                  </>
                )}
              </div>
              <div className="mt-4 flex items-center justify-between border-t border-border pt-3 text-[11px] text-muted-foreground">
                <span className="inline-flex items-center gap-1">
                  <Eye className="size-3.5 text-brand" aria-hidden="true" />
                  <strong className="font-mono text-foreground">{displayViews}</strong> storefront views
                </span>
                <span className="inline-flex items-center gap-1">
                  <MessageCircle className="size-3.5 text-[#25D366]" aria-hidden="true" />
                  <strong className="font-mono text-foreground">{displayWaClicks}</strong> WA leads
                </span>
              </div>
            </div>
          </div>
        </section>
        )}

        {/* Portfolio Photo Gallery (shown when vendor uploaded gallery photos) */}
        {!qrMenuMode && vendor.gallery && vendor.gallery.length > 0 && (
          <section className="border-b border-border pb-10">
            <div className="flex items-center justify-between gap-2">
              <div>
                <p className="flex items-center gap-1.5 text-xs font-bold uppercase tracking-wide text-brand">
                  <ImageIcon className="size-3.5" aria-hidden="true" />
                  Past Events &amp; Work Portfolio
                </p>
                <h2 className="mt-1 text-xl font-extrabold text-foreground sm:text-2xl">
                  Photo Gallery ({vendor.gallery.length})
                </h2>
              </div>
              <span className="text-xs text-muted-foreground">Tap any photo to zoom</span>
            </div>
            <div className="mt-5 grid grid-cols-2 gap-3 sm:grid-cols-3 lg:grid-cols-6">
              {vendor.gallery.map((photo, idx) => (
                <button
                  key={`${photo.slice(0, 24)}-${idx}`}
                  type="button"
                  onClick={() => setLightboxImg(photo)}
                  className="group relative aspect-square cursor-pointer overflow-hidden rounded-2xl border border-border bg-muted"
                >
                  <img
                    src={photo}
                    alt={`${vendor.name} portfolio ${idx + 1} - ${vendor.category} in ${vendor.area}, ${vendor.city}`}
                    width={320}
                    height={320}
                    loading="lazy"
                    decoding="async"
                    referrerPolicy="no-referrer"
                    className="h-full w-full object-cover transition-transform duration-300 group-hover:scale-105"
                  />
                </button>
              ))}
            </div>
          </section>
        )}

        {/* Full Product Catalog Grid & Optional Custom Plate / Snack Box Builder */}
        <section id="vendor-products">
          {(() => {
            const readyPackages = vendor.products.filter((p) => p.isPackage);
            const individualItems = vendor.products.filter((p) => !p.isPackage);
            const builderMode =
              vendor.customBuilderMode ?? suggestBuilderModeForCategory(vendor.category);
            const builderModeConfig = getCustomBuilderModeConfig(builderMode);
            const hasCookieBox = vendorHasCookieBoxBuilder(vendor);
            const cookieFlavorCount = hasCookieBox ? getVendorCookieFlavors(vendor).length : 0;
            const hasSnackBox = vendorHasSnackBoxBuilder(vendor);
            const snackItemCount = hasSnackBox ? getVendorSnackBoxItems(vendor).length : 0;
            const hasCakeDesigner = vendorHasCustomCakeDesigner(vendor);
            // For Snack Box stores (like Bite Bloom), the 3D SnackBoxBuilder replaces the legacy checklist builder
            const hasCustomBuilder = Boolean(
              isCustomBuilderActive(vendor) &&
                individualItems.length > 0 &&
                !(hasSnackBox && builderMode === 'snackbox')
            );
            const showBuilder = hasCustomBuilder && catalogView === 'builder';
            const showCookieBox = hasCookieBox && catalogView === 'cookie-box';
            const showSnackBox = hasSnackBox && catalogView === 'snack-box';
            const showCakeDesigner = hasCakeDesigner && catalogView === 'cake-designer';

            // When Custom Builder is active, the "Ready Packages" tab shows ONLY Ready-Made Deals
            // (so it doesn't duplicate all 200 individual builder dishes!) unless user explicitly expands individual items.
            const catalogSourceProducts =
              hasCustomBuilder && !showIndividualInPackages
                ? readyPackages
                : [...readyPackages, ...individualItems];

            const isPartyStore = vendor.marketplace === 'party';
            const vegCount = isPartyStore
              ? 0
              : catalogSourceProducts.filter((p) => p.foodType === 'veg').length;
            const nonVegCount = isPartyStore
              ? 0
              : catalogSourceProducts.filter((p) => p.foodType === 'non-veg').length;
            const hasFoodTypeTags = !isPartyStore && (vegCount > 0 || nonVegCount > 0);
            const categories = buildStorefrontCategories(catalogSourceProducts, isPartyStore);
            const priceBuckets = buildStorefrontPriceBuckets(catalogSourceProducts, currency);
            const dietaryTags = buildStorefrontDietaryTags(catalogSourceProducts, isPartyStore);
            const hasOutOfStockItems = catalogSourceProducts.some((p) => p.inStock === false);
            const quickOrderCount = catalogSourceProducts.filter(
              (p) => typeof p.advanceHours === 'number' && p.advanceHours <= 24
            ).length;
            const useSidebarLayout = shouldShowStorefrontSidebar(
              catalogSourceProducts,
              categories
            );
            const displayedProducts = filterAndSortStorefrontProducts(
              catalogSourceProducts,
              catalogFilters,
              { currency, isPartyStore, priceBuckets }
            );
            const activeFilterCount = countActiveStorefrontFilters(catalogFilters);
            const activeCategoryLabel =
              catalogFilters.categoryId === 'all'
                ? isPartyStore
                  ? 'Event Packages & Services'
                  : hasCustomBuilder && !showIndividualInPackages
                    ? 'Ready-Made Packages & Deals'
                    : 'All Menu Items'
                : categories.find((c) => c.id === catalogFilters.categoryId)?.label ||
                  'Selected Category';
            const resetCatalogFilters = () => setCatalogFilters(DEFAULT_STOREFRONT_FILTER_STATE);

            return (
              <>
                {isCustomBuilderActive(vendor) && individualItems.length === 0 && (
                  <div className="mb-6 rounded-2xl border border-brand-border bg-brand-soft/35 p-4 text-xs text-foreground">
                    <p className="inline-flex items-center gap-1.5 font-extrabold text-brand">
                      <Package className="size-4" aria-hidden="true" />
                      {builderModeConfig.label} is enabled for {vendor.name}
                    </p>
                    <p className="mt-1 text-muted-foreground">
                      Add individual menu items in <strong>Edit Storefront</strong> so customers can mix &amp; match their own custom {builderModeConfig.unitSingular}.
                    </p>
                  </div>
                )}

                {(hasCustomBuilder || hasCookieBox || hasSnackBox || hasCakeDesigner) && (
                  <div className="mb-6 flex flex-wrap items-center justify-between gap-3 rounded-2xl border border-border bg-card p-3">
                    <div className="inline-flex flex-wrap gap-1 rounded-xl bg-muted/60 p-1">
                      {hasCakeDesigner && (
                        <button
                          type="button"
                          onClick={() => setCatalogView('cake-designer')}
                          className={`inline-flex min-h-[38px] cursor-pointer items-center gap-1.5 rounded-lg px-3.5 py-2 text-xs font-bold whitespace-nowrap transition-colors ${
                            showCakeDesigner
                              ? 'bg-[#2C1A13] text-[#FAF6F1] shadow-xs dark:bg-[#EFE0D2] dark:text-[#231510]'
                              : 'text-muted-foreground hover:text-foreground'
                          }`}
                        >
                          <Cake className="size-3.5" aria-hidden="true" />
                          Design Your Cake
                        </button>
                      )}
                      {hasSnackBox && (
                        <button
                          type="button"
                          onClick={() => setCatalogView('snack-box')}
                          className={`inline-flex min-h-[38px] cursor-pointer items-center gap-1.5 rounded-lg px-3.5 py-2 text-xs font-bold whitespace-nowrap transition-colors ${
                            showSnackBox
                              ? 'bg-[#583D2B] text-[#FFF8EF] shadow-xs dark:bg-[#EFE0CC] dark:text-[#23170F]'
                              : 'text-muted-foreground hover:text-foreground'
                          }`}
                        >
                          <Package className="size-3.5" aria-hidden="true" />
                          Compose Snack Box ({snackItemCount})
                        </button>
                      )}
                      {hasCookieBox && (
                        <button
                          type="button"
                          onClick={() => setCatalogView('cookie-box')}
                          className={`inline-flex min-h-[38px] cursor-pointer items-center gap-1.5 rounded-lg px-3.5 py-2 text-xs font-bold whitespace-nowrap transition-colors ${
                            showCookieBox
                              ? 'bg-[#4A2C23] text-[#FFF8F2] shadow-xs dark:bg-[#EFE0D2] dark:text-[#231510]'
                              : 'text-muted-foreground hover:text-foreground'
                          }`}
                        >
                          <Cookie className="size-3.5" aria-hidden="true" />
                          Compose Cookie Box ({cookieFlavorCount})
                        </button>
                      )}
                      {hasCustomBuilder && (
                        <button
                          type="button"
                          onClick={() => setCatalogView('builder')}
                          className={`inline-flex min-h-[38px] cursor-pointer items-center gap-1.5 rounded-lg px-3.5 py-2 text-xs font-extrabold whitespace-nowrap transition-colors ${
                            showBuilder
                              ? 'bg-brand text-brand-foreground shadow-xs'
                              : 'text-muted-foreground hover:text-foreground'
                          }`}
                        >
                          {builderMode === 'catering' ? (
                            <UtensilsCrossed className="size-3.5" aria-hidden="true" />
                          ) : (
                            <Package className="size-3.5" aria-hidden="true" />
                          )}
                          Build Your Own {builderModeConfig.label} ({individualItems.length})
                        </button>
                      )}
                      <button
                        type="button"
                        onClick={() => {
                          setCatalogView('catalog');
                          setShowIndividualInPackages(false);
                        }}
                        className={`inline-flex min-h-[38px] cursor-pointer items-center gap-1.5 rounded-lg px-3.5 py-2 text-xs font-bold whitespace-nowrap transition-colors ${
                          !showBuilder && !showCookieBox && !showSnackBox && !showCakeDesigner
                            ? 'bg-foreground text-background shadow-xs'
                            : 'text-muted-foreground hover:text-foreground'
                        }`}
                      >
                        <ShoppingBag className="size-3.5" aria-hidden="true" />
                        {hasCustomBuilder
                          ? `Ready-Made Packages (${readyPackages.length})`
                          : `Full Menu (${catalogSourceProducts.length})`}
                      </button>
                    </div>
                    <p className="text-xs font-medium text-muted-foreground">
                      {showCakeDesigner
                        ? 'Preview flavour, tiers, shape, cake writing & message card live'
                        : showSnackBox
                          ? 'Pick 4, 6, or 8 snacks and watch your box fill compartment by compartment'
                          : showCookieBox
                            ? 'Pick 4, 6, or 12 cookies and watch your box fill live'
                            : hasCustomBuilder
                              ? `Min ${Math.max(1, vendor.customBuilderMinQty ?? builderModeConfig.defaultMinQty)} ${builderModeConfig.unitPlural} · ${hideDirectWhatsApp ? 'Custom quote request' : 'Direct WhatsApp order'}`
                              : hasCakeDesigner
                                ? 'Customize a live celebration cake or browse ready menu items'
                                : 'Mix & match items into a custom gift box'}
                    </p>
                  </div>
                )}

                {showCakeDesigner ? (
                  <CustomCakeBuilder
                    key={`cake-designer-${vendor.id}`}
                    vendor={vendor}
                    currency={currency}
                    shareUrl={shareUrl}
                    leadModeActive={hideDirectWhatsApp}
                    allowDirectOrder={allowDirectOrder}
                    onAddCustomCakeToBasket={handleAddComposedCustomCake}
                    onGetQuote={onGetQuote}
                    onTrackWhatsAppClick={(vendorId) => onTrackWhatsAppClick?.(vendorId)}
                  />
                ) : showSnackBox ? (
                  <SnackBoxBuilder
                    key={vendor.id}
                    vendor={vendor}
                    currency={currency}
                    shareUrl={shareUrl}
                    leadModeActive={hideDirectWhatsApp}
                    allowDirectOrder={allowDirectOrder}
                    onAddCustomSnackBoxToBasket={handleAddComposedSnackBox}
                    onGetQuote={onGetQuote}
                    onTrackWhatsAppClick={(vendorId) => onTrackWhatsAppClick?.(vendorId)}
                  />
                ) : showCookieBox ? (
                  <CookieBoxBuilder
                    key={vendor.id}
                    vendor={vendor}
                    currency={currency}
                    shareUrl={shareUrl}
                    leadModeActive={hideDirectWhatsApp}
                    allowDirectOrder={allowDirectOrder}
                    onAddCustomBoxToBasket={handleAddComposedCookieBox}
                    onGetQuote={onGetQuote}
                    onTrackWhatsAppClick={(vendorId) => onTrackWhatsAppClick?.(vendorId)}
                  />
                ) : showBuilder ? (
                  <VendorCustomBoxBuilder
                    key={vendor.id}
                    vendor={vendor}
                    currency={currency}
                    shareUrl={shareUrl}
                    browsingLocation={effectiveLocationLabel}
                    leadModeActive={hideDirectWhatsApp}
                    onGetQuote={onGetQuote}
                    onTrackWhatsAppClick={(vendorId) => onTrackWhatsAppClick?.(vendorId)}
                  />
                ) : (
                  <>
                {hasCakeDesigner && !showCakeDesigner && (
                  <div className="mb-5 flex flex-wrap items-center justify-between gap-3 rounded-xl border border-[#E7DCD0] bg-[#FAF6F1] px-4 py-3 text-[#2C1D16] dark:border-[#2E2520] dark:bg-[#1A1512] dark:text-[#F6EFE9]">
                    <div className="flex items-center gap-2.5 text-xs">
                      <Cake className="size-4 shrink-0 text-[#6F4334] dark:text-[#E3BEA6]" aria-hidden="true" />
                      <span>
                        <strong>Custom Cake Studio:</strong> choose flavour, weight, shape, live name on the cake &amp; message card.
                      </span>
                    </div>
                    <button
                      type="button"
                      onClick={() => setCatalogView('cake-designer')}
                      className="cursor-pointer rounded-lg bg-[#2C1A13] px-3 py-1.5 text-xs font-bold text-[#FAF6F1] transition-colors hover:bg-[#42281E] dark:bg-[#EFE0D2] dark:text-[#231510] dark:hover:bg-[#E2CCB7]"
                    >
                      Design Your Cake
                    </button>
                  </div>
                )}
                {hasCookieBox && catalogFilters.categoryId === 'cookies' && (
                  <div className="mb-5 flex flex-wrap items-center justify-between gap-3 rounded-xl border border-[#E7DCD0] bg-[#FAF6F1] px-4 py-3 text-[#2C1D16] dark:border-[#2E2520] dark:bg-[#1A1512] dark:text-[#F6EFE9]">
                    <div className="flex items-center gap-2.5 text-xs">
                      <Cookie className="size-4 shrink-0 text-[#6F4334] dark:text-[#E3BEA6]" aria-hidden="true" />
                      <span>
                        <strong>Build a custom cookie box:</strong> pick 4, 6, or 12 flavors and preview your gift box live.
                      </span>
                    </div>
                    <button
                      type="button"
                      onClick={() => setCatalogView('cookie-box')}
                      className="inline-flex min-h-[36px] cursor-pointer items-center gap-1.5 rounded-lg bg-[#4A2C23] px-3.5 py-1.5 text-xs font-semibold text-[#FFF8F2] whitespace-nowrap hover:bg-[#3A211A] dark:bg-[#EFE0D2] dark:text-[#231510]"
                    >
                      Compose Your Box
                    </button>
                  </div>
                )}
                <div className="flex flex-col justify-between gap-4 border-b border-border pb-5 sm:flex-row sm:items-end">
                  <div>
                    <p className="text-xs font-medium text-muted-foreground">
                      {isPartyStore
                        ? hideDirectWhatsApp
                          ? 'Event Packages & Quote Requests'
                          : 'Event Packages & Direct Booking'
                        : hasCustomBuilder && !showIndividualInPackages
                          ? 'Fixed Per-Plate Deals & Ready-Made Menus'
                          : hideDirectWhatsApp
                            ? allowDirectOrder
                              ? 'Store Catalog & Online Ordering'
                              : 'Store Catalog & Instant Quotes'
                            : 'Store Catalog & Direct Ordering'}
                    </p>
                    <h2
                      className="mt-1 text-2xl font-bold tracking-tight text-foreground sm:text-3xl"
                      style={{ fontFamily: 'var(--font-editorial)' }}
                    >
                      {activeCategoryLabel}
                    </h2>
                  </div>

                  <div className="flex flex-wrap items-center gap-3">
                    {catalogSourceProducts.length > 0 && (
                      <span className="text-xs text-muted-foreground tabular-nums">
                        Showing <strong className="text-foreground">{displayedProducts.length}</strong>{' '}
                        of {catalogSourceProducts.length}{' '}
                        {catalogSourceProducts.length === 1 ? 'item' : 'items'}
                      </span>
                    )}

                    {/* Compact Veg/Non-Veg toggle only when small menu doesn't use sidebar */}
                    {!useSidebarLayout && hasFoodTypeTags && (
                      <div
                        className="inline-flex items-center gap-1 rounded-lg bg-muted/60 p-1"
                        role="group"
                        aria-label="Filter menu by Veg or Non-Veg"
                      >
                        <button
                          type="button"
                          onClick={() =>
                            setCatalogFilters((prev) => ({ ...prev, foodType: 'all' }))
                          }
                          className={`cursor-pointer rounded-md px-2.5 py-1 text-xs font-semibold transition-colors ${
                            catalogFilters.foodType === 'all'
                              ? 'bg-background text-foreground shadow-xs'
                              : 'text-muted-foreground hover:text-foreground'
                          }`}
                        >
                          All ({catalogSourceProducts.length})
                        </button>
                        {vegCount > 0 && (
                          <button
                            type="button"
                            onClick={() =>
                              setCatalogFilters((prev) => ({
                                ...prev,
                                foodType: prev.foodType === 'veg' ? 'all' : 'veg',
                              }))
                            }
                            className={`inline-flex cursor-pointer items-center gap-1 rounded-md px-2.5 py-1 text-xs font-semibold transition-colors ${
                              catalogFilters.foodType === 'veg'
                                ? 'bg-emerald-600 text-white'
                                : 'text-foreground/80 hover:bg-background/70'
                            }`}
                          >
                            <FoodTypeIcon foodType="veg" size="xs" />
                            Veg ({vegCount})
                          </button>
                        )}
                        {nonVegCount > 0 && (
                          <button
                            type="button"
                            onClick={() =>
                              setCatalogFilters((prev) => ({
                                ...prev,
                                foodType: prev.foodType === 'non-veg' ? 'all' : 'non-veg',
                              }))
                            }
                            className={`inline-flex cursor-pointer items-center gap-1 rounded-md px-2.5 py-1 text-xs font-semibold transition-colors ${
                              catalogFilters.foodType === 'non-veg'
                                ? 'bg-red-600 text-white'
                                : 'text-foreground/80 hover:bg-background/70'
                            }`}
                          >
                            <FoodTypeIcon foodType="non-veg" size="xs" />
                            Non-Veg ({nonVegCount})
                          </button>
                        )}
                      </div>
                    )}

                    {/* Cards vs. Tactile Letter-Tile Café Menu Board Toggle */}
                    {catalogSourceProducts.length > 0 && (
                      <div
                        className="inline-flex items-center gap-1 rounded-lg border border-border bg-muted/60 p-1"
                        role="group"
                        aria-label="Menu display style"
                      >
                        <button
                          type="button"
                          onClick={() => setMenuDisplayStyle('grid')}
                          className={`inline-flex min-h-[32px] cursor-pointer items-center gap-1.5 rounded-md px-2.5 py-1 text-xs font-semibold whitespace-nowrap transition-colors ${
                            menuDisplayStyle === 'grid'
                              ? 'bg-background text-foreground shadow-xs'
                              : 'text-muted-foreground hover:text-foreground'
                          }`}
                        >
                          <LayoutGrid className="size-3.5" aria-hidden="true" />
                          Cards
                        </button>
                        <button
                          type="button"
                          onClick={() => setMenuDisplayStyle('board')}
                          className={`inline-flex min-h-[32px] cursor-pointer items-center gap-1.5 rounded-md px-2.5 py-1 text-xs font-semibold whitespace-nowrap transition-colors ${
                            menuDisplayStyle === 'board'
                              ? 'bg-[#2D1B14] text-[#FAF4EA] shadow-xs dark:bg-[#C8DB82] dark:text-[#231510]'
                              : 'text-muted-foreground hover:text-foreground'
                          }`}
                        >
                          <List className="size-3.5" aria-hidden="true" />
                          Menu Board
                        </button>
                      </div>
                    )}

                    {/* Desktop Sort Control */}
                    {catalogSourceProducts.length >= 2 && (
                      <label className="hidden items-center gap-2 text-xs text-muted-foreground lg:inline-flex">
                        <span className="whitespace-nowrap">Sort</span>
                        <select
                          aria-label="Sort menu items"
                          value={catalogFilters.sortBy}
                          onChange={(e) =>
                            setCatalogFilters((prev) => ({
                              ...prev,
                              sortBy: e.target.value as StorefrontSortKey,
                            }))
                          }
                          className="h-9 cursor-pointer rounded-lg border border-border bg-background px-2.5 text-xs font-semibold text-foreground focus:border-brand focus:outline-none"
                        >
                          <option value="featured">Featured</option>
                          <option value="price-asc">Price: Low to High</option>
                          <option value="price-desc">Price: High to Low</option>
                          <option value="name-asc">Name: A to Z</option>
                        </select>
                      </label>
                    )}
                  </div>
                </div>

                {vendor.products.length === 0 ? (
                  <div className="mt-6 rounded-2xl border border-dashed border-border bg-card p-8 text-center">
                    <ShoppingBag
                      className="mx-auto size-8 text-brand"
                      aria-hidden="true"
                    />
                    <h3 className="mt-3 text-base font-extrabold text-foreground">
                      {canEdit
                        ? isPartyStore
                          ? 'No event packages added yet'
                          : 'No products or menu items added yet'
                        : isPartyStore
                          ? 'Event Packages & Pricing on Request'
                          : hideDirectWhatsApp
                            ? 'Menu & Custom Quotes on Request'
                            : 'Menu & Custom Quotes on WhatsApp'}
                    </h3>
                    <p className="mx-auto mt-1.5 max-w-lg text-xs leading-relaxed text-muted-foreground sm:text-sm">
                      {canEdit
                        ? isPartyStore
                          ? 'Add your event packages, photos, and pricing anytime from Edit Storefront so customers can browse and enquire.'
                          : 'Add your cakes, catering menus, or packages anytime from Edit Storefront so customers can order online.'
                        : hideDirectWhatsApp
                          ? `Request a quote on FindMyBites for the latest ${isPartyStore ? 'event packages, availability, and custom quotes' : 'menu, photos, and custom order pricing'}.`
                          : `Chat directly with ${vendor.name} on WhatsApp for their latest ${isPartyStore ? 'event packages, availability, and custom quotes' : 'menu, photos, and custom order pricing'}.`}
                    </p>
                    <div className="mt-5 flex flex-wrap items-center justify-center gap-2.5">
                      {canEdit && onEditStorefront && rawVendor && (
                        <button
                          type="button"
                          onClick={() => onEditStorefront(rawVendor)}
                          className="inline-flex cursor-pointer items-center gap-1.5 rounded-xl bg-brand px-4 py-2.5 text-xs font-bold text-brand-foreground shadow-sm hover:bg-brand-hover"
                        >
                          <Edit3 className="size-3.5" aria-hidden="true" />
                          {isPartyStore ? 'Add Event Packages' : 'Add Products & Menu'}
                        </button>
                      )}
                      {hideDirectWhatsApp ? (
                        <button
                          type="button"
                          onClick={() =>
                            isFoodBuyNowStore
                              ? openBuyNowForProduct(activeProduct, activeProductVariant?.id)
                              : onGetQuote?.(vendor, vendor.category)
                          }
                          className="inline-flex cursor-pointer items-center gap-1.5 rounded-xl bg-brand px-4 py-2.5 text-xs font-bold text-brand-foreground shadow-sm transition-colors hover:bg-brand-hover"
                        >
                          {isFoodBuyNowStore ? (
                            <>
                              <ShoppingBag className="size-3.5" aria-hidden="true" />
                              Buy Now
                            </>
                          ) : (
                            <>
                              <MessageCircle className="size-3.5" aria-hidden="true" />
                              Get quote
                            </>
                          )}
                        </button>
                      ) : (
                        <a
                          href={buildWhatsAppUrl(
                            vendor,
                            `Hi ${vendor.name}, I found your storefront on FindMyBites (${shareUrl}). Please share your latest ${isPartyStore ? 'event packages & pricing' : 'menu & pricing'}.`
                          )}
                          target="_blank"
                          rel="noopener noreferrer"
                          onClick={() => onTrackWhatsAppClick?.(vendor.id)}
                          className="inline-flex items-center gap-1.5 rounded-xl bg-[#25D366] px-4 py-2.5 text-xs font-bold text-white shadow-sm transition-colors hover:bg-[#1ebe5d]"
                        >
                          <MessageCircle className="size-3.5" aria-hidden="true" />
                          Ask on WhatsApp
                        </a>
                      )}
                    </div>
                  </div>
                ) : hasCustomBuilder && !showIndividualInPackages && readyPackages.length === 0 ? (
                  <div className="mt-6 rounded-2xl border border-dashed border-amber-500/45 bg-amber-500/5 p-8 text-center">
                    <Package className="mx-auto size-8 text-amber-600 dark:text-amber-400" aria-hidden="true" />
                    <h3 className="mt-3 text-base font-extrabold text-foreground">
                      {canEdit
                        ? 'No Ready-Made Packages added yet'
                        : hideDirectWhatsApp
                          ? `Build Your Own Custom ${builderModeConfig.unitSingular.charAt(0).toUpperCase() + builderModeConfig.unitSingular.slice(1)} or Request a Quote`
                          : `Build Your Own Custom ${builderModeConfig.unitSingular.charAt(0).toUpperCase() + builderModeConfig.unitSingular.slice(1)} or Enquire on WhatsApp`}
                    </h3>
                    <p className="mx-auto mt-1.5 max-w-lg text-xs leading-relaxed text-muted-foreground sm:text-sm">
                      {canEdit
                        ? 'Add fixed per-plate deals (for example, "₹250 Classic Veg Plate" with the exact list of dishes included) from Edit Storefront → + Add Ready-Made Package.'
                        : hideDirectWhatsApp
                          ? `${vendor.name} lets you customize your own ${builderModeConfig.unitSingular} dish-by-dish in the builder, or request a fixed per-plate quote on FindMyBites.`
                          : `${vendor.name} lets you customize your own ${builderModeConfig.unitSingular} dish-by-dish in the builder, or message directly on WhatsApp for fixed per-plate quotes.`}
                    </p>
                    <div className="mt-5 flex flex-wrap items-center justify-center gap-2.5">
                      {canEdit && onEditStorefront && rawVendor ? (
                        <button
                          type="button"
                          onClick={() => onEditStorefront(rawVendor)}
                          className="inline-flex cursor-pointer items-center gap-1.5 rounded-xl bg-brand px-4 py-2.5 text-xs font-bold text-brand-foreground shadow-sm hover:bg-brand-hover"
                        >
                          <Edit3 className="size-3.5" aria-hidden="true" />
                          Open Edit Storefront &amp; Add Package
                        </button>
                      ) : (
                        <button
                          type="button"
                          onClick={() => setCatalogView('builder')}
                          className="inline-flex cursor-pointer items-center gap-1.5 rounded-xl bg-brand px-4 py-2.5 text-xs font-bold text-brand-foreground shadow-sm hover:bg-brand-hover"
                        >
                          <UtensilsCrossed className="size-3.5" aria-hidden="true" />
                          Open {builderModeConfig.label}
                        </button>
                      )}
                      {individualItems.length > 0 && (
                        <button
                          type="button"
                          onClick={() => setShowIndividualInPackages(true)}
                          className="inline-flex cursor-pointer items-center gap-1.5 rounded-xl border border-border bg-card px-4 py-2.5 text-xs font-semibold text-foreground hover:border-brand hover:text-brand"
                        >
                          Browse All {individualItems.length} Individual Dishes
                        </button>
                      )}
                    </div>
                  </div>
                ) : (
                  <>
                    {hasCustomBuilder && showIndividualInPackages && (
                      <div className="mt-4 flex flex-wrap items-center justify-between gap-2 rounded-xl border border-border bg-muted/40 px-3.5 py-2 text-xs text-muted-foreground">
                        <span>
                          Showing all {catalogSourceProducts.length} individual dishes &amp; packages.
                        </span>
                        <button
                          type="button"
                          onClick={() => {
                            setShowIndividualInPackages(false);
                            resetCatalogFilters();
                          }}
                          className="cursor-pointer font-bold text-brand hover:underline"
                        >
                          Show Ready-Made Packages only ({readyPackages.length})
                        </button>
                      </div>
                    )}

                    {/* Mobile / Tablet Category Bar + Filter & Sort Drawer (when adaptive sidebar applies) */}
                    {useSidebarLayout && (
                      <div className="mt-5">
                        <StorefrontMobileFilterControls
                          vendor={vendor}
                          totalCatalogCount={catalogSourceProducts.length}
                          filteredCount={displayedProducts.length}
                          categories={categories}
                          priceBuckets={priceBuckets}
                          dietaryTags={dietaryTags}
                          vegCount={vegCount}
                          nonVegCount={nonVegCount}
                          hasOutOfStockItems={hasOutOfStockItems}
                          quickOrderCount={quickOrderCount}
                          filters={catalogFilters}
                          onChangeFilters={setCatalogFilters}
                          onResetFilters={resetCatalogFilters}
                          isPartyStore={isPartyStore}
                          drawerOpen={mobileFilterOpen}
                          onOpenDrawer={() => setMobileFilterOpen(true)}
                          onCloseDrawer={() => setMobileFilterOpen(false)}
                        />
                      </div>
                    )}

                    <div
                      className={`mt-6 ${
                        useSidebarLayout
                          ? 'grid grid-cols-1 items-start gap-8 lg:grid-cols-[260px_minmax(0,1fr)]'
                          : ''
                      }`}
                    >
                      {useSidebarLayout && (
                        <StorefrontDesktopSidebar
                          vendor={vendor}
                          totalCatalogCount={catalogSourceProducts.length}
                          filteredCount={displayedProducts.length}
                          categories={categories}
                          priceBuckets={priceBuckets}
                          dietaryTags={dietaryTags}
                          vegCount={vegCount}
                          nonVegCount={nonVegCount}
                          hasOutOfStockItems={hasOutOfStockItems}
                          quickOrderCount={quickOrderCount}
                          filters={catalogFilters}
                          onChangeFilters={setCatalogFilters}
                          onResetFilters={resetCatalogFilters}
                          isPartyStore={isPartyStore}
                        />
                      )}

                      <div className="min-w-0">
                        {activeFilterCount > 0 && (
                          <div className="mb-4 flex flex-wrap items-center justify-between gap-2 border-b border-border/70 pb-3 text-xs text-muted-foreground">
                            <div className="flex flex-wrap items-center gap-2">
                              <span className="font-semibold text-foreground">Active filters:</span>
                              {catalogFilters.categoryId !== 'all' && (
                                <span>{activeCategoryLabel}</span>
                              )}
                              {catalogFilters.foodType !== 'all' && (
                                <span>
                                  {catalogFilters.foodType === 'veg' ? 'Veg only' : 'Non-Veg only'}
                                </span>
                              )}
                              {catalogFilters.dietaryTag !== 'all' && (
                                <span>
                                  {dietaryTags.find((t) => t.value === catalogFilters.dietaryTag)
                                    ?.label || catalogFilters.dietaryTag}
                                </span>
                              )}
                              {catalogFilters.priceBucketId !== 'all' && (
                                <span>
                                  {priceBuckets.find((b) => b.id === catalogFilters.priceBucketId)
                                    ?.label || 'Price range'}
                                </span>
                              )}
                              {catalogFilters.inStockOnly && <span>In stock</span>}
                              {catalogFilters.quickOrderOnly && <span>Ready within 24h</span>}
                              {catalogFilters.searchQuery.trim() && (
                                <span>“{catalogFilters.searchQuery.trim()}”</span>
                              )}
                            </div>
                            <button
                              type="button"
                              onClick={resetCatalogFilters}
                              className="cursor-pointer font-semibold text-brand hover:underline whitespace-nowrap shrink-0"
                            >
                              Reset filters
                            </button>
                          </div>
                        )}

                        {displayedProducts.length === 0 ? (
                          <div className="rounded-2xl border border-dashed border-border bg-card p-10 text-center">
                            <p className="text-base font-bold text-foreground">
                              No menu items match your current filters
                            </p>
                            <p className="mt-1.5 text-xs text-muted-foreground">
                              Try switching categories, clearing your search, or resetting price and
                              dietary filters.
                            </p>
                            <button
                              type="button"
                              onClick={resetCatalogFilters}
                              className="mt-4 inline-flex cursor-pointer items-center justify-center rounded-lg bg-foreground px-4 py-2 text-xs font-bold text-background transition-opacity hover:opacity-90"
                            >
                              Reset all filters
                            </button>
                          </div>
                        ) : menuDisplayStyle === 'board' ? (
                          <LetterTileMenuBoard
                            vendorName={vendor.name}
                            products={displayedProducts}
                            currency={currency}
                            basket={basket}
                            allowDirectOrder={allowDirectOrder}
                            hideDirectWhatsApp={hideDirectWhatsApp}
                            onAddProduct={(prod) => {
                              const defaultVar =
                                prod.variants && prod.variants.length > 0
                                  ? prod.variants[0]
                                  : undefined;
                              const key = defaultVar
                                ? `${prod.id}::${defaultVar.id}`
                                : prod.id;
                              updateBasketQty(key, 1);
                            }}
                            onDecrementProduct={(prod) => {
                              const defaultVar =
                                prod.variants && prod.variants.length > 0
                                  ? prod.variants[0]
                                  : undefined;
                              const key = defaultVar
                                ? `${prod.id}::${defaultVar.id}`
                                : prod.id;
                              updateBasketQty(key, -1);
                            }}
                            onAskPrice={(prod) => {
                              if (hideDirectWhatsApp || !vendor.whatsappNumber?.trim()) {
                                if (isFoodBuyNowStore) {
                                  openBuyNowForProduct(prod);
                                } else {
                                  onGetQuote?.(vendor, prod.name, prod.id);
                                }
                                return;
                              }
                              onTrackWhatsAppClick?.(vendor.id);
                              const msg = `Hi ${vendor.name}, I saw "${prod.name}" on your FindMyBites Menu Board (${shareUrl}). Could you share the latest price and availability?`;
                              const a = document.createElement('a');
                              a.href = buildWhatsAppUrl(vendor, msg);
                              a.target = '_blank';
                              a.rel = 'noopener noreferrer';
                              a.click();
                            }}
                          />
                        ) : (
                    <div
                      className={`grid grid-cols-1 gap-6 sm:grid-cols-2 ${
                        useSidebarLayout ? 'xl:grid-cols-3' : 'lg:grid-cols-3'
                      }`}
                    >
                  {displayedProducts.map((product) => {
                    const isSelected = activeProduct?.id === product.id;
                    const hasVariants = Boolean(product.variants && product.variants.length > 0);
                    const selectedVariant = hasVariants
                      ? product.variants!.find((v) => v.id === selectedVariants[product.id]) ??
                        product.variants![0]
                      : undefined;
                    const basketKey = selectedVariant
                      ? `${product.id}::${selectedVariant.id}`
                      : product.id;
                    const activePriceUsd = selectedVariant
                      ? selectedVariant.priceUsd
                      : product.priceUsd;
                    const isUnconfirmedPrice =
                      isProductPriceUnconfirmed(product) || !(Number(activePriceUsd) > 0);
                    const activeServesText = selectedVariant
                      ? selectedVariant.serves
                        ? `${selectedVariant.label} · ${selectedVariant.serves}`
                        : selectedVariant.label
                      : product.serves;
                    const qty = basket[basketKey] ?? 0;
                    const foodTypeText =
                      product.foodType === 'veg'
                        ? ' · Veg'
                        : product.foodType === 'non-veg'
                          ? ' · Non-Veg'
                          : '';
                    const dietarySuffix =
                      product.dietaryTags && product.dietaryTags.length > 0
                        ? ` [${product.dietaryTags.join(', ')}]`
                        : '';
                    const deliveryRegionSuffix = effectiveLocationLabel
                      ? ` · Location: ${effectiveLocationLabel}`
                      : '';
                    const localizedProductName = localizeProductNameForLocation(
                      product.name,
                      effectiveLocationLabel
                    );
                    const waItemName = selectedVariant
                      ? `${localizedProductName} (${selectedVariant.label})`
                      : localizedProductName;
                    const chosenColors = selectedColorsByProduct[product.id] ?? [];
                    const balloonColorsSuffix =
                      chosenColors.length > 0 ? ` · Balloon Colors: ${chosenColors.join(', ')}` : '';
                    const includedListSuffix =
                      product.isPackage && product.includedItems && product.includedItems.length > 0
                        ? ` | Includes: ${product.includedItems.join(', ')}`
                        : '';
                    const minQtySuffix =
                      product.isPackage && product.minOrderQty && product.minOrderQty > 1
                        ? ` (Min ${product.minOrderQty})`
                        : '';
                    const priceTextForWa = isUnconfirmedPrice
                      ? 'Price on request'
                      : formatMoney(activePriceUsd, currency);
                    const productWaText = `Hi ${vendor.name}, I saw "${waItemName}" (${priceTextForWa} · ${activeServesText}${minQtySuffix}${foodTypeText}${dietarySuffix}${balloonColorsSuffix}${includedListSuffix}${deliveryRegionSuffix}) on your FindMyBites page (${shareUrl}). Is it available for my upcoming event?`;

                    const isSoldOut = product.inStock === false;
                    return (
                      <div
                        key={product.id}
                        id={`vendor-product-${product.id}`}
                        className={`flex scroll-mt-24 flex-col overflow-hidden rounded-2xl border bg-card transition-all duration-150 hover:-translate-y-0.5 hover:shadow-md ${
                          isSoldOut
                            ? 'border-border opacity-75'
                            : qty > 0
                              ? 'border-[#25D366] ring-2 ring-[#25D366]/20'
                              : isSelected
                                ? 'border-brand ring-2 ring-brand/20'
                                : product.isPackage
                                  ? 'border-amber-500/50 shadow-sm'
                                  : 'border-border'
                        }`}
                      >
                        <div className="relative flex aspect-[4/3] w-full items-center justify-center overflow-hidden border-b border-border/60 bg-white dark:bg-neutral-900">
                          <img
                            src={product.image}
                            alt={`${localizedProductName} by ${vendor.name} - ${vendor.category}`}
                            width={400}
                            height={300}
                            loading="lazy"
                            decoding="async"
                            referrerPolicy="no-referrer"
                            className={`h-full w-full object-contain object-center ${isSoldOut ? 'grayscale-[60%]' : ''}`}
                          />
                          {isSoldOut ? (
                            <span className="absolute left-3 top-3 rounded-full bg-rose-600 px-2.5 py-1 text-[11px] font-bold text-white shadow-sm">
                              Sold Out
                            </span>
                          ) : product.isPackage ? (
                            <span className="absolute left-3 top-3 rounded-full bg-amber-600 px-2.5 py-1 text-[11px] font-extrabold text-white shadow-sm">
                              Ready-Made Deal
                            </span>
                          ) : product.tag ? (
                            <span className="absolute left-3 top-3 rounded-full bg-black/75 px-2.5 py-1 text-[11px] font-semibold text-white backdrop-blur-md">
                              {product.tag}
                            </span>
                          ) : null}
                          <button
                            type="button"
                            onClick={() =>
                              setShareProductTarget({
                                product,
                                variant: selectedVariant ?? null,
                              })
                            }
                            aria-label={`Share ${waItemName} on Instagram, Facebook, X, or LinkedIn`}
                            title="Share to Instagram Stories, Post, Facebook, X & LinkedIn"
                            className="absolute right-3 top-3 inline-flex cursor-pointer items-center gap-1 rounded-full bg-black/75 px-2.5 py-1 text-[11px] font-semibold text-white backdrop-blur-md transition-colors hover:bg-brand"
                          >
                            <Share2 className="size-3" aria-hidden="true" />
                            Share
                          </button>
                          <span className="absolute bottom-3 right-3 rounded-full bg-black/75 px-3 py-1 font-mono text-xs font-bold tabular-nums text-white backdrop-blur-md">
                            {isUnconfirmedPrice ? 'Ask for price' : formatMoney(activePriceUsd, currency)}
                          </span>
                        </div>

                        <div className="flex flex-1 flex-col p-5">
                          <div className="flex flex-wrap items-center justify-between gap-2">
                            <p className="text-xs font-medium text-muted-foreground">
                              {activeServesText}
                              {product.menuSection ? ` · ${product.menuSection}` : ''}
                              {product.advanceHours && product.advanceHours > 0
                                ? ` · ${product.advanceHours}h pre-order`
                                : ''}
                            </p>
                            {!isPartyStore && <FoodTypeBadge foodType={product.foodType} size="sm" />}
                          </div>
                          <h3 className="mt-1.5 text-base font-bold text-foreground">
                            {localizedProductName}
                          </h3>

                          {/* Interactive Weight / Size Variant Selector (e.g. 500g, 1 kg, 2 kg ... 5 kg) */}
                          {hasVariants && (
                            <div className="mt-2.5">
                              <p className="text-[11px] font-semibold text-muted-foreground">
                                Select Weight / Size:
                              </p>
                              <div className="mt-1.5 flex flex-wrap gap-1.5">
                                {product.variants!.map((variant) => {
                                  const isVarActive = selectedVariant?.id === variant.id;
                                  const varBasketQty = basket[`${product.id}::${variant.id}`] ?? 0;
                                  return (
                                    <button
                                      key={variant.id}
                                      type="button"
                                      onClick={() => {
                                        setSelectedVariants((prev) => ({
                                          ...prev,
                                          [product.id]: variant.id,
                                        }));
                                        setSelectedProductId(product.id);
                                      }}
                                      className={`inline-flex cursor-pointer items-center gap-1 rounded-lg border px-2.5 py-1 font-mono text-[11px] font-bold tabular-nums transition-colors ${
                                        isVarActive
                                          ? 'border-brand bg-brand text-brand-foreground shadow-xs'
                                          : 'border-border bg-background text-foreground hover:border-brand/60 hover:text-brand'
                                      }`}
                                    >
                                      <span>{variant.label}</span>
                                      {varBasketQty > 0 && (
                                        <span
                                          className={`rounded-full px-1 text-[10px] font-black ${
                                            isVarActive
                                              ? 'bg-white/25 text-white'
                                              : 'bg-[#25D366]/15 text-[#15803d]'
                                          }`}
                                        >
                                          ×{varBasketQty}
                                        </span>
                                      )}
                                    </button>
                                  );
                                })}
                              </div>
                            </div>
                          )}

                          {/* Interactive Balloon / Decor Color Selector */}
                          {(() => {
                            const effectiveColorOptions = getEffectiveProductColorOptions(vendor, product);
                            if (effectiveColorOptions.length === 0) return null;
                            return (
                              <div className="mt-2.5 rounded-xl border border-brand-border/70 bg-brand-soft/20 p-2.5">
                                <div className="flex flex-wrap items-center justify-between gap-1">
                                  <p className="text-[11px] font-bold text-foreground">
                                    Select Balloon Colors:
                                  </p>
                                  {chosenColors.length > 0 ? (
                                    <button
                                      type="button"
                                      onClick={() =>
                                        setSelectedColorsByProduct((prev) => {
                                          const next = { ...prev };
                                          delete next[product.id];
                                          return next;
                                        })
                                      }
                                      className="cursor-pointer text-[10px] font-semibold text-muted-foreground hover:text-brand"
                                    >
                                      Clear ({chosenColors.length})
                                    </button>
                                  ) : (
                                    <span className="text-[10px] text-muted-foreground">
                                      Pick 1 or more
                                    </span>
                                  )}
                                </div>
                                <div className="mt-1.5 flex flex-wrap gap-1.5">
                                  {effectiveColorOptions.map((colorName) => {
                                    const isColorActive = chosenColors.includes(colorName);
                                    return (
                                      <button
                                        key={colorName}
                                        type="button"
                                        onClick={() => {
                                          setSelectedColorsByProduct((prev) => {
                                            const cur = prev[product.id] ?? [];
                                            const next = cur.includes(colorName)
                                              ? cur.filter((c) => c !== colorName)
                                              : [...cur, colorName];
                                            return { ...prev, [product.id]: next };
                                          });
                                          setSelectedProductId(product.id);
                                        }}
                                        className={`inline-flex cursor-pointer items-center gap-1.5 rounded-full border px-2 py-0.5 text-[11px] font-semibold transition-colors ${
                                          isColorActive
                                            ? 'border-brand bg-brand text-brand-foreground shadow-xs'
                                            : 'border-border bg-background text-foreground hover:border-brand/60'
                                        }`}
                                      >
                                        <span
                                          className="size-2.5 shrink-0 rounded-full border border-black/20"
                                          style={{ backgroundColor: getBalloonColorSwatchHex(colorName) }}
                                          aria-hidden="true"
                                        />
                                        <span>{colorName}</span>
                                        {isColorActive && (
                                          <Check className="size-2.5 shrink-0" aria-hidden="true" />
                                        )}
                                      </button>
                                    );
                                  })}
                                </div>
                                {chosenColors.length > 0 && (
                                  <p className="mt-1.5 text-[10px] font-semibold text-brand">
                                    Selected: {chosenColors.join(', ')}
                                  </p>
                                )}
                              </div>
                            );
                          })()}

                          {product.isPackage && product.minOrderQty && product.minOrderQty > 1 && (
                            <p className="mt-1 text-xs font-bold text-amber-700 dark:text-amber-300">
                              Min order: {product.minOrderQty} {product.serves.toLowerCase().includes('box') ? 'boxes' : 'plates / guests'}
                            </p>
                          )}

                          {product.isPackage &&
                            product.includedItems &&
                            product.includedItems.length > 0 && (
                              <div className="mt-3 rounded-xl border border-amber-500/30 bg-amber-500/5 p-3">
                                <p className="text-[11px] font-extrabold uppercase tracking-wider text-amber-800 dark:text-amber-300">
                                  What&apos;s Included ({product.includedItems.length} items)
                                </p>
                                <ul className="mt-2 space-y-1 text-xs text-foreground">
                                  {product.includedItems.map((item, idx) => (
                                    <li key={`${product.id}-inc-${idx}`} className="flex items-start gap-1.5">
                                      <Check
                                        className="mt-0.5 size-3.5 shrink-0 text-emerald-600 dark:text-emerald-400"
                                        aria-hidden="true"
                                      />
                                      <span>{item}</span>
                                    </li>
                                  ))}
                                </ul>
                              </div>
                            )}

                          {product.dietaryTags && product.dietaryTags.length > 0 && (
                            <div className="mt-2 flex flex-wrap gap-1.5">
                              {product.dietaryTags.map((tag) => (
                                <span
                                  key={tag}
                                  className="rounded-md border border-emerald-500/30 bg-emerald-500/10 px-2 py-0.5 text-[11px] font-semibold text-emerald-700 dark:text-emerald-300"
                                >
                                  {tag}
                                </span>
                              ))}
                            </div>
                          )}
                          <p className="mt-2 flex-1 text-sm leading-relaxed text-muted-foreground">
                            {product.description}
                          </p>

                    <div className="mt-4 flex items-center gap-2 border-t border-border pt-4">
                      {isSoldOut ? (
                        <button
                          type="button"
                          disabled
                          className="inline-flex flex-1 cursor-not-allowed items-center justify-center gap-1.5 rounded-lg border border-rose-500/30 bg-rose-500/10 px-3 py-2 text-xs font-bold text-rose-700 dark:text-rose-300"
                        >
                          Sold Out
                        </button>
                      ) : !allowDirectOrder ? (
                        <button
                          type="button"
                          onClick={() =>
                            isFoodBuyNowStore
                              ? openBuyNowForProduct(product, selectedVariant?.id)
                              : onGetQuote?.(vendor, waItemName, product.id)
                          }
                          className="inline-flex flex-1 cursor-pointer items-center justify-center gap-1.5 rounded-lg bg-brand px-3 py-2 text-xs font-bold text-brand-foreground transition-colors hover:bg-brand-hover whitespace-nowrap"
                        >
                          {isFoodBuyNowStore ? (
                            <>
                              <ShoppingBag className="size-3.5" aria-hidden="true" />
                              Buy Now
                            </>
                          ) : (
                            <>
                              <MessageCircle className="size-3.5" aria-hidden="true" />
                              Get quote
                            </>
                          )}
                        </button>
                      ) : isOrderingPaused ? (
                        <button
                          type="button"
                          disabled
                          className="inline-flex flex-1 cursor-not-allowed items-center justify-center gap-1.5 rounded-lg border border-amber-500/30 bg-amber-500/10 px-3 py-2 text-xs font-semibold text-amber-800 dark:text-amber-300"
                        >
                          Orders Paused
                        </button>
                      ) : qty > 0 ? (() => {
                        const minQty = getProductMinQty(product);
                        const effectiveQty = Math.max(minQty, qty);
                        const isAtMin = minQty > 1 && effectiveQty <= minQty;
                        const draftVal = qtyDrafts[basketKey];
                        return (
                          <div className="inline-flex flex-1 items-center gap-1.5">
                            <div className="inline-flex flex-1 items-center justify-between rounded-lg border border-[#25D366] bg-[#25D366]/10 px-2 py-1.5">
                              <button
                                type="button"
                                disabled={isAtMin}
                                aria-label={
                                  isAtMin
                                    ? `Minimum ${minQty} required for ${waItemName}`
                                    : `Decrease ${waItemName}`
                                }
                                title={isAtMin ? `Minimum order is ${minQty}` : undefined}
                                onClick={() => updateBasketQty(basketKey, -1)}
                                className="grid size-6 cursor-pointer place-items-center rounded-md bg-background text-foreground hover:bg-accent disabled:cursor-not-allowed disabled:opacity-40"
                              >
                                <Minus className="size-3.5" aria-hidden="true" />
                              </button>
                              {minQty > 1 ? (
                                <div className="inline-flex items-center gap-1">
                                  <input
                                    type="number"
                                    min={minQty}
                                    max={5000}
                                    value={draftVal !== undefined ? draftVal : String(effectiveQty)}
                                    aria-label={`Quantity for ${waItemName} (minimum ${minQty})`}
                                    onChange={(e) =>
                                      setQtyDrafts((prev) => ({
                                        ...prev,
                                        [basketKey]: e.target.value,
                                      }))
                                    }
                                    onBlur={() => {
                                      const parsed = Number(draftVal);
                                      setBasketQtyExact(
                                        basketKey,
                                        Number.isFinite(parsed) ? parsed : minQty
                                      );
                                    }}
                                    onKeyDown={(e) => {
                                      if (e.key === 'Enter') {
                                        e.currentTarget.blur();
                                      }
                                    }}
                                    className="w-14 rounded border border-border/70 bg-background px-1 py-0.5 text-center font-mono text-xs font-bold tabular-nums text-foreground focus:border-brand focus:outline-none"
                                  />
                                  <span className="text-[10px] font-semibold text-muted-foreground">
                                    min {minQty}
                                  </span>
                                </div>
                              ) : (
                                <span className="font-mono text-xs font-bold text-foreground">
                                  {effectiveQty}
                                  {selectedVariant ? ` × ${selectedVariant.label}` : ' in order'}
                                </span>
                              )}
                              <button
                                type="button"
                                aria-label={`Add one more ${waItemName}`}
                                onClick={() => updateBasketQty(basketKey, 1)}
                                className="grid size-6 cursor-pointer place-items-center rounded-md bg-[#25D366] text-white hover:bg-[#1ebe5d]"
                              >
                                <Plus className="size-3.5" aria-hidden="true" />
                              </button>
                            </div>
                            {minQty > 1 && (
                              <button
                                type="button"
                                onClick={() => removeBasketItem(basketKey)}
                                aria-label={`Remove ${waItemName} from order`}
                                title="Remove package from order"
                                className="grid size-8 shrink-0 cursor-pointer place-items-center rounded-lg border border-border bg-background text-muted-foreground transition-colors hover:border-rose-500/50 hover:text-rose-600"
                              >
                                <Trash2 className="size-3.5" aria-hidden="true" />
                              </button>
                            )}
                          </div>
                        );
                      })() : isUnconfirmedPrice ? (
                        hideDirectWhatsApp ? (
                          <button
                            type="button"
                            onClick={() => onGetQuote?.(vendor, waItemName, product.id)}
                            className="inline-flex flex-1 cursor-pointer items-center justify-center gap-1.5 rounded-lg border border-border bg-background px-3 py-2 text-xs font-semibold text-foreground transition-colors hover:border-brand hover:text-brand whitespace-nowrap"
                          >
                            <MessageCircle className="size-3.5" aria-hidden="true" />
                            Ask for Price
                          </button>
                        ) : (
                          <a
                            href={buildWhatsAppUrl(vendor, productWaText)}
                            target="_blank"
                            rel="noopener noreferrer"
                            onClick={() => onTrackWhatsAppClick?.(vendor.id)}
                            className="inline-flex flex-1 items-center justify-center gap-1.5 rounded-lg border border-border bg-background px-3 py-2 text-xs font-semibold text-foreground transition-colors hover:border-[#25D366] hover:text-[#15803d] whitespace-nowrap"
                          >
                            <MessageCircle className="size-3.5" aria-hidden="true" />
                            Ask for Price
                          </a>
                        )
                      ) : (
                        <button
                          type="button"
                          onClick={() => {
                            const startQty = getProductMinQty(product);
                            updateBasketQty(basketKey, startQty);
                            setSelectedProductId(product.id);
                          }}
                          className="inline-flex flex-1 cursor-pointer items-center justify-center gap-1.5 rounded-lg border border-border bg-background px-3 py-2 text-xs font-semibold text-foreground transition-colors hover:border-brand hover:text-brand whitespace-nowrap"
                        >
                          <Plus className="size-3.5" aria-hidden="true" />
                          {getProductMinQty(product) > 1
                            ? `Add (${getProductMinQty(product)} min)`
                            : `Add${selectedVariant ? ` ${selectedVariant.label}` : ' to Order'}`}
                        </button>
                      )}

                      <button
                        type="button"
                        onClick={() =>
                          setShareProductTarget({
                            product,
                            variant: selectedVariant ?? null,
                          })
                        }
                        aria-label={`Share ${waItemName}`}
                        title="Share to Instagram Stories, Post, Facebook, X & LinkedIn"
                        className="inline-flex cursor-pointer items-center justify-center rounded-lg border border-border bg-background px-2.5 py-2 text-xs font-semibold text-foreground transition-colors hover:border-brand hover:text-brand"
                      >
                        <Share2 className="size-3.5" aria-hidden="true" />
                      </button>

                      {allowDirectOrder &&
                        (hideDirectWhatsApp ? (
                          <button
                            type="button"
                            onClick={() =>
                              isFoodBuyNowStore
                                ? openBuyNowForProduct(product, selectedVariant?.id)
                                : onGetQuote?.(vendor, waItemName, product.id)
                            }
                            className="inline-flex cursor-pointer items-center justify-center gap-1.5 rounded-lg bg-brand px-3 py-2 text-xs font-bold text-brand-foreground transition-colors hover:bg-brand-hover whitespace-nowrap"
                          >
                            {isFoodBuyNowStore ? (
                              <>
                                <ShoppingBag className="size-3.5" aria-hidden="true" />
                                Buy Now
                              </>
                            ) : (
                              <>
                                <MessageCircle className="size-3.5" aria-hidden="true" />
                                Get quote
                              </>
                            )}
                          </button>
                        ) : (
                          <a
                            href={buildWhatsAppUrl(vendor, productWaText)}
                            target="_blank"
                            rel="noopener noreferrer"
                            onClick={() => onTrackWhatsAppClick?.(vendor.id)}
                            className="inline-flex items-center justify-center gap-1.5 rounded-lg bg-[#25D366] px-3 py-2 text-xs font-bold text-white transition-colors hover:bg-[#1ebe5d] whitespace-nowrap"
                          >
                            <MessageCircle className="size-3.5" aria-hidden="true" />
                            Ask
                          </a>
                        ))}
                    </div>
                        </div>
                      </div>
                    );
                  })}
                    </div>
                        )}
                      </div>
                    </div>
                  </>
                )}
                  </>
                )}
              </>
            );
          })()}
        </section>

        {/* Booking Form + Verified Reviews side-by-side */}
        {!qrMenuMode && (
        <section
          id="vendor-enquiry-form"
          className="grid grid-cols-1 gap-8 border-t border-border pt-10 lg:grid-cols-12"
        >
          <div className="rounded-2xl border border-border bg-card p-6 lg:col-span-7">
            {hideDirectWhatsApp ? (
              <div className="flex h-full flex-col justify-between gap-5">
                <div>
                  <h2 className="text-xl font-extrabold text-foreground">
                    {isFoodBuyNowStore ? 'Order via WhatsApp' : 'Request a Quote'}
                  </h2>
                  <p className="mt-2 text-sm leading-relaxed text-muted-foreground">
                    {isFoodBuyNowStore
                      ? 'Pick your item, delivery date, time slot, and area. Tap Buy Now to send your order directly to FindMyBites WhatsApp for quick confirmation.'
                      : 'Tell us your date, locality, and what you are looking for. FindMyBites will review your request and connect you with the right baker or event vendor.'}
                  </p>
                  {activeProduct && (
                    <div className="mt-4 rounded-xl border border-border bg-muted/40 p-3.5">
                      <p className="text-[11px] font-semibold uppercase tracking-wide text-muted-foreground">
                        Selected Item
                      </p>
                      <p className="mt-0.5 text-sm font-bold text-foreground">
                        {activeProductLabel}{' '}
                        <span className="font-mono font-semibold text-brand">
                          (
                          {isProductPriceUnconfirmed(activeProduct) || !(activeProductPriceUsd > 0)
                            ? 'Ask for price'
                            : formatMoney(activeProductPriceUsd, currency)}
                          )
                        </span>
                      </p>
                    </div>
                  )}
                </div>
                <div className="flex flex-wrap items-center gap-3 pt-2">
                  <button
                    type="button"
                    onClick={() =>
                      isFoodBuyNowStore
                        ? openBuyNowForProduct(activeProduct, activeProductVariant?.id)
                        : onGetQuote?.(
                            vendor,
                            activeProduct ? activeProductLabel : vendor.category,
                            activeProduct?.id
                          )
                    }
                    className="inline-flex cursor-pointer items-center gap-2 rounded-xl bg-brand px-6 py-3 text-sm font-bold text-brand-foreground shadow-sm transition-colors hover:bg-brand-hover"
                  >
                    {isFoodBuyNowStore ? (
                      <>
                        <ShoppingBag className="size-4" aria-hidden="true" />
                        Buy Now
                      </>
                    ) : (
                      <>
                        <MessageCircle className="size-4" aria-hidden="true" />
                        Get quote
                      </>
                    )}
                  </button>
                </div>
              </div>
            ) : (
              <>
            <h2 className="text-xl font-extrabold text-foreground">
              Send a Direct Booking Request
            </h2>
            <p className="mt-1 text-xs text-muted-foreground">
              {basketItems.length > 0 ? (
                <>
                  Order basket:{' '}
                  <strong className="text-foreground">
                    {basketTotalCount} {basketTotalCount === 1 ? 'item' : 'items'} (
                    {formatMoney(basketTotalUsd, currency)})
                  </strong>
                </>
              ) : (
                <>
                  Selected product:{' '}
                  <strong className="text-foreground">
                    {activeProductLabel} (
                    {activeProduct
                      ? isProductPriceUnconfirmed(activeProduct) || !(activeProductPriceUsd > 0)
                        ? 'Ask for price'
                        : formatMoney(activeProductPriceUsd, currency)
                      : ''}
                    )
                  </strong>
                </>
              )}
            </p>

            {submittedRef ? (
              <div className="mt-6 rounded-xl border border-emerald-500/30 bg-emerald-500/10 p-5">
                <div className="flex items-center gap-2 text-emerald-600 dark:text-emerald-400">
                  <Check className="size-5" aria-hidden="true" />
                  <h3 className="text-sm font-bold">
                    Enquiry {submittedRef} Saved — Continue on WhatsApp for Instant Confirmation
                  </h3>
                </div>
                <p className="mt-2 text-xs leading-relaxed text-muted-foreground">
                  Your booking request for {eventDate} ({guests} guests) is saved in your Bookings
                  list.
                </p>
                <div className="mt-4 flex flex-wrap gap-3">
                  <a
                    href={buildWhatsAppUrl(
                      vendor,
                      basketItems.length > 0
                        ? buildBasketWhatsAppMessage()
                        : `Hi ${vendor.name}, I just sent booking enquiry ${submittedRef} for "${activeProductLabel}" on ${eventDate} (${guests} guests). Notes: ${notes || 'None'}`
                    )}
                    target="_blank"
                    rel="noopener noreferrer"
                    onClick={() => onTrackWhatsAppClick?.(vendor.id)}
                    className="inline-flex items-center gap-1.5 rounded-lg bg-[#25D366] px-4 py-2 text-xs font-bold text-white hover:bg-[#1ebe5d]"
                  >
                    <MessageCircle className="size-4" aria-hidden="true" />
                    Send to Vendor on WhatsApp
                  </a>
                  <button
                    type="button"
                    onClick={() => {
                      onClose();
                      onOpenBookings();
                    }}
                    className="cursor-pointer rounded-lg border border-border bg-background px-4 py-2 text-xs font-semibold text-foreground hover:bg-accent"
                  >
                    View My Bookings
                  </button>
                </div>
              </div>
            ) : (
              <form onSubmit={handleSubmit} className="mt-5 space-y-4">
                <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
                  <div>
                    <label htmlFor="v-name" className="block text-xs font-semibold text-foreground">
                      Your Name
                    </label>
                    <input
                      id="v-name"
                      type="text"
                      required
                      value={customerName}
                      onChange={(e) => setCustomerName(e.target.value)}
                      placeholder="Priya Sharma"
                      className="mt-1.5 w-full rounded-lg border border-border bg-background px-3 py-2.5 text-sm text-foreground focus:border-brand focus:outline-none"
                    />
                  </div>
                  <div>
                    <label htmlFor="v-email" className="block text-xs font-semibold text-foreground">
                      Email or Phone
                    </label>
                    <input
                      id="v-email"
                      type="text"
                      required
                      value={customerEmail}
                      onChange={(e) => setCustomerEmail(e.target.value)}
                      placeholder="priya@example.com"
                      className="mt-1.5 w-full rounded-lg border border-border bg-background px-3 py-2.5 text-sm text-foreground focus:border-brand focus:outline-none"
                    />
                  </div>
                </div>

                <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
                  <div>
                    <label htmlFor="v-date" className="block text-xs font-semibold text-foreground">
                      Event Date
                    </label>
                    <input
                      id="v-date"
                      type="date"
                      required
                      value={eventDate}
                      onChange={(e) => setEventDate(e.target.value)}
                      className="mt-1.5 w-full rounded-lg border border-border bg-background px-3 py-2.5 font-mono text-sm text-foreground focus:border-brand focus:outline-none"
                    />
                  </div>
                  <div>
                    <label htmlFor="v-guests" className="block text-xs font-semibold text-foreground">
                      Guest Count
                    </label>
                    <input
                      id="v-guests"
                      type="number"
                      min={5}
                      max={5000}
                      required
                      value={guests}
                      onChange={(e) => setGuests(Number(e.target.value) || 50)}
                      className="mt-1.5 w-full rounded-lg border border-border bg-background px-3 py-2.5 font-mono text-sm tabular-nums text-foreground focus:border-brand focus:outline-none"
                    />
                  </div>
                </div>

                <div>
                  <label htmlFor="v-notes" className="block text-xs font-semibold text-foreground">
                    Event Venue, Flavour, or Customisation Notes
                  </label>
                  <textarea
                    id="v-notes"
                    rows={3}
                    value={notes}
                    onChange={(e) => setNotes(e.target.value)}
                    placeholder="Tell the vendor your area, timing, dietary requirements, or theme..."
                    className="mt-1.5 w-full rounded-lg border border-border bg-background px-3 py-2.5 text-sm text-foreground focus:border-brand focus:outline-none"
                  />
                </div>

                <div className="flex flex-wrap items-center justify-between gap-3 pt-2">
                  <button
                    type="submit"
                    className="cursor-pointer rounded-xl bg-brand px-6 py-2.5 text-sm font-bold text-brand-foreground hover:bg-brand-hover"
                  >
                    Save Booking Request
                  </button>
                  <a
                    href={buildWhatsAppUrl(
                      vendor,
                      basketItems.length > 0
                        ? buildBasketWhatsAppMessage()
                        : `Hi ${vendor.name}, I'm interested in "${activeProduct?.name}" for ${guests} guests on ${eventDate}. ${notes}`
                    )}
                    target="_blank"
                    rel="noopener noreferrer"
                    onClick={() => onTrackWhatsAppClick?.(vendor.id)}
                    className="inline-flex items-center gap-1.5 text-xs font-bold text-[#25D366] hover:underline"
                  >
                    <MessageCircle className="size-4" aria-hidden="true" />
                    Or send directly on WhatsApp →
                  </a>
                </div>
              </form>
            )}
              </>
            )}
          </div>

          <div id="reviews" className="lg:col-span-5">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <h2 className="text-xl font-extrabold text-foreground">
                Customer Reviews ({effectiveReviewCount})
              </h2>
              <div className="flex items-center gap-2.5">
                {safeGoogleReviewUrl && (
                  <a
                    href={safeGoogleReviewUrl}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="inline-flex items-center gap-1 rounded-lg border border-border bg-card px-2.5 py-1 text-xs font-semibold text-foreground transition-colors hover:border-brand hover:text-brand"
                  >
                    <Star className="size-3.5 text-amber-500" aria-hidden="true" />
                    Review on Google
                    <ExternalLink className="size-3" aria-hidden="true" />
                  </a>
                )}
                {effectiveReviewCount > 0 && (
                  <span className="inline-flex items-center gap-1 font-mono text-sm font-bold text-amber-500">
                    <Star className="size-4 fill-amber-400 text-amber-400" aria-hidden="true" />
                    {effectiveRating.toFixed(1)}
                  </span>
                )}
              </div>
            </div>

            {/* Write a Verified Customer Review */}
            <div className="mt-4 rounded-2xl border border-border bg-card p-4">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <p className="text-xs font-bold text-foreground">Write a Verified Customer Review</p>
                <span className="text-[10px] font-medium text-muted-foreground">
                  Moderated before publishing
                </span>
              </div>

              {reviewToken && (
                <div className="mt-2 rounded-lg border border-emerald-500/30 bg-emerald-500/10 px-2.5 py-1.5 text-[11px] font-medium text-emerald-700 dark:text-emerald-300">
                  Verified post-order review link active
                  {reviewOrderRef ? ` for Ref ${reviewOrderRef}` : ''}. One review per order.
                </div>
              )}

              {!user && !reviewToken ? (
                <div className="mt-2 flex flex-wrap items-center justify-between gap-2">
                  <p className="text-xs text-muted-foreground">
                    Reviews require a real FindMyBites booking/quote reference or a post-order review link. Sign in to review a past order.
                  </p>
                  <button
                    type="button"
                    onClick={() => void onSignIn?.()}
                    className="inline-flex cursor-pointer items-center gap-1.5 rounded-lg bg-brand px-3 py-1.5 text-xs font-bold text-brand-foreground hover:bg-brand-hover"
                  >
                    <LogIn className="size-3.5" aria-hidden="true" />
                    Sign In / Sign Up
                  </button>
                </div>
              ) : (
                <form onSubmit={(e) => void handleReviewSubmit(e)} className="mt-2.5 space-y-2.5">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <div className="flex items-center gap-1">
                      {[1, 2, 3, 4, 5].map((star) => (
                        <button
                          key={star}
                          type="button"
                          onClick={() => setReviewRating(star)}
                          aria-label={`Rate ${star} out of 5`}
                          className="cursor-pointer p-0.5"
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
                    <select
                      aria-label="Occasion"
                      value={reviewEventType}
                      onChange={(e) => setReviewEventType(e.target.value)}
                      className="rounded-lg border border-border bg-background px-2.5 py-1 text-xs text-foreground"
                    >
                      <option value="Birthday Party">Birthday Party</option>
                      <option value="Wedding / Reception">Wedding / Reception</option>
                      <option value="Corporate Event">Corporate Event</option>
                      <option value="House Party">House Party</option>
                      <option value="Festival / Gifting">Festival / Gifting</option>
                    </select>
                  </div>

                  {!reviewToken && (
                    <div>
                      <label
                        htmlFor="review-order-ref"
                        className="block text-[11px] font-semibold text-foreground"
                      >
                        Booking / Quote Reference *
                      </label>
                      <input
                        id="review-order-ref"
                        type="text"
                        required
                        value={reviewOrderRef}
                        onChange={(e) => setReviewOrderRef(e.target.value)}
                        placeholder="e.g. FMB-2026-1042 or your booking reference"
                        className="mt-1 w-full rounded-lg border border-border bg-background px-3 py-1.5 font-mono text-xs text-foreground placeholder:font-sans focus:border-brand focus:outline-none"
                      />
                    </div>
                  )}

                  {reviewToken && (
                    <div className="grid gap-2.5 sm:grid-cols-2">
                      <div>
                        <label
                          htmlFor="review-author-name"
                          className="block text-[11px] font-semibold text-foreground"
                        >
                          Your Name *
                        </label>
                        <input
                          id="review-author-name"
                          type="text"
                          required
                          minLength={2}
                          maxLength={80}
                          value={reviewAuthorName || (user?.displayName ?? '')}
                          onChange={(e) => setReviewAuthorName(e.target.value)}
                          placeholder="e.g. Priya R."
                          className="mt-1 w-full rounded-lg border border-border bg-background px-3 py-1.5 text-xs text-foreground focus:border-brand focus:outline-none"
                        />
                      </div>
                      <div>
                        <label
                          htmlFor="review-author-phone"
                          className="block text-[11px] font-semibold text-foreground"
                        >
                          Order Mobile / WhatsApp *
                        </label>
                        <input
                          id="review-author-phone"
                          type="tel"
                          required
                          inputMode="tel"
                          maxLength={20}
                          value={reviewAuthorPhone}
                          onChange={(e) => setReviewAuthorPhone(e.target.value)}
                          placeholder="10-digit mobile number"
                          className="mt-1 w-full rounded-lg border border-border bg-background px-3 py-1.5 text-xs text-foreground focus:border-brand focus:outline-none"
                        />
                        <p className="mt-0.5 text-[10px] text-muted-foreground">
                          Your phone number is only used to verify this review and is never shown publicly.
                        </p>
                      </div>
                    </div>
                  )}

                  <textarea
                    rows={2}
                    required
                    minLength={10}
                    maxLength={800}
                    value={reviewComment}
                    onChange={(e) => setReviewComment(e.target.value)}
                    placeholder={`Share your experience with ${vendor.name} (taste, punctuality, presentation — min 10 characters)...`}
                    className="w-full rounded-lg border border-border bg-background px-3 py-2 text-xs text-foreground focus:border-brand focus:outline-none"
                  />
                  <div className="flex items-center justify-between gap-2">
                    <span className="text-[11px] text-muted-foreground">
                      {user ? (
                        <>
                          Posting as <strong className="text-foreground">{user.displayName || 'Customer'}</strong>
                        </>
                      ) : (
                        <>Verified via post-order invite link</>
                      )}
                    </span>
                    <button
                      type="submit"
                      disabled={submittingReview}
                      className="cursor-pointer rounded-lg bg-brand px-3.5 py-1.5 text-xs font-bold text-brand-foreground hover:bg-brand-hover disabled:opacity-50"
                    >
                      {submittingReview ? 'Submitting…' : 'Submit Review'}
                    </button>
                  </div>
                </form>
              )}
              {reviewStatus && (
                <p className="mt-2 text-xs font-medium text-emerald-600 dark:text-emerald-400">
                  {reviewStatus}
                </p>
              )}
              {reviewError && (
                <p className="mt-2 text-xs font-medium text-rose-600 dark:text-rose-400">
                  {reviewError}
                </p>
              )}
            </div>

            <div className="mt-4 space-y-3">
              {mergedReviews.length === 0 ? (
                <p className="rounded-2xl border border-dashed border-border p-5 text-center text-xs text-muted-foreground">
                  New on FindMyBites — no verified customer reviews yet.
                </p>
              ) : (
                mergedReviews.map((rev) => (
                  <div key={rev.id} className="rounded-2xl border border-border bg-card p-4">
                    <div className="flex items-center justify-between gap-2 text-xs">
                      <div className="flex flex-wrap items-center gap-1.5">
                        <span className="font-bold text-foreground">{rev.author}</span>
                        {rev.isCloud && (
                          <span className="rounded-full bg-emerald-500/15 px-1.5 py-0.5 text-[9px] font-bold text-emerald-600 dark:text-emerald-400">
                            {rev.orderReference ? 'Verified Order' : 'Verified'}
                          </span>
                        )}
                      </div>
                      <div className="flex items-center gap-2">
                        <span className="font-mono font-semibold text-amber-500">
                          {rev.rating.toFixed(1)}★
                        </span>
                        {rev.isCloud && user && rev.authorId === user.uid && (
                          <button
                            type="button"
                            onClick={() => void handleDeleteReview(rev.id)}
                            aria-label="Delete your review"
                            className="cursor-pointer text-muted-foreground hover:text-red-500"
                          >
                            <Trash2 className="size-3.5" />
                          </button>
                        )}
                      </div>
                    </div>
                    <p className="mt-0.5 text-[11px] text-muted-foreground">
                      {rev.role} · {rev.date}
                    </p>
                    <p className="mt-2 text-sm leading-relaxed text-muted-foreground">
                      “{rev.comment}”
                    </p>

                    {/* Public Vendor Reply */}
                    {rev.vendorReply && (
                      <div className="mt-3 rounded-xl border border-border/80 bg-muted/40 p-3">
                        <p className="text-[11px] font-bold text-foreground">
                          Response from {vendor.name}
                          {rev.vendorRepliedAt ? (
                            <span className="ml-1.5 font-normal text-muted-foreground">
                              · {rev.vendorRepliedAt.slice(0, 10)}
                            </span>
                          ) : null}
                        </p>
                        <p className="mt-1 text-xs leading-relaxed text-muted-foreground">
                          {rev.vendorReply}
                        </p>
                      </div>
                    )}

                    {/* Single Public Reply Control for Store Owner (no edit/delete of customer review) */}
                    {canEdit && rev.isCloud && !rev.vendorReply && (
                      <div className="mt-3 border-t border-border/60 pt-2.5">
                        {replyingReviewId === rev.id ? (
                          <form
                            onSubmit={(e) => void handleReplySubmit(e, rev.id)}
                            className="space-y-2"
                          >
                            <textarea
                              rows={2}
                              required
                              minLength={3}
                              maxLength={600}
                              value={replyDraft}
                              onChange={(e) => setReplyDraft(e.target.value)}
                              placeholder="Write one public reply to this customer review..."
                              className="w-full rounded-lg border border-border bg-background px-2.5 py-1.5 text-xs text-foreground focus:border-brand focus:outline-none"
                            />
                            <div className="flex items-center justify-end gap-2">
                              <button
                                type="button"
                                onClick={() => {
                                  setReplyingReviewId(null);
                                  setReplyDraft('');
                                }}
                                className="cursor-pointer rounded-md px-2.5 py-1 text-[11px] font-semibold text-muted-foreground hover:text-foreground"
                              >
                                Cancel
                              </button>
                              <button
                                type="submit"
                                disabled={submittingReply}
                                className="cursor-pointer rounded-md bg-brand px-3 py-1 text-[11px] font-bold text-brand-foreground hover:bg-brand-hover disabled:opacity-50"
                              >
                                {submittingReply ? 'Posting…' : 'Post Public Reply'}
                              </button>
                            </div>
                          </form>
                        ) : (
                          <button
                            type="button"
                            onClick={() => {
                              setReplyingReviewId(rev.id);
                              setReplyDraft('');
                            }}
                            className="cursor-pointer text-[11px] font-bold text-brand hover:underline"
                          >
                            Reply publicly (1 reply allowed)
                          </button>
                        )}
                      </div>
                    )}
                    {replyFeedback[rev.id] && (
                      <p className="mt-1.5 text-[11px] font-medium text-emerald-600 dark:text-emerald-400">
                        {replyFeedback[rev.id]}
                      </p>
                    )}
                  </div>
                ))
              )}
            </div>
          </div>
        </section>
        )}

        {/* Internal Linking: More Local Vendors & Locality Directory */}
        {(() => {
          const citySlug = slugifySeoSegment(vendor.city);
          const areaSlug = slugifySeoSegment(vendor.area || '');
          const catSlug = slugifySeoSegment(vendor.category);
          const isBaker =
            vendor.marketplace !== 'party' &&
            (vendor.category.toLowerCase().includes('baker') ||
              vendor.category.toLowerCase().includes('cake') ||
              vendor.category.toLowerCase().includes('dessert'));
          const localityHref =
            areaSlug && areaSlug !== citySlug && !STATE_SLUGS_SKIP_LOCALITY.has(areaSlug)
              ? `/${citySlug}/${areaSlug}/${isBaker ? 'custom-cakes' : catSlug}`
              : null;
          const areaDisplay = humanizeSeoSegment(vendor.area || '');
          const cityDisplay = humanizeSeoSegment(vendor.city || 'Hyderabad');

          const peerVendors = relatedVendors
            .filter(
              (other) =>
                other.id !== vendor.id &&
                !other.isDemo &&
                other.products.length > 0 &&
                slugifySeoSegment(other.city) === citySlug
            )
            .sort((a, b) => {
              const aSameCat = a.category === vendor.category ? 1 : 0;
              const bSameCat = b.category === vendor.category ? 1 : 0;
              if (bSameCat !== aSameCat) return bSameCat - aSameCat;
              const aSameArea = slugifySeoSegment(a.area) === areaSlug ? 1 : 0;
              const bSameArea = slugifySeoSegment(b.area) === areaSlug ? 1 : 0;
              return bSameArea - aSameArea;
            })
            .slice(0, 6);

          return (
            <section className="space-y-4 rounded-2xl border border-border bg-card/70 p-5">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div>
                  <h2 className="text-base font-extrabold text-foreground">
                    More Local Vendors in {cityDisplay}
                  </h2>
                  <p className="text-xs text-muted-foreground">
                    Compare other {cityDisplay} bakers, caterers and party vendors and request quotes
                    on FindMyBites.
                  </p>
                </div>
                <div className="flex flex-wrap items-center gap-2 text-xs font-bold">
                  {localityHref && areaDisplay && (
                    <a
                      href={localityHref}
                      onClick={(e) => {
                        if (onNavigateSeoPath && !e.metaKey && !e.ctrlKey) {
                          e.preventDefault();
                          onNavigateSeoPath(localityHref);
                        }
                      }}
                      className="rounded-lg border border-border bg-background px-3 py-1.5 text-foreground transition-colors hover:border-brand hover:text-brand"
                    >
                      More in {areaDisplay} →
                    </a>
                  )}
                  <a
                    href={`/${citySlug}/${catSlug}`}
                    onClick={(e) => {
                      if (onNavigateSeoPath && !e.metaKey && !e.ctrlKey) {
                        e.preventDefault();
                        onNavigateSeoPath(`/${citySlug}/${catSlug}`);
                      }
                    }}
                    className="rounded-lg border border-border bg-background px-3 py-1.5 text-foreground transition-colors hover:border-brand hover:text-brand"
                  >
                    All {vendor.category} in {cityDisplay} →
                  </a>
                </div>
              </div>

              {peerVendors.length > 0 && (
                <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
                  {peerVendors.map((other) => (
                    <a
                      key={other.id}
                      href={`/v/${encodeURIComponent(other.slug)}`}
                      onClick={(e) => {
                        if (onSelectVendor && !e.metaKey && !e.ctrlKey && !e.shiftKey && !e.altKey) {
                          e.preventDefault();
                          onSelectVendor(other);
                        }
                      }}
                      className="flex items-center gap-3 rounded-xl border border-border bg-background p-3 transition-colors hover:border-brand"
                    >
                      <img
                        src={other.image}
                        alt={`${other.name} - ${other.category} in ${humanizeSeoSegment(other.area)}, ${humanizeSeoSegment(other.city)}`}
                        width={56}
                        height={56}
                        loading="lazy"
                        decoding="async"
                        referrerPolicy="no-referrer"
                        className="size-14 shrink-0 rounded-lg object-cover"
                      />
                      <div className="min-w-0">
                        <p className="truncate text-sm font-bold text-foreground">{other.name}</p>
                        <p className="truncate text-xs text-muted-foreground">
                          {other.category} · {humanizeSeoSegment(other.area)}
                        </p>
                      </div>
                    </a>
                  ))}
                </div>
              )}

              <div className="flex flex-col items-center justify-between gap-3 border-t border-border pt-4 text-center sm:flex-row sm:text-left">
                <div>
                  <p className="text-sm font-bold text-foreground">
                    Want to explore more bakers, caterers &amp; party vendors?
                  </p>
                  <p className="text-xs text-muted-foreground">
                    Return to FindMyBites Home to browse local stores across {cityDisplay}.
                  </p>
                </div>
                <a
                  href="/"
                  onClick={(e) => {
                    if (!e.metaKey && !e.ctrlKey && !e.shiftKey && !e.altKey) {
                      e.preventDefault();
                      onClose();
                    }
                  }}
                  className="inline-flex cursor-pointer items-center gap-2 rounded-lg bg-brand px-4 py-2.5 text-xs font-bold text-brand-foreground shadow-xs transition-colors hover:bg-brand-hover whitespace-nowrap"
                >
                  <ArrowLeft className="size-4" aria-hidden="true" />
                  Back to Home · Browse More Stores
                </a>
              </div>
            </section>
          );
        })()}

        <div className="flex items-center justify-center pt-1 pb-3">
          <button
            type="button"
            onClick={() => {
              setReportDone(false);
              setReportError(null);
              setReportOpen(true);
            }}
            className="inline-flex min-h-[38px] cursor-pointer items-center gap-1.5 rounded-lg px-3 py-1.5 text-xs font-semibold text-muted-foreground transition-colors hover:bg-rose-500/10 hover:text-rose-600 dark:hover:text-rose-400"
          >
            <Flag className="size-3.5" aria-hidden="true" />
            Report this store (wrong number, fake listing, or issue)
          </button>
        </div>
      </main>

      <FindMyBitesSocialLinks variant="footer-bar" className="pb-28" />

      {/* Sticky Bottom WhatsApp Bar + Expandable Multi-Item Order Basket */}
      <div className="fixed bottom-0 left-0 right-0 z-30 border-t border-border bg-card/95 pb-[env(safe-area-inset-bottom)] backdrop-blur-md">
        {allowDirectOrder && basketItems.length > 0 && basketExpanded && (
          <div className="border-b border-border bg-background/95">
            <div className="mx-auto max-w-7xl px-4 py-3 sm:px-6 lg:px-8">
              <div className="flex items-center justify-between">
                <p className="text-xs font-bold uppercase tracking-wide text-muted-foreground">
                  {hideDirectWhatsApp ? 'Your Order Basket' : 'Your WhatsApp Order Basket'}
                </p>
                <button
                  type="button"
                  onClick={() => setBasket({})}
                  className="cursor-pointer text-xs font-semibold text-muted-foreground hover:text-foreground hover:underline"
                >
                  Clear basket
                </button>
              </div>
              <div className="mt-2 space-y-1.5">
                {basketItems.map(({ key, displayName, unitPriceUsd, qty, minQty }) => {
                  const isAtMin = minQty > 1 && qty <= minQty;
                  return (
                    <div
                      key={key}
                      className="flex items-center justify-between gap-3 text-xs"
                    >
                      <span className="truncate font-medium text-foreground">
                        {qty}× {displayName}
                        {minQty > 1 && (
                          <span className="ml-1.5 text-[10px] font-bold text-amber-700 dark:text-amber-300">
                            (Min {minQty})
                          </span>
                        )}
                      </span>
                      <div className="flex items-center gap-2 shrink-0">
                        <span className="font-mono font-semibold text-foreground">
                          {formatMoney(unitPriceUsd * qty, currency)}
                        </span>
                        <button
                          type="button"
                          disabled={isAtMin}
                          title={isAtMin ? `Minimum order is ${minQty}` : undefined}
                          onClick={() => updateBasketQty(key, -1)}
                          className="grid size-7 cursor-pointer place-items-center rounded border border-border hover:bg-accent disabled:cursor-not-allowed disabled:opacity-40 sm:size-6"
                          aria-label={`Decrease ${displayName}`}
                        >
                          <Minus className="size-3.5 sm:size-3" />
                        </button>
                        <button
                          type="button"
                          onClick={() => updateBasketQty(key, 1)}
                          className="grid size-7 cursor-pointer place-items-center rounded border border-border hover:bg-accent sm:size-6"
                          aria-label={`Increase ${displayName}`}
                        >
                          <Plus className="size-3.5 sm:size-3" />
                        </button>
                        {minQty > 1 && (
                          <button
                            type="button"
                            onClick={() => removeBasketItem(key)}
                            className="grid size-7 cursor-pointer place-items-center rounded border border-border text-muted-foreground hover:border-rose-500/50 hover:text-rose-600 sm:size-6"
                            aria-label={`Remove ${displayName}`}
                            title="Remove from basket"
                          >
                            <Trash2 className="size-3.5 sm:size-3" />
                          </button>
                        )}
                      </div>
                    </div>
                  );
                })}
              </div>
            </div>
          </div>
        )}

        <div className="mx-auto flex max-w-7xl items-center justify-between gap-3 px-4 py-3 sm:px-6 lg:px-8">
          {basketItems.length > 0 ? (
            <button
              type="button"
              onClick={() => setBasketExpanded((prev) => !prev)}
              className="min-w-0 cursor-pointer text-left"
            >
              <p className="flex items-center gap-1.5 text-sm font-bold text-foreground">
                <ShoppingBag className="size-4 text-brand" aria-hidden="true" />
                {basketTotalCount} {basketTotalCount === 1 ? 'item' : 'items'} ·{' '}
                <span className="font-mono">{formatMoney(basketTotalUsd, currency)}</span>
              </p>
              <p className="truncate text-xs text-brand">
                {basketExpanded ? 'Hide basket items' : 'Tap to review items'}
              </p>
            </button>
          ) : (
            <div className="min-w-0">
              <p className="truncate text-sm font-bold text-foreground">{vendor.name}</p>
              <p className="truncate text-xs text-muted-foreground">
                {activeProduct ? (
                  <>
                    {activeProductLabel} ·{' '}
                    <span className="font-mono font-semibold text-foreground">
                      {isProductPriceUnconfirmed(activeProduct) || !(activeProductPriceUsd > 0)
                        ? 'Ask for price'
                        : formatMoney(activeProductPriceUsd, currency)}
                    </span>
                  </>
                ) : vendor.startingPriceUsd > 0 ? (
                  <>
                    {vendor.category} · Starting{' '}
                    <span className="font-mono font-semibold text-foreground">
                      {formatMoney(vendor.startingPriceUsd, currency)}{' '}
                      {getVendorStartingPriceUnit(vendor)}
                    </span>
                  </>
                ) : (
                  `${vendor.category} · ${vendor.city}`
                )}
              </p>
            </div>
          )}

          <div className="flex shrink-0 items-center gap-2">
            {allowDirectOrder &&
              basketItems.length > 0 &&
              !isOrderingPaused &&
              isPaidPlanTier(vendor.planTier) && (
              <button
                type="button"
                onClick={() => {
                  setBasketExpanded(false);
                  setCheckoutOpen(true);
                }}
                className="inline-flex cursor-pointer items-center gap-1.5 rounded-xl bg-brand px-4 py-2.5 text-xs font-extrabold text-brand-foreground shadow-md transition-colors hover:bg-brand-hover sm:px-5 sm:text-sm"
              >
                <ShoppingBag className="size-4" aria-hidden="true" />
                Checkout &amp; Order
              </button>
            )}
            {hideDirectWhatsApp ? (
              isFoodBuyNowStore ? (
                <button
                  type="button"
                  onClick={() => openBuyNowForProduct(activeProduct, activeProductVariant?.id)}
                  className="inline-flex shrink-0 cursor-pointer items-center gap-1.5 rounded-xl bg-brand px-4 py-2.5 text-xs font-extrabold text-brand-foreground shadow-md transition-colors hover:bg-brand-hover sm:text-sm"
                >
                  <ShoppingBag className="size-4" aria-hidden="true" />
                  Buy Now
                </button>
              ) : (
                onGetQuote && (
                  <button
                    type="button"
                    onClick={() =>
                      onGetQuote(
                        vendor,
                        basketItems.length > 0
                          ? `${basketItems.map((i) => `${i.qty}x ${i.displayName}`).join(', ')} (Est. ${formatMoney(basketTotalUsd, currency)})`
                          : activeProduct
                            ? activeProductLabel
                            : vendor.category,
                        basketItems.length === 0 ? activeProduct?.id : undefined
                      )
                    }
                    className="inline-flex shrink-0 cursor-pointer items-center gap-1.5 rounded-xl bg-brand px-4 py-2.5 text-xs font-bold text-brand-foreground shadow-md transition-colors hover:bg-brand-hover sm:text-sm"
                  >
                    <MessageCircle className="size-4" aria-hidden="true" />
                    {basketItems.length > 0 ? 'Get quote' : 'Get quote'}
                  </button>
                )
              )
            ) : (
              <a
                href={buildWhatsAppUrl(
                  vendor,
                  basketItems.length > 0
                    ? buildBasketWhatsAppMessage()
                    : activeProduct
                      ? `Hi ${vendor.name}, I'm viewing your page on FindMyBites × PimpMyParty and want to ask about "${activeProductLabel}".`
                      : `Hi ${vendor.name}, I'm viewing your page on FindMyBites × PimpMyParty and would like to ask about your ${vendor.category} packages & pricing.`
                )}
                target="_blank"
                rel="noopener noreferrer"
                onClick={() => onTrackWhatsAppClick?.(vendor.id)}
                className="inline-flex shrink-0 items-center gap-1.5 rounded-xl bg-[#25D366] px-4 py-2.5 text-xs font-bold text-white shadow-md transition-colors hover:bg-[#1ebe5d] sm:text-sm"
              >
                <MessageCircle className="size-4" aria-hidden="true" />
                {basketItems.length > 0 ? 'WhatsApp' : 'Chat on WhatsApp'}
              </a>
            )}
          </div>
        </div>
      </div>

      <DirectOrderCheckoutModal
        vendor={checkoutOpen && allowDirectOrder ? vendor : null}
        items={basketItems}
        currency={currency}
        razorpayLive={razorpayLive}
        leadModeActive={hideDirectWhatsApp}
        defaultCustomerName={user?.displayName || customerName}
        defaultCustomerContact={user?.email || customerEmail}
        onClose={() => setCheckoutOpen(false)}
        onOrderPlaced={(order) => {
          onCreateBooking(order);
          setBasket({});
          setCustomCookieBoxes([]);
        }}
        onTrackWhatsAppClick={onTrackWhatsAppClick}
      />
      <ShopBuyNowModal
        isOpen={Boolean(buyNowTarget)}
        vendor={vendor}
        product={buyNowTarget?.product ?? null}
        initialVariantIndex={buyNowTarget?.variantIndex ?? 0}
        currency={currency}
        siteSettings={siteSettings}
        onClose={() => setBuyNowTarget(null)}
      />
      <QrPosterModal
        vendor={qrOpen ? vendor : null}
        leadModeActive={hideDirectWhatsApp}
        onClose={() => setQrOpen(false)}
      />
      <PromoCardModal
        vendor={promoCardOpen ? vendor : null}
        currency={currency}
        leadModeActive={hideDirectWhatsApp}
        onClose={() => setPromoCardOpen(false)}
        onTrackShare={onTrackShare}
      />
      <ProductShareModal
        vendor={shareProductTarget ? vendor : null}
        product={
          shareProductTarget?.product
            ? {
                ...shareProductTarget.product,
                name: localizeProductNameForLocation(
                  shareProductTarget.product.name,
                  effectiveLocationLabel
                ),
              }
            : null
        }
        selectedVariant={shareProductTarget?.variant ?? null}
        currency={currency}
        onClose={() => setShareProductTarget(null)}
        onTrackShare={onTrackShare}
      />

      {lightboxImg && (
        <div
          className="fixed inset-0 z-[70] flex items-center justify-center bg-black/85 p-4 backdrop-blur-sm"
          role="dialog"
          aria-modal="true"
          aria-label="Portfolio photo preview"
          onClick={() => setLightboxImg(null)}
        >
          <button
            type="button"
            onClick={() => setLightboxImg(null)}
            aria-label="Close photo preview"
            className="absolute right-4 top-4 grid size-11 cursor-pointer place-items-center rounded-full bg-white/15 text-white hover:bg-white/25 sm:size-10"
          >
            <X className="size-5" aria-hidden="true" />
          </button>
          <img
            src={lightboxImg}
            alt="Portfolio full view"
            width={1200}
            height={800}
            loading="lazy"
            decoding="async"
            className="max-h-[86vh] max-w-[92vw] rounded-2xl object-contain shadow-2xl"
            onClick={(e) => e.stopPropagation()}
          />
        </div>
      )}

      {reportOpen && (
        <div
          className="fixed inset-0 z-[75] flex items-center justify-center bg-black/70 p-3 backdrop-blur-sm sm:p-4"
          role="dialog"
          aria-modal="true"
          aria-label="Report this store"
          onClick={() => setReportOpen(false)}
        >
          <div
            className="w-full max-w-md rounded-2xl border border-border bg-card p-5 shadow-2xl"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="flex items-start justify-between gap-3">
              <div>
                <h3 className="flex items-center gap-1.5 text-base font-extrabold text-foreground">
                  <Flag className="size-4 text-rose-600" aria-hidden="true" />
                  Report {vendor.name}
                </h3>
                <p className="mt-0.5 text-xs text-muted-foreground">
                  Reports go straight to the FindMyBites moderation team for review.
                </p>
              </div>
              <button
                type="button"
                onClick={() => setReportOpen(false)}
                aria-label="Close report dialog"
                className="grid size-8 cursor-pointer place-items-center rounded-lg border border-border text-muted-foreground hover:bg-accent"
              >
                <X className="size-4" />
              </button>
            </div>

            {reportDone ? (
              <div className="mt-4 space-y-3 rounded-xl border border-emerald-500/30 bg-emerald-500/10 p-4 text-center">
                <p className="text-sm font-bold text-emerald-800 dark:text-emerald-200">
                  Thank you — report received
                </p>
                <p className="text-xs text-muted-foreground">
                  Our team will check this listing and take action if needed.
                </p>
                <button
                  type="button"
                  onClick={() => setReportOpen(false)}
                  className="mt-1 inline-flex min-h-[40px] cursor-pointer items-center justify-center rounded-xl bg-brand px-4 py-2 text-xs font-bold text-brand-foreground"
                >
                  Done
                </button>
              </div>
            ) : (
              <form
                onSubmit={async (e) => {
                  e.preventDefault();
                  setReportError(null);
                  if (reportDetails.trim().length < 8) {
                    setReportError('Please share a short note (at least 8 characters) explaining the issue.');
                    return;
                  }
                  setReportSubmitting(true);
                  try {
                    await reportStoreInCloud(vendor.id, {
                      reason: reportReason,
                      details: reportDetails.trim(),
                      reporterContact: reportContact.trim() || user?.email || undefined,
                    });
                    setReportDone(true);
                    setReportDetails('');
                  } catch (err) {
                    setReportError(
                      err instanceof Error ? err.message : 'Could not submit report. Please try again.'
                    );
                  } finally {
                    setReportSubmitting(false);
                  }
                }}
                className="mt-4 space-y-3"
              >
                <div>
                  <label className="mb-1 block text-xs font-bold text-foreground">
                    What is the issue?
                  </label>
                  <select
                    value={reportReason}
                    onChange={(e) => setReportReason(e.target.value)}
                    className="min-h-[42px] w-full rounded-xl border border-border bg-background px-3 py-2 text-xs font-semibold text-foreground focus:border-brand focus:outline-none"
                  >
                    {STORE_REPORT_REASONS.map((r) => (
                      <option key={r} value={r}>
                        {r}
                      </option>
                    ))}
                  </select>
                </div>

                <div>
                  <label className="mb-1 block text-xs font-bold text-foreground">
                    Details *
                  </label>
                  <textarea
                    rows={3}
                    required
                    minLength={8}
                    maxLength={800}
                    value={reportDetails}
                    onChange={(e) => setReportDetails(e.target.value)}
                    placeholder="e.g., This WhatsApp number belongs to someone else, or prices/photos are misleading."
                    className="w-full rounded-xl border border-border bg-background px-3 py-2 text-xs text-foreground placeholder:text-muted-foreground focus:border-brand focus:outline-none"
                  />
                </div>

                <div>
                  <label className="mb-1 block text-xs font-bold text-foreground">
                    Your phone or email (optional)
                  </label>
                  <input
                    type="text"
                    maxLength={120}
                    value={reportContact}
                    onChange={(e) => setReportContact(e.target.value)}
                    placeholder="Only if you want an update from our team"
                    className="min-h-[40px] w-full rounded-xl border border-border bg-background px-3 py-2 text-xs text-foreground placeholder:text-muted-foreground focus:border-brand focus:outline-none"
                  />
                </div>

                {reportError && (
                  <p className="rounded-lg border border-rose-500/40 bg-rose-500/10 px-3 py-2 text-xs font-semibold text-rose-700 dark:text-rose-300">
                    {reportError}
                  </p>
                )}

                <div className="flex items-center justify-end gap-2 pt-1">
                  <button
                    type="button"
                    onClick={() => setReportOpen(false)}
                    className="min-h-[40px] cursor-pointer rounded-xl border border-border bg-background px-3.5 py-2 text-xs font-bold text-foreground"
                  >
                    Cancel
                  </button>
                  <button
                    type="submit"
                    disabled={reportSubmitting}
                    className="min-h-[40px] cursor-pointer rounded-xl bg-rose-600 px-4 py-2 text-xs font-extrabold text-white hover:bg-rose-700 disabled:opacity-50"
                  >
                    {reportSubmitting ? 'Sending...' : 'Submit Report'}
                  </button>
                </div>
              </form>
            )}
          </div>
        </div>
      )}
    </div>
  );
}
