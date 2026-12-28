import { ChangeEvent, FormEvent, useEffect, useRef, useState } from 'react';
import type { User } from 'firebase/auth';
import { trackEvent } from '../utils/analytics';
import { getStoredUtmAttribution } from '../utils/utmAttribution';
import {
  AlertTriangle,
  ArrowLeft,
  ArrowRight,
  Check,
  CheckCircle2,
  ChevronDown,
  ChevronUp,
  Cloud,
  Copy,
  Crown,
  ExternalLink,
  ImagePlus,
  Instagram,
  Loader2,
  LocateFixed,
  LogIn,
  MapPin,
  MessageCircle,
  Package,
  Plus,
  QrCode,
  RefreshCw,
  RotateCcw,
  Share2,
  Sparkles,
  Trash2,
  Upload,
  X,
} from 'lucide-react';
import {
  BALLOON_COLOR_PRESETS,
  BALLOON_COLOR_QUICK_PACKS,
  BUILDER_PRESET_OPTIONS,
  BillingCycle,
  BuilderPresetId,
  COUNTRY_DEFAULT_CURRENCY,
  COUNTRY_REGION_LABEL,
  CURRENCIES,
  CUSTOM_BUILDER_MODES,
  CurrencyCode,
  CustomBuilderMode,
  DEFAULT_COMMISSION_POLICY_TEXT,
  FOOD_CATEGORIES,
  IMG_BALLOON,
  IMG_BAR,
  IMG_CAKE,
  IMG_CATERING,
  IMG_CHEF,
  IMG_DECOR,
  IMG_DESSERTS,
  IMG_DJ,
  IMG_GIFTING,
  IMG_LIVE_COUNTER,
  IMG_MITHAI,
  IMG_PHOTO,
  IMG_VENUE,
  LAUNCH_CITY_PRESETS,
  LAUNCH_COUNTRIES,
  LaunchCountry,
  PARTY_CATEGORIES,
  PRODUCT_DIETARY_OPTIONS,
  PRODUCT_UNIT_OPTIONS,
  PlanTier,
  PriceTier,
  ProductFoodType,
  ProductUnitType,
  SAAS_PLANS,
  STARTING_PRICE_UNIT_OPTIONS,
  STATES_BY_COUNTRY,
  Vendor,
  VendorProduct,
  buildFoundingWaitlistWhatsAppUrl,
  formatPlanPrice,
  formatProductServesLabel,
  getBalloonColorSwatchHex,
  getCustomBuilderModeConfig,
  isBuilderSuggestedCategory,
  isValidStartingPriceLabel,
  localToUsd,
  suggestBuilderModeForCategory,
  suggestStartingPriceUnitForCategory,
  usdToLocal,
} from '../data/vendors';
import {
  compressImageFile,
  extractGoogleMapsUrl,
  parseCoordsFromMapsLink,
  resolveCoordsFromMapsLink,
} from '../utils/imageUpload';
import { requestBrowserGpsLocation, resolveRegionFromCoords } from '../utils/geolocation';
import { validateVendorLeadModeContactText } from '../utils/contactFilter';
import {
  FREE_PLAN_MAX_PRODUCTS,
  HYDERABAD_AREA_DROPDOWN_OPTIONS,
  HYDERABAD_LOCALITIES,
  hasDisallowedText,
  normalizeWhatsAppNumber,
  sanitizePlainText,
} from '../utils/vendorValidation';
import {
  APPROVED_OFFER_TEXT,
  buildForBakersWhatsAppHelpUrl,
} from '../data/forBakersContent';
import { computeVendorCompleteness } from '../utils/vendorCatalogRules';
import { FoodTypeIcon } from './FoodTypeBadge';
import { QrPosterModal } from './QrPosterModal';
import { StateCoveragePicker } from './StateCoveragePicker';
import {
  formatUserDisplayLabel,
  mapAuthErrorMessage,
  signInWithGoogle,
} from '../firebase';
import {
  ensureUserProfile,
  generateStoreBioWithAi,
  submitPublicClaimLaterVendor,
} from '../services/firestoreService';

const ONBOARDING_DRAFT_KEY = 'fmb_onboarding_draft_v1';

interface ListBusinessModalProps {
  isOpen: boolean;
  initialPlanTier?: PlanTier;
  initialBillingCycle?: BillingCycle;
  initialChristmasSpecial?: boolean;
  initialCategory?: string;
  defaultCountry?: Exclude<LaunchCountry, 'All'>;
  existingSlugs?: string[];
  currency: CurrencyCode;
  user: User | null;
  isAdmin?: boolean;
  razorpayLive?: boolean;
  businessPhone?: string;
  commissionPolicyText?: string;
  onSignIn: () => Promise<void>;
  onClose: () => void;
  onOpenLegalPolicy?: (tab: 'terms' | 'privacy' | 'refunds', sectionId?: string) => void;
  onOpenStorefront?: (vendor: Vendor) => void;
  onOpenDashboard?: (vendor: Vendor) => void;
  onAddVendor: (
    vendor: Vendor,
    options?: {
      wantsBusinessCheckout?: boolean;
      requestedPlanTier?: 'business' | 'pro';
      billingCycle?: BillingCycle;
      legalConsentAccepted?: boolean;
      leadTermsAccepted?: boolean;
      confirmDuplicatePhone?: boolean;
    }
  ) => Promise<Vendor | void> | Vendor | void;
}

interface DraftProduct {
  id: string;
  name: string;
  unitQuantity: string;
  unitType: ProductUnitType;
  serves: string;
  foodType: ProductFoodType | '';
  dietaryTags: string[];
  colorOptions: string[];
  builderSection: string;
  builderPresets: BuilderPresetId[];
  priceLocal: number;
  description: string;
  image: string;
}

const COUNTRY_DEFAULT_COORDS: Record<
  Exclude<LaunchCountry, 'All'>,
  { city: string; lat: number; lng: number; phonePrefix: string }
> = {
  India: { city: 'Hyderabad', lat: 17.385, lng: 78.4867, phonePrefix: '91' },
  'Dubai / UAE': { city: 'Dubai', lat: 25.2048, lng: 55.2708, phonePrefix: '971' },
  'Sri Lanka': { city: 'Colombo', lat: 6.9271, lng: 79.8612, phonePrefix: '94' },
  Pakistan: { city: 'Lahore', lat: 31.5204, lng: 74.3587, phonePrefix: '92' },
  Bangladesh: { city: 'Dhaka', lat: 23.8103, lng: 90.4125, phonePrefix: '880' },
  Nepal: { city: 'Kathmandu', lat: 27.7172, lng: 85.324, phonePrefix: '977' },
};

const DEFAULT_IMAGE_BY_CATEGORY: Record<string, string> = {
  // FindMyBites (12)
  'Bakers & Cakes': IMG_CAKE,
  'Home Bakers & Cloud Kitchens': IMG_DESSERTS,
  'Home Food & Cloud Kitchens': IMG_CATERING,
  'Live Counters & Food Stalls': IMG_LIVE_COUNTER,
  'Catering Services': IMG_CATERING,
  'Private Chefs & Home Dining': IMG_CHEF,
  'Bar, Mocktails & Beverage Carts': IMG_BAR,
  'Snack Boxes & Party Platters': IMG_GIFTING,
  'Dessert Tables & Sweet Stations': IMG_DESSERTS,
  'Corporate Gifting': IMG_GIFTING,
  'Gifting, Hampers & Return Favors': IMG_GIFTING,
  'Mithai, Chocolatiers & Dates': IMG_MITHAI,
  'Food Trucks & Pop-Up Carts': IMG_LIVE_COUNTER,
  'Healthy, Vegan & Diet Catering': IMG_CHEF,
  // PimpMyParty (12)
  'Wedding & Party Decor': IMG_DECOR,
  'Balloon & Theme Birthday Decor': IMG_BALLOON,
  'Event & Wedding Planners': IMG_VENUE,
  'DJs, Sound & Live Bands': IMG_DJ,
  'Photographers & Videographers': IMG_PHOTO,
  'Venues, Farmhouses & Villas': IMG_VENUE,
  'Photo Booths & 360 Spinners': IMG_PHOTO,
  'Kids Entertainment & Mascots': IMG_BALLOON,
  'Anchors, Emcees & Performers': IMG_DJ,
  'Makeup, Hair & Mehendi Artists': IMG_PHOTO,
  'Event Rentals, Furniture & Tents': IMG_VENUE,
  'Lighting, AV & Cold Fireworks': IMG_DECOR,
};

export function ListBusinessModal({
  isOpen,
  initialPlanTier = 'free',
  initialBillingCycle = 'monthly',
  initialChristmasSpecial = false,
  initialCategory,
  defaultCountry = 'India',
  existingSlugs = [],
  currency,
  user,
  isAdmin = false,
  razorpayLive = false,
  businessPhone,
  commissionPolicyText = DEFAULT_COMMISSION_POLICY_TEXT,
  onSignIn,
  onClose,
  onOpenLegalPolicy,
  onOpenStorefront,
  onOpenDashboard,
  onAddVendor,
}: ListBusinessModalProps) {
  const isAdminCreator = Boolean(isAdmin);
  const allowPaidSelection = razorpayLive || isAdminCreator;
  const foundingWaitlistHref = buildFoundingWaitlistWhatsAppUrl(businessPhone);
  const conciergeWhatsAppHref = buildForBakersWhatsAppHelpUrl(businessPhone);
  const [wizardStep, setWizardStep] = useState<1 | 2 | 3>(1);
  const [stepError, setStepError] = useState<string | null>(null);
  const [draftRestored, setDraftRestored] = useState(false);
  const [draftSavedAt, setDraftSavedAt] = useState<number | null>(null);
  const [uploadingProductId, setUploadingProductId] = useState<string | null>(null);
  const [submitting, setSubmitting] = useState(false);
  const [uploadError, setUploadError] = useState<string | null>(null);
  const [submitError, setSubmitError] = useState<string | null>(null);
  const [duplicatePhoneWarning, setDuplicatePhoneWarning] = useState<{
    existingVendorName: string;
    existingVendorSlug: string;
  } | null>(null);
  const [legalConsentAccepted, setLegalConsentAccepted] = useState(false);
  const [leadTermsAccepted, setLeadTermsAccepted] = useState(false);
  const [whatsappNotificationsOptIn, setWhatsappNotificationsOptIn] = useState(false);
  const [showOptionalDetails, setShowOptionalDetails] = useState(
    Boolean(initialChristmasSpecial)
  );
  const [showLocationPicker, setShowLocationPicker] = useState(false);
  const [createdVendor, setCreatedVendor] = useState<Vendor | null>(null);
  const [createdViaClaimLater, setCreatedViaClaimLater] = useState(false);
  const [customAreaMode, setCustomAreaMode] = useState(false);
  const [copiedLiveLink, setCopiedLiveLink] = useState(false);
  const [copiedIgLink, setCopiedIgLink] = useState(false);
  const [sharedOnWhatsApp, setSharedOnWhatsApp] = useState(false);
  const [downloadedQr, setDownloadedQr] = useState(false);
  const [qrOpen, setQrOpen] = useState(false);
  const [inlineGoogleLoading, setInlineGoogleLoading] = useState(false);
  const [inlineAuthError, setInlineAuthError] = useState<string | null>(null);
  const [marketplace, setMarketplace] = useState<'food' | 'party'>('food');
  const [name, setName] = useState('');
  const [category, setCategory] = useState<string>(FOOD_CATEGORIES[0]);
  const [extraCategories, setExtraCategories] = useState<string[]>([]);
  const [country, setCountry] = useState<Exclude<LaunchCountry, 'All'>>(defaultCountry);
  const [formCurrency, setFormCurrency] = useState<CurrencyCode>(
    COUNTRY_DEFAULT_CURRENCY[defaultCountry] || currency || 'INR'
  );
  const [stateName, setStateName] = useState<string>(STATES_BY_COUNTRY[defaultCountry][0].name);
  const [city, setCity] = useState(STATES_BY_COUNTRY[defaultCountry][0].cities[0]);
  const [customCityMode, setCustomCityMode] = useState(false);
  const [extraCities, setExtraCities] = useState('');
  const [allStatesCoverage, setAllStatesCoverage] = useState(false);
  const [serviceStates, setServiceStates] = useState<string[]>([]);
  const [area, setArea] = useState('');
  const [latInput, setLatInput] = useState<string>('');
  const [lngInput, setLngInput] = useState<string>('');
  const [mapsPaste, setMapsPaste] = useState('');
  const [detectingGps, setDetectingGps] = useState(false);
  const [gpsStatus, setGpsStatus] = useState<{ type: 'ok' | 'err'; text: string } | null>(null);
  const [whatsappNumber, setWhatsappNumber] = useState('');
  const [tagline, setTagline] = useState('');
  const [description, setDescription] = useState('');
  const [bioAiWriting, setBioAiWriting] = useState(false);
  const [bioAiError, setBioAiError] = useState<string | null>(null);
  const [selectedDeliveryAreas, setSelectedDeliveryAreas] = useState<string[]>([]);
  const [minAdvanceHoursInput, setMinAdvanceHoursInput] = useState('');
  const [deliveryFeeInput, setDeliveryFeeInput] = useState('');
  const [minOrderInput, setMinOrderInput] = useState('');
  const [christmasSpecial, setChristmasSpecial] = useState(initialChristmasSpecial);
  const [christmasOffer, setChristmasOffer] = useState('');
  const [customBuilderEnabled, setCustomBuilderEnabled] = useState(false);
  const [customBuilderMode, setCustomBuilderMode] = useState<CustomBuilderMode>('snackbox');
  const [customBuilderMinQty, setCustomBuilderMinQty] = useState(10);
  const [customBuilderPackagingLocal, setCustomBuilderPackagingLocal] = useState(0);
  const [customBuilderSections, setCustomBuilderSections] = useState<string[]>([]);
  const [addingSectionForProdId, setAddingSectionForProdId] = useState<string | null>(null);
  const [newBuilderSectionInput, setNewBuilderSectionInput] = useState('');
  const [planTier, setPlanTier] = useState<PlanTier>(initialPlanTier);
  const [billingCycle, setBillingCycle] = useState<BillingCycle>(initialBillingCycle);
  const [autoPayAccepted, setAutoPayAccepted] = useState(true);

  // Starting price card settings
  const [startingPriceLocal, setStartingPriceLocal] = useState('');
  const [startingPriceUnit, setStartingPriceUnit] = useState('per kg');
  const [startingPriceLabel, setStartingPriceLabel] = useState('');
  const [secondaryPriceLocal, setSecondaryPriceLocal] = useState('');
  const [secondaryPriceUnit, setSecondaryPriceUnit] = useState('per plate');
  const [secondaryPriceLabel, setSecondaryPriceLabel] = useState('');
  const [showSecondaryPrice, setShowSecondaryPrice] = useState(false);

  // Branding & baker/owner uploads
  const [ownerName, setOwnerName] = useState<string>('');
  const [ownerPhotoDataUrl, setOwnerPhotoDataUrl] = useState<string>('');
  const [logoDataUrl, setLogoDataUrl] = useState<string>('');
  const [coverDataUrl, setCoverDataUrl] = useState<string>('');

  // Multi-product builder with local currency & product image upload
  const [products, setProducts] = useState<DraftProduct[]>([
    {
      id: 'draft-1',
      name: '',
      unitQuantity: '1',
      unitType: 'kg',
      serves: '1 kg',
      foodType: '',
      dietaryTags: [],
      colorOptions: [],
      builderSection: '',
      builderPresets: [],
      priceLocal: 0,
      description: '',
      image: '',
    },
  ]);

  useEffect(() => {
    const requested = initialPlanTier;
    setPlanTier(allowPaidSelection ? requested : 'free');
    setBillingCycle(initialBillingCycle);
  }, [initialPlanTier, initialBillingCycle, isOpen, allowPaidSelection]);

  const trackedStepsRef = useRef<Set<string>>(new Set());
  const draftHydratedRef = useRef(false);

  const resetFormAndClearDraft = () => {
    try {
      window.localStorage.removeItem(ONBOARDING_DRAFT_KEY);
    } catch {
      // ignore storage errors
    }
    setWizardStep(1);
    setStepError(null);
    setSubmitError(null);
    setUploadError(null);
    setDraftRestored(false);
    setDraftSavedAt(null);
    setMarketplace('food');
    setName('');
    setCategory(FOOD_CATEGORIES[0]);
    setExtraCategories([]);
    setCountry(defaultCountry);
    const firstState = STATES_BY_COUNTRY[defaultCountry][0];
    setStateName(firstState.name);
    setCity(firstState.cities[0]);
    setCustomCityMode(false);
    setExtraCities('');
    setAllStatesCoverage(false);
    setServiceStates([]);
    setArea('');
    setCustomAreaMode(false);
    setLatInput('');
    setLngInput('');
    setFormCurrency(COUNTRY_DEFAULT_CURRENCY[defaultCountry] || currency || 'INR');
    setWhatsappNumber('');
    setTagline('');
    setDescription('');
    setSelectedDeliveryAreas([]);
    setMinAdvanceHoursInput('');
    setDeliveryFeeInput('');
    setMinOrderInput('');
    setChristmasOffer('');
    setCustomBuilderEnabled(false);
    setCustomBuilderPackagingLocal(0);
    setOwnerName('');
    setOwnerPhotoDataUrl('');
    setLogoDataUrl('');
    setCoverDataUrl('');
    setMapsPaste('');
    setDuplicatePhoneWarning(null);
    setLegalConsentAccepted(false);
    setLeadTermsAccepted(false);
    setShowOptionalDetails(false);
    setProducts([
      {
        id: `draft-${Date.now()}`,
        name: '',
        unitQuantity: '1',
        unitType: 'kg',
        serves: '1 kg',
        foodType: '',
        dietaryTags: [],
        colorOptions: [],
        builderSection: '',
        builderPresets: [],
        priceLocal: 0,
        description: '',
        image: '',
      },
    ]);
  };

  useEffect(() => {
    if (isOpen) {
      trackedStepsRef.current.clear();
      trackEvent('onboarding_started', {
        planTier: allowPaidSelection ? initialPlanTier : 'free',
      });
      setCreatedVendor(null);
      setCreatedViaClaimLater(false);
      setCopiedLiveLink(false);
      setCopiedIgLink(false);
      setSharedOnWhatsApp(false);
      setDownloadedQr(false);
      setQrOpen(false);
      setDuplicatePhoneWarning(null);
      setSubmitError(null);
      setStepError(null);
      setChristmasSpecial(initialChristmasSpecial);
      if (
        initialChristmasSpecial ||
        (allowPaidSelection && (initialPlanTier === 'business' || initialPlanTier === 'pro'))
      ) {
        setShowOptionalDetails(true);
      }

      // Restore save-and-resume draft for bakers when reopening
      let restored = false;
      if (!isAdminCreator && typeof window !== 'undefined') {
        try {
          const raw = window.localStorage.getItem(ONBOARDING_DRAFT_KEY);
          if (raw) {
            const parsed = JSON.parse(raw) as Record<string, unknown>;
            const hasContent =
              (typeof parsed.name === 'string' && parsed.name.trim().length > 0) ||
              (typeof parsed.whatsappNumber === 'string' && parsed.whatsappNumber.trim().length > 0) ||
              (typeof parsed.area === 'string' && parsed.area.trim().length > 0) ||
              (Array.isArray(parsed.products) &&
                parsed.products.some(
                  (p) =>
                    p &&
                    typeof p === 'object' &&
                    ((typeof (p as DraftProduct).name === 'string' &&
                      (p as DraftProduct).name.trim().length > 0) ||
                      Number((p as DraftProduct).priceLocal) > 0)
                ));
            if (hasContent) {
              if (parsed.marketplace === 'food' || parsed.marketplace === 'party') {
                setMarketplace(parsed.marketplace);
              }
              if (typeof parsed.name === 'string') setName(parsed.name);
              if (typeof parsed.ownerName === 'string') setOwnerName(parsed.ownerName);
              if (typeof parsed.category === 'string' && parsed.category) setCategory(parsed.category);
              if (typeof parsed.stateName === 'string' && parsed.stateName) setStateName(parsed.stateName);
              if (typeof parsed.city === 'string' && parsed.city) setCity(parsed.city);
              if (typeof parsed.area === 'string') setArea(parsed.area);
              if (typeof parsed.whatsappNumber === 'string') setWhatsappNumber(parsed.whatsappNumber);
              if (typeof parsed.tagline === 'string') setTagline(parsed.tagline);
              if (typeof parsed.description === 'string') setDescription(parsed.description);
              if (Array.isArray(parsed.selectedDeliveryAreas)) {
                setSelectedDeliveryAreas(
                  parsed.selectedDeliveryAreas.filter((x): x is string => typeof x === 'string')
                );
              }
              if (typeof parsed.minAdvanceHoursInput === 'string') {
                setMinAdvanceHoursInput(parsed.minAdvanceHoursInput);
              }
              if (typeof parsed.deliveryFeeInput === 'string') {
                setDeliveryFeeInput(parsed.deliveryFeeInput);
              }
              if (typeof parsed.minOrderInput === 'string') {
                setMinOrderInput(parsed.minOrderInput);
              }
              if (Array.isArray(parsed.products) && parsed.products.length > 0) {
                setProducts(parsed.products as DraftProduct[]);
              }
              if (parsed.wizardStep === 1 || parsed.wizardStep === 2 || parsed.wizardStep === 3) {
                setWizardStep(parsed.wizardStep);
              }
              setDraftRestored(true);
              restored = true;
            }
          }
        } catch {
          // ignore malformed draft
        }
      }
      draftHydratedRef.current = true;

      if (!restored && !name.trim()) {
        setWizardStep(1);
        setCountry(defaultCountry);
        const firstState = STATES_BY_COUNTRY[defaultCountry][0];
        setStateName(firstState.name);
        setCity(firstState.cities[0]);
        setLatInput('');
        setLngInput('');
        setFormCurrency(COUNTRY_DEFAULT_CURRENCY[defaultCountry] || currency || 'INR');
      }

      if (initialCategory) {
        const isPartyCat = (PARTY_CATEGORIES as readonly string[]).includes(initialCategory);
        const targetMarket: 'food' | 'party' = isPartyCat ? 'party' : 'food';
        setMarketplace(targetMarket);
        setCategory(initialCategory);
        const suggestedUnit = suggestStartingPriceUnitForCategory(initialCategory, targetMarket);
        setStartingPriceUnit(suggestedUnit);
        setSecondaryPriceUnit(suggestedUnit);
        if (initialCategory === 'Corporate Gifting') {
          setProducts((prev) =>
            prev.map((item, idx) =>
              idx === 0 && !item.name.trim()
                ? { ...item, unitType: 'set', unitQuantity: '1', serves: '1 set' }
                : item
            )
          );
        }
      }
    } else {
      draftHydratedRef.current = false;
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [initialChristmasSpecial, initialCategory, isOpen, defaultCountry]);

  // Auto-save onboarding draft to localStorage so mobile bakers never lose progress
  useEffect(() => {
    if (!isOpen || createdVendor || isAdminCreator || !draftHydratedRef.current) return;
    const hasProgress =
      name.trim().length > 0 ||
      whatsappNumber.trim().length > 0 ||
      area.trim().length > 0 ||
      products.some((p) => p.name.trim().length > 0 || p.priceLocal > 0 || Boolean(p.image));
    if (!hasProgress) return;
    const payload = {
      wizardStep,
      marketplace,
      name,
      ownerName,
      category,
      stateName,
      city,
      area,
      whatsappNumber,
      tagline,
      description,
      selectedDeliveryAreas,
      minAdvanceHoursInput,
      deliveryFeeInput,
      minOrderInput,
      products,
      savedAt: Date.now(),
    };
    try {
      const serialized = JSON.stringify(payload);
      if (serialized.length <= 450_000) {
        window.localStorage.setItem(ONBOARDING_DRAFT_KEY, serialized);
      } else {
        // Fallback: save draft without large base64 images if quota would be tight
        const lighter = {
          ...payload,
          products: products.map((p) => ({
            ...p,
            image: p.image.length > 80_000 ? '' : p.image,
          })),
        };
        window.localStorage.setItem(ONBOARDING_DRAFT_KEY, JSON.stringify(lighter));
      }
      setDraftSavedAt(Date.now());
    } catch {
      try {
        const textOnly = {
          ...payload,
          products: products.map((p) => ({ ...p, image: '' })),
        };
        window.localStorage.setItem(ONBOARDING_DRAFT_KEY, JSON.stringify(textOnly));
        setDraftSavedAt(Date.now());
      } catch {
        // ignore quota errors
      }
    }
  }, [
    isOpen,
    createdVendor,
    isAdminCreator,
    wizardStep,
    marketplace,
    name,
    category,
    stateName,
    city,
    area,
    whatsappNumber,
    tagline,
    description,
    selectedDeliveryAreas,
    minAdvanceHoursInput,
    deliveryFeeInput,
    minOrderInput,
    products,
  ]);

  useEffect(() => {
    if (!isOpen) return;
    const phoneOk = whatsappNumber.trim()
      ? normalizeWhatsAppNumber(whatsappNumber, country).ok
      : false;
    const firstProd = products[0];
    const hasFirstProduct = Boolean(
      firstProd && firstProd.name.trim().length >= 2 && firstProd.priceLocal > 0 && firstProd.image
    );
    const checks: Array<[string, boolean]> = [
      ['store_name', name.trim().length >= 2],
      ['whatsapp', phoneOk],
      ['location', city.trim().length >= 2 && area.trim().length >= 2],
      ['category', Boolean(category)],
      ['first_product', hasFirstProduct],
    ];
    for (const [stepKey, done] of checks) {
      if (done && !trackedStepsRef.current.has(stepKey)) {
        trackedStepsRef.current.add(stepKey);
        trackEvent('onboarding_step_completed', { step: stepKey });
      }
    }
  }, [isOpen, name, whatsappNumber, country, city, area, category, products]);

  useEffect(() => {
    const allowed: readonly string[] = marketplace === 'food' ? FOOD_CATEGORIES : PARTY_CATEGORIES;
    if (!allowed.includes(category)) {
      setCategory(allowed[0]);
      setExtraCategories([]);
    }
  }, [marketplace, category]);

  useEffect(() => {
    if (!isOpen) return;
    const handleKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', handleKey);
    return () => window.removeEventListener('keydown', handleKey);
  }, [isOpen, onClose]);

  if (!isOpen) return null;

  const categories = marketplace === 'food' ? FOOD_CATEGORIES : PARTY_CATEGORIES;
  const isPaidPlan = planTier === 'business' || planTier === 'pro';
  const selectedPlanMeta =
    SAAS_PLANS.find((p) => p.id === planTier) ?? SAAS_PLANS[0];
  const statesForCountry = STATES_BY_COUNTRY[country];
  const activeStateObj =
    statesForCountry.find((s) => s.name === stateName) || statesForCountry[0];
  const currencyMeta = CURRENCIES[formCurrency];
  const defaultCover = DEFAULT_IMAGE_BY_CATEGORY[category] || IMG_CAKE;

  const handleCountryChange = (nextCountry: Exclude<LaunchCountry, 'All'>) => {
    setCountry(nextCountry);
    const firstState = STATES_BY_COUNTRY[nextCountry][0];
    setStateName(firstState.name);
    setCity(firstState.cities[0]);
    setCustomCityMode(false);
    setAllStatesCoverage(false);
    setServiceStates([]);
    setLatInput('');
    setLngInput('');

    // Auto-switch currency to match the selected country and keep prices sensible
    const nextCurrency = COUNTRY_DEFAULT_CURRENCY[nextCountry];
    if (nextCurrency !== formCurrency) {
      setProducts((prev) =>
        prev.map((p) => ({
          ...p,
          priceLocal: usdToLocal(localToUsd(p.priceLocal, formCurrency), nextCurrency),
        }))
      );
      setFormCurrency(nextCurrency);
    }
  };

  const handleStateChange = (nextState: string) => {
    setStateName(nextState);
    const found = statesForCountry.find((s) => s.name === nextState);
    if (found) {
      setCity(found.cities[0]);
      setCustomCityMode(false);
      setLatInput('');
      setLngInput('');
    }
  };

  const handleCityChange = (nextCity: string) => {
    setCity(nextCity);
  };

  const handleCurrencyChange = (nextCurr: CurrencyCode) => {
    setProducts((prev) =>
      prev.map((p) => ({
        ...p,
        priceLocal: usdToLocal(localToUsd(p.priceLocal, formCurrency), nextCurr),
      }))
    );
    setFormCurrency(nextCurr);
  };

  const handleMapsLinkPaste = (value: string) => {
    setMapsPaste(value);
    const parsed = parseCoordsFromMapsLink(value);
    if (parsed) {
      setLatInput(String(parsed.lat));
      setLngInput(String(parsed.lng));
      setGpsStatus({
        type: 'ok',
        text: `Extracted exact pin from Google Maps: ${parsed.lat}, ${parsed.lng}`,
      });
      return;
    }

    const mapsUrl = extractGoogleMapsUrl(value);
    if (mapsUrl) {
      setGpsStatus({
        type: 'ok',
        text: 'Resolving exact GPS pin from your Google Maps link…',
      });
      void resolveCoordsFromMapsLink(mapsUrl).then((resolved) => {
        if (!resolved) {
          setGpsStatus({
            type: 'ok',
            text: 'Google Maps link saved for Directions. You can also enter Lat/Lng or tap GPS if you are at the kitchen.',
          });
          return;
        }
        setLatInput(String(resolved.lat));
        setLngInput(String(resolved.lng));
        setGpsStatus({
          type: 'ok',
          text: `Extracted exact pin from Google Maps: ${resolved.lat}, ${resolved.lng}`,
        });
      });
    }
  };

  const handleDetectVendorGps = async () => {
    setDetectingGps(true);
    setGpsStatus(null);
    try {
      const coords = await requestBrowserGpsLocation();
      setLatInput(String(coords.lat));
      setLngInput(String(coords.lng));

      const resolved = await resolveRegionFromCoords(coords.lat, coords.lng);
      if (resolved.exactCountryMatched) {
        setCountry(resolved.country);
        setStateName(resolved.state);
        setCity(resolved.city);
        if (resolved.area) setArea(resolved.area);
        const nextCurrency = COUNTRY_DEFAULT_CURRENCY[resolved.country];
        if (nextCurrency !== formCurrency) {
          setProducts((prev) =>
            prev.map((p) => ({
              ...p,
              priceLocal: usdToLocal(localToUsd(p.priceLocal, formCurrency), nextCurrency),
            }))
          );
          setFormCurrency(nextCurrency);
        }
      }

      setGpsStatus({
        type: 'ok',
        text: `GPS pin captured: ${coords.lat}, ${coords.lng} (${resolved.label})`,
      });
    } catch (err) {
      setGpsStatus({
        type: 'err',
        text:
          err instanceof Error
            ? err.message
            : 'Could not access GPS. Allow location in your browser or paste a Google Maps link.',
      });
    } finally {
      setDetectingGps(false);
    }
  };

  const handleLogoUpload = async (e: ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    setUploadError(null);
    try {
      const dataUrl = await compressImageFile(file, {
        maxWidth: 220,
        maxHeight: 220,
        quality: 0.8,
        maxChars: 55000,
      });
      setLogoDataUrl(dataUrl);
    } catch {
      setUploadError('Could not process logo image. Please try a JPG or PNG file.');
    }
  };

  const handleOwnerPhotoUpload = async (e: ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    setUploadError(null);
    try {
      const dataUrl = await compressImageFile(file, {
        maxWidth: 320,
        maxHeight: 320,
        quality: 0.82,
        maxChars: 75000,
      });
      setOwnerPhotoDataUrl(dataUrl);
    } catch {
      setUploadError('Could not process baker/owner photo. Please try a JPG or PNG file.');
    }
  };

  const handleCoverUpload = async (e: ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    setUploadError(null);
    try {
      const dataUrl = await compressImageFile(file, {
        maxWidth: 960,
        maxHeight: 540,
        quality: 0.76,
        maxChars: 130000,
      });
      setCoverDataUrl(dataUrl);
    } catch {
      setUploadError('Could not process cover photo. Please try a JPG or PNG file.');
    }
  };

  const handleProductImageUpload = async (
    productId: string,
    e: ChangeEvent<HTMLInputElement>
  ) => {
    const file = e.target.files?.[0];
    if (!file) return;
    setUploadError(null);
    setStepError(null);
    if (!file.type.startsWith('image/')) {
      setUploadError('Please select a photo file (JPG, PNG, or WebP).');
      return;
    }
    setUploadingProductId(productId);
    try {
      const dataUrl = await compressImageFile(file, {
        maxWidth: 800,
        maxHeight: 600,
        quality: 0.76,
        maxChars: 110000,
      });
      setProducts((prev) =>
        prev.map((p) => (p.id === productId ? { ...p, image: dataUrl } : p))
      );
    } catch {
      setUploadError('Could not process this photo. Please try a JPG, PNG, or WebP image from your gallery.');
    } finally {
      setUploadingProductId(null);
    }
  };

  const updateProductField = <K extends keyof DraftProduct>(
    id: string,
    field: K,
    value: DraftProduct[K]
  ) => {
    setProducts((prev) =>
      prev.map((p) => (p.id === id ? { ...p, [field]: value } : p))
    );
  };

  const toggleDraftDietaryTag = (id: string, tag: string) => {
    setProducts((prev) =>
      prev.map((p) => {
        if (p.id !== id) return p;
        const adding = !p.dietaryTags.includes(tag);
        const nextFoodType =
          adding && !p.foodType && /^(eggless|pure\s*veg|vegan|jain)$/i.test(tag.trim())
            ? ('veg' as const)
            : p.foodType;
        return {
          ...p,
          foodType: nextFoodType,
          dietaryTags: adding
            ? [...p.dietaryTags, tag]
            : p.dietaryTags.filter((t) => t !== tag),
        };
      })
    );
  };

  const toggleDraftBuilderPreset = (id: string, presetId: BuilderPresetId) => {
    setProducts((prev) =>
      prev.map((p) =>
        p.id === id
          ? {
              ...p,
              builderPresets: p.builderPresets.includes(presetId)
                ? p.builderPresets.filter((x) => x !== presetId)
                : [...p.builderPresets, presetId],
            }
          : p
      )
    );
  };

  const toggleDraftColorOption = (id: string, colorName: string) => {
    setProducts((prev) =>
      prev.map((p) =>
        p.id === id
          ? {
              ...p,
              colorOptions: p.colorOptions.some(
                (c) => c.toLowerCase() === colorName.toLowerCase()
              )
                ? p.colorOptions.filter((c) => c.toLowerCase() !== colorName.toLowerCase())
                : p.colorOptions.length < 24
                  ? [...p.colorOptions, colorName]
                  : p.colorOptions,
            }
          : p
      )
    );
  };

  const applyDraftColorPack = (id: string, packColors: ReadonlyArray<string>) => {
    setProducts((prev) =>
      prev.map((p) =>
        p.id === id
          ? {
              ...p,
              colorOptions: Array.from(new Set([...p.colorOptions, ...packColors])).slice(0, 24),
            }
          : p
      )
    );
  };

  const maxDraftProducts = isPaidPlan || isAdminCreator ? 150 : FREE_PLAN_MAX_PRODUCTS;

  const addDraftProduct = () => {
    if (products.length >= maxDraftProducts) return;
    setProducts((prev) => [
      ...prev,
      {
        id: `draft-${Date.now()}`,
        name: '',
        unitQuantity: '1',
        unitType: customBuilderEnabled ? 'pcs' : 'kg',
        serves: customBuilderEnabled ? '1 pc' : '1 kg',
        foodType: '',
        dietaryTags: [],
        colorOptions: [],
        builderSection: '',
        builderPresets: [],
        priceLocal: usdToLocal(customBuilderEnabled ? 2 : 50, formCurrency),
        description: '',
        image: '',
      },
    ]);
  };

  const removeDraftProduct = (id: string) => {
    if (products.length <= 1) return;
    setProducts((prev) => prev.filter((p) => p.id !== id));
  };

  const computeTier = (priceUsd: number): PriceTier => {
    if (priceUsd < 120) return '$';
    if (priceUsd < 450) return '$$';
    if (priceUsd < 1000) return '$$$';
    return '$$$$';
  };

  const validateStep1 = (): string | null => {
    const cleanName = sanitizePlainText(name, 100);
    const cleanCity = sanitizePlainText(city, 80);
    const cleanArea = sanitizePlainText(area, 100);
    if (cleanName.length < 2) {
      return 'Please enter your Business / Home Kitchen Name (at least 2 characters).';
    }
    if (hasDisallowedText(name) || hasDisallowedText(tagline)) {
      return 'Please use plain text without HTML or scripts in your business name.';
    }
    const phoneCheck = normalizeWhatsAppNumber(whatsappNumber, country);
    if (!phoneCheck.ok) {
      return phoneCheck.error || 'Please enter a valid 10-digit Indian WhatsApp mobile number.';
    }
    if (cleanCity.length < 2) {
      return 'Please select or enter your City.';
    }
    if (cleanArea.length < 2) {
      return 'Please tap or type your Area / Locality (e.g. Gachibowli, Madhapur, Kukatpally).';
    }
    return null;
  };

  const validateStep2 = (): string | null => {
    const validProducts = products.filter(
      (p) =>
        p.name.trim().length >= 2 &&
        Number.isFinite(p.priceLocal) &&
        p.priceLocal > 0 &&
        (isAdminCreator || p.image.trim().length > 0)
    );
    if (validProducts.length === 0) {
      const first = products[0];
      if (!first || first.name.trim().length < 2) {
        return 'Please enter the name of your first cake or menu item (e.g. 1 kg Chocolate Truffle Cake).';
      }
      if (!Number.isFinite(first.priceLocal) || first.priceLocal <= 0) {
        return `Please enter the real price in ${currencyMeta.symbol.trim()} for "${first.name.trim()}".`;
      }
      if (!isAdminCreator && !first.image.trim()) {
        return `Please upload a real photo of "${first.name.trim()}" so customers can see your work.`;
      }
      return 'Please add at least 1 product with a name, price, and photo to publish.';
    }
    return null;
  };

  const handleNextStep = () => {
    setStepError(null);
    setSubmitError(null);
    if (wizardStep === 1) {
      const err = validateStep1();
      if (err) {
        setStepError(err);
        return;
      }
      setWizardStep(2);
      return;
    }
    if (wizardStep === 2) {
      const err = validateStep2();
      if (err) {
        setStepError(err);
        return;
      }
      setWizardStep(3);
    }
  };

  const submitStorefront = async (confirmDuplicatePhone = false, claimLaterMode = false) => {
    setSubmitError(null);
    setStepError(null);
    if (!confirmDuplicatePhone) {
      setDuplicatePhoneWarning(null);
    }

    const step1Err = validateStep1();
    if (step1Err) {
      setSubmitError(step1Err);
      setWizardStep(1);
      return;
    }

    const step2Err = validateStep2();
    if (step2Err) {
      setSubmitError(step2Err);
      setWizardStep(2);
      return;
    }

    const cleanName = sanitizePlainText(name, 100);
    const cleanCity = sanitizePlainText(city, 80);
    const cleanArea = sanitizePlainText(area, 100) || cleanCity;
    const cleanTagline = sanitizePlainText(tagline, 200);

    const contactErr = validateVendorLeadModeContactText({
      tagline,
      products,
    });
    if (contactErr) {
      setSubmitError(contactErr);
      return;
    }

    const phoneCheck = normalizeWhatsAppNumber(whatsappNumber, country);
    if (!phoneCheck.ok) {
      setSubmitError(phoneCheck.error || 'Please enter a valid WhatsApp number.');
      setWizardStep(1);
      return;
    }

    if (!isAdminCreator && !legalConsentAccepted) {
      setSubmitError(
        'Please tick the box to accept the Terms of Service, Privacy Policy & Refund Policy.'
      );
      return;
    }

    if (!isAdminCreator && !leadTermsAccepted) {
      setSubmitError(
        'Please tick the box to agree to the Vendor responsibilities for leads in the Terms.'
      );
      return;
    }

    if (isPaidPlan && billingCycle === 'monthly' && !autoPayAccepted) return;
    const useClaimLater = !user && (claimLaterMode || !(isPaidPlan && razorpayLive));
    if (!user && !useClaimLater) {
      await onSignIn();
      return;
    }

    setSubmitting(true);

    const matchedCity = LAUNCH_CITY_PRESETS.find(
      (p) => p.city.toLowerCase() === city.trim().toLowerCase()
    );
    const matchedState = statesForCountry.find((s) => s.name === stateName);
    const fallback = COUNTRY_DEFAULT_COORDS[country];

    const hasManualLat = latInput.trim() !== '';
    const hasManualLng = lngInput.trim() !== '';
    const parsedLat = hasManualLat ? Number(latInput) : NaN;
    const parsedLng = hasManualLng ? Number(lngInput) : NaN;
    const lat =
      hasManualLat && Number.isFinite(parsedLat) && parsedLat >= -90 && parsedLat <= 90 && parsedLat !== 0
        ? parsedLat
        : (matchedCity?.lat ?? matchedState?.lat ?? fallback.lat);
    const lng =
      hasManualLng && Number.isFinite(parsedLng) && parsedLng >= -180 && parsedLng <= 180 && parsedLng !== 0
        ? parsedLng
        : (matchedCity?.lng ?? matchedState?.lng ?? fallback.lng);

    const cleanNamePart = name
      .trim()
      .toLowerCase()
      .replace(/&/g, 'and')
      .replace(/[^a-z0-9]+/g, '-')
      .replace(/^-+|-+$/g, '')
      .slice(0, 48);
    const cleanCityPart = city
      .trim()
      .toLowerCase()
      .replace(/[^a-z0-9]+/g, '-')
      .replace(/^-+|-+$/g, '')
      .slice(0, 28);
    const baseNameSlug = cleanNamePart || `store-${Date.now().toString(36).slice(-5)}`;
    const baseFullSlug =
      cleanCityPart && !baseNameSlug.endsWith(`-${cleanCityPart}`)
        ? `${baseNameSlug}-${cleanCityPart}`
        : baseNameSlug;

    const existingSlugSet = new Set(existingSlugs.map((s) => s.toLowerCase()));
    let slug = baseFullSlug;
    let suffix = 2;
    while (existingSlugSet.has(slug.toLowerCase())) {
      slug = `${baseFullSlug}-${suffix}`;
      suffix += 1;
    }

    let bioHandle = baseNameSlug;
    if (existingSlugSet.has(bioHandle.toLowerCase())) {
      bioHandle = slug;
    }

    const googleMapsUrl = extractGoogleMapsUrl(mapsPaste) || undefined;

    const firstUploadedProductImg = products.find((p) => p.image.trim().length > 0)?.image || '';
    const coverImg = coverDataUrl || firstUploadedProductImg || defaultCover;
    const digits = phoneCheck.digits;

    const nonEmptyDrafts = products.filter((p) => p.name.trim().length > 0 && p.priceLocal > 0);
    const boundedDrafts = nonEmptyDrafts.slice(0, maxDraftProducts);
    const finalProducts: VendorProduct[] = boundedDrafts.map((p, idx) => {
      const priceUsd = Math.max(0.1, localToUsd(p.priceLocal, formCurrency));
      const formattedServes = formatProductServesLabel(p.unitQuantity, p.unitType, p.serves);
      const resolvedFoodType =
        p.foodType ||
        (marketplace === 'food' &&
        p.dietaryTags.some((t) => /^(eggless|pure\s*veg|vegan|jain)$/i.test(t.trim()))
          ? 'veg'
          : '');
      return {
        id: `prod-${Date.now()}-${idx + 1}`,
        name: sanitizePlainText(p.name, 100) || `${category} Package ${idx + 1}`,
        serves: formattedServes,
        ...(p.unitType !== 'custom' ? { unitQuantity: p.unitQuantity.trim() || '1' } : {}),
        unitType: p.unitType,
        ...(marketplace === 'food' && resolvedFoodType ? { foodType: resolvedFoodType } : {}),
        ...(marketplace === 'food' && p.dietaryTags.length > 0 ? { dietaryTags: p.dietaryTags } : {}),
        ...(marketplace === 'party' && p.colorOptions.length > 0
          ? { colorOptions: p.colorOptions }
          : {}),
        ...(isPaidPlan && customBuilderEnabled && p.builderSection.trim()
          ? { builderSection: sanitizePlainText(p.builderSection, 60) }
          : {}),
        ...(isPaidPlan && customBuilderEnabled && p.builderPresets.length > 0
          ? { builderPresets: p.builderPresets }
          : {}),
        priceUsd,
        priceConfirmed: true,
        description:
          sanitizePlainText(p.description, 400) ||
          `Custom quote & order booking with ${cleanName} in ${cleanCity}, ${stateName}.`,
        image: p.image || coverImg,
        ...(idx === 0 ? { tag: isPaidPlan ? 'Featured' : 'Popular' } : {}),
      };
    });

    const minProdPriceUsd =
      finalProducts.length > 0 ? Math.min(...finalProducts.map((p) => p.priceUsd)) : 0;
    const parsedStartingLocal = Number(startingPriceLocal);
    const hasCustomStartingPrice = Number.isFinite(parsedStartingLocal) && parsedStartingLocal > 0;
    const minPriceUsd = hasCustomStartingPrice
      ? Math.max(0.5, localToUsd(parsedStartingLocal, formCurrency))
      : minProdPriceUsd;
    const parsedSecondaryLocal = Number(secondaryPriceLocal);
    const secondaryStartingPriceUsd =
      showSecondaryPrice && Number.isFinite(parsedSecondaryLocal) && parsedSecondaryLocal > 0
        ? Math.max(0.5, localToUsd(parsedSecondaryLocal, formCurrency))
        : undefined;

    const newVendor: Vendor = {
      id: `custom-${Date.now()}`,
      slug,
      bioHandle,
      ...(googleMapsUrl ? { googleMapsUrl } : {}),
      name: cleanName,
      marketplace,
      category,
      ...(extraCategories.filter((c) => c && c !== category).length > 0
        ? { extraCategories: extraCategories.filter((c) => c && c !== category) }
        : {}),
      city: cleanCity,
      state: stateName,
      area: cleanArea,
      country,
      lat,
      lng,
      whatsappNumber: digits,
      planTier: allowPaidSelection && isPaidPlan ? planTier : 'free',
      monthlyAutoPay: false,
      orderingConfig: {
        enabled: true,
        acceptingOrders: true,
        leadModeEnabled: true,
        deliveryEnabled: true,
        pickupEnabled: true,
        codEnabled: true,
        whatsappNotificationsOptIn,
        billingCycle,
        ...(minAdvanceHoursInput.trim() !== '' &&
        Number.isFinite(Number(minAdvanceHoursInput)) &&
        Number(minAdvanceHoursInput) > 0
          ? {
              minAdvanceHours: Math.max(
                1,
                Math.min(168, Math.round(Number(minAdvanceHoursInput)))
              ),
              minAdvanceHoursConfirmed: true,
            }
          : {}),
        ...(deliveryFeeInput.trim() !== '' &&
        Number.isFinite(Number(deliveryFeeInput)) &&
        Number(deliveryFeeInput) >= 0
          ? {
              deliveryFeeUsd:
                Number(deliveryFeeInput) > 0
                  ? Number(localToUsd(Number(deliveryFeeInput), formCurrency).toFixed(2))
                  : 0,
            }
          : {}),
        ...(minOrderInput.trim() !== '' &&
        Number.isFinite(Number(minOrderInput)) &&
        Number(minOrderInput) > 0
          ? {
              minOrderUsd: Number(localToUsd(Number(minOrderInput), formCurrency).toFixed(2)),
            }
          : {}),
        startingPriceUnit:
          startingPriceUnit.trim() || suggestStartingPriceUnitForCategory(category, marketplace),
        ...(isValidStartingPriceLabel(startingPriceLabel)
          ? { startingPriceLabel: sanitizePlainText(startingPriceLabel, 40) }
          : {}),
        ...(hasCustomStartingPrice ? { customStartingPrice: true } : {}),
        ...(secondaryStartingPriceUsd
          ? {
              secondaryStartingPriceUsd,
              secondaryStartingPriceUnit:
                secondaryPriceUnit.trim() ||
                startingPriceUnit.trim() ||
                suggestStartingPriceUnitForCategory(category, marketplace),
              ...(isValidStartingPriceLabel(secondaryPriceLabel)
                ? { secondaryStartingPriceLabel: sanitizePlainText(secondaryPriceLabel, 40) }
                : {}),
            }
          : {}),
      },
      priceTier: computeTier(minPriceUsd || 50),
      startingPriceUsd: minPriceUsd,
      rating: 0,
      reviewCount: 0,
      responseTime: isPaidPlan
        ? 'Replies within 10 mins on WhatsApp'
        : 'Replies within 30 mins on WhatsApp',
      verified: false,
      tagline: cleanTagline,
      description: sanitizePlainText(description, 600),
      christmasSpecial,
      christmasOffer: sanitizePlainText(christmasOffer, 160) || undefined,
      customBuilderEnabled: isPaidPlan && marketplace === 'food' && customBuilderEnabled,
      customBuilderMode:
        isPaidPlan && marketplace === 'food' && customBuilderEnabled ? customBuilderMode : undefined,
      customBuilderMinQty:
        isPaidPlan && marketplace === 'food' && customBuilderEnabled
          ? Math.max(1, Math.min(5000, Math.round(customBuilderMinQty || 10)))
          : undefined,
      customBuilderPackagingUsd:
        isPaidPlan && marketplace === 'food' && customBuilderEnabled && customBuilderPackagingLocal > 0
          ? Math.max(0, Math.min(500, localToUsd(customBuilderPackagingLocal, formCurrency)))
          : undefined,
      serviceAreas: [
        ...selectedDeliveryAreas,
        cleanArea,
        ...extraCities
          .split(',')
          .map((s) => sanitizePlainText(s, 80))
          .filter(Boolean),
      ].filter((v, i, arr) => v && arr.indexOf(v) === i),
      allStatesCoverage,
      serviceStates: allStatesCoverage
        ? []
        : serviceStates.filter((s) => s && s !== stateName),
      specialties: [
        category,
        ...extraCategories.filter((c) => c && c !== category),
      ],
      image: coverImg,
      logo: logoDataUrl || undefined,
      ownerName: sanitizePlainText(ownerName, 80) || undefined,
      ownerPhoto: ownerPhotoDataUrl || undefined,
      products: finalProducts,
      reviews: [],
      utmAttribution: getStoredUtmAttribution() || undefined,
    };

    trackEvent('listing_submitted', {
      category,
      city: cleanCity,
      planTier,
      productsCount: finalProducts.length,
    });

    try {
      const saved = useClaimLater
        ? await submitPublicClaimLaterVendor(newVendor, {
            legalConsentAccepted,
            leadTermsAccepted,
            confirmDuplicatePhone,
          })
        : await onAddVendor(newVendor, {
            wantsBusinessCheckout: razorpayLive && isPaidPlan,
            requestedPlanTier: isPaidPlan ? (planTier === 'pro' ? 'pro' : 'business') : undefined,
            billingCycle,
            legalConsentAccepted: legalConsentAccepted || isAdminCreator,
            leadTermsAccepted: leadTermsAccepted || isAdminCreator,
            confirmDuplicatePhone,
          });
      trackEvent('listing_published', {
        vendorSlug: (saved ?? newVendor).slug,
        status: (saved ?? newVendor).status || 'active',
        category: (saved ?? newVendor).category,
        city: (saved ?? newVendor).city,
        claimLater: useClaimLater,
      });
      resetFormAndClearDraft();

      // If going straight into Razorpay Business checkout, close this modal so checkout opens cleanly
      if (!useClaimLater && razorpayLive && isPaidPlan && !isAdminCreator) {
        onClose();
      } else {
        setCreatedViaClaimLater(useClaimLater);
        setCreatedVendor(saved ?? newVendor);
      }
    } catch (err) {
      const apiErr = err as Error & {
        code?: string;
        existingVendorName?: string;
        existingVendorSlug?: string;
      };
      if (apiErr?.code === 'DUPLICATE_PHONE') {
        setDuplicatePhoneWarning({
          existingVendorName: apiErr.existingVendorName || 'Existing Store',
          existingVendorSlug: apiErr.existingVendorSlug || '',
        });
        setSubmitError(null);
      } else {
        setSubmitError(
          err instanceof Error
            ? err.message
            : 'Could not publish storefront right now. Please try again.'
        );
      }
    } finally {
      setSubmitting(false);
    }
  };

  const handleSubmit = (e: FormEvent) => {
    e.preventDefault();
    void submitStorefront(false, !user && !(isPaidPlan && razorpayLive));
  };

  const livePhonePreview = whatsappNumber.trim()
    ? normalizeWhatsAppNumber(whatsappNumber, country)
    : null;
  const isHyderabadSelected =
    country === 'India' &&
    (city.trim().toLowerCase() === 'hyderabad' || city.trim().toLowerCase() === 'secunderabad');

  const liveSlugPreview = (() => {
    const cleanNamePart = name
      .trim()
      .toLowerCase()
      .replace(/&/g, 'and')
      .replace(/[^a-z0-9]+/g, '-')
      .replace(/^-+|-+$/g, '')
      .slice(0, 48);
    if (!cleanNamePart) return '';
    const cleanCityPart = city
      .trim()
      .toLowerCase()
      .replace(/[^a-z0-9]+/g, '-')
      .replace(/^-+|-+$/g, '')
      .slice(0, 28);
    return cleanCityPart && !cleanNamePart.endsWith(`-${cleanCityPart}`)
      ? `${cleanNamePart}-${cleanCityPart}`
      : cleanNamePart;
  })();

  const quickProduct = products[0];

  if (createdVendor) {
    const origin =
      typeof window !== 'undefined' && window.location.origin.startsWith('http')
        ? window.location.origin
        : 'https://www.findmybites.com';
    const liveUrl = `${origin}/v/${createdVendor.slug}`;
    const shortBioUrl = `https://www.findmybites.com/v/${createdVendor.slug}`;
    const isPendingApproval = createdVendor.status === 'pending_review';
    const waShareText = `Hi! Check out my menu & order fresh from ${createdVendor.name} (${createdVendor.area || createdVendor.city}) on FindMyBites:\n${liveUrl}`;
    const waShareHref = `https://wa.me/?text=${encodeURIComponent(waShareText)}`;
    const completeness = computeVendorCompleteness(createdVendor);

    return (
      <div
        className="fixed inset-0 z-50 flex items-center justify-center bg-black/65 p-2.5 sm:p-4 backdrop-blur-[2px]"
        role="dialog"
        aria-modal="true"
        aria-label="Storefront created"
        onClick={onClose}
      >
        <div
          className="max-h-[94dvh] w-full max-w-lg overflow-y-auto rounded-2xl border border-border bg-card p-5 text-card-foreground shadow-2xl sm:p-6"
          onClick={(e) => e.stopPropagation()}
        >
          <div className="flex items-start justify-between gap-3">
            <div className="flex items-center gap-2.5">
              <span
                className={`grid size-11 shrink-0 place-items-center rounded-2xl ${
                  isPendingApproval
                    ? 'bg-amber-500/15 text-amber-600 dark:text-amber-400'
                    : 'bg-emerald-500/15 text-emerald-600 dark:text-emerald-400'
                }`}
              >
                <CheckCircle2 className="size-6" aria-hidden="true" />
              </span>
              <div>
                <h2 className="text-lg font-extrabold text-foreground">
                  {createdViaClaimLater
                    ? 'Free Listing Submitted — Claim Later!'
                    : isPendingApproval
                      ? 'Storefront Submitted for Quick Review!'
                      : 'Your Free Storefront is Live!'}
                </h2>
                <p className="text-xs text-muted-foreground">
                  {createdViaClaimLater
                    ? 'No sign-in or GPS needed now. We will review & publish your bakery quickly and send a WhatsApp claim code so you can edit or add GPS anytime.'
                    : isPendingApproval
                      ? 'Our team reviews new listings quickly. You can already share or add more items.'
                      : 'Share your storefront link on WhatsApp Status & Instagram right now.'}
                </p>
              </div>
            </div>
            <button
              type="button"
              aria-label="Close"
              onClick={onClose}
              className="grid size-9 shrink-0 cursor-pointer place-items-center rounded-lg border border-border text-muted-foreground hover:bg-accent hover:text-foreground"
            >
              <X className="size-4" aria-hidden="true" />
            </button>
          </div>

          {/* Storefront Link + Copy */}
          <div className="mt-4 rounded-2xl border border-border bg-muted/40 p-3.5">
            <p className="text-[11px] font-bold uppercase tracking-wide text-muted-foreground">
              Your Storefront Link
            </p>
            <div className="mt-1.5 flex items-center gap-2">
              <p className="min-w-0 flex-1 truncate rounded-lg border border-border bg-background px-3 py-2 font-mono text-xs font-bold text-foreground">
                {liveUrl}
              </p>
              <button
                type="button"
                onClick={() => {
                  void navigator.clipboard?.writeText(liveUrl);
                  setCopiedLiveLink(true);
                  window.setTimeout(() => setCopiedLiveLink(false), 2500);
                }}
                className="inline-flex min-h-[42px] shrink-0 cursor-pointer items-center gap-1.5 rounded-lg bg-brand px-3.5 py-2 text-xs font-bold text-brand-foreground hover:bg-brand-hover"
              >
                {copiedLiveLink ? <Check className="size-3.5" /> : <Copy className="size-3.5" />}
                {copiedLiveLink ? 'Copied!' : 'Copy link'}
              </button>
            </div>
            {createdViaClaimLater ? (
              <p className="mt-2 text-[11px] text-amber-700 dark:text-amber-300">
                Your free listing is queued for review as an unclaimed storefront. We will WhatsApp you a private passcode so you can claim it, add more photos, or set a GPS pin later.
              </p>
            ) : isPendingApproval ? (
              <p className="mt-2 text-[11px] text-amber-700 dark:text-amber-300">
                While waiting for approval, you can add more photos, delivery areas &amp; menu items from your Vendor Dashboard.
              </p>
            ) : null}
          </div>

          {/* WhatsApp Share + QR Poster */}
          <div className="mt-3.5 grid grid-cols-1 gap-2.5 sm:grid-cols-2">
            <a
              href={waShareHref}
              target="_blank"
              rel="noopener noreferrer"
              onClick={() => setSharedOnWhatsApp(true)}
              className="inline-flex min-h-[44px] items-center justify-center gap-2 rounded-xl bg-[#25D366] px-4 py-2.5 text-sm font-extrabold text-white transition-colors hover:bg-[#1ebe5d]"
            >
              <Share2 className="size-4" aria-hidden="true" />
              Share on WhatsApp
            </a>
            <button
              type="button"
              onClick={() => {
                setQrOpen(true);
                setDownloadedQr(true);
              }}
              className="inline-flex min-h-[44px] cursor-pointer items-center justify-center gap-2 rounded-xl border border-border bg-background px-4 py-2.5 text-sm font-bold text-foreground hover:border-brand hover:text-brand"
            >
              <QrCode className="size-4 text-brand" aria-hidden="true" />
              Download QR Poster
            </button>
          </div>

          {/* Add to Instagram Bio Card */}
          <div className="mt-3.5 rounded-xl border border-border bg-muted/25 p-3.5 text-xs">
            <div className="flex items-center justify-between gap-2">
              <p className="inline-flex items-center gap-1.5 font-extrabold text-foreground">
                <Instagram className="size-4 text-pink-600 dark:text-pink-400" aria-hidden="true" />
                Add to your Instagram bio
              </p>
              <button
                type="button"
                onClick={() => {
                  void navigator.clipboard?.writeText(shortBioUrl);
                  setCopiedIgLink(true);
                  window.setTimeout(() => setCopiedIgLink(false), 2500);
                }}
                className="inline-flex cursor-pointer items-center gap-1 rounded-lg border border-border bg-background px-2.5 py-1 text-[11px] font-bold text-foreground hover:border-brand hover:text-brand"
              >
                {copiedIgLink ? <Check className="size-3 text-emerald-600" /> : <Copy className="size-3" />}
                {copiedIgLink ? 'Bio link copied' : 'Copy bio link'}
              </button>
            </div>
            <ol className="mt-2 list-decimal space-y-1 pl-4 text-[11px] text-muted-foreground">
              <li>Tap <strong className="text-foreground">Copy bio link</strong> above.</li>
              <li>Open Instagram → <strong className="text-foreground">Edit Profile → Links → Add external link</strong>.</li>
              <li>Paste your link and title it <strong className="text-foreground">&ldquo;Order / Menu&rdquo;</strong> so followers can browse prices anytime.</li>
            </ol>
          </div>

          {/* Real Storefront Completeness Score */}
          <div className="mt-3.5 rounded-xl border border-brand-border/60 bg-brand-soft/30 p-3.5 text-xs">
            <div className="flex items-center justify-between gap-2">
              <p className="font-extrabold text-foreground">Storefront Completeness</p>
              <span className="font-mono text-xs font-extrabold tabular-nums text-brand">
                {completeness.percent}% ({completeness.score}/{completeness.total})
              </span>
            </div>
            <div className="mt-1.5 h-2 w-full overflow-hidden rounded-full bg-background/80">
              <div
                className="h-full rounded-full bg-brand transition-all duration-300"
                style={{ width: `${Math.max(8, completeness.percent)}%` }}
              />
            </div>
            <p className="mt-2 text-[11px] text-muted-foreground">
              Complete these optional details in your dashboard to rank higher in local Hyderabad searches:
            </p>
            <ul className="mt-2 space-y-1.5 text-[11px]">
              {completeness.checks.map((item) => (
                <li
                  key={item.key}
                  className={`flex items-start gap-2 ${
                    item.complete ? 'text-foreground' : 'text-muted-foreground'
                  }`}
                >
                  <Check
                    className={`mt-0.5 size-3.5 shrink-0 ${
                      item.complete ? 'text-emerald-600' : 'text-muted-foreground/35'
                    }`}
                    aria-hidden="true"
                  />
                  <span className={item.complete ? 'line-through opacity-75' : ''}>
                    {item.label}
                  </span>
                </li>
              ))}
            </ul>
          </div>

          <div className="mt-4 flex flex-col gap-2 sm:flex-row">
            {onOpenDashboard && !createdViaClaimLater && (
              <button
                type="button"
                onClick={() => {
                  const v = createdVendor;
                  onClose();
                  onOpenDashboard(v);
                }}
                className="inline-flex min-h-[44px] flex-1 cursor-pointer items-center justify-center gap-1.5 rounded-xl bg-brand px-4 py-2.5 text-sm font-extrabold text-brand-foreground hover:bg-brand-hover"
              >
                Complete Profile in Dashboard
              </button>
            )}
            {onOpenStorefront && (
              <button
                type="button"
                onClick={() => {
                  const v = createdVendor;
                  onClose();
                  onOpenStorefront(v);
                }}
                className="inline-flex min-h-[44px] flex-1 cursor-pointer items-center justify-center gap-1.5 rounded-xl border border-border bg-background px-4 py-2.5 text-sm font-bold text-foreground hover:border-brand hover:text-brand"
              >
                <ExternalLink className="size-4" aria-hidden="true" />
                View Storefront
              </button>
            )}
          </div>
        </div>

        <QrPosterModal vendor={qrOpen ? createdVendor : null} onClose={() => setQrOpen(false)} />
      </div>
    );
  }

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-black/60 p-2 sm:p-4 backdrop-blur-[2px]"
      role="dialog"
      aria-modal="true"
      aria-label="List your business and create vendor page"
      onClick={onClose}
    >
      <div
        className="max-h-[94dvh] w-full max-w-3xl overflow-y-auto rounded-2xl border border-border bg-card text-card-foreground shadow-2xl"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="sticky top-0 z-10 border-b border-border bg-card/95 px-4 py-3.5 backdrop-blur sm:px-6 sm:py-4">
          <div className="flex items-center justify-between gap-2">
            <div className="min-w-0">
              <div className="flex flex-wrap items-center gap-2">
                <h2 className="text-base font-extrabold text-foreground sm:text-lg">
                  {isPaidPlan && razorpayLive
                    ? 'Quick Store Setup · Business Plan'
                    : 'Create Your Free Storefront'}
                </h2>
                <span className="rounded-md bg-brand-soft px-2 py-0.5 font-mono text-[11px] font-extrabold text-brand">
                  Step {wizardStep} of 3
                </span>
              </div>
              <p className="mt-0.5 text-xs text-muted-foreground">
                {wizardStep === 1
                  ? 'Bakery name, area, category & WhatsApp number'
                  : wizardStep === 2
                    ? 'Add 1 cake or item with a real photo & price'
                    : 'Optional details & publish your free storefront'}
              </p>
            </div>
            <button
              type="button"
              aria-label="Close modal"
              onClick={onClose}
              className="flex size-10 shrink-0 cursor-pointer items-center justify-center rounded-lg border border-border text-muted-foreground hover:bg-accent hover:text-foreground"
            >
              <X className="size-4" aria-hidden="true" />
            </button>
          </div>

          {/* 3-Step Mobile-First Progress Indicator + Draft Status */}
          <div className="mt-3">
            <div className="grid grid-cols-3 gap-1.5 text-[11px]">
              {(
                [
                  { num: 1 as const, label: '1. Store Basics' },
                  { num: 2 as const, label: '2. First Item' },
                  { num: 3 as const, label: '3. Publish' },
                ] as const
              ).map((step) => {
                const isActive = wizardStep === step.num;
                const isDone = wizardStep > step.num;
                return (
                  <button
                    key={step.num}
                    type="button"
                    onClick={() => {
                      setStepError(null);
                      if (step.num < wizardStep) {
                        setWizardStep(step.num);
                      } else if (step.num === 2 && !validateStep1()) {
                        setWizardStep(2);
                      } else if (step.num === 3 && !validateStep1() && !validateStep2()) {
                        setWizardStep(3);
                      }
                    }}
                    className={`min-h-[34px] cursor-pointer rounded-lg border px-2 py-1 text-center font-bold transition-colors ${
                      isActive
                        ? 'border-brand bg-brand text-brand-foreground'
                        : isDone
                          ? 'border-emerald-500/40 bg-emerald-500/10 text-emerald-700 dark:text-emerald-300'
                          : 'border-border bg-muted/40 text-muted-foreground'
                    }`}
                  >
                    {isDone ? '✓ ' : ''}
                    {step.label}
                  </button>
                );
              })}
            </div>
            <div className="mt-2 h-1.5 w-full overflow-hidden rounded-full bg-muted">
              <div
                className="h-full rounded-full bg-brand transition-all duration-300"
                style={{ width: `${(wizardStep / 3) * 100}%` }}
              />
            </div>
            {!isAdminCreator && (draftRestored || draftSavedAt) && (
              <div className="mt-2 flex items-center justify-between gap-2 text-[11px] text-muted-foreground">
                <span className="inline-flex items-center gap-1 font-medium text-emerald-700 dark:text-emerald-400">
                  <Check className="size-3" aria-hidden="true" />
                  {draftRestored ? 'Saved draft restored — pick up right where you left off' : 'Draft saved automatically'}
                </span>
                <button
                  type="button"
                  onClick={resetFormAndClearDraft}
                  className="inline-flex cursor-pointer items-center gap-1 font-semibold text-muted-foreground hover:text-rose-600"
                >
                  <RotateCcw className="size-3" aria-hidden="true" />
                  Start fresh
                </button>
              </div>
            )}
          </div>
        </div>

        <form onSubmit={handleSubmit} className="space-y-5 p-4 sm:p-6">
          {/* STEP 1 OF 3: STORE BASICS */}
          {wizardStep === 1 && (
          <div className="space-y-4">
            <div className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-emerald-500/35 bg-emerald-500/10 px-3.5 py-2.5 text-xs">
              <p className="font-medium text-foreground">
                <strong className="text-emerald-800 dark:text-emerald-300">Need help?</strong> Send us your menu photos on WhatsApp and we&apos;ll set up your storefront with you.
              </p>
              <a
                href={conciergeWhatsAppHref}
                target="_blank"
                rel="noopener noreferrer"
                onClick={() => trackEvent('whatsapp_help_clicked', { location: 'onboarding_step1' })}
                className="inline-flex min-h-[36px] shrink-0 items-center gap-1.5 rounded-lg bg-[#25D366] px-3 py-1.5 text-xs font-extrabold text-white hover:bg-[#1ebe5d]"
              >
                <MessageCircle className="size-3.5" aria-hidden="true" />
                Need help? We&apos;ll set it up with you
              </a>
            </div>
            {/* Field 1: Business Name */}
            <div>
              <label htmlFor="biz-name" className="block text-xs font-bold text-foreground">
                1. Business / Home Kitchen Name <span className="text-rose-500">*</span>
              </label>
              <input
                id="biz-name"
                type="text"
                required
                maxLength={100}
                value={name}
                onChange={(e) => setName(e.target.value)}
                placeholder="e.g. Priya's Home Bakery (మీ షాప్ పేరు / दुकान का नाम)"
                className="mt-1.5 min-h-[44px] w-full rounded-xl border border-border bg-background px-3.5 py-2.5 text-sm text-foreground focus:border-brand focus:outline-none"
              />
              {liveSlugPreview && (
                <p className="mt-1.5 flex items-center gap-1.5 text-[11px] text-muted-foreground">
                  <span>Your storefront link:</span>
                  <span className="truncate font-mono font-semibold text-foreground">
                    findmybites.com/v/{liveSlugPreview}
                  </span>
                </p>
              )}
            </div>

            {/* Optional Baker / Owner Name & Portrait Photo */}
            <div className="rounded-xl border border-border bg-muted/30 p-3.5">
              <div className="flex flex-col gap-3 sm:flex-row sm:items-end">
                <div className="flex-1">
                  <label htmlFor="biz-owner-name" className="block text-xs font-bold text-foreground">
                    {marketplace === 'food' ? 'Baker / Owner Name' : 'Owner / Founder Name'}{' '}
                    <span className="font-normal text-muted-foreground">(Optional — builds customer trust)</span>
                  </label>
                  <input
                    id="biz-owner-name"
                    type="text"
                    maxLength={80}
                    value={ownerName}
                    onChange={(e) => setOwnerName(e.target.value)}
                    placeholder={marketplace === 'food' ? 'e.g. Priya Sharma' : 'e.g. Rahul Verma'}
                    className="mt-1.5 min-h-[44px] w-full rounded-xl border border-border bg-background px-3.5 py-2.5 text-sm text-foreground focus:border-brand focus:outline-none"
                  />
                </div>
                <div className="flex items-center gap-2.5">
                  <div className="relative grid size-11 shrink-0 place-items-center overflow-hidden rounded-full border border-dashed border-border bg-background">
                    {ownerPhotoDataUrl ? (
                      <img
                        src={ownerPhotoDataUrl}
                        alt="Baker or owner photo preview"
                        className="h-full w-full object-cover"
                        width={44}
                        height={44}
                      />
                    ) : (
                      <Upload className="size-4 text-muted-foreground" aria-hidden="true" />
                    )}
                  </div>
                  <div className="flex flex-col gap-1">
                    <label className="inline-flex min-h-[38px] cursor-pointer items-center gap-1.5 rounded-lg border border-border bg-card px-3 py-1.5 text-xs font-semibold text-foreground hover:border-brand hover:text-brand whitespace-nowrap">
                      <ImagePlus className="size-3.5" aria-hidden="true" />
                      {ownerPhotoDataUrl ? 'Change Photo' : 'Owner Photo'}
                      <input
                        type="file"
                        accept="image/*"
                        onChange={(e) => void handleOwnerPhotoUpload(e)}
                        className="hidden"
                      />
                    </label>
                    {ownerPhotoDataUrl && (
                      <button
                        type="button"
                        onClick={() => setOwnerPhotoDataUrl('')}
                        className="cursor-pointer text-left text-[11px] text-muted-foreground hover:text-red-500"
                      >
                        Remove photo
                      </button>
                    )}
                  </div>
                </div>
              </div>
            </div>

            {/* Field 2: WhatsApp Number */}
            <div>
              <label
                htmlFor="biz-wa"
                className="flex flex-wrap items-center gap-1.5 text-xs font-bold text-foreground"
              >
                <MessageCircle className="size-3.5 text-[#25D366]" aria-hidden="true" />
                2. WhatsApp Number <span className="text-rose-500">*</span>
                <span className="font-normal text-muted-foreground">
                  (Used for lead alerts &amp; replying to accepted enquiries)
                </span>
              </label>
              <input
                id="biz-wa"
                type="tel"
                inputMode="tel"
                required
                maxLength={20}
                value={whatsappNumber}
                onChange={(e) => {
                  setWhatsappNumber(e.target.value);
                  if (duplicatePhoneWarning) setDuplicatePhoneWarning(null);
                }}
                placeholder="10-digit India mobile (+91), e.g. 98480 12345"
                className="mt-1.5 min-h-[44px] w-full rounded-xl border border-border bg-background px-3.5 py-2.5 font-mono text-sm text-foreground focus:border-brand focus:outline-none"
              />
              {livePhonePreview ? (
                <p
                  className={`mt-1 text-[11px] font-semibold ${
                    livePhonePreview.ok
                      ? 'text-emerald-600 dark:text-emerald-400'
                      : 'text-amber-600 dark:text-amber-400'
                  }`}
                >
                  {livePhonePreview.ok
                    ? `✓ Number verified: ${livePhonePreview.display} · Customers tap "Get quote" and you accept leads in your dashboard.`
                    : livePhonePreview.error}
                </p>
              ) : (
                <p className="mt-1 text-[11px] text-muted-foreground">
                  Your number stays protected — customers submit a &ldquo;Get quote&rdquo; request and you unlock &amp; reply on WhatsApp from Dashboard → Leads.
                </p>
              )}
            </div>

            {/* Field 3: City & Manual Area Dropdown (GPS Optional — no GPS needed now) */}
            <div className="rounded-xl border border-border bg-muted/25 p-3.5">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <label
                  htmlFor={isHyderabadSelected ? 'biz-area-select' : 'biz-area-quick'}
                  className="flex items-center gap-1.5 text-xs font-bold text-foreground"
                >
                  <MapPin className="size-3.5 text-brand" aria-hidden="true" />
                  3. Area / Locality <span className="text-rose-500">*</span>
                  <span className="rounded-md bg-emerald-500/15 px-1.5 py-0.5 text-[10px] font-bold text-emerald-700 dark:text-emerald-300">
                    No GPS needed now
                  </span>
                </label>
                <button
                  type="button"
                  onClick={() => setShowLocationPicker((prev) => !prev)}
                  className="cursor-pointer text-[11px] font-bold text-brand hover:underline"
                >
                  {showLocationPicker ? 'Hide city selector' : `${city}, ${stateName} · Change city`}
                </button>
              </div>

              <p className="mt-1.5 text-[11px] text-muted-foreground">
                Pick your area from the dropdown below — no GPS needed now. You can add a GPS pin or claim &amp; update your store later.
              </p>

              {isHyderabadSelected && (() => {
                const matchedOption = HYDERABAD_AREA_DROPDOWN_OPTIONS.find(
                  (opt) => opt.toLowerCase() === area.trim().toLowerCase()
                );
                const dropdownValue = customAreaMode
                  ? '__other__'
                  : matchedOption
                    ? matchedOption
                    : area.trim()
                      ? '__other__'
                      : '';
                return (
                  <div className="mt-2.5 space-y-2.5">
                    <select
                      id="biz-area-select"
                      value={dropdownValue}
                      onChange={(e) => {
                        const val = e.target.value;
                        if (val === '__other__') {
                          setCustomAreaMode(true);
                          if (matchedOption) setArea('');
                        } else {
                          setCustomAreaMode(false);
                          setArea(val);
                          if (val === 'Secunderabad') {
                            handleCityChange('Secunderabad');
                          } else if (val) {
                            handleCityChange('Hyderabad');
                          }
                        }
                      }}
                      className="min-h-[44px] w-full rounded-xl border border-border bg-background px-3.5 py-2 text-sm font-medium text-foreground focus:border-brand focus:outline-none"
                    >
                      <option value="">Select your Hyderabad / Secunderabad area…</option>
                      {HYDERABAD_AREA_DROPDOWN_OPTIONS.map((loc) => (
                        <option key={loc} value={loc}>
                          {loc}
                        </option>
                      ))}
                      <option value="__other__">Other / Type my area…</option>
                    </select>

                    <div className="flex flex-wrap gap-1.5">
                      {HYDERABAD_LOCALITIES.slice(0, 10).map((loc) => {
                        const active = !customAreaMode && area.trim().toLowerCase() === loc.toLowerCase();
                        return (
                          <button
                            key={loc}
                            type="button"
                            onClick={() => {
                              setCustomAreaMode(false);
                              setArea(loc);
                              if (loc === 'Secunderabad') {
                                handleCityChange('Secunderabad');
                              } else {
                                handleCityChange('Hyderabad');
                              }
                            }}
                            className={`min-h-[32px] cursor-pointer rounded-lg border px-2.5 py-1 text-[11px] font-bold transition-colors ${
                              active
                                ? 'border-brand bg-brand text-brand-foreground'
                                : 'border-border bg-background text-foreground hover:border-brand/60'
                            }`}
                          >
                            {loc}
                          </button>
                        );
                      })}
                    </div>

                    {(customAreaMode || (area.trim() !== '' && !matchedOption)) && (
                      <input
                        id="biz-area-quick"
                        type="text"
                        maxLength={100}
                        value={area}
                        onChange={(e) => setArea(e.target.value)}
                        placeholder="Type your area / locality (e.g. Yapral, Nagole, Ameenpur)"
                        className="min-h-[44px] w-full rounded-xl border border-brand/60 bg-background px-3.5 py-2 text-sm text-foreground focus:border-brand focus:outline-none"
                      />
                    )}
                  </div>
                );
              })()}

              {!isHyderabadSelected && (
                <input
                  id="biz-area-quick"
                  type="text"
                  maxLength={100}
                  value={area}
                  onChange={(e) => setArea(e.target.value)}
                  placeholder={`Type your area / locality in ${city}`}
                  className="mt-2.5 min-h-[44px] w-full rounded-xl border border-border bg-background px-3.5 py-2 text-sm text-foreground focus:border-brand focus:outline-none"
                />
              )}

              {showLocationPicker && (
                <div className="mt-3 grid grid-cols-1 gap-2.5 border-t border-border/70 pt-3 sm:grid-cols-3">
                  <div>
                    <label htmlFor="biz-country-quick" className="block text-[11px] font-semibold text-foreground">
                      Country
                    </label>
                    <select
                      id="biz-country-quick"
                      value={country}
                      onChange={(e) => handleCountryChange(e.target.value as Exclude<LaunchCountry, 'All'>)}
                      className="mt-1 min-h-[42px] w-full rounded-lg border border-border bg-background px-2.5 py-2 text-xs text-foreground focus:border-brand focus:outline-none"
                    >
                      {(['India'] as const).map((c) => (
                        <option key={c} value={c}>
                          {c}
                        </option>
                      ))}
                    </select>
                  </div>
                  <div>
                    <label htmlFor="biz-state-quick" className="block text-[11px] font-semibold text-foreground">
                      {COUNTRY_REGION_LABEL[country]}
                    </label>
                    <select
                      id="biz-state-quick"
                      value={stateName}
                      onChange={(e) => handleStateChange(e.target.value)}
                      className="mt-1 min-h-[42px] w-full rounded-lg border border-border bg-background px-2.5 py-2 text-xs text-foreground focus:border-brand focus:outline-none"
                    >
                      {statesForCountry.map((st) => (
                        <option key={st.name} value={st.name}>
                          {st.name}
                        </option>
                      ))}
                    </select>
                  </div>
                  <div>
                    <label htmlFor="biz-city-quick" className="block text-[11px] font-semibold text-foreground">
                      City
                    </label>
                    {customCityMode ||
                    (activeStateObj && !activeStateObj.cities.includes(city) && city.trim() !== '') ? (
                      <input
                        id="biz-city-quick"
                        type="text"
                        required
                        maxLength={80}
                        value={city}
                        onChange={(e) => setCity(e.target.value)}
                        placeholder="Enter city name"
                        className="mt-1 min-h-[42px] w-full rounded-lg border border-border bg-background px-2.5 py-2 text-xs text-foreground focus:border-brand focus:outline-none"
                      />
                    ) : (
                      <select
                        id="biz-city-quick"
                        value={city}
                        onChange={(e) => handleCityChange(e.target.value)}
                        className="mt-1 min-h-[42px] w-full rounded-lg border border-border bg-background px-2.5 py-2 text-xs text-foreground focus:border-brand focus:outline-none"
                      >
                        {(activeStateObj?.cities || [city]).map((c) => (
                          <option key={c} value={c}>
                            {c}
                          </option>
                        ))}
                      </select>
                    )}
                    <button
                      type="button"
                      onClick={() => {
                        if (customCityMode) {
                          setCustomCityMode(false);
                          if (activeStateObj?.cities[0]) handleCityChange(activeStateObj.cities[0]);
                        } else {
                          setCustomCityMode(true);
                          setCity('');
                        }
                      }}
                      className="mt-1 cursor-pointer text-[10px] font-bold text-brand hover:underline"
                    >
                      {customCityMode ? 'Pick from list' : '+ Type custom city'}
                    </button>
                  </div>
                </div>
              )}
            </div>

            {/* Field 4: Category & Marketplace */}
            <div className="space-y-2.5">
              <label htmlFor="biz-cat" className="block text-xs font-bold text-foreground">
                4. What do you sell or offer? <span className="text-rose-500">*</span>
              </label>
              <div className="grid grid-cols-2 gap-2 rounded-xl bg-muted p-1">
                <button
                  type="button"
                  onClick={() => {
                    setMarketplace('food');
                    const unit = suggestStartingPriceUnitForCategory(FOOD_CATEGORIES[0], 'food');
                    setStartingPriceUnit(unit);
                    setSecondaryPriceUnit(unit);
                  }}
                  className={`min-h-[40px] cursor-pointer rounded-lg px-2 py-2 text-xs font-bold transition-colors ${
                    marketplace === 'food'
                      ? 'bg-[#ef6c22] text-white shadow-xs'
                      : 'text-muted-foreground hover:text-foreground'
                  }`}
                >
                  Food, Cakes &amp; Corporate Gifting
                </button>
                <button
                  type="button"
                  onClick={() => {
                    setMarketplace('party');
                    const unit = suggestStartingPriceUnitForCategory(PARTY_CATEGORIES[0], 'party');
                    setStartingPriceUnit(unit);
                    setSecondaryPriceUnit(unit);
                  }}
                  className={`min-h-[40px] cursor-pointer rounded-lg px-2 py-2 text-xs font-bold transition-colors ${
                    marketplace === 'party'
                      ? 'bg-[#db2fb2] text-white shadow-xs'
                      : 'text-muted-foreground hover:text-foreground'
                  }`}
                >
                  Decor, Events &amp; Party
                </button>
              </div>
              <select
                id="biz-cat"
                value={category}
                onChange={(e) => {
                  const nextCat = e.target.value;
                  setCategory(nextCat);
                  setExtraCategories((prev) => prev.filter((c) => c !== nextCat));
                  const nextUnit = suggestStartingPriceUnitForCategory(nextCat, marketplace);
                  setStartingPriceUnit(nextUnit);
                  setSecondaryPriceUnit(nextUnit);
                  const suggestedMode = suggestBuilderModeForCategory(nextCat);
                  setCustomBuilderMode(suggestedMode);
                  setCustomBuilderMinQty(getCustomBuilderModeConfig(suggestedMode).defaultMinQty);
                  if (nextCat === 'Corporate Gifting') {
                    setProducts((prev) =>
                      prev.map((item, idx) =>
                        idx === 0 && !item.name.trim()
                          ? { ...item, unitType: 'set', unitQuantity: '1', serves: '1 set' }
                          : item
                      )
                    );
                  }
                }}
                className="min-h-[44px] w-full rounded-xl border border-border bg-background px-3.5 py-2.5 text-sm text-foreground focus:border-brand focus:outline-none"
              >
                {categories.map((cat) => (
                  <option key={cat} value={cat}>
                    {cat}
                  </option>
                ))}
              </select>
            </div>

          </div>
          )}

          {/* STEP 2 OF 3: FIRST CAKE / PRODUCT (REQUIRED PHOTO & PRICE) */}
          {wizardStep === 2 && quickProduct && (
          <div className="space-y-4">
            <div className="rounded-2xl border border-brand-border/60 bg-brand-soft/20 p-4">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div>
                  <h3 className="text-sm font-extrabold text-foreground">
                    Add your 1st{' '}
                    {category === 'Corporate Gifting'
                      ? 'corporate gift product'
                      : marketplace === 'party'
                        ? 'package or service'
                        : 'cake or menu item'}{' '}
                    *
                  </h3>
                  <p className="text-xs text-muted-foreground">
                    {category === 'Corporate Gifting'
                      ? 'List custom mugs, bottles, diaries, T-shirts, 3-in-1 / 5-in-1 executive gift sets, crystal keepsakes or employee welcome kits with a real photo & price.'
                      : 'Customers love seeing a real photo and starting price before reaching out. You can add more items anytime.'}
                  </p>
                </div>
                <span className="rounded-md bg-background px-2 py-0.5 text-[11px] font-bold text-brand ring-1 ring-brand-border">
                  Photo + Price required
                </span>
              </div>

              {category === 'Corporate Gifting' && (
                <div className="mt-3 flex flex-wrap items-center gap-1.5">
                  <span className="text-[11px] font-semibold text-muted-foreground">
                    Quick templates:
                  </span>
                  {[
                    { name: 'Custom Logo Ceramic Mug (Sublimation)', unitType: 'pcs' as ProductUnitType, price: 249 },
                    { name: '3-in-1 Executive Corporate Gift Set', unitType: 'set' as ProductUnitType, price: 799 },
                    { name: 'Laser Engraved Vacuum Steel Bottle', unitType: 'pcs' as ProductUnitType, price: 499 },
                    { name: 'Engraved Office Diary & Metal Pen Set', unitType: 'set' as ProductUnitType, price: 449 },
                    { name: 'Custom Printed Corporate T-Shirt', unitType: 'pcs' as ProductUnitType, price: 399 },
                    { name: 'Employee Welcome Kit (5-in-1 Box)', unitType: 'box' as ProductUnitType, price: 1499 },
                    { name: '3D Crystal Photo Keepsake Frame', unitType: 'pcs' as ProductUnitType, price: 899 },
                  ].map((tpl) => (
                    <button
                      key={tpl.name}
                      type="button"
                      onClick={() => {
                        setStepError(null);
                        setProducts((prev) =>
                          prev.map((item, i) =>
                            i === 0
                              ? {
                                  ...item,
                                  name: tpl.name,
                                  unitType: tpl.unitType,
                                  unitQuantity: '1',
                                  serves: formatProductServesLabel('1', tpl.unitType),
                                  priceLocal: formCurrency === 'INR' ? tpl.price : item.priceLocal,
                                }
                              : item
                          )
                        );
                      }}
                      className="cursor-pointer rounded-md border border-border bg-background px-2 py-1 text-[11px] font-semibold text-foreground transition-colors hover:border-brand hover:text-brand"
                    >
                      + {tpl.name.split(' (')[0]}
                    </button>
                  ))}
                </div>
              )}

              <div className="mt-3.5 grid grid-cols-1 gap-3 sm:grid-cols-3">
                <div className="sm:col-span-2">
                  <label htmlFor="quick-prod-name" className="block text-xs font-bold text-foreground">
                    Item Name <span className="text-rose-500">*</span>
                  </label>
                  <input
                    id="quick-prod-name"
                    type="text"
                    maxLength={100}
                    value={quickProduct.name}
                    onChange={(e) => {
                      const val = e.target.value;
                      setStepError(null);
                      setProducts((prev) =>
                        prev.map((item, i) => (i === 0 ? { ...item, name: val } : item))
                      );
                    }}
                    placeholder={
                      category === 'Corporate Gifting'
                        ? 'e.g. 3-in-1 Corporate Gift Set / Custom Logo Ceramic Mug'
                        : marketplace === 'party'
                          ? 'e.g. Birthday Balloon Arch Setup'
                          : 'e.g. 1 kg Belgian Chocolate Truffle Cake'
                    }
                    className="mt-1.5 min-h-[44px] w-full rounded-xl border border-border bg-background px-3.5 py-2 text-sm text-foreground focus:border-brand focus:outline-none"
                  />
                </div>
                <div>
                  <label htmlFor="quick-prod-price" className="block text-xs font-bold text-foreground">
                    Price ({currencyMeta.symbol.trim()}) <span className="text-rose-500">*</span>
                  </label>
                  <div className="relative mt-1.5">
                    <span className="pointer-events-none absolute left-3 top-1/2 -translate-y-1/2 font-mono text-sm font-bold text-muted-foreground">
                      {currencyMeta.symbol.trim()}
                    </span>
                    <input
                      id="quick-prod-price"
                      type="number"
                      inputMode="numeric"
                      min={1}
                      step="1"
                      value={quickProduct.priceLocal || ''}
                      onChange={(e) => {
                        const val = Number(e.target.value);
                        setStepError(null);
                        setProducts((prev) =>
                          prev.map((item, i) =>
                            i === 0
                              ? { ...item, priceLocal: Number.isFinite(val) ? val : 0 }
                              : item
                          )
                        );
                      }}
                      placeholder="e.g. 1200"
                      className="min-h-[44px] w-full rounded-xl border border-border bg-background pl-8 pr-3 py-2 font-mono text-sm font-semibold tabular-nums text-foreground focus:border-brand focus:outline-none"
                    />
                  </div>
                  {formCurrency === 'INR' && (
                    <div className="mt-1.5 flex flex-wrap gap-1">
                      {[500, 800, 1200, 1500].map((preset) => (
                        <button
                          key={preset}
                          type="button"
                          onClick={() => {
                            setStepError(null);
                            setProducts((prev) =>
                              prev.map((item, i) =>
                                i === 0 ? { ...item, priceLocal: preset } : item
                              )
                            );
                          }}
                          className={`cursor-pointer rounded-md border px-2 py-0.5 font-mono text-[11px] font-bold transition-colors ${
                            quickProduct.priceLocal === preset
                              ? 'border-brand bg-brand text-brand-foreground'
                              : 'border-border bg-background text-muted-foreground hover:border-brand hover:text-foreground'
                          }`}
                        >
                          ₹{preset}
                        </button>
                      ))}
                    </div>
                  )}
                </div>
              </div>

              {/* Real Product Photo Upload with Automatic Client-Side Compression */}
              <div className="mt-3.5 rounded-xl border border-dashed border-border bg-background p-3.5">
                <div className="flex flex-wrap items-center justify-between gap-3">
                  <div className="flex items-center gap-3 min-w-0">
                    {quickProduct.image ? (
                      <img
                        src={quickProduct.image}
                        alt={quickProduct.name || 'First product photo preview'}
                        className="size-16 shrink-0 rounded-xl object-cover ring-1 ring-border"
                      />
                    ) : (
                      <span className="grid size-16 shrink-0 place-items-center rounded-xl bg-muted text-muted-foreground">
                        <ImagePlus className="size-6" aria-hidden="true" />
                      </span>
                    )}
                    <div className="min-w-0">
                      <p className="text-xs font-bold text-foreground">
                        Real Photo of This Item {!isAdminCreator && <span className="text-rose-500">*</span>}
                      </p>
                      <p className="mt-0.5 text-[11px] text-muted-foreground">
                        {uploadingProductId === quickProduct.id
                          ? 'Compressing photo for fast mobile loading…'
                          : quickProduct.image
                            ? '✓ Photo ready & auto-compressed for fast loading.'
                            : 'Take a photo or choose from your phone gallery (auto-compressed).'}
                      </p>
                    </div>
                  </div>
                  <div className="flex items-center gap-2">
                    <label className="inline-flex min-h-[44px] cursor-pointer items-center gap-1.5 rounded-xl bg-brand px-3.5 py-2 text-xs font-extrabold text-brand-foreground hover:bg-brand-hover">
                      {uploadingProductId === quickProduct.id ? (
                        <Loader2 className="size-4 animate-spin" aria-hidden="true" />
                      ) : (
                        <Upload className="size-4" aria-hidden="true" />
                      )}
                      {quickProduct.image ? 'Change Photo' : 'Upload Photo'}
                      <input
                        type="file"
                        accept="image/*"
                        onChange={(e) => void handleProductImageUpload(quickProduct.id, e)}
                        className="hidden"
                      />
                    </label>
                    {quickProduct.image && (
                      <button
                        type="button"
                        onClick={() => updateProductField(quickProduct.id, 'image', '')}
                        className="min-h-[36px] cursor-pointer rounded-lg px-2 text-xs font-semibold text-muted-foreground hover:text-rose-600"
                      >
                        Remove
                      </button>
                    )}
                  </div>
                </div>
              </div>

              {uploadError && (
                <p className="mt-2.5 rounded-lg border border-rose-500/30 bg-rose-500/10 px-3 py-2 text-xs font-medium text-rose-700 dark:text-rose-300">
                  {uploadError}
                </p>
              )}

              {marketplace === 'food' && (
                <div className="mt-3 flex flex-wrap items-center gap-2 text-[11px]">
                  <span className="font-semibold text-muted-foreground">Optional dietary tags (only if confirmed):</span>
                  {(['veg', 'non-veg'] as const).map((ft) => {
                    const active = quickProduct.foodType === ft;
                    return (
                      <button
                        key={ft}
                        type="button"
                        onClick={() =>
                          setProducts((prev) =>
                            prev.map((item, i) =>
                              i === 0 ? { ...item, foodType: active ? '' : ft } : item
                            )
                          )
                        }
                        className={`inline-flex min-h-[34px] cursor-pointer items-center gap-1 rounded-md border px-2.5 py-1 font-semibold transition-colors ${
                          active
                            ? ft === 'veg'
                              ? 'border-emerald-500 bg-emerald-500/15 text-emerald-700 dark:text-emerald-300'
                              : 'border-rose-500 bg-rose-500/15 text-rose-700 dark:text-rose-300'
                            : 'border-border bg-background text-muted-foreground hover:text-foreground'
                        }`}
                      >
                        <FoodTypeIcon foodType={ft} size="xs" />
                        {ft === 'veg' ? 'Veg' : 'Non-Veg'}
                      </button>
                    );
                  })}
                  <label className="inline-flex min-h-[34px] cursor-pointer items-center gap-1.5 rounded-md border border-border bg-background px-2.5 py-1 font-semibold text-foreground">
                    <input
                      type="checkbox"
                      checked={quickProduct.dietaryTags.includes('Eggless')}
                      onChange={(e) => {
                        const checked = e.target.checked;
                        setProducts((prev) =>
                          prev.map((item, i) =>
                            i === 0
                              ? {
                                  ...item,
                                  foodType: checked && !item.foodType ? 'veg' : item.foodType,
                                  dietaryTags: checked
                                    ? Array.from(new Set([...item.dietaryTags, 'Eggless']))
                                    : item.dietaryTags.filter((t) => t !== 'Eggless'),
                                }
                              : item
                          )
                        );
                      }}
                      className="size-3.5 accent-emerald-600"
                    />
                    Confirmed Eggless
                  </label>
                </div>
              )}
            </div>

            <p className="text-[11px] text-muted-foreground">
              Want to add more items right away? You can add up to {FREE_PLAN_MAX_PRODUCTS} free items now in Step 3 or anytime later in your Vendor Dashboard.
            </p>
          </div>
          )}

          {/* STEP 3 OF 3: REVIEW, COLLAPSED OPTIONAL DETAILS & PUBLISH */}
          {wizardStep === 3 && (
          <div className="space-y-4">
            {/* Compact Summary of Required Details */}
            <div className="rounded-xl border border-border bg-muted/25 p-3.5 text-xs">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <p className="font-extrabold text-foreground">Ready to publish</p>
                <div className="flex items-center gap-3">
                  <button
                    type="button"
                    onClick={() => setWizardStep(1)}
                    className="cursor-pointer text-[11px] font-bold text-brand hover:underline"
                  >
                    Edit Store Basics
                  </button>
                  <button
                    type="button"
                    onClick={() => setWizardStep(2)}
                    className="cursor-pointer text-[11px] font-bold text-brand hover:underline"
                  >
                    Edit First Item
                  </button>
                </div>
              </div>
              <div className="mt-2.5 flex items-center gap-3">
                {quickProduct?.image && (
                  <img
                    src={quickProduct.image}
                    alt={quickProduct.name || name}
                    className="size-12 shrink-0 rounded-lg object-cover ring-1 ring-border"
                  />
                )}
                <div className="min-w-0 flex-1 space-y-0.5">
                  <p className="truncate font-extrabold text-foreground">{name}</p>
                  <p className="truncate text-muted-foreground">
                    {category} · {area}, {city} · {livePhonePreview?.display || whatsappNumber}
                  </p>
                  {quickProduct && (
                    <p className="truncate font-semibold text-foreground">
                      1st item: {quickProduct.name} — {currencyMeta.symbol.trim()}
                      {quickProduct.priceLocal.toLocaleString('en-IN')}
                    </p>
                  )}
                </div>
              </div>
            </div>

            {/* Honest Offer Banner */}
            <div className="rounded-xl border border-emerald-500/30 bg-emerald-500/10 px-3.5 py-2.5 text-xs font-medium text-foreground">
              {APPROVED_OFFER_TEXT}
            </div>

          {/* COLLAPSIBLE OPTIONAL DETAILS ACCORDION (NEVER BLOCKS PUBLISHING) */}
          <div className="rounded-2xl border border-border bg-muted/20">
            <button
              type="button"
              onClick={() => setShowOptionalDetails((prev) => !prev)}
              className="flex min-h-[48px] w-full cursor-pointer items-center justify-between gap-2 px-4 py-3 text-left"
            >
              <div>
                <p className="text-xs font-extrabold text-foreground">
                  Optional details (delivery areas, advance notice, delivery fee, cover photo, more items)
                </p>
                <p className="text-[11px] text-muted-foreground">
                  Skip for now to publish faster — you can complete everything anytime in your dashboard.
                </p>
              </div>
              {showOptionalDetails ? (
                <ChevronUp className="size-4 shrink-0 text-muted-foreground" />
              ) : (
                <ChevronDown className="size-4 shrink-0 text-muted-foreground" />
              )}
            </button>

            {showOptionalDetails && (
              <div className="space-y-6 border-t border-border p-4 sm:p-5">
                {/* Optional: Real Business Description, Delivery Areas & Ordering Info */}
                <div className="space-y-3 rounded-xl border border-border bg-background p-3.5">
                  <div>
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <label htmlFor="biz-description" className="block text-xs font-bold text-foreground">
                        About your kitchen or service{' '}
                        <span className="font-normal text-muted-foreground">(Optional)</span>
                      </label>
                      <button
                        type="button"
                        disabled={bioAiWriting}
                        onClick={async () => {
                          if (!name.trim()) {
                            setBioAiError('Enter your business or bakery name above first.');
                            return;
                          }
                          if (!user) {
                            setBioAiError('Sign in with Google above to use Write with AI.');
                            return;
                          }
                          setBioAiError(null);
                          setBioAiWriting(true);
                          try {
                            const menuItems = products
                              .map((p) => p.name.trim())
                              .filter(Boolean)
                              .slice(0, 12);
                            const dietaryTags = Array.from(
                              new Set(products.flatMap((p) => p.dietaryTags || []))
                            ).slice(0, 8);
                            const res = await generateStoreBioWithAi({
                              vendorName: name.trim(),
                              category,
                              extraCategories,
                              area: area.trim() || undefined,
                              city: city.trim() || undefined,
                              serviceAreas: selectedDeliveryAreas,
                              menuItems,
                              dietaryTags,
                              existingNotes: description.trim() || undefined,
                            });
                            if (res.description) {
                              setDescription(res.description);
                            }
                            if (res.tagline && !tagline.trim()) {
                              setTagline(res.tagline);
                            }
                          } catch (err) {
                            setBioAiError(
                              err instanceof Error
                                ? err.message
                                : 'AI Bio Writer could not draft copy right now.'
                            );
                          } finally {
                            setBioAiWriting(false);
                          }
                        }}
                        className="inline-flex cursor-pointer items-center gap-1 rounded-lg border border-brand bg-brand/10 px-2.5 py-1 text-[11px] font-bold text-brand transition-colors hover:bg-brand hover:text-brand-foreground disabled:opacity-50"
                      >
                        {bioAiWriting ? (
                          <>
                            <Loader2 className="size-3 animate-spin" aria-hidden="true" />
                            Writing…
                          </>
                        ) : (
                          <>
                            <Sparkles className="size-3" aria-hidden="true" />
                            Write with AI
                          </>
                        )}
                      </button>
                    </div>
                    <textarea
                      id="biz-description"
                      rows={3}
                      maxLength={600}
                      value={description}
                      onChange={(e) => {
                        setDescription(e.target.value);
                        setBioAiError(null);
                      }}
                      placeholder={
                        marketplace === 'party'
                          ? 'e.g. Custom balloon decor and birthday setups across Hyderabad.'
                          : 'e.g. Freshly baked custom birthday cakes and brownies made to order — or tap Write with AI.'
                      }
                      className="mt-1.5 w-full rounded-lg border border-border bg-background px-3 py-2 text-xs text-foreground placeholder:text-muted-foreground/70 focus:border-brand focus:outline-none"
                    />
                    {bioAiError && (
                      <p className="mt-1 rounded-lg border border-rose-500/30 bg-rose-500/10 px-2.5 py-1 text-[11px] font-semibold text-rose-600 dark:text-rose-400">
                        {bioAiError}
                      </p>
                    )}
                  </div>

                  {city.trim().toLowerCase() === 'hyderabad' && (
                    <div>
                      <p className="text-xs font-bold text-foreground">
                        Delivery areas in Hyderabad{' '}
                        <span className="font-normal text-muted-foreground">(Optional)</span>
                      </p>
                      <div className="mt-1.5 flex flex-wrap gap-1.5">
                        {HYDERABAD_LOCALITIES.map((loc) => {
                          const active = selectedDeliveryAreas.includes(loc);
                          return (
                            <button
                              key={loc}
                              type="button"
                              onClick={() =>
                                setSelectedDeliveryAreas((prev) =>
                                  prev.includes(loc)
                                    ? prev.filter((item) => item !== loc)
                                    : [...prev, loc]
                                )
                              }
                              className={`cursor-pointer rounded-md border px-2 py-1 text-[11px] font-semibold transition-colors ${
                                active
                                  ? 'border-brand bg-brand text-brand-foreground'
                                  : 'border-border bg-background text-muted-foreground hover:border-brand/50 hover:text-foreground'
                              }`}
                            >
                              {loc}
                            </button>
                          );
                        })}
                      </div>
                    </div>
                  )}

                  <div className="grid grid-cols-1 gap-2.5 sm:grid-cols-3">
                    <div>
                      <label htmlFor="biz-lead-time" className="block text-[11px] font-bold text-foreground">
                        Advance Notice (hours)
                      </label>
                      <input
                        id="biz-lead-time"
                        type="number"
                        min={0}
                        max={168}
                        value={minAdvanceHoursInput}
                        onChange={(e) => setMinAdvanceHoursInput(e.target.value)}
                        placeholder="e.g. 24"
                        className="mt-1 min-h-[38px] w-full rounded-lg border border-border bg-background px-2.5 py-1.5 font-mono text-xs text-foreground focus:border-brand focus:outline-none"
                      />
                    </div>
                    <div>
                      <label htmlFor="biz-delivery-fee" className="block text-[11px] font-bold text-foreground">
                        Delivery Fee ({currencyMeta.symbol.trim()})
                      </label>
                      <input
                        id="biz-delivery-fee"
                        type="number"
                        min={0}
                        max={50000}
                        value={deliveryFeeInput}
                        onChange={(e) => setDeliveryFeeInput(e.target.value)}
                        placeholder="0 for free"
                        className="mt-1 min-h-[38px] w-full rounded-lg border border-border bg-background px-2.5 py-1.5 font-mono text-xs text-foreground focus:border-brand focus:outline-none"
                      />
                    </div>
                    <div>
                      <label htmlFor="biz-min-order" className="block text-[11px] font-bold text-foreground">
                        Minimum Order ({currencyMeta.symbol.trim()})
                      </label>
                      <input
                        id="biz-min-order"
                        type="number"
                        min={0}
                        max={500000}
                        value={minOrderInput}
                        onChange={(e) => setMinOrderInput(e.target.value)}
                        placeholder="Optional"
                        className="mt-1 min-h-[38px] w-full rounded-lg border border-border bg-background px-2.5 py-1.5 font-mono text-xs text-foreground focus:border-brand focus:outline-none"
                      />
                    </div>
                  </div>
                </div>

                {/* Optional: Separate Store Cover Photo */}
                <div className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-dashed border-border bg-background p-3">
                  <div className="flex items-center gap-3 min-w-0">
                    <img
                      src={coverDataUrl || quickProduct?.image || defaultCover}
                      alt="Store cover preview"
                      className="h-12 w-16 shrink-0 rounded-lg object-cover ring-1 ring-border"
                      width={64}
                      height={48}
                      loading="lazy"
                      decoding="async"
                    />
                    <div className="min-w-0">
                      <p className="text-xs font-bold text-foreground">
                        Store Cover Banner <span className="font-normal text-muted-foreground">(Optional — defaults to your 1st product photo)</span>
                      </p>
                    </div>
                  </div>
                  <div className="flex items-center gap-2">
                    <label className="inline-flex min-h-[40px] cursor-pointer items-center gap-1.5 rounded-lg border border-brand bg-brand-soft/50 px-3 py-2 text-xs font-bold text-brand hover:bg-brand-soft">
                      <ImagePlus className="size-3.5" aria-hidden="true" />
                      {coverDataUrl ? 'Change Banner' : 'Upload Banner'}
                      <input
                        type="file"
                        accept="image/*"
                        onChange={(e) => void handleCoverUpload(e)}
                        className="hidden"
                      />
                    </label>
                    {coverDataUrl && (
                      <button
                        type="button"
                        onClick={() => setCoverDataUrl('')}
                        className="cursor-pointer text-xs font-semibold text-muted-foreground hover:text-rose-500"
                      >
                        Reset
                      </button>
                    )}
                  </div>
                </div>

                {/* Optional 1: Plan Selection (Free vs Business Plan) */}
                <div>
            <div className="flex flex-wrap items-center justify-between gap-2">
              <label className="text-xs font-bold uppercase tracking-wide text-muted-foreground">
                1. Choose Your Listing Plan
              </label>
              <div className="flex items-center gap-1.5">
                <label htmlFor="biz-currency" className="text-xs font-semibold text-muted-foreground">
                  Currency:
                </label>
                <select
                  id="biz-currency"
                  value={formCurrency}
                  onChange={(e) => handleCurrencyChange(e.target.value as CurrencyCode)}
                  className="cursor-pointer rounded-lg border border-brand bg-background px-2.5 py-1 text-xs font-bold text-foreground focus:outline-none"
                >
                  {Object.values(CURRENCIES).map((c) => (
                    <option key={c.code} value={c.code}>
                      {c.code} ({c.symbol.trim()})
                    </option>
                  ))}
                </select>
              </div>
            </div>

            {!razorpayLive && (
              <p className="mt-2.5 rounded-xl border border-amber-500/35 bg-amber-500/10 px-3.5 py-2 text-xs font-semibold text-amber-800 dark:text-amber-300">
                Online plan payments open soon. Free plan available now.
              </p>
            )}

            <div className="mt-2.5 grid grid-cols-1 gap-3 lg:grid-cols-3">
              {SAAS_PLANS.map((p) => {
                const active = planTier === p.id;
                const isPaid = p.id !== 'free';
                const showFounding =
                  isPaid &&
                  formCurrency === 'INR' &&
                  billingCycle === 'monthly' &&
                  typeof p.foundingMonthlyInr === 'number';
                const regularPrice = formatPlanPrice(p, formCurrency, isPaid ? billingCycle : 'monthly');
                const isWaitlistCard = isPaid && !allowPaidSelection;
                const cardInner = (
                  <>
                    <div className="flex items-start justify-between gap-1">
                      <div>
                        {p.audience && (
                          <p className="text-[10px] font-bold uppercase tracking-wide text-brand">
                            {p.audience}
                          </p>
                        )}
                        <span className="text-sm font-extrabold text-foreground">{p.name}</span>
                      </div>
                      {isPaid ? (
                        <span
                          className={`inline-flex shrink-0 items-center gap-1 rounded-full px-2 py-0.5 text-[10px] font-bold ${
                            p.id === 'pro'
                              ? 'bg-emerald-600 text-white'
                              : 'bg-brand text-brand-foreground'
                          }`}
                        >
                          <Crown className="size-3" aria-hidden="true" />
                          {!razorpayLive
                            ? 'Founding · First 50'
                            : billingCycle === 'annual'
                              ? '2 Months Free'
                              : showFounding
                                ? `Founding · First ${p.foundingVendorLimit ?? 50}`
                                : '30-Day Free Trial'}
                        </span>
                      ) : (
                        <span className="shrink-0 rounded-full bg-muted px-2 py-0.5 text-[10px] font-bold text-muted-foreground">
                          ₹0 Forever
                        </span>
                      )}
                    </div>
                    <p className="mt-1.5 flex flex-wrap items-baseline gap-1.5 font-mono text-xl font-extrabold text-foreground">
                      <span>{showFounding ? `₹${p.foundingMonthlyInr}` : regularPrice}</span>
                      {showFounding && (
                        <span className="text-xs font-semibold text-muted-foreground line-through">
                          {regularPrice}
                        </span>
                      )}
                      <span className="text-xs font-normal text-muted-foreground">
                        {p.id === 'free'
                          ? ' / forever'
                          : billingCycle === 'annual' && razorpayLive
                            ? ' / year (2 mo free)'
                            : ' / month'}
                      </span>
                    </p>
                    {isPaid && (
                      <p className="mt-1 text-[11px] font-semibold text-brand">
                        {!razorpayLive
                          ? `Founding Offer ₹${p.foundingMonthlyInr ?? 199}/mo for the first ${p.foundingVendorLimit ?? 50}. Payments opening soon.`
                          : showFounding
                            ? `Founding ₹${p.foundingMonthlyInr}/mo (first ${p.foundingVendorLimit ?? 50}) · Regular ${regularPrice}/mo · 30-day free trial`
                            : 'Includes 30-day free trial · Cancel anytime'}
                      </p>
                    )}
                    <p className="mt-1 text-[11px] text-muted-foreground">
                      {p.id === 'free'
                        ? 'Free storefront + Bio-Link + WhatsApp + Free QR Poster'
                        : p.id === 'pro'
                          ? 'Everything in Business + Digital Stamp Cards & Counter QR Standee'
                          : 'Priority ranking, custom menu builder & quote/order board'}
                    </p>
                    <p className="mt-1 text-[10px] leading-snug text-muted-foreground">
                      {commissionPolicyText}
                    </p>
                    <ul className="mt-2.5 space-y-1 border-t border-border/70 pt-2 text-[11px] text-foreground/90">
                      {p.features.map((feat) => (
                        <li key={feat} className="flex items-start gap-1.5">
                          <Check className="mt-0.5 size-3 shrink-0 text-brand" aria-hidden="true" />
                          <span>{feat}</span>
                        </li>
                      ))}
                    </ul>
                    {isWaitlistCard && (
                      <a
                        href={buildFoundingWaitlistWhatsAppUrl(
                          businessPhone,
                          p.id === 'pro' ? 'pro' : 'business'
                        )}
                        target="_blank"
                        rel="noopener noreferrer"
                        className="mt-3 inline-flex w-full items-center justify-center gap-1.5 rounded-lg bg-[#25D366] px-3 py-2 text-xs font-bold text-white transition-colors hover:bg-[#1ebe5d]"
                      >
                        <MessageCircle className="size-3.5" aria-hidden="true" />
                        Join Founding {p.name} waitlist
                      </a>
                    )}
                  </>
                );
                if (isWaitlistCard) {
                  return (
                    <div
                      key={p.id}
                      className="rounded-xl border border-brand/40 bg-brand-soft/20 p-4 text-left"
                    >
                      {cardInner}
                    </div>
                  );
                }
                return (
                  <button
                    key={p.id}
                    type="button"
                    onClick={() => {
                      setPlanTier(p.id);
                      if (p.id === 'free') setCustomBuilderEnabled(false);
                    }}
                    className={`cursor-pointer rounded-xl border p-4 text-left transition-all ${
                      active
                        ? 'border-brand bg-brand-soft/60 ring-2 ring-brand/20'
                        : 'border-border bg-background hover:border-brand/50'
                    }`}
                  >
                    {cardInner}
                  </button>
                );
              })}
            </div>

            {isPaidPlan && (
              <div className="mt-3 flex flex-wrap items-center justify-between gap-2 rounded-xl border border-border bg-muted/40 px-3.5 py-2.5">
                <span className="text-xs font-bold text-foreground">Billing Cycle:</span>
                <div className="inline-flex rounded-lg border border-border bg-background p-0.5 text-xs font-bold">
                  <button
                    type="button"
                    onClick={() => setBillingCycle('monthly')}
                    className={`cursor-pointer rounded-md px-3 py-1 transition-colors ${
                      billingCycle === 'monthly'
                        ? 'bg-brand text-brand-foreground'
                        : 'text-muted-foreground hover:text-foreground'
                    }`}
                  >
                    Monthly ({formatPlanPrice(selectedPlanMeta, formCurrency, 'monthly')}/mo Auto-Pay)
                  </button>
                  <button
                    type="button"
                    onClick={() => setBillingCycle('annual')}
                    className={`cursor-pointer rounded-md px-3 py-1 transition-colors ${
                      billingCycle === 'annual'
                        ? 'bg-emerald-600 text-white'
                        : 'text-muted-foreground hover:text-foreground'
                    }`}
                  >
                    1 Year ({formatPlanPrice(selectedPlanMeta, formCurrency, 'annual')}/yr · 2 Mo Free)
                  </button>
                </div>
              </div>
            )}
          </div>

          {/* Optional Extra Categories & Headline */}
          <div className="space-y-4 border-t border-border pt-5">
            <div className="rounded-xl border border-border bg-muted/25 p-3.5">
              <div className="flex flex-wrap items-center justify-between gap-1">
                <label className="block text-xs font-semibold text-foreground">
                  Also List Under Additional Categories (Optional)
                </label>
                <span className="text-[11px] font-semibold text-brand">
                  {extraCategories.length + 1}{' '}
                  {extraCategories.length === 0 ? 'category' : 'categories'} selected
                </span>
              </div>
              <p className="mt-0.5 text-[11px] text-muted-foreground">
                Offer multiple services? Select every matching category so customers find your storefront across all of them.
              </p>
              <div className="mt-2.5 flex flex-wrap gap-1.5">
                {categories
                  .filter((cat) => cat !== category)
                  .map((cat) => {
                    const selected = extraCategories.includes(cat);
                    return (
                      <button
                        key={cat}
                        type="button"
                        onClick={() =>
                          setExtraCategories((prev) =>
                            prev.includes(cat)
                              ? prev.filter((item) => item !== cat)
                              : [...prev, cat]
                          )
                        }
                        className={`inline-flex cursor-pointer items-center gap-1 rounded-lg border px-2.5 py-1 text-[11px] font-semibold transition-colors ${
                          selected
                            ? 'border-brand bg-brand text-brand-foreground shadow-xs'
                            : 'border-border bg-background text-foreground hover:border-brand/60 hover:bg-brand-soft/40'
                        }`}
                      >
                        {selected && <Check className="size-3 shrink-0" aria-hidden="true" />}
                        {cat}
                      </button>
                    );
                  })}
              </div>
            </div>

            <div>
              <label htmlFor="biz-tagline" className="block text-xs font-semibold text-foreground">
                Short Storefront Headline &amp; Specialties (Optional)
              </label>
              <input
                id="biz-tagline"
                type="text"
                maxLength={200}
                value={tagline}
                onChange={(e) => setTagline(e.target.value)}
                placeholder="e.g. Custom eggless cakes, live counters & wedding snacks"
                className="mt-1.5 min-h-[44px] w-full rounded-lg border border-border bg-background px-3 py-2.5 text-sm text-foreground focus:border-brand focus:outline-none"
              />
            </div>

            {/* Storefront Starting Price Card Display */}
            <div className="rounded-xl border border-brand-border/70 bg-brand-soft/30 p-3.5">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div>
                  <p className="text-xs font-extrabold text-foreground">
                    Starting Price Display (Top Right of Your Storefront)
                  </p>
                  <p className="text-[11px] text-muted-foreground">
                    Optional — enter your starting price (e.g. {CURRENCIES[formCurrency].symbol.trim()}200 per plate · Veg Price), or leave blank to auto-use your lowest menu price.
                  </p>
                </div>
                <button
                  type="button"
                  onClick={() => setShowSecondaryPrice((prev) => !prev)}
                  className="cursor-pointer rounded-lg border border-border bg-background px-2.5 py-1 text-[11px] font-bold text-foreground hover:border-brand hover:text-brand"
                >
                  {showSecondaryPrice ? 'Hide 2nd Row' : '+ Add 2nd Price Row'}
                </button>
              </div>
              <div className="mt-3 grid grid-cols-1 gap-2.5 sm:grid-cols-3">
                <div>
                  <label className="block text-[11px] font-semibold text-foreground">
                    Starting Price ({CURRENCIES[formCurrency].symbol.trim()})
                  </label>
                  <input
                    type="number"
                    min={0}
                    value={startingPriceLocal}
                    onChange={(e) => setStartingPriceLocal(e.target.value)}
                    placeholder={marketplace === 'party' ? 'e.g. 15000' : 'e.g. 200'}
                    className="mt-1 w-full rounded-lg border border-border bg-background px-2.5 py-2 font-mono text-xs font-semibold text-foreground focus:border-brand focus:outline-none"
                  />
                </div>
                <div>
                  <label className="block text-[11px] font-semibold text-foreground">
                    Price Unit
                  </label>
                  <select
                    value={startingPriceUnit}
                    onChange={(e) => setStartingPriceUnit(e.target.value)}
                    className="mt-1 w-full rounded-lg border border-border bg-background px-2.5 py-2 text-xs text-foreground focus:border-brand focus:outline-none"
                  >
                    {STARTING_PRICE_UNIT_OPTIONS.map((unit) => (
                      <option key={unit} value={unit}>
                        {unit}
                      </option>
                    ))}
                  </select>
                </div>
                <div>
                  <label className="block text-[11px] font-semibold text-foreground">
                    Label (Right Side)
                  </label>
                  <input
                    type="text"
                    maxLength={40}
                    value={startingPriceLabel}
                    onChange={(e) => setStartingPriceLabel(e.target.value)}
                    placeholder={marketplace === 'party' ? 'e.g. Starting Package' : 'e.g. Veg Price'}
                    className="mt-1 w-full rounded-lg border border-border bg-background px-2.5 py-2 text-xs text-foreground focus:border-brand focus:outline-none"
                  />
                </div>
              </div>
              {showSecondaryPrice && (
                <div className="mt-2.5 grid grid-cols-1 gap-2.5 border-t border-border/60 pt-2.5 sm:grid-cols-3">
                  <div>
                    <label className="block text-[11px] font-semibold text-foreground">
                      2nd Price ({CURRENCIES[formCurrency].symbol.trim()})
                    </label>
                    <input
                      type="number"
                      min={0}
                      value={secondaryPriceLocal}
                      onChange={(e) => setSecondaryPriceLocal(e.target.value)}
                      placeholder={marketplace === 'party' ? 'e.g. 50000' : 'e.g. 350'}
                      className="mt-1 w-full rounded-lg border border-border bg-background px-2.5 py-2 font-mono text-xs font-semibold text-foreground focus:border-brand focus:outline-none"
                    />
                  </div>
                  <div>
                    <label className="block text-[11px] font-semibold text-foreground">
                      2nd Unit
                    </label>
                    <select
                      value={secondaryPriceUnit}
                      onChange={(e) => setSecondaryPriceUnit(e.target.value)}
                      className="mt-1 w-full rounded-lg border border-border bg-background px-2.5 py-2 text-xs text-foreground focus:border-brand focus:outline-none"
                    >
                      {STARTING_PRICE_UNIT_OPTIONS.map((unit) => (
                        <option key={unit} value={unit}>
                          {unit}
                        </option>
                      ))}
                    </select>
                  </div>
                  <div>
                    <label className="block text-[11px] font-semibold text-foreground">
                      2nd Label
                    </label>
                    <input
                      type="text"
                      maxLength={40}
                      value={secondaryPriceLabel}
                      onChange={(e) => setSecondaryPriceLabel(e.target.value)}
                      placeholder={marketplace === 'party' ? 'e.g. Wedding Package' : 'e.g. Non-Veg Price'}
                      className="mt-1 w-full rounded-lg border border-border bg-background px-2.5 py-2 text-xs text-foreground focus:border-brand focus:outline-none"
                    />
                  </div>
                </div>
              )}
            </div>
          </div>

          {/* 3. Location (Manual Area · GPS Optional) */}
          <div className="space-y-4 border-t border-border pt-5">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <p className="flex items-center gap-1.5 text-xs font-bold uppercase tracking-wide text-muted-foreground">
                <MapPin className="size-3.5 text-brand" aria-hidden="true" />
                3. Storefront Location (Manual Area · GPS Optional — add later)
              </p>
              <button
                type="button"
                disabled={detectingGps}
                onClick={() => void handleDetectVendorGps()}
                className="inline-flex cursor-pointer items-center gap-1.5 rounded-full border border-brand/50 bg-brand-soft/60 px-3.5 py-1.5 text-xs font-bold text-brand shadow-xs transition-colors hover:bg-brand-soft disabled:opacity-60"
              >
                {detectingGps ? (
                  <Loader2 className="size-3.5 animate-spin" aria-hidden="true" />
                ) : (
                  <LocateFixed className="size-3.5" aria-hidden="true" />
                )}
                {detectingGps ? 'Detecting GPS…' : 'Optional: Add GPS Pin'}
              </button>
            </div>

            {gpsStatus && (
              <p
                className={`rounded-lg border px-3 py-2 text-xs font-medium ${
                  gpsStatus.type === 'ok'
                    ? 'border-emerald-500/30 bg-emerald-500/10 text-emerald-700 dark:text-emerald-300'
                    : 'border-amber-500/30 bg-amber-500/10 text-amber-700 dark:text-amber-300'
                }`}
              >
                {gpsStatus.text}
              </p>
            )}

            <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-4">
              <div>
                <label htmlFor="biz-country" className="block text-xs font-semibold text-foreground">
                  Country
                </label>
                <select
                  id="biz-country"
                  value={country}
                  onChange={(e) =>
                    handleCountryChange(e.target.value as Exclude<LaunchCountry, 'All'>)
                  }
                  className="mt-1.5 w-full rounded-lg border border-border bg-background px-3 py-2.5 text-sm text-foreground focus:border-brand focus:outline-none"
                >
                  {(['India'] as const).map((c) => (
                    <option key={c} value={c}>
                      {c}
                    </option>
                  ))}
                </select>
              </div>
              <div>
                <label htmlFor="biz-state" className="block text-xs font-semibold text-foreground">
                  {COUNTRY_REGION_LABEL[country]}
                </label>
                <select
                  id="biz-state"
                  value={stateName}
                  onChange={(e) => handleStateChange(e.target.value)}
                  className="mt-1.5 w-full rounded-lg border border-border bg-background px-3 py-2.5 text-sm text-foreground focus:border-brand focus:outline-none"
                >
                  {statesForCountry.map((st) => (
                    <option key={st.name} value={st.name}>
                      {st.name}
                    </option>
                  ))}
                </select>
              </div>
              <div>
                <div className="flex items-center justify-between gap-1">
                  <label htmlFor="biz-city" className="block text-xs font-semibold text-foreground">
                    City
                  </label>
                  <button
                    type="button"
                    onClick={() => {
                      if (customCityMode) {
                        setCustomCityMode(false);
                        if (activeStateObj?.cities[0] && !activeStateObj.cities.includes(city)) {
                          handleCityChange(activeStateObj.cities[0]);
                        }
                      } else {
                        setCustomCityMode(true);
                        setCity('');
                      }
                    }}
                    className="cursor-pointer text-[11px] font-bold text-brand hover:underline"
                  >
                    {customCityMode ? 'Pick from list' : '+ Custom City'}
                  </button>
                </div>
                {customCityMode ||
                (activeStateObj && !activeStateObj.cities.includes(city) && city.trim() !== '') ? (
                  <input
                    id="biz-city"
                    type="text"
                    required
                    value={city}
                    onChange={(e) => handleCityChange(e.target.value)}
                    placeholder="Type any city name (e.g. Khammam)"
                    className="mt-1.5 w-full rounded-lg border border-brand/60 bg-background px-3 py-2.5 text-sm text-foreground focus:border-brand focus:outline-none"
                  />
                ) : (
                  <select
                    id="biz-city"
                    value={city}
                    onChange={(e) => {
                      if (e.target.value === '__custom__') {
                        setCustomCityMode(true);
                        setCity('');
                      } else {
                        handleCityChange(e.target.value);
                      }
                    }}
                    className="mt-1.5 w-full rounded-lg border border-border bg-background px-3 py-2.5 text-sm text-foreground focus:border-brand focus:outline-none"
                  >
                    {(activeStateObj?.cities || [city]).map((ct) => (
                      <option key={ct} value={ct}>
                        {ct}
                      </option>
                    ))}
                    <option value="__custom__">+ Create / Type Custom City…</option>
                  </select>
                )}
              </div>
              <div>
                <label htmlFor="biz-area" className="block text-xs font-semibold text-foreground">
                  Area / Locality
                </label>
                {isHyderabadSelected ? (
                  <>
                    <select
                      id="biz-area"
                      value={
                        customAreaMode
                          ? '__other__'
                          : HYDERABAD_AREA_DROPDOWN_OPTIONS.find(
                              (opt) => opt.toLowerCase() === area.trim().toLowerCase()
                            ) || (area.trim() ? '__other__' : '')
                      }
                      onChange={(e) => {
                        const val = e.target.value;
                        if (val === '__other__') {
                          setCustomAreaMode(true);
                        } else {
                          setCustomAreaMode(false);
                          setArea(val);
                        }
                      }}
                      className="mt-1.5 w-full rounded-lg border border-border bg-background px-3 py-2.5 text-sm text-foreground focus:border-brand focus:outline-none"
                    >
                      <option value="">Select Area…</option>
                      {HYDERABAD_AREA_DROPDOWN_OPTIONS.map((loc) => (
                        <option key={loc} value={loc}>
                          {loc}
                        </option>
                      ))}
                      <option value="__other__">Other / Type my area…</option>
                    </select>
                    {(customAreaMode ||
                      (area.trim() !== '' &&
                        !HYDERABAD_AREA_DROPDOWN_OPTIONS.some(
                          (opt) => opt.toLowerCase() === area.trim().toLowerCase()
                        ))) && (
                      <input
                        type="text"
                        value={area}
                        onChange={(e) => setArea(e.target.value)}
                        placeholder="Type your area (e.g. Kompally)"
                        className="mt-1.5 w-full rounded-lg border border-brand/60 bg-background px-3 py-2 text-sm text-foreground focus:border-brand focus:outline-none"
                      />
                    )}
                  </>
                ) : (
                  <input
                    id="biz-area"
                    type="text"
                    value={area}
                    onChange={(e) => setArea(e.target.value)}
                    placeholder="Kompally / Jubilee Hills"
                    className="mt-1.5 w-full rounded-lg border border-border bg-background px-3 py-2.5 text-sm text-foreground focus:border-brand focus:outline-none"
                  />
                )}
              </div>
            </div>

            <div>
              <label htmlFor="biz-extra-cities" className="block text-xs font-semibold text-foreground">
                Additional Delivery Cities / Towns (Optional)
              </label>
              <input
                id="biz-extra-cities"
                type="text"
                value={extraCities}
                onChange={(e) => setExtraCities(e.target.value)}
                placeholder="Add custom cities you also serve (comma separated, e.g. Secunderabad, Vijayawada, Guntur)"
                className="mt-1.5 w-full rounded-lg border border-border bg-background px-3 py-2 text-sm text-foreground focus:border-brand focus:outline-none"
              />
            </div>

            {/* Pan-India / Nationwide & Multi-State Delivery Coverage */}
            <StateCoveragePicker
              country={country}
              primaryState={stateName}
              allStatesCoverage={allStatesCoverage}
              serviceStates={serviceStates}
              onChangeAllStates={setAllStatesCoverage}
              onChangeServiceStates={setServiceStates}
            />

            <div className="space-y-3 rounded-xl border border-border bg-muted/30 p-3.5">
              <div className="grid grid-cols-1 gap-3 sm:grid-cols-3">
                <div>
                  <label htmlFor="biz-lat" className="block text-xs font-semibold text-foreground">
                    Latitude (Optional)
                  </label>
                  <input
                    id="biz-lat"
                    type="number"
                    step="any"
                    min={-90}
                    max={90}
                    value={latInput}
                    onChange={(e) => setLatInput(e.target.value)}
                    placeholder="Optional — leave blank"
                    className="mt-1 w-full rounded-lg border border-border bg-background px-3 py-2 font-mono text-xs text-foreground focus:border-brand focus:outline-none"
                  />
                </div>
                <div>
                  <label htmlFor="biz-lng" className="block text-xs font-semibold text-foreground">
                    Longitude (Optional)
                  </label>
                  <input
                    id="biz-lng"
                    type="number"
                    step="any"
                    min={-180}
                    max={180}
                    value={lngInput}
                    onChange={(e) => setLngInput(e.target.value)}
                    placeholder="Optional — leave blank"
                    className="mt-1 w-full rounded-lg border border-border bg-background px-3 py-2 font-mono text-xs text-foreground focus:border-brand focus:outline-none"
                  />
                </div>
                <div>
                  <label
                    htmlFor="biz-maps-paste"
                    className="block text-xs font-semibold text-foreground"
                  >
                    Or Paste Google Maps Link (Optional)
                  </label>
                  <input
                    id="biz-maps-paste"
                    type="text"
                    value={mapsPaste}
                    onChange={(e) => handleMapsLinkPaste(e.target.value)}
                    placeholder="Optional — add later"
                    className="mt-1 w-full rounded-lg border border-border bg-background px-3 py-2 text-xs text-foreground focus:border-brand focus:outline-none"
                  />
                </div>
              </div>

              <div className="flex flex-wrap items-center justify-between gap-2 border-t border-border/60 pt-2.5 text-[11px] text-muted-foreground">
                <span>
                  GPS is optional — no GPS needed now. You can add a GPS pin later after claiming your store.
                </span>
                <button
                  type="button"
                  disabled={detectingGps}
                  onClick={() => void handleDetectVendorGps()}
                  className="inline-flex cursor-pointer items-center gap-1.5 rounded-lg border border-brand bg-brand-soft/60 px-3 py-1.5 text-xs font-bold text-brand hover:bg-brand-soft disabled:opacity-60"
                >
                  {detectingGps ? (
                    <Loader2 className="size-3.5 animate-spin" aria-hidden="true" />
                  ) : (
                    <LocateFixed className="size-3.5" aria-hidden="true" />
                  )}
                  {detectingGps ? 'Getting Coordinates…' : 'Optional: Get Lat & Lng'}
                </button>
              </div>
            </div>
          </div>

          {/* 4. Storefront Logo & Cover Banner Upload */}
          <div className="space-y-3 border-t border-border pt-5">
            <p className="text-xs font-bold uppercase tracking-wide text-muted-foreground">
              4. Storefront Branding — Logo &amp; Cover Photo
            </p>
            {uploadError && (
              <p className="rounded-lg border border-red-500/30 bg-red-500/10 px-3 py-2 text-xs text-red-600 dark:text-red-400">
                {uploadError}
              </p>
            )}
            <div className="grid grid-cols-1 gap-4 sm:grid-cols-12">
              {/* Logo Upload */}
              <div className="rounded-xl border border-border bg-background p-3.5 sm:col-span-4">
                <p className="text-xs font-semibold text-foreground">Business Logo</p>
                <p className="text-[11px] text-muted-foreground">Square PNG / JPG</p>
                <div className="mt-2.5 flex items-center gap-3">
                  <div className="relative grid size-16 shrink-0 place-items-center overflow-hidden rounded-xl border border-dashed border-border bg-white p-1">
                    {logoDataUrl ? (
                      <img
                        src={logoDataUrl}
                        alt="Business logo preview"
                        className="h-full w-full object-contain"
                        width={64}
                        height={64}
                        loading="lazy"
                        decoding="async"
                      />
                    ) : (
                      <Upload className="size-5 text-muted-foreground" aria-hidden="true" />
                    )}
                  </div>
                  <div className="flex flex-col gap-1.5">
                    <label className="inline-flex cursor-pointer items-center gap-1.5 rounded-lg border border-border bg-card px-3 py-1.5 text-xs font-semibold text-foreground hover:border-brand hover:text-brand">
                      <ImagePlus className="size-3.5" aria-hidden="true" />
                      {logoDataUrl ? 'Change' : 'Upload Logo'}
                      <input
                        type="file"
                        accept="image/*"
                        onChange={(e) => void handleLogoUpload(e)}
                        className="hidden"
                      />
                    </label>
                    {logoDataUrl && (
                      <button
                        type="button"
                        onClick={() => setLogoDataUrl('')}
                        className="cursor-pointer text-left text-[11px] text-muted-foreground hover:text-red-500"
                      >
                        Remove logo
                      </button>
                    )}
                  </div>
                </div>
              </div>

              {/* Baker / Owner Portrait Upload */}
              <div className="rounded-xl border border-border bg-background p-3.5 sm:col-span-4">
                <p className="text-xs font-semibold text-foreground">
                  {marketplace === 'food' ? 'Baker / Owner Photo' : 'Owner Photo'}
                </p>
                <p className="text-[11px] text-muted-foreground">Portrait shown on storefront</p>
                <div className="mt-2.5 flex items-center gap-3">
                  <div className="relative grid size-16 shrink-0 place-items-center overflow-hidden rounded-full border border-dashed border-border bg-muted">
                    {ownerPhotoDataUrl ? (
                      <img
                        src={ownerPhotoDataUrl}
                        alt="Baker or owner portrait preview"
                        className="h-full w-full object-cover"
                        width={64}
                        height={64}
                        loading="lazy"
                        decoding="async"
                      />
                    ) : (
                      <Upload className="size-5 text-muted-foreground" aria-hidden="true" />
                    )}
                  </div>
                  <div className="flex flex-col gap-1.5">
                    <label className="inline-flex cursor-pointer items-center gap-1.5 rounded-lg border border-border bg-card px-3 py-1.5 text-xs font-semibold text-foreground hover:border-brand hover:text-brand">
                      <ImagePlus className="size-3.5" aria-hidden="true" />
                      {ownerPhotoDataUrl ? 'Change' : 'Upload Photo'}
                      <input
                        type="file"
                        accept="image/*"
                        onChange={(e) => void handleOwnerPhotoUpload(e)}
                        className="hidden"
                      />
                    </label>
                    {ownerPhotoDataUrl && (
                      <button
                        type="button"
                        onClick={() => setOwnerPhotoDataUrl('')}
                        className="cursor-pointer text-left text-[11px] text-muted-foreground hover:text-red-500"
                      >
                        Remove photo
                      </button>
                    )}
                  </div>
                </div>
              </div>

              {/* Cover Banner Upload */}
              <div className="rounded-xl border border-border bg-background p-3.5 sm:col-span-4">
                <div className="flex items-center justify-between gap-2">
                  <div>
                    <p className="text-xs font-semibold text-foreground">Storefront Cover Banner</p>
                    <p className="text-[11px] text-muted-foreground">
                      Shown at the top of your mini-website &amp; marketplace card
                    </p>
                  </div>
                  <div className="flex items-center gap-2">
                    <label className="inline-flex cursor-pointer items-center gap-1.5 rounded-lg border border-border bg-card px-3 py-1.5 text-xs font-semibold text-foreground hover:border-brand hover:text-brand whitespace-nowrap">
                      <ImagePlus className="size-3.5" aria-hidden="true" />
                      {coverDataUrl ? 'Change Cover' : 'Upload Cover'}
                      <input
                        type="file"
                        accept="image/*"
                        onChange={(e) => void handleCoverUpload(e)}
                        className="hidden"
                      />
                    </label>
                    {coverDataUrl && (
                      <button
                        type="button"
                        onClick={() => setCoverDataUrl('')}
                        className="cursor-pointer text-xs text-muted-foreground hover:text-red-500"
                      >
                        Reset
                      </button>
                    )}
                  </div>
                </div>
                <div className="mt-2.5 h-24 w-full overflow-hidden rounded-lg border border-border bg-muted">
                  <img
                    src={coverDataUrl || defaultCover}
                    alt="Storefront cover preview"
                    className="h-full w-full object-cover"
                    width={640}
                    height={400}
                    loading="lazy"
                    decoding="async"
                  />
                </div>
              </div>
            </div>
          </div>

          {/* 5. Products / Packages with Optional Custom Plate / Snack Box Builder */}
          <div className="space-y-3 border-t border-border pt-5">
            {marketplace === 'food' && (
              <div className="rounded-xl border border-brand-border bg-brand-soft/30 p-3.5">
                {!isPaidPlan ? (
                  <div className="flex flex-wrap items-start justify-between gap-3">
                    <div className="flex-1">
                      <div className="flex flex-wrap items-center gap-2">
                        <span className="inline-flex items-center gap-1.5 text-xs font-extrabold text-foreground">
                          <Package className="size-3.5 text-brand" aria-hidden="true" />
                          Custom Plate / Snack Box / Meal Box Menu Builder
                        </span>
                        <span className="inline-flex items-center gap-1 rounded-full bg-brand px-2 py-0.5 text-[10px] font-bold text-brand-foreground">
                          <Crown className="size-2.5" aria-hidden="true" />
                          Business Plan Only
                        </span>
                      </div>
                      <p className="mt-1 text-[11px] text-muted-foreground">
                        On the <strong>Free Plan</strong>, simply add your per-plate catering packages &amp; list what you offer below (e.g. Veg Wedding Plate · ₹450/plate). Upgrade to the <strong>Business Plan</strong> to unlock the interactive Build Your Own Plate / Box Menu Builder.
                      </p>
                    </div>
                    {allowPaidSelection ? (
                      <button
                        type="button"
                        onClick={() => {
                          setPlanTier('business');
                          setCustomBuilderEnabled(true);
                        }}
                        className="inline-flex cursor-pointer items-center gap-1 rounded-lg bg-brand px-3 py-1.5 text-xs font-bold text-brand-foreground hover:bg-brand-hover"
                      >
                        <Crown className="size-3.5" aria-hidden="true" />
                        Switch to Business
                      </button>
                    ) : (
                      <a
                        href={foundingWaitlistHref}
                        target="_blank"
                        rel="noopener noreferrer"
                        className="inline-flex items-center gap-1.5 rounded-lg bg-[#25D366] px-3 py-1.5 text-xs font-bold text-white hover:bg-[#1ebe5d]"
                      >
                        <MessageCircle className="size-3.5" aria-hidden="true" />
                        Join the Founding Vendor waitlist
                      </a>
                    )}
                  </div>
                ) : (
                  <label className="flex cursor-pointer items-start gap-2.5 text-xs">
                    <input
                      type="checkbox"
                      checked={customBuilderEnabled}
                      onChange={(e) => setCustomBuilderEnabled(e.target.checked)}
                      className="mt-0.5 size-4 accent-[#ef6c22]"
                    />
                    <div className="flex-1">
                      <div className="flex flex-wrap items-center gap-2">
                        <span className="inline-flex items-center gap-1.5 font-extrabold text-brand">
                          <Package className="size-3.5" aria-hidden="true" />
                          Enable Custom Plate / Snack Box / Meal Box Builder
                        </span>
                        {isBuilderSuggestedCategory(category) && (
                          <span className="rounded bg-brand px-1.5 py-0.5 text-[10px] font-bold text-brand-foreground">
                            Recommended for {category}
                          </span>
                        )}
                      </div>
                      <p className="mt-0.5 text-[11px] text-muted-foreground">
                        Let customers pick individual items below to assemble their own custom Snack Box, Meal Box, or Catering Plate with automatic per-box pricing &amp; WhatsApp ordering.
                      </p>
                    </div>
                  </label>
                )}

                {isPaidPlan && customBuilderEnabled && (
                  <div className="mt-3 grid grid-cols-1 gap-3 border-t border-brand-border/60 pt-3 sm:grid-cols-3">
                    <div>
                      <label className="block text-[11px] font-semibold text-foreground">
                        Builder Mode
                      </label>
                      <select
                        value={customBuilderMode}
                        onChange={(e) => {
                          const nextMode = e.target.value as CustomBuilderMode;
                          setCustomBuilderMode(nextMode);
                          setCustomBuilderMinQty(
                            getCustomBuilderModeConfig(nextMode).defaultMinQty
                          );
                        }}
                        className="mt-1 w-full rounded-lg border border-border bg-background px-2.5 py-1.5 text-xs font-semibold text-foreground"
                      >
                        {CUSTOM_BUILDER_MODES.map((m) => (
                          <option key={m.id} value={m.id}>
                            {m.label}
                          </option>
                        ))}
                      </select>
                    </div>
                    <div>
                      <label className="block text-[11px] font-semibold text-foreground">
                        Min {getCustomBuilderModeConfig(customBuilderMode).unitPlural}
                      </label>
                      <input
                        type="number"
                        min={1}
                        max={5000}
                        value={customBuilderMinQty}
                        onChange={(e) =>
                          setCustomBuilderMinQty(
                            Math.max(1, Math.min(5000, Number(e.target.value) || 1))
                          )
                        }
                        className="mt-1 w-full rounded-lg border border-border bg-background px-2.5 py-1.5 font-mono text-xs text-foreground"
                      />
                    </div>
                    <div>
                      <label className="block text-[11px] font-semibold text-foreground">
                        Box / Plate Fee ({currencyMeta.symbol.trim()}, optional)
                      </label>
                      <input
                        type="number"
                        min={0}
                        max={50000}
                        value={customBuilderPackagingLocal}
                        onChange={(e) =>
                          setCustomBuilderPackagingLocal(
                            Math.max(0, Number(e.target.value) || 0)
                          )
                        }
                        placeholder="0"
                        className="mt-1 w-full rounded-lg border border-border bg-background px-2.5 py-1.5 font-mono text-xs text-foreground"
                      />
                    </div>
                  </div>
                )}
              </div>
            )}

            <div className="flex flex-wrap items-center justify-between gap-2">
              <div>
                <p className="text-xs font-bold uppercase tracking-wide text-muted-foreground">
                  Products &amp; Packages ({currencyMeta.code} {currencyMeta.symbol.trim()}) ·{' '}
                  {products.length}/{maxDraftProducts}
                </p>
                <p className="text-[11px] text-muted-foreground">
                  {!isPaidPlan && !isAdminCreator
                    ? `Free Plan includes up to ${FREE_PLAN_MAX_PRODUCTS} products. Leave blank to add them later in your dashboard.`
                    : isPaidPlan && customBuilderEnabled
                      ? `Add individual ${getCustomBuilderModeConfig(customBuilderMode).label.toLowerCase()} items with per-item prices so customers can mix & match`
                      : 'Add your cakes, counters, snack boxes or decor packages with photos & local prices'}
                </p>
              </div>
              <button
                type="button"
                onClick={addDraftProduct}
                disabled={products.length >= maxDraftProducts}
                className="inline-flex min-h-[38px] cursor-pointer items-center gap-1 rounded-lg border border-brand bg-brand-soft/60 px-3 py-1.5 text-xs font-bold text-brand hover:bg-brand-soft disabled:opacity-50"
              >
                <Plus className="size-3.5" aria-hidden="true" />
                Add Product
              </button>
            </div>

            <div className="space-y-3">
              {products.map((prod, index) => (
                <div
                  key={prod.id}
                  className="rounded-xl border border-border bg-background p-3.5"
                >
                  <div className="flex items-start gap-3">
                    {/* Product Photo Upload */}
                    <div className="shrink-0">
                      <label className="group relative flex aspect-[4/3] w-24 cursor-pointer items-center justify-center overflow-hidden rounded-xl border border-dashed border-border bg-white dark:bg-neutral-900">
                        {prod.image ? (
                          <img
                            src={prod.image}
                            alt={prod.name || `Product ${index + 1}`}
                            className="h-full w-full object-contain object-center"
                            width={640}
                            height={400}
                            loading="lazy"
                            decoding="async"
                          />
                        ) : (
                          <div className="flex h-full w-full flex-col items-center justify-center p-1 text-center text-[10px] font-semibold text-muted-foreground group-hover:text-brand">
                            <ImagePlus className="size-4" aria-hidden="true" />
                            <span className="mt-1">Photo</span>
                          </div>
                        )}
                        <input
                          type="file"
                          accept="image/*"
                          onChange={(e) => void handleProductImageUpload(prod.id, e)}
                          className="hidden"
                        />
                      </label>
                    </div>

                    <div className="min-w-0 flex-1 space-y-2">
                      <div className="grid grid-cols-1 gap-2 sm:grid-cols-3">
                        <input
                          type="text"
                          required={index === 0}
                          value={prod.name}
                          onChange={(e) => updateProductField(prod.id, 'name', e.target.value)}
                          placeholder={
                            index === 0
                              ? 'Product Name (e.g. Hyderabadi Biryani Box)'
                              : `Product ${index + 1} Name`
                          }
                          className="rounded-lg border border-border bg-card px-3 py-2 text-xs font-medium text-foreground focus:border-brand focus:outline-none sm:col-span-2"
                        />
                        <div className="relative">
                          <span className="pointer-events-none absolute left-2.5 top-1/2 -translate-y-1/2 font-mono text-xs font-bold text-muted-foreground">
                            {currencyMeta.symbol.trim()}
                          </span>
                          <input
                            type="number"
                            min={1}
                            max={50000000}
                            required
                            value={prod.priceLocal}
                            onChange={(e) =>
                              updateProductField(
                                prod.id,
                                'priceLocal',
                                Math.max(0, Number(e.target.value) || 0)
                              )
                            }
                            aria-label={`Price in ${currencyMeta.code}`}
                            className="w-full rounded-lg border border-border bg-card py-2 pl-10 pr-2.5 font-mono text-xs font-semibold text-foreground focus:border-brand focus:outline-none"
                          />
                        </div>
                      </div>

                      <div className="grid grid-cols-1 gap-2 sm:grid-cols-12">
                        <div className="flex items-center gap-1.5 sm:col-span-5">
                          {prod.unitType === 'custom' ? (
                            <input
                              type="text"
                              value={prod.serves}
                              onChange={(e) => updateProductField(prod.id, 'serves', e.target.value)}
                              placeholder="Custom (e.g. Serves 15)"
                              className="min-w-0 flex-1 rounded-lg border border-border bg-card px-2.5 py-1.5 text-xs text-foreground focus:border-brand focus:outline-none"
                            />
                          ) : (
                            <input
                              type="number"
                              step="any"
                              min="0.1"
                              value={prod.unitQuantity}
                              onChange={(e) =>
                                updateProductField(prod.id, 'unitQuantity', e.target.value)
                              }
                              aria-label="Quantity"
                              className="w-16 rounded-lg border border-border bg-card px-2 py-1.5 font-mono text-xs tabular-nums text-foreground focus:border-brand focus:outline-none"
                            />
                          )}
                          <select
                            aria-label="Unit"
                            value={prod.unitType}
                            onChange={(e) =>
                              updateProductField(
                                prod.id,
                                'unitType',
                                e.target.value as ProductUnitType
                              )
                            }
                            className="min-w-0 flex-1 rounded-lg border border-border bg-card px-2 py-1.5 text-xs font-semibold text-foreground focus:border-brand focus:outline-none"
                          >
                            {PRODUCT_UNIT_OPTIONS.map((opt) => (
                              <option key={opt.value} value={opt.value}>
                                {opt.label}
                              </option>
                            ))}
                          </select>
                        </div>

                        <input
                          type="text"
                          value={prod.description}
                          onChange={(e) =>
                            updateProductField(prod.id, 'description', e.target.value)
                          }
                          placeholder="Short description / flavors / inclusions"
                          className="rounded-lg border border-border bg-card px-3 py-1.5 text-xs text-foreground focus:border-brand focus:outline-none sm:col-span-7"
                        />
                      </div>

                      {/* Veg / Non-Veg (Food Stores) OR Balloon Color Options (Event / Party Stores) */}
                      {marketplace === 'party' ? (
                        <div className="space-y-1.5 rounded-lg border border-brand-border/60 bg-brand-soft/15 p-2.5">
                          <div className="flex flex-wrap items-center justify-between gap-1">
                            <span className="text-[11px] font-bold text-foreground">
                              Balloon / Decor Color Options (Optional)
                            </span>
                            <div className="flex flex-wrap items-center gap-1">
                              {BALLOON_COLOR_QUICK_PACKS.map((pack) => (
                                <button
                                  key={pack.label}
                                  type="button"
                                  onClick={() => applyDraftColorPack(prod.id, pack.colors)}
                                  className="cursor-pointer rounded bg-brand/10 px-1.5 py-0.5 text-[10px] font-bold text-brand hover:bg-brand hover:text-brand-foreground"
                                >
                                  + {pack.label}
                                </button>
                              ))}
                              {prod.colorOptions.length > 0 && (
                                <button
                                  type="button"
                                  onClick={() => updateProductField(prod.id, 'colorOptions', [])}
                                  className="cursor-pointer rounded border border-border px-1.5 py-0.5 text-[10px] font-semibold text-muted-foreground hover:text-rose-600"
                                >
                                  Clear
                                </button>
                              )}
                            </div>
                          </div>
                          <div className="flex flex-wrap gap-1">
                            {BALLOON_COLOR_PRESETS.map((preset) => {
                              const selected = prod.colorOptions.some(
                                (c) => c.toLowerCase() === preset.name.toLowerCase()
                              );
                              return (
                                <button
                                  key={preset.name}
                                  type="button"
                                  onClick={() => toggleDraftColorOption(prod.id, preset.name)}
                                  className={`inline-flex cursor-pointer items-center gap-1 rounded-full border px-2 py-0.5 text-[10px] font-semibold transition-colors ${
                                    selected
                                      ? 'border-brand bg-brand text-brand-foreground'
                                      : 'border-border bg-card text-foreground hover:border-brand/60'
                                  }`}
                                >
                                  <span
                                    className="size-2.5 shrink-0 rounded-full border border-black/20"
                                    style={{ backgroundColor: getBalloonColorSwatchHex(preset.name) }}
                                    aria-hidden="true"
                                  />
                                  {preset.name}
                                </button>
                              );
                            })}
                          </div>
                        </div>
                      ) : (
                      <div className="flex flex-wrap items-center gap-1.5">
                        <button
                          type="button"
                          onClick={() =>
                            updateProductField(
                              prod.id,
                              'foodType',
                              prod.foodType === 'veg' ? '' : 'veg'
                            )
                          }
                          className={`inline-flex cursor-pointer items-center gap-1 rounded-md border px-2 py-0.5 text-[10px] font-bold transition-colors ${
                            prod.foodType === 'veg'
                              ? 'border-emerald-600 bg-emerald-600 text-white'
                              : 'border-emerald-600/35 bg-card text-emerald-700 hover:bg-emerald-50 dark:text-emerald-300 dark:hover:bg-emerald-950/40'
                          }`}
                        >
                          <FoodTypeIcon foodType="veg" size="xs" />
                          Veg
                        </button>
                        <button
                          type="button"
                          onClick={() =>
                            updateProductField(
                              prod.id,
                              'foodType',
                              prod.foodType === 'non-veg' ? '' : 'non-veg'
                            )
                          }
                          className={`inline-flex cursor-pointer items-center gap-1 rounded-md border px-2 py-0.5 text-[10px] font-bold transition-colors ${
                            prod.foodType === 'non-veg'
                              ? 'border-red-600 bg-red-600 text-white'
                              : 'border-red-600/35 bg-card text-red-700 hover:bg-red-50 dark:text-red-300 dark:hover:bg-red-950/40'
                          }`}
                        >
                          <FoodTypeIcon foodType="non-veg" size="xs" />
                          Non-Veg
                        </button>
                        <span className="mx-0.5 h-3.5 w-px bg-border" aria-hidden="true" />
                        {PRODUCT_DIETARY_OPTIONS.map((opt) => {
                          const selected = prod.dietaryTags.includes(opt);
                          return (
                            <button
                              key={opt}
                              type="button"
                              onClick={() => toggleDraftDietaryTag(prod.id, opt)}
                              className={`cursor-pointer rounded-md border px-2 py-0.5 text-[10px] font-semibold transition-colors ${
                                selected
                                  ? 'border-emerald-600 bg-emerald-600 text-white'
                                  : 'border-border bg-card text-muted-foreground hover:border-emerald-500/60 hover:text-foreground'
                              }`}
                            >
                              {selected ? `✓ ${opt}` : opt}
                            </button>
                          );
                        })}
                      </div>
                      )}

                      {marketplace === 'food' && isPaidPlan && customBuilderEnabled && (() => {
                        const modeCfg = getCustomBuilderModeConfig(customBuilderMode);
                        const sectionChoices = Array.from(
                          new Set([
                            ...modeCfg.sections,
                            ...products.map((item) => item.builderSection.trim()).filter(Boolean),
                            ...customBuilderSections,
                          ])
                        );
                        const isAddingHere = addingSectionForProdId === prod.id;
                        const commitDraftSection = () => {
                          const cleaned = newBuilderSectionInput.trim().slice(0, 60);
                          if (!cleaned) return;
                          setCustomBuilderSections((prev) =>
                            prev.includes(cleaned) ? prev : [...prev, cleaned]
                          );
                          updateProductField(prod.id, 'builderSection', cleaned);
                          setNewBuilderSectionInput('');
                          setAddingSectionForProdId(null);
                        };
                        return (
                        <div className="flex flex-wrap items-center gap-2 rounded-lg border border-brand-border/60 bg-brand-soft/20 px-2.5 py-1.5">
                          <select
                            aria-label="Builder Section"
                            value={prod.builderSection}
                            onChange={(e) => {
                              if (e.target.value === '__add_new__') {
                                setAddingSectionForProdId(prod.id);
                                return;
                              }
                              updateProductField(prod.id, 'builderSection', e.target.value);
                            }}
                            className="rounded-md border border-border bg-card px-2 py-1 text-[11px] font-semibold text-foreground"
                          >
                            <option value="">
                              {modeCfg.label} Section (Optional)
                            </option>
                            {sectionChoices.map((sec) => (
                              <option key={sec} value={sec}>
                                {sec}
                              </option>
                            ))}
                            <option value="__add_new__">+ Add New Category...</option>
                          </select>
                          <button
                            type="button"
                            onClick={() =>
                              setAddingSectionForProdId((prev) => (prev === prod.id ? null : prod.id))
                            }
                            className="inline-flex cursor-pointer items-center gap-0.5 rounded-md border border-brand-border bg-card px-2 py-1 text-[10px] font-bold text-brand hover:bg-brand hover:text-brand-foreground"
                          >
                            <Plus className="size-3" aria-hidden="true" />
                            Category
                          </button>
                          {isAddingHere && (
                            <div className="flex w-full flex-wrap items-center gap-1.5 pt-1">
                              <input
                                type="text"
                                value={newBuilderSectionInput}
                                onChange={(e) => setNewBuilderSectionInput(e.target.value)}
                                onKeyDown={(e) => {
                                  if (e.key === 'Enter') {
                                    e.preventDefault();
                                    commitDraftSection();
                                  }
                                }}
                                maxLength={60}
                                placeholder="New category (e.g. Live Counters, Chaat, Salads)"
                                className="min-w-[160px] flex-1 rounded-md border border-border bg-background px-2 py-1 text-[11px] text-foreground focus:border-brand focus:outline-none"
                              />
                              <button
                                type="button"
                                onClick={commitDraftSection}
                                disabled={!newBuilderSectionInput.trim()}
                                className="cursor-pointer rounded-md bg-brand px-2.5 py-1 text-[10px] font-bold text-brand-foreground hover:bg-brand-hover disabled:opacity-50"
                              >
                                Add
                              </button>
                              <button
                                type="button"
                                onClick={() => {
                                  setAddingSectionForProdId(null);
                                  setNewBuilderSectionInput('');
                                }}
                                className="cursor-pointer rounded-md px-2 py-1 text-[10px] font-semibold text-muted-foreground hover:text-foreground"
                              >
                                Cancel
                              </button>
                            </div>
                          )}
                          <span className="text-[10px] font-semibold text-muted-foreground">
                            Presets:
                          </span>
                          {BUILDER_PRESET_OPTIONS.map((preset) => {
                            const active = prod.builderPresets.includes(preset.id);
                            return (
                              <button
                                key={preset.id}
                                type="button"
                                onClick={() => toggleDraftBuilderPreset(prod.id, preset.id)}
                                className={`cursor-pointer rounded-md border px-2 py-0.5 text-[10px] font-bold transition-colors ${
                                  active
                                    ? 'border-brand bg-brand text-brand-foreground'
                                    : 'border-border bg-card text-muted-foreground hover:border-brand hover:text-foreground'
                                }`}
                              >
                                {active
                                  ? `✓ ${preset.modeLabels[customBuilderMode]}`
                                  : preset.modeLabels[customBuilderMode]}
                              </button>
                            );
                          })}
                        </div>
                        );
                      })()}
                    </div>

                    {products.length > 1 && (
                      <button
                        type="button"
                        onClick={() => removeDraftProduct(prod.id)}
                        aria-label="Remove product"
                        className="cursor-pointer rounded-md p-1.5 text-muted-foreground hover:bg-accent hover:text-red-500"
                      >
                        <Trash2 className="size-4" aria-hidden="true" />
                      </button>
                    )}
                  </div>
                </div>
              ))}
            </div>
          </div>

          {/* New Year Cakes Free Spotlight Opt-In */}
          <div className="rounded-xl border border-amber-500/35 bg-[#1B1410] p-4 text-white">
            <label className="flex cursor-pointer items-start gap-2.5 text-xs">
              <input
                type="checkbox"
                checked={christmasSpecial}
                onChange={(e) => setChristmasSpecial(e.target.checked)}
                className="mt-0.5 size-4 accent-amber-400"
              />
              <div className="flex-1">
                <p className="inline-flex items-center gap-1.5 font-extrabold text-amber-200">
                  <Sparkles className="size-3.5" aria-hidden="true" />
                  Feature in New Year Cakes Spotlight (Free Boost)
                </p>
                <p className="mt-0.5 text-[#D8C9BC]">
                  Selling New Year cakes, custom bakes, celebration hampers, or NYE party packages?
                  Get highlighted in our promoted homepage New Year section!
                </p>
              </div>
            </label>
            {christmasSpecial && (
              <div className="mt-3">
                <label className="block text-[11px] font-bold text-amber-200">
                  New Year Cakes &amp; Special Offer Highlight
                </label>
                <input
                  type="text"
                  maxLength={140}
                  value={christmasOffer}
                  onChange={(e) => setChristmasOffer(e.target.value)}
                  placeholder="e.g. Custom New Year Theme Cakes, Bento Boxes & Party Hampers — Pre-book now!"
                  className="mt-1 w-full rounded-lg border border-white/25 bg-black/30 px-3 py-2 text-xs text-white placeholder:text-white/50 focus:border-amber-300 focus:outline-none"
                />
                </div>
              )}
            </div>
              </div>
            )}
          </div>

          {isPaidPlan && razorpayLive && (
            <div className="rounded-xl border border-brand-border bg-brand-soft/40 p-4">
              <div className="flex items-start gap-2.5">
                <RefreshCw className="mt-0.5 size-4 shrink-0 text-brand" aria-hidden="true" />
                <div className="flex-1 text-xs">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <p className="font-bold text-foreground">
                      {billingCycle === 'annual'
                        ? `${selectedPlanMeta.name} — ${formatPlanPrice(selectedPlanMeta, formCurrency, 'annual')}/year (2 Months FREE)`
                        : formCurrency === 'INR' && selectedPlanMeta.foundingMonthlyInr
                          ? `${selectedPlanMeta.name} — ₹${selectedPlanMeta.foundingMonthlyInr}/mo Founding Offer (${selectedPlanMeta.freeTrialDays ?? 30}-Day Free Trial)`
                          : `${selectedPlanMeta.name} — ${formatPlanPrice(selectedPlanMeta, formCurrency, 'monthly')}/month via Razorpay Auto-Pay`}
                    </p>
                    <div className="inline-flex rounded-lg border border-brand-border bg-background p-0.5 text-[11px] font-bold">
                      <button
                        type="button"
                        onClick={() => setBillingCycle('monthly')}
                        className={`cursor-pointer rounded-md px-2 py-0.5 transition-colors ${
                          billingCycle === 'monthly'
                            ? 'bg-brand text-brand-foreground'
                            : 'text-muted-foreground hover:text-foreground'
                        }`}
                      >
                        {formCurrency === 'INR' && selectedPlanMeta.foundingMonthlyInr
                          ? `₹${selectedPlanMeta.foundingMonthlyInr}/mo`
                          : `${formatPlanPrice(selectedPlanMeta, formCurrency, 'monthly')}/mo`}
                      </button>
                      <button
                        type="button"
                        onClick={() => setBillingCycle('annual')}
                        className={`cursor-pointer rounded-md px-2 py-0.5 transition-colors ${
                          billingCycle === 'annual'
                            ? 'bg-brand text-brand-foreground'
                            : 'text-muted-foreground hover:text-foreground'
                        }`}
                      >
                        {`${formatPlanPrice(selectedPlanMeta, formCurrency, 'annual')}/yr`}
                      </button>
                    </div>
                  </div>
                  <p className="mt-1 text-muted-foreground">
                    {billingCycle === 'annual'
                      ? `Save 2 months free on annual billing (${formatPlanPrice(selectedPlanMeta, formCurrency, 'annual')}/year). ${
                          selectedPlanMeta.id === 'pro'
                            ? `Unlocks Digital Stamp Cards & Counter QR Standee plus Online Ordering, Live Order Board & priority ranking in ${city}.`
                            : `Unlocks Online Ordering, UPI checkout, Live Order Board & priority ranking in ${city}.`
                        } ${commissionPolicyText}`
                      : `First ${selectedPlanMeta.freeTrialDays ?? 30} days free${
                          formCurrency === 'INR' && selectedPlanMeta.foundingMonthlyInr
                            ? ` (Founding ₹${selectedPlanMeta.foundingMonthlyInr}/mo for the first ${selectedPlanMeta.foundingVendorLimit ?? 50} stores shared across Business & Cafe plans, ${formatPlanPrice(selectedPlanMeta, formCurrency, 'monthly')}/mo standard)`
                            : ` (${formatPlanPrice(selectedPlanMeta, formCurrency, 'monthly')}/mo)`
                        }. Secured by Razorpay Auto-Pay — cancel anytime. ${commissionPolicyText}`}
                  </p>
                  {billingCycle === 'monthly' && (
                    <label className="mt-2.5 inline-flex cursor-pointer items-center gap-2 font-semibold text-foreground">
                      <input
                        type="checkbox"
                        checked={autoPayAccepted}
                        onChange={(e) => setAutoPayAccepted(e.target.checked)}
                        className="size-4 accent-[#ef6c22]"
                      />
                      <span>
                        Continue to Razorpay{' '}
                        {formCurrency === 'INR' && selectedPlanMeta.foundingMonthlyInr
                          ? `₹${selectedPlanMeta.foundingMonthlyInr}/mo Founding ${selectedPlanMeta.name}`
                          : `${formatPlanPrice(selectedPlanMeta, formCurrency, 'monthly')}/mo ${selectedPlanMeta.name}`}{' '}
                        subscription checkout next
                      </span>
                    </label>
                  )}
                </div>
              </div>
            </div>
          )}

          {!razorpayLive && !showOptionalDetails && (() => {
            const bizMeta = SAAS_PLANS.find((p) => p.id === 'business');
            const cafeMeta = SAAS_PLANS.find((p) => p.id === 'pro');
            return (
            <div className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-brand-border/50 bg-brand-soft/25 px-3.5 py-2.5 text-xs">
              <span className="text-foreground">
                <strong>Free Plan</strong> includes up to {FREE_PLAN_MAX_PRODUCTS} products &amp; quote inbox. Business Founding ₹{bizMeta?.foundingMonthlyInr ?? 199}/mo &amp; Cafe &amp; Shop Founding ₹{cafeMeta?.foundingMonthlyInr ?? 249}/mo opening soon.
              </span>
              <a
                href={foundingWaitlistHref}
                target="_blank"
                rel="noopener noreferrer"
                className="inline-flex shrink-0 items-center gap-1 font-bold text-emerald-700 hover:underline dark:text-emerald-400"
              >
                <MessageCircle className="size-3.5" aria-hidden="true" />
                Join the Founding waitlist
              </a>
            </div>
            );
          })()}

          {/* Required Legal Consent Checkboxes */}
          {!isAdminCreator && (
            <div className="space-y-2.5 rounded-xl border border-border bg-muted/30 p-3.5">
              <label className="flex cursor-pointer items-start gap-2.5 text-xs text-foreground">
                <input
                  type="checkbox"
                  checked={legalConsentAccepted}
                  onChange={(e) => setLegalConsentAccepted(e.target.checked)}
                  className="mt-0.5 size-4 shrink-0 accent-[#ef6c22]"
                />
                <span className="leading-relaxed">
                  I confirm I own or represent this business and agree to the FindMyBites{' '}
                  <button
                    type="button"
                    onClick={() => onOpenLegalPolicy?.('terms')}
                    className="cursor-pointer font-bold text-brand underline"
                  >
                    Terms of Service
                  </button>
                  ,{' '}
                  <button
                    type="button"
                    onClick={() => onOpenLegalPolicy?.('privacy')}
                    className="cursor-pointer font-bold text-brand underline"
                  >
                    Privacy Policy
                  </button>{' '}
                  &amp;{' '}
                  <button
                    type="button"
                    onClick={() => onOpenLegalPolicy?.('refunds')}
                    className="cursor-pointer font-bold text-brand underline"
                  >
                    Refund Policy
                  </button>
                  .
                </span>
              </label>

              <label className="flex cursor-pointer items-start gap-2.5 border-t border-border/60 pt-2.5 text-xs text-foreground">
                <input
                  type="checkbox"
                  checked={leadTermsAccepted}
                  onChange={(e) => setLeadTermsAccepted(e.target.checked)}
                  className="mt-0.5 size-4 shrink-0 accent-[#ef6c22]"
                />
                <span className="leading-relaxed">
                  I also agree to the{' '}
                  <button
                    type="button"
                    onClick={() => onOpenLegalPolicy?.('terms', 'terms-vendor-leads')}
                    className="cursor-pointer font-bold text-brand underline"
                  >
                    Vendor responsibilities for leads
                  </button>{' '}
                  in the Terms.
                </span>
              </label>

              <label className="flex cursor-pointer items-start gap-2.5 border-t border-border/60 pt-2.5 text-xs text-foreground">
                <input
                  type="checkbox"
                  checked={whatsappNotificationsOptIn}
                  onChange={(e) => setWhatsappNotificationsOptIn(e.target.checked)}
                  className="mt-0.5 size-4 shrink-0 accent-[#16a34a]"
                />
                <span className="leading-relaxed text-muted-foreground">
                  <strong className="text-foreground">Optional:</strong> Send me WhatsApp alerts
                  when my store is published and when new orders or leads arrive (reply{' '}
                  <strong>STOP</strong> anytime to opt out).
                </span>
              </label>
            </div>
          )}

          {!user ? (
            <div className="space-y-2.5 rounded-2xl border border-brand-border bg-brand-soft/35 p-4">
              <div className="flex items-start gap-2.5 text-xs">
                <Cloud className="mt-0.5 size-4 shrink-0 text-brand" aria-hidden="true" />
                <div>
                  <p className="font-extrabold text-foreground">
                    Submit FREE right now &amp; claim later — or sign in now
                  </p>
                  <p className="mt-0.5 text-muted-foreground">
                    No login or GPS needed to list your bakery today. Tap <strong>Submit Free Listing (Claim Later)</strong> below and we&apos;ll send your WhatsApp claim passcode, or sign in now to manage your store immediately.
                  </p>
                </div>
              </div>
              {inlineAuthError && (
                <p className="rounded-lg border border-rose-500/30 bg-rose-500/10 px-3 py-2 text-[11px] font-semibold text-rose-700 dark:text-rose-300">
                  {inlineAuthError}
                </p>
              )}
              <div className="grid grid-cols-1 gap-2 sm:grid-cols-2">
                <button
                  type="button"
                  disabled={inlineGoogleLoading}
                  onClick={async () => {
                    setInlineAuthError(null);
                    setInlineGoogleLoading(true);
                    try {
                      const signedIn = await signInWithGoogle();
                      void ensureUserProfile(signedIn, []).catch(() => {});
                    } catch (err) {
                      setInlineAuthError(mapAuthErrorMessage(err));
                    } finally {
                      setInlineGoogleLoading(false);
                    }
                  }}
                  className="inline-flex min-h-[44px] cursor-pointer items-center justify-center gap-2 rounded-xl border border-border bg-background px-4 py-2 text-xs font-extrabold text-foreground shadow-2xs transition-colors hover:border-brand hover:bg-accent disabled:opacity-60 whitespace-nowrap"
                >
                  {inlineGoogleLoading ? (
                    <Loader2 className="size-4 animate-spin" aria-hidden="true" />
                  ) : (
                    <svg className="size-4 shrink-0" viewBox="0 0 24 24" aria-hidden="true">
                      <path fill="#4285F4" d="M23.49 12.27c0-.79-.07-1.54-.2-2.27H12v4.51h6.47c-.29 1.48-1.14 2.73-2.4 3.58v3h3.86c2.26-2.09 3.56-5.17 3.56-8.82z" />
                      <path fill="#34A853" d="M12 24c3.24 0 5.95-1.08 7.93-2.91l-3.86-3c-1.08.72-2.45 1.16-4.07 1.16-3.13 0-5.78-2.11-6.73-4.96H1.29v3.09C3.26 21.3 7.31 24 12 24z" />
                      <path fill="#FBBC05" d="M5.27 14.29c-.25-.72-.38-1.49-.38-2.29s.14-1.57.38-2.29V6.62H1.29C.47 8.24 0 10.06 0 12s.47 3.76 1.29 5.38l3.98-3.09z" />
                      <path fill="#EA4335" d="M12 4.75c1.77 0 3.35.61 4.6 1.8l3.42-3.42C17.95 1.19 15.24 0 12 0 7.31 0 3.26 2.7 1.29 6.62l3.98 3.09c.95-2.85 3.6-4.96 6.73-4.96z" />
                    </svg>
                  )}
                  Sign in with Google
                </button>
                <button
                  type="button"
                  onClick={() => void onSignIn()}
                  className="inline-flex min-h-[44px] cursor-pointer items-center justify-center gap-1.5 rounded-xl border border-border bg-background px-4 py-2 text-xs font-extrabold text-foreground hover:border-brand hover:bg-accent whitespace-nowrap"
                >
                  <LogIn className="size-3.5" aria-hidden="true" />
                  Use Mobile Number / Email
                </button>
              </div>
            </div>
          ) : (
            <p className="inline-flex items-center gap-1.5 text-xs text-emerald-600 dark:text-emerald-400">
              <Cloud className="size-3.5" aria-hidden="true" />
              Signed in as <strong>{formatUserDisplayLabel(user)}</strong> — ready to publish!
            </p>
          )}

          {duplicatePhoneWarning && (
            <div className="rounded-xl border border-amber-500/45 bg-amber-500/10 p-3.5 text-xs">
              <div className="flex items-start gap-2">
                <AlertTriangle className="mt-0.5 size-4 shrink-0 text-amber-600 dark:text-amber-400" />
                <div className="min-w-0 flex-1 space-y-2">
                  <p className="font-extrabold text-amber-900 dark:text-amber-200">
                    A store already uses this WhatsApp number
                  </p>
                  <p className="text-amber-800/90 dark:text-amber-300/90">
                    <strong>{duplicatePhoneWarning.existingVendorName}</strong>
                    {duplicatePhoneWarning.existingVendorSlug
                      ? ` (findmybites.com/v/${duplicatePhoneWarning.existingVendorSlug})`
                      : ''}{' '}
                    is already listed with this number. If you already own that store, edit it from your Vendor Dashboard instead of creating a duplicate.
                  </p>
                  <div className="flex flex-wrap gap-2 pt-1">
                    <button
                      type="button"
                      disabled={submitting}
                      onClick={() =>
                        void submitStorefront(true, !user && !(isPaidPlan && razorpayLive))
                      }
                      className="min-h-[38px] cursor-pointer rounded-lg bg-amber-600 px-3 py-1.5 text-xs font-extrabold text-white hover:bg-amber-700 disabled:opacity-50"
                    >
                      Yes, create a 2nd store with this number
                    </button>
                    <button
                      type="button"
                      onClick={() => setDuplicatePhoneWarning(null)}
                      className="min-h-[38px] cursor-pointer rounded-lg border border-border bg-background px-3 py-1.5 text-xs font-bold text-foreground"
                    >
                      Change WhatsApp Number
                    </button>
                  </div>
                </div>
              </div>
            </div>
          )}

          </div>
          )}

          {(stepError || submitError) && (
            <div className="rounded-xl border border-rose-500/35 bg-rose-500/10 px-3.5 py-2.5 text-xs font-semibold text-rose-700 dark:text-rose-300">
              {stepError || submitError}
            </div>
          )}

          <div className="sticky bottom-0 z-10 -mx-4 -mb-4 flex flex-col-reverse gap-2.5 border-t border-border bg-card/95 px-4 pt-3.5 pb-[max(0.875rem,env(safe-area-inset-bottom))] backdrop-blur sm:-mx-6 sm:-mb-6 sm:flex-row sm:items-center sm:justify-between sm:px-6 sm:pb-3.5">
            <p className="inline-flex items-center gap-1.5 text-xs text-muted-foreground">
              <Check className="size-3.5 shrink-0 text-emerald-500" aria-hidden="true" />
              Free storefront · No monthly fee · Instant share link &amp; QR poster
            </p>
            <div className="flex items-center gap-2">
              {wizardStep > 1 ? (
                <button
                  type="button"
                  onClick={() => {
                    setStepError(null);
                    setWizardStep((prev) => (prev === 3 ? 2 : 1));
                  }}
                  className="inline-flex min-h-[44px] flex-1 cursor-pointer items-center justify-center gap-1.5 rounded-xl border border-border px-4 py-2 text-sm font-bold text-foreground hover:bg-accent sm:flex-none whitespace-nowrap"
                >
                  <ArrowLeft className="size-4" aria-hidden="true" />
                  Back
                </button>
              ) : (
                <button
                  type="button"
                  onClick={onClose}
                  className="min-h-[44px] flex-1 cursor-pointer rounded-xl border border-border px-4 py-2 text-sm font-medium text-muted-foreground hover:bg-accent hover:text-foreground sm:flex-none whitespace-nowrap"
                >
                  Cancel
                </button>
              )}

              {wizardStep < 3 ? (
                <button
                  type="button"
                  onClick={handleNextStep}
                  className="inline-flex min-h-[44px] flex-1 cursor-pointer items-center justify-center gap-1.5 rounded-xl bg-brand px-5 py-2 text-sm font-extrabold text-brand-foreground hover:bg-brand-hover sm:flex-none whitespace-nowrap"
                >
                  {wizardStep === 1 ? 'Next: Add 1st Item' : 'Next: Review & Publish'}
                  <ArrowRight className="size-4" aria-hidden="true" />
                </button>
              ) : (
                <button
                  type="submit"
                  disabled={submitting || (isPaidPlan && billingCycle === 'monthly' && !autoPayAccepted)}
                  className="min-h-[44px] flex-1 cursor-pointer rounded-xl bg-brand px-5 py-2 text-sm font-extrabold text-brand-foreground hover:bg-brand-hover disabled:opacity-50 sm:flex-none whitespace-nowrap"
                >
                  {submitting
                    ? isPaidPlan && razorpayLive
                      ? 'Opening Checkout…'
                      : 'Publishing Storefront…'
                    : !user
                      ? isPaidPlan && razorpayLive
                        ? 'Sign In & Continue to Razorpay'
                        : 'Submit Free Listing (Claim Later)'
                      : isPaidPlan && razorpayLive
                        ? 'Continue to Razorpay Checkout'
                        : 'Publish Free Storefront'}
                </button>
              )}
            </div>
          </div>
        </form>
      </div>
    </div>
  );
}
