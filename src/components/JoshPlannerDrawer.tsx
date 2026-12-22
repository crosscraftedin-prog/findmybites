import { FormEvent, useEffect, useMemo, useRef, useState } from 'react';
import type { User } from 'firebase/auth';
import {
  Briefcase,
  Calendar,
  Check,
  CheckCircle2,
  ClipboardCopy,
  Clock,
  Crown,
  ExternalLink,
  Loader2,
  MapPin,
  Megaphone,
  MessageCircle,
  MessageSquare,
  RotateCcw,
  Send,
  SlidersHorizontal,
  Snowflake,
  Sparkles,
  Store,
  Users,
  UtensilsCrossed,
  X,
} from 'lucide-react';
import type { CorporateBoxProduct } from '../data/boxAndBiteCatalog';
import type { CustomMenuDish } from '../data/christmasMenu';
import { normalizeIndianMobile } from '../data/leads';
import {
  CurrencyCode,
  LaunchCountry,
  SiteSettings,
  Vendor,
  buildWhatsAppUrl,
  formatMoney,
  getVendorBioHandle,
  hasActiveBusinessPlan,
  isVendorLeadModeActive,
} from '../data/vendors';
import { submitPlannerLead } from '../services/leadsService';
import { trackEvent } from '../utils/analytics';
import {
  computeVendorStartingPriceUsd,
  filterPublicVendorProducts,
} from '../utils/vendorCatalogRules';

interface EventBudgetAllocationItem {
  service: string;
  estimatedInr: number;
  sharePercent: number;
  recommendation: string;
  matchedVendorIds: string[];
}

interface EventTimelineStep {
  timing: string;
  title: string;
  detail: string;
}

interface WholeEventBlueprint {
  headline: string;
  styleDirection: string;
  foodAndCakeGuide: string;
  totalEstimatedInr: number;
  budgetBreakdown: EventBudgetAllocationItem[];
  timeline: EventTimelineStep[];
  moneySavingTips: string[];
}

interface WholeEventBrief {
  occasion: string;
  eventDate: string;
  timeSlot: string;
  locality: string;
  guestCount: number;
  budgetInr: number;
  dietary: string;
  venueType: string;
  services: string[];
  themeNotes: string;
}

interface GeneratedBlueprintState {
  brief: WholeEventBrief;
  blueprint: WholeEventBlueprint;
  checklist: string[];
  summaryReply: string;
  recommendedVendorIds: string[];
  suggestedAction?: 'none' | 'box_and_bite' | 'list_business' | 'christmas_menu';
}

interface ChatMessage {
  id: string;
  role: 'user' | 'assistant';
  text: string;
  recommendedVendorIds?: string[];
  estimatedBudget?: string;
  checklist?: string[];
  suggestedAction?: 'none' | 'box_and_bite' | 'list_business' | 'christmas_menu';
  isError?: boolean;
}

interface JoshPlannerDrawerProps {
  isOpen: boolean;
  onOpenChange: (open: boolean) => void;
  vendors: Vendor[];
  currency: CurrencyCode;
  selectedCountry?: LaunchCountry;
  selectedState?: string;
  userLocationLabel?: string;
  christmasDishes?: CustomMenuDish[];
  boxBiteProducts?: CorporateBoxProduct[];
  siteSettings?: SiteSettings;
  onSelectVendor: (vendor: Vendor) => void;
  onOpenBoxAndBite?: () => void;
  onOpenListBusiness?: () => void;
  onJumpToChristmas?: () => void;
  onTrackWhatsAppClick?: (vendorId: string) => void;
  onGetQuote?: (vendor: Vendor, prefillItem?: string) => void;
  onOpenPrivacyPolicy?: () => void;
  commissionPolicyText?: string;
  footerVisible?: boolean;
  user?: User | null;
}

const OCCASION_PRESETS: Array<{ label: string; defaultServices: string[]; defaultBudget: number }> = [
  {
    label: 'Birthday Party',
    defaultServices: ['Custom Cake & Desserts', 'Food & Catering', 'Balloon & Theme Decor'],
    defaultBudget: 25000,
  },
  {
    label: 'Kids Birthday',
    defaultServices: [
      'Custom Cake & Desserts',
      'Balloon & Theme Decor',
      'Kids Entertainment',
      'Return Gifts & Boxes',
    ],
    defaultBudget: 35000,
  },
  {
    label: 'Anniversary',
    defaultServices: ['Custom Cake & Desserts', 'Food & Catering', 'Balloon & Theme Decor', 'Photography & Reels'],
    defaultBudget: 30000,
  },
  {
    label: 'Baby Shower',
    defaultServices: ['Custom Cake & Desserts', 'Food & Catering', 'Balloon & Theme Decor', 'Photography & Reels'],
    defaultBudget: 40000,
  },
  {
    label: 'Housewarming',
    defaultServices: ['Food & Catering', 'Balloon & Theme Decor', 'Return Gifts & Boxes'],
    defaultBudget: 50000,
  },
  {
    label: 'Wedding / Sangeet',
    defaultServices: [
      'Custom Cake & Desserts',
      'Food & Catering',
      'Balloon & Theme Decor',
      'Photography & Reels',
      'DJ, Sound & Anchor',
    ],
    defaultBudget: 150000,
  },
  {
    label: 'Corporate Event',
    defaultServices: ['Food & Catering', 'Return Gifts & Boxes', 'Photography & Reels'],
    defaultBudget: 50000,
  },
  {
    label: 'Festive / Christmas',
    defaultServices: ['Custom Cake & Desserts', 'Food & Catering', 'Return Gifts & Boxes'],
    defaultBudget: 20000,
  },
];

const EVENT_SERVICES: Array<{ id: string; label: string; hint: string }> = [
  { id: 'Custom Cake & Desserts', label: 'Custom Cake & Desserts', hint: 'Cakes, brownies, cupcakes' },
  { id: 'Food & Catering', label: 'Food & Catering', hint: 'Buffet, live counters, snacks' },
  { id: 'Balloon & Theme Decor', label: 'Balloon & Theme Decor', hint: 'Backdrop, florals, lighting' },
  { id: 'Photography & Reels', label: 'Photography & Reels', hint: 'Candid photos, video, 360' },
  { id: 'DJ, Sound & Anchor', label: 'DJ, Sound & Anchor', hint: 'Music, emcee, party games' },
  { id: 'Kids Entertainment', label: 'Kids Entertainment', hint: 'Magician, tattoo, mascot' },
  { id: 'Return Gifts & Boxes', label: 'Return Gifts & Boxes', hint: 'Custom favors & BOX & BITE' },
  { id: 'Mocktail Bar & Drinks', label: 'Mocktail Bar & Drinks', hint: 'Live mocktail bartenders' },
];

const HYDERABAD_AREAS = [
  'Kukatpally',
  'KPHB',
  'Madhapur',
  'Gachibowli',
  'Kondapur',
  'Jubilee Hills',
  'Banjara Hills',
  'Secunderabad',
  'Miyapur',
];

const GUEST_PRESETS = [20, 40, 75, 120, 200];
const BUDGET_PRESETS = [10000, 25000, 50000, 100000, 250000];
const DIETARY_OPTIONS = ['100% Eggless', 'Pure Veg', 'Veg + Non-Veg', 'Sugar-Free / Healthy'];
const VENUE_OPTIONS = ['At Home / Apartment', 'Banquet / Clubhouse', 'Farmhouse / Lawn', 'Office / Studio'];
const TIME_SLOT_OPTIONS = ['Morning / Brunch', 'Afternoon', 'Evening Party', 'Full Day'];

function getDefaultEventDateIso(daysAhead = 14): string {
  const d = new Date(Date.now() + daysAhead * 24 * 60 * 60 * 1000);
  return d.toISOString().slice(0, 10);
}

async function parseJsonSafe(res: Response): Promise<Record<string, unknown>> {
  const raw = await res.text();
  if (!raw.trim()) return {};
  try {
    const parsed = JSON.parse(raw);
    return parsed && typeof parsed === 'object' ? (parsed as Record<string, unknown>) : {};
  } catch {
    return {};
  }
}

function formatInrAmount(amount: number): string {
  return `₹${Math.round(amount).toLocaleString('en-IN')}`;
}

function formatBudgetShort(amount: number): string {
  if (amount >= 100000) {
    const lakhs = amount / 100000;
    return `₹${Number.isInteger(lakhs) ? lakhs : lakhs.toFixed(1)}L`;
  }
  return `₹${Math.round(amount / 1000)}k`;
}

function buildQuickPrompts(country?: LaunchCountry, locationLabel?: string): string[] {
  const cityHint = locationLabel?.split(',')[0]?.trim();
  if (country === 'Pakistan') {
    const place = cityHint || 'Lahore';
    return [
      `Eggless birthday cake & fudgy brownies in ${place} for 20 guests`,
      `Home bakers & custom cupcakes in ${place}`,
      `Birthday decor + catering plan in ${place}`,
      'How do I list my home bakery on FindMyBites?',
    ];
  }
  if (country === 'Nepal') {
    const place = cityHint || 'Kathmandu';
    return [
      `Custom birthday cake & brownies in ${place}`,
      `Eggless cake & dessert box near ${place}`,
      `Party decor + catering for 40 guests in ${place}`,
      'How do I list my bakery on FindMyBites?',
    ];
  }
  if (country === 'Dubai / UAE') {
    const place = cityHint || 'Dubai';
    return [
      `Custom birthday cake & cupcakes in ${place}`,
      `Luxury party decor + mocktail bar in ${place} for 50 guests`,
      `Eggless & sugar-free cake bakers in ${place}`,
      'How do I list my food or event business?',
    ];
  }
  if (country === 'Sri Lanka') {
    const place = cityHint || 'Colombo';
    return [
      `Birthday cakes & brownies in ${place}`,
      `Wedding & party catering in ${place}`,
      `Eggless dessert boxes in ${place}`,
      'How do I list my bakery on FindMyBites?',
    ];
  }
  if (country === 'Bangladesh') {
    const place = cityHint || 'Dhaka';
    return [
      `Custom birthday cake & brownies in ${place}`,
      `Home bakers & cupcakes in ${place}`,
      `Event catering & decor in ${place}`,
      'How do I list my business on FindMyBites?',
    ];
  }
  const place = cityHint || 'Hyderabad';
  return [
    `Eggless birthday cake & brownies in ${place} for 25 guests`,
    `Birthday party plan in ${place}: cake + decor + catering`,
    'BOX & BITE corporate gifting boxes for 50 employees',
    'Christmas plum cakes & custom festive dinner menu',
  ];
}

function createInitialMessages(country?: LaunchCountry, locationLabel?: string): ChatMessage[] {
  const locText =
    locationLabel || (country && country !== 'All' ? country : 'Hyderabad');
  return [
    {
      id: 'welcome-planner',
      role: 'assistant',
      text: `Hi! Tell me what you're celebrating in **${locText}** (occasion, area, guests & budget), or switch to **Plan Whole Event** above to build a full budget split, timeline & vendor plan in one go.`,
    },
  ];
}

function renderFormattedReply(text: string) {
  const parts = text.split(/(\*\*[^*]+\*\*)/g);
  return parts.map((part, idx) => {
    if (part.startsWith('**') && part.endsWith('**') && part.length > 4) {
      return (
        <strong key={idx} className="font-bold text-foreground">
          {part.slice(2, -2)}
        </strong>
      );
    }
    return <span key={idx}>{part}</span>;
  });
}

function buildCopyableBlueprintText(state: GeneratedBlueprintState, vendors: Vendor[]): string {
  const { brief, blueprint, checklist } = state;
  const lines: string[] = [
    `${blueprint.headline}`,
    `${brief.occasion} · ${brief.eventDate} (${brief.timeSlot}) · ${brief.guestCount} guests · ${brief.locality} · ${brief.dietary}`,
    `Total Estimated Budget: ${formatInrAmount(blueprint.totalEstimatedInr)}`,
    '',
    `Style & Setup: ${blueprint.styleDirection}`,
    `Food & Cake Portions: ${blueprint.foodAndCakeGuide}`,
    '',
    'Budget Breakdown:',
    ...blueprint.budgetBreakdown.map((item) => {
      const matched = item.matchedVendorIds
        .map((id) => vendors.find((v) => v.id === id)?.name)
        .filter(Boolean)
        .join(', ');
      return `- ${item.service}: ${formatInrAmount(item.estimatedInr)} (${item.sharePercent}%) — ${item.recommendation}${matched ? ` [Matched: ${matched}]` : ''}`;
    }),
  ];
  if (blueprint.timeline.length > 0) {
    lines.push('', 'Timeline:');
    for (const step of blueprint.timeline) {
      lines.push(`- ${step.timing} · ${step.title}: ${step.detail}`);
    }
  }
  if (checklist.length > 0) {
    lines.push('', 'Checklist:');
    for (const task of checklist) {
      lines.push(`[ ] ${task}`);
    }
  }
  lines.push('', 'Planned on FindMyBites × PimpMyParty (www.findmybites.com)');
  return lines.join('\n');
}

export function JoshPlannerDrawer({
  isOpen,
  onOpenChange,
  vendors,
  currency,
  selectedCountry,
  selectedState,
  userLocationLabel,
  christmasDishes = [],
  boxBiteProducts = [],
  siteSettings,
  onSelectVendor,
  onOpenBoxAndBite,
  onOpenListBusiness,
  onJumpToChristmas,
  onTrackWhatsAppClick,
  onGetQuote,
  onOpenPrivacyPolicy,
  commissionPolicyText,
  footerVisible = false,
  user = null,
}: JoshPlannerDrawerProps) {
  const [activeTab, setActiveTab] = useState<'whole_event' | 'chat'>('whole_event');

  // Whole-Event Builder State
  const [occasion, setOccasion] = useState(OCCASION_PRESETS[0].label);
  const [eventDate, setEventDate] = useState(() => getDefaultEventDateIso(14));
  const [timeSlot, setTimeSlot] = useState(TIME_SLOT_OPTIONS[2]);
  const [locality, setLocality] = useState(() => userLocationLabel?.trim() || 'Hyderabad');
  const [localityTouched, setLocalityTouched] = useState(false);
  const [guestCount, setGuestCount] = useState(40);
  const [guestCountInput, setGuestCountInput] = useState('40');
  const [budgetInr, setBudgetInr] = useState(OCCASION_PRESETS[0].defaultBudget);
  const [budgetInrInput, setBudgetInrInput] = useState(String(OCCASION_PRESETS[0].defaultBudget));
  const [dietary, setDietary] = useState(DIETARY_OPTIONS[0]);
  const [venueType, setVenueType] = useState(VENUE_OPTIONS[0]);
  const [selectedServices, setSelectedServices] = useState<string[]>(
    OCCASION_PRESETS[0].defaultServices
  );
  const [themeNotes, setThemeNotes] = useState('');
  const [blueprintLoading, setBlueprintLoading] = useState(false);
  const [blueprintError, setBlueprintError] = useState<string | null>(null);
  const [generatedPlan, setGeneratedPlan] = useState<GeneratedBlueprintState | null>(null);
  const [checkedTasks, setCheckedTasks] = useState<Record<number, boolean>>({});
  const [copiedPlan, setCopiedPlan] = useState(false);

  // Chat Concierge State
  const [messages, setMessages] = useState<ChatMessage[]>(() =>
    createInitialMessages(selectedCountry, userLocationLabel)
  );
  const [input, setInput] = useState('');
  const [loading, setLoading] = useState(false);
  const [collapsedOnScroll, setCollapsedOnScroll] = useState(false);

  // Shared Concierge Quote Handoff Form State
  const [quoteOpen, setQuoteOpen] = useState(false);
  const [quoteName, setQuoteName] = useState('');
  const [quotePhone, setQuotePhone] = useState('');
  const [quoteLocality, setQuoteLocality] = useState('');
  const [quoteDate, setQuoteDate] = useState(() => getDefaultEventDateIso(14));
  const [quoteItem, setQuoteItem] = useState('');
  const [quoteBudget, setQuoteBudget] = useState('');
  const [quoteNotes, setQuoteNotes] = useState('');
  const [quoteConsent, setQuoteConsent] = useState(false);
  const [quoteHoneypot, setQuoteHoneypot] = useState('');
  const [quoteSubmitting, setQuoteSubmitting] = useState(false);
  const [quoteError, setQuoteError] = useState<string | null>(null);
  const [quoteSuccess, setQuoteSuccess] = useState<{ reference: string } | null>(null);

  const scrollRef = useRef<HTMLDivElement>(null);
  const quoteCardRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (typeof window === 'undefined') return;
    let idleTimer: number | undefined;
    const handleScroll = () => {
      if (window.scrollY > 120) {
        setCollapsedOnScroll(true);
        if (idleTimer) window.clearTimeout(idleTimer);
        idleTimer = window.setTimeout(() => {
          if (window.scrollY <= 120) {
            setCollapsedOnScroll(false);
          }
        }, 900);
      } else {
        setCollapsedOnScroll(false);
      }
    };
    window.addEventListener('scroll', handleScroll, { passive: true });
    return () => {
      window.removeEventListener('scroll', handleScroll);
      if (idleTimer) window.clearTimeout(idleTimer);
    };
  }, []);

  const publicVendors = useMemo(() => vendors.filter((v) => !v.isDemo), [vendors]);

  const quickPrompts = useMemo(
    () => buildQuickPrompts(selectedCountry, userLocationLabel),
    [selectedCountry, userLocationLabel]
  );

  useEffect(() => {
    if (activeTab === 'chat' && scrollRef.current) {
      scrollRef.current.scrollTop = scrollRef.current.scrollHeight;
    }
  }, [messages, loading, isOpen, activeTab]);

  useEffect(() => {
    if (!isOpen) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onOpenChange(false);
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [isOpen, onOpenChange]);

  useEffect(() => {
    if (!localityTouched && userLocationLabel?.trim()) {
      setLocality(userLocationLabel.trim());
    }
  }, [userLocationLabel, localityTouched]);

  useEffect(() => {
    setMessages((prev) => {
      if (prev.length === 1 && prev[0].id === 'welcome-planner') {
        return createInitialMessages(selectedCountry, userLocationLabel);
      }
      return prev;
    });
  }, [selectedCountry, userLocationLabel]);

  const todayIso = getDefaultEventDateIso(0);

  const buildApiCatalogPayload = () => {
    const vendorPayload = publicVendors
      .filter((v) => v.status !== 'paused' && v.status !== 'pending_review')
      .slice(0, 100)
      .map((v) => ({
        id: v.id,
        name: v.name.slice(0, 90),
        slug: v.slug,
        bioHandle: getVendorBioHandle(v),
        marketplace: v.marketplace,
        category: v.category,
        area: v.area,
        city: v.city,
        state: v.state,
        country: v.country,
        allStatesCoverage: v.allStatesCoverage,
        serviceStates: v.serviceStates?.slice(0, 5),
        serviceAreas: v.serviceAreas?.slice(0, 6),
        planTier: v.planTier,
        startingPriceUsd: computeVendorStartingPriceUsd(v),
        rating: v.rating,
        reviewCount: v.reviewCount,
        tagline: v.tagline?.slice(0, 120),
        specialties: v.specialties?.slice(0, 5),
        christmasSpecial: v.christmasSpecial,
        christmasOffer: v.christmasOffer?.slice(0, 100),
        products: filterPublicVendorProducts(v.products).slice(0, 6).map((p) => ({
          name: p.name.slice(0, 80),
          priceUsd: p.priceUsd,
          unit: p.serves,
          foodType: p.foodType,
          dietaryTags: p.dietaryTags?.slice(0, 3),
          variants: (p.variants || []).slice(0, 3).map((vr) => `${vr.label}`),
        })),
      }));

    const christmasPayload = christmasDishes.slice(0, 35).map((d) => ({
      name: d.name,
      category: d.category,
      foodType: d.foodType,
      priceInr: d.priceInrPerGuest,
      serves: d.portion,
    }));

    const boxBitePayload = boxBiteProducts.slice(0, 20).map((b) => ({
      name: b.name,
      category: b.categoryName,
      priceInr: b.bulkStartingPriceInr,
      moq: b.moqBulk,
      tagline: b.subtitle,
    }));

    return { vendorPayload, christmasPayload, boxBitePayload };
  };

  const handleSelectOccasion = (preset: (typeof OCCASION_PRESETS)[number]) => {
    setOccasion(preset.label);
    setSelectedServices(preset.defaultServices);
    setBudgetInr(preset.defaultBudget);
    setBudgetInrInput(String(preset.defaultBudget));
  };

  const handleToggleService = (serviceId: string) => {
    setSelectedServices((prev) =>
      prev.includes(serviceId)
        ? prev.filter((item) => item !== serviceId)
        : [...prev, serviceId]
    );
  };

  const handleResetAll = () => {
    setGeneratedPlan(null);
    setBlueprintError(null);
    setCheckedTasks({});
    setMessages(createInitialMessages(selectedCountry, userLocationLabel));
    setInput('');
    setQuoteOpen(false);
    setQuoteError(null);
    setQuoteSuccess(null);
  };

  const handleGenerateWholeEvent = async (e: FormEvent) => {
    e.preventDefault();
    setBlueprintError(null);

    if (selectedServices.length === 0) {
      setBlueprintError('Select at least one service so we can build your event plan.');
      return;
    }

    const parsedGuests = Math.max(5, Math.min(5000, Math.round(Number(guestCountInput) || guestCount) || 30));
    const parsedBudget = Math.max(1000, Math.min(10000000, Math.round(Number(budgetInrInput) || budgetInr) || 20000));
    setGuestCount(parsedGuests);
    setGuestCountInput(String(parsedGuests));
    setBudgetInr(parsedBudget);
    setBudgetInrInput(String(parsedBudget));

    const cleanLocality = locality.trim() || userLocationLabel?.trim() || 'Hyderabad';
    const brief: WholeEventBrief = {
      occasion,
      eventDate,
      timeSlot,
      locality: cleanLocality,
      guestCount: parsedGuests,
      budgetInr: parsedBudget,
      dietary,
      venueType,
      services: selectedServices,
      themeNotes: themeNotes.trim(),
    };

    setBlueprintLoading(true);
    setQuoteOpen(false);
    setQuoteSuccess(null);
    setQuoteError(null);

    try {
      const { vendorPayload, christmasPayload, boxBitePayload } = buildApiCatalogPayload();
      const res = await fetch('/api/ai/event-planner', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          mode: 'full_event',
          eventBrief: brief,
          message: `Plan my complete ${brief.occasion} for ${brief.guestCount} guests in ${brief.locality} with a budget of ₹${brief.budgetInr}`,
          currency,
          userLocation: cleanLocality,
          userCountry: selectedCountry || 'India',
          userState: selectedState || 'All',
          vendors: vendorPayload,
          christmasDishes: christmasPayload,
          boxBiteProducts: boxBitePayload,
          commissionPolicyText,
        }),
      });

      const data = await parseJsonSafe(res);
      if (!res.ok) {
        throw new Error(
          typeof data.error === 'string' && data.error.trim()
            ? data.error
            : 'Could not generate your event plan right now. Please try again.'
        );
      }
      if (!data.eventBlueprint) {
        throw new Error('Could not build the full event breakdown. Please try again.');
      }

      setGeneratedPlan({
        brief,
        blueprint: data.eventBlueprint as WholeEventBlueprint,
        checklist: Array.isArray(data.checklist) ? (data.checklist as string[]) : [],
        summaryReply: typeof data.reply === 'string' ? data.reply : '',
        recommendedVendorIds: Array.isArray(data.recommendedVendorIds)
          ? (data.recommendedVendorIds as string[])
          : [],
        suggestedAction:
          (data.suggestedAction as GeneratedBlueprintState['suggestedAction']) || 'none',
      });
      setCheckedTasks({});
      trackEvent('whole_event_plan_generated', {
        occasion: brief.occasion,
        guests: brief.guestCount,
        services: brief.services.length,
      });
      if (scrollRef.current) {
        scrollRef.current.scrollTop = 0;
      }
    } catch (err) {
      setBlueprintError(
        err instanceof Error
          ? err.message
          : 'Could not reach the Event Planner right now. Please try again.'
      );
    } finally {
      setBlueprintLoading(false);
    }
  };

  const handleCopyBlueprint = async () => {
    if (!generatedPlan) return;
    try {
      await navigator.clipboard.writeText(buildCopyableBlueprintText(generatedPlan, vendors));
      setCopiedPlan(true);
      setTimeout(() => setCopiedPlan(false), 2200);
    } catch {
      // Clipboard blocked in some embedded contexts
    }
  };

  const handleRefineInChat = () => {
    if (!generatedPlan) return;
    const { brief, blueprint, checklist, recommendedVendorIds, suggestedAction } = generatedPlan;
    const seedUser: ChatMessage = {
      id: `seed-u-${Date.now()}`,
      role: 'user',
      text: `Plan my ${brief.occasion} on ${brief.eventDate} (${brief.timeSlot}) in ${brief.locality} for ${brief.guestCount} guests · Budget ${formatInrAmount(brief.budgetInr)} · ${brief.dietary} · Services: ${brief.services.join(', ')}${brief.themeNotes ? ` · Notes: ${brief.themeNotes}` : ''}`,
    };
    const seedAssistant: ChatMessage = {
      id: `seed-a-${Date.now() + 1}`,
      role: 'assistant',
      text: `**${blueprint.headline}**\n${blueprint.styleDirection}\n\n**Food & Cake Guide:** ${blueprint.foodAndCakeGuide}`,
      recommendedVendorIds,
      estimatedBudget: formatInrAmount(blueprint.totalEstimatedInr),
      checklist,
      suggestedAction,
    };
    setMessages((prev) => [...prev, seedUser, seedAssistant]);
    setActiveTab('chat');
  };

  const openQuoteForWholeEvent = (briefOverride?: WholeEventBrief, planOverride?: GeneratedBlueprintState | null) => {
    const activeBrief: WholeEventBrief = briefOverride || planOverride?.brief || {
      occasion,
      eventDate,
      timeSlot,
      locality: locality.trim() || userLocationLabel?.trim() || 'Hyderabad',
      guestCount,
      budgetInr,
      dietary,
      venueType,
      services: selectedServices,
      themeNotes: themeNotes.trim(),
    };

    const itemSummary = `${activeBrief.occasion} (${activeBrief.guestCount} guests, ${activeBrief.dietary}): ${activeBrief.services.join(', ')}`.slice(
      0,
      158
    );

    const matchedNames = (planOverride?.recommendedVendorIds ?? [])
      .map((id) => vendors.find((v) => v.id === id)?.name)
      .filter(Boolean)
      .slice(0, 4)
      .join(', ');

    const splitSummary = planOverride?.blueprint.budgetBreakdown
      ?.map((b) => `${b.service}: ${formatInrAmount(b.estimatedInr)}`)
      .join('; ');

    const noteParts = [
      `Full Event Brief · ${activeBrief.timeSlot} · ${activeBrief.venueType}`,
      activeBrief.themeNotes ? `Theme: ${activeBrief.themeNotes}` : '',
      splitSummary ? `Split: ${splitSummary}` : '',
      matchedNames ? `Matched: ${matchedNames}` : '',
    ].filter(Boolean);

    if (!quoteName && user?.displayName) {
      setQuoteName(user.displayName);
    }
    setQuoteLocality(activeBrief.locality || 'Hyderabad');
    setQuoteDate(activeBrief.eventDate || getDefaultEventDateIso(14));
    setQuoteBudget(String(activeBrief.budgetInr || ''));
    setQuoteItem(itemSummary);
    setQuoteNotes(noteParts.join(' | ').slice(0, 450));
    setQuoteError(null);
    setQuoteSuccess(null);
    setQuoteOpen(true);
    setTimeout(() => {
      quoteCardRef.current?.scrollIntoView({ behavior: 'smooth', block: 'nearest' });
    }, 60);
  };

  const openQuoteForMessage = (msg: ChatMessage) => {
    const userPrompts = messages
      .filter((m) => m.role === 'user')
      .slice(-2)
      .map((m) => m.text.trim())
      .filter(Boolean);
    const summary = userPrompts.join(' · ').slice(0, 155) || 'Custom event celebration plan';
    const matchedNames = (msg.recommendedVendorIds ?? [])
      .map((id) => vendors.find((v) => v.id === id)?.name)
      .filter(Boolean)
      .slice(0, 3)
      .join(', ');
    const noteParts = [
      msg.estimatedBudget ? `AI Budget: ${msg.estimatedBudget}` : '',
      matchedNames ? `Matched: ${matchedNames}` : '',
    ].filter(Boolean);

    if (!quoteName && user?.displayName) {
      setQuoteName(user.displayName);
    }
    if (!quoteLocality) {
      setQuoteLocality(userLocationLabel?.trim() || 'Hyderabad');
    }
    setQuoteBudget('');
    setQuoteItem(summary);
    setQuoteNotes(noteParts.join(' | ').slice(0, 450));
    setQuoteError(null);
    setQuoteSuccess(null);
    setQuoteOpen(true);
    setTimeout(() => {
      quoteCardRef.current?.scrollIntoView({ behavior: 'smooth', block: 'nearest' });
    }, 60);
  };

  const handleSubmitPlanQuote = async (e: FormEvent) => {
    e.preventDefault();
    setQuoteError(null);

    const cleanName = quoteName.trim();
    const cleanItem = quoteItem.trim();
    const cleanLocality = quoteLocality.trim();
    if (cleanName.length < 2) {
      setQuoteError('Please enter your name.');
      return;
    }
    const mobile = normalizeIndianMobile(quotePhone);
    if (!mobile.ok) {
      setQuoteError(mobile.error);
      return;
    }
    if (cleanItem.length < 3) {
      setQuoteError('Please briefly describe what you need.');
      return;
    }
    if (cleanLocality.length < 2) {
      setQuoteError('Please enter your area or city.');
      return;
    }
    if (!quoteConsent) {
      setQuoteError('Please tick the consent box so we can connect you with local vendors.');
      return;
    }

    const parsedBudget = Number(quoteBudget);
    setQuoteSubmitting(true);
    try {
      const res = await submitPlannerLead(
        {
          name: cleanName,
          phone: mobile.normalized,
          itemNeeded: cleanItem,
          dateNeeded: quoteDate,
          locality: cleanLocality,
          ...(Number.isFinite(parsedBudget) && parsedBudget > 0
            ? { budgetInr: Math.round(parsedBudget) }
            : {}),
          notes: quoteNotes.trim() || undefined,
          consentAccepted: true,
          website: quoteHoneypot,
        },
        user
      );
      setQuoteSuccess({ reference: res.reference });
      trackEvent('planner_quote_submitted', { locality: cleanLocality });
    } catch (err) {
      setQuoteError(
        err instanceof Error ? err.message : 'Could not send your request. Please try again.'
      );
    } finally {
      setQuoteSubmitting(false);
    }
  };

  const sendMessage = async (text: string) => {
    const trimmed = text.trim();
    if (!trimmed || loading) return;

    const userMsg: ChatMessage = {
      id: `user-${Date.now()}`,
      role: 'user',
      text: trimmed,
    };
    const nextHistory = [...messages, userMsg];
    setMessages(nextHistory);
    setInput('');
    setLoading(true);

    try {
      const { vendorPayload, christmasPayload, boxBitePayload } = buildApiCatalogPayload();

      const res = await fetch('/api/ai/event-planner', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          mode: 'chat',
          message: trimmed,
          history: nextHistory.slice(-8).map((m) => ({ role: m.role, text: m.text })),
          currency,
          userLocation: userLocationLabel || '',
          userCountry: selectedCountry || 'All',
          userState: selectedState || 'All',
          vendors: vendorPayload,
          christmasDishes: christmasPayload,
          boxBiteProducts: boxBitePayload,
          commissionPolicyText,
        }),
      });

      const data = await parseJsonSafe(res);
      if (!res.ok) {
        throw new Error(
          typeof data.error === 'string' && data.error.trim()
            ? data.error
            : 'Could not reach the Event Planner right now.'
        );
      }

      const aiMsg: ChatMessage = {
        id: `planner-${Date.now()}`,
        role: 'assistant',
        text: typeof data.reply === 'string' && data.reply.trim() ? data.reply : 'Here is your personalized plan!',
        recommendedVendorIds: Array.isArray(data.recommendedVendorIds)
          ? (data.recommendedVendorIds as string[])
          : [],
        estimatedBudget: typeof data.estimatedBudget === 'string' ? data.estimatedBudget : undefined,
        checklist: Array.isArray(data.checklist) ? (data.checklist as string[]) : [],
        suggestedAction: (data.suggestedAction as ChatMessage['suggestedAction']) || 'none',
      };
      setMessages((prev) => [...prev, aiMsg]);
    } catch (err) {
      setMessages((prev) => [
        ...prev,
        {
          id: `err-${Date.now()}`,
          role: 'assistant',
          isError: true,
          text:
            err instanceof Error
              ? `${err.message} Please try again in a moment.`
              : 'Something went wrong connecting to the Event Planner. Please try again.',
        },
      ]);
    } finally {
      setLoading(false);
    }
  };

  const handleSubmitChat = (e: FormEvent) => {
    e.preventDefault();
    void sendMessage(input);
  };

  const renderVendorRow = (v: Vendor, prefillLabel?: string) => (
    <div
      key={v.id}
      className="flex flex-col gap-2 rounded-xl border border-border bg-background p-2.5 transition-colors hover:border-brand"
    >
      <button
        type="button"
        onClick={() => {
          onSelectVendor(v);
          onOpenChange(false);
        }}
        className="flex w-full cursor-pointer items-center gap-3 text-left"
      >
        <img
          src={v.image}
          alt={v.name}
          loading="lazy"
          decoding="async"
          referrerPolicy="no-referrer"
          className="size-12 shrink-0 rounded-lg object-cover"
          width={96}
          height={96}
        />
        <div className="min-w-0 flex-1">
          <div className="flex items-center gap-2">
            <p className="truncate text-sm font-bold text-foreground">{v.name}</p>
            {hasActiveBusinessPlan(v) && (
              <span className="inline-flex shrink-0 items-center gap-1 text-[11px] font-semibold text-brand">
                <Crown className="size-3" aria-hidden="true" />
                Featured
              </span>
            )}
          </div>
          <p className="truncate text-xs text-muted-foreground">
            {v.area ? `${v.area}, ` : ''}
            {v.city} · {v.category}
          </p>
          <p className="mt-0.5 truncate text-xs font-semibold tabular-nums text-foreground">
            {(() => {
              const computedStart = computeVendorStartingPriceUsd(v);
              return computedStart > 0
                ? `From ${formatMoney(computedStart, currency)}`
                : 'Ask for Quote';
            })()}
          </p>
        </div>
        <ExternalLink className="size-4 shrink-0 text-muted-foreground" aria-hidden="true" />
      </button>

      <div className="grid grid-cols-2 gap-1.5 border-t border-border/60 pt-2">
        <button
          type="button"
          onClick={() => {
            onSelectVendor(v);
            onOpenChange(false);
          }}
          className="inline-flex h-9 cursor-pointer items-center justify-center gap-1.5 rounded-lg border border-border bg-card px-2.5 text-xs font-semibold text-foreground transition-colors hover:border-brand hover:text-brand"
        >
          <Store className="size-3.5" aria-hidden="true" />
          View Menu
        </button>
        {isVendorLeadModeActive(v, siteSettings) || !v.whatsappNumber ? (
          <button
            type="button"
            onClick={() => {
              if (onGetQuote) {
                onOpenChange(false);
                onGetQuote(v, prefillLabel || v.category);
              } else {
                onSelectVendor(v);
                onOpenChange(false);
              }
            }}
            className="inline-flex h-9 cursor-pointer items-center justify-center gap-1.5 rounded-lg bg-brand px-2.5 text-xs font-semibold text-brand-foreground transition-colors hover:bg-brand-hover"
          >
            <MessageCircle className="size-3.5" aria-hidden="true" />
            Get quote
          </button>
        ) : (
          <a
            href={buildWhatsAppUrl(
              v,
              `Hi ${v.name}! FindMyBites Event Planner recommended you for my celebration. Could you share availability & pricing?`
            )}
            target="_blank"
            rel="noopener noreferrer"
            onClick={() => onTrackWhatsAppClick?.(v.id)}
            className="inline-flex h-9 items-center justify-center gap-1.5 rounded-lg bg-[#25D366] px-2.5 text-xs font-semibold text-white transition-colors hover:bg-[#1ebe5d]"
          >
            <MessageCircle className="size-3.5" aria-hidden="true" />
            WhatsApp
          </a>
        )}
      </div>
    </div>
  );

  const renderInlineQuoteCard = () =>
    quoteOpen ? (
      <div
        ref={quoteCardRef}
        className="mt-4 rounded-xl border border-brand-border bg-background p-4 shadow-sm"
      >
        <div className="flex items-start justify-between gap-2">
          <div>
            <p className="text-sm font-bold text-foreground">
              Send Event Brief to FindMyBites Concierge
            </p>
            <p className="mt-0.5 text-xs text-muted-foreground">
              No sign-in needed. We review your whole plan and connect you with verified local vendors.
            </p>
          </div>
          <button
            type="button"
            onClick={() => setQuoteOpen(false)}
            aria-label="Close quote form"
            className="grid size-10 shrink-0 cursor-pointer place-items-center rounded-lg border border-border text-muted-foreground hover:bg-accent hover:text-foreground sm:size-8"
          >
            <X className="size-4" aria-hidden="true" />
          </button>
        </div>

        {quoteSuccess ? (
          <div className="mt-3 rounded-xl border border-emerald-500/30 bg-emerald-500/10 p-3.5 text-xs text-foreground">
            <div className="flex items-center gap-2 font-bold text-emerald-700 dark:text-emerald-300">
              <CheckCircle2 className="size-4 shrink-0" aria-hidden="true" />
              Reference: {quoteSuccess.reference}
            </div>
            <p className="mt-1 font-medium text-foreground">
              Whole-event brief received. Our concierge team will match you with verified local
              vendors and follow up with quotes soon.
            </p>
          </div>
        ) : (
          <form onSubmit={(e) => void handleSubmitPlanQuote(e)} className="mt-3 space-y-2.5">
            <input
              type="text"
              tabIndex={-1}
              autoComplete="off"
              value={quoteHoneypot}
              onChange={(e) => setQuoteHoneypot(e.target.value)}
              aria-hidden="true"
              className="hidden"
            />

            <div className="grid grid-cols-1 gap-2 sm:grid-cols-2">
              <div>
                <label htmlFor="planner-q-name" className="block text-xs font-medium text-foreground">
                  Your Name *
                </label>
                <input
                  id="planner-q-name"
                  type="text"
                  required
                  value={quoteName}
                  onChange={(e) => setQuoteName(e.target.value)}
                  placeholder="e.g. Priya Sharma"
                  className="mt-1 h-11 w-full rounded-lg border border-border bg-card px-3 text-sm text-foreground focus:border-brand focus:outline-none"
                />
              </div>
              <div>
                <label htmlFor="planner-q-phone" className="block text-xs font-medium text-foreground">
                  WhatsApp / Mobile (10 digits) *
                </label>
                <input
                  id="planner-q-phone"
                  type="tel"
                  inputMode="numeric"
                  required
                  value={quotePhone}
                  onChange={(e) => setQuotePhone(e.target.value)}
                  placeholder="98765 43210"
                  className="mt-1 h-11 w-full rounded-lg border border-border bg-card px-3 text-sm tabular-nums text-foreground focus:border-brand focus:outline-none"
                />
              </div>
            </div>

            <div className="grid grid-cols-1 gap-2 sm:grid-cols-3">
              <div>
                <label htmlFor="planner-q-locality" className="block text-xs font-medium text-foreground">
                  Area / City *
                </label>
                <input
                  id="planner-q-locality"
                  type="text"
                  required
                  value={quoteLocality}
                  onChange={(e) => setQuoteLocality(e.target.value)}
                  placeholder="Kukatpally, Hyderabad"
                  className="mt-1 h-11 w-full rounded-lg border border-border bg-card px-3 text-sm text-foreground focus:border-brand focus:outline-none"
                />
              </div>
              <div>
                <label htmlFor="planner-q-date" className="block text-xs font-medium text-foreground">
                  Event Date *
                </label>
                <input
                  id="planner-q-date"
                  type="date"
                  min={todayIso}
                  required
                  value={quoteDate}
                  onChange={(e) => setQuoteDate(e.target.value)}
                  className="mt-1 h-11 w-full rounded-lg border border-border bg-card px-3 font-mono text-xs tabular-nums text-foreground focus:border-brand focus:outline-none"
                />
              </div>
              <div>
                <label htmlFor="planner-q-budget" className="block text-xs font-medium text-foreground">
                  Total Budget (₹)
                </label>
                <input
                  id="planner-q-budget"
                  type="number"
                  min={0}
                  max={10000000}
                  value={quoteBudget}
                  onChange={(e) => setQuoteBudget(e.target.value)}
                  placeholder="e.g. 25000"
                  className="mt-1 h-11 w-full rounded-lg border border-border bg-card px-3 font-mono text-sm tabular-nums text-foreground focus:border-brand focus:outline-none"
                />
              </div>
            </div>

            <div>
              <label htmlFor="planner-q-item" className="block text-xs font-medium text-foreground">
                Event Summary *
              </label>
              <textarea
                id="planner-q-item"
                rows={2}
                required
                maxLength={160}
                value={quoteItem}
                onChange={(e) => setQuoteItem(e.target.value)}
                placeholder="e.g. Birthday Party (40 guests, eggless): Cake, Catering, Decor"
                className="mt-1 w-full rounded-lg border border-border bg-card px-3 py-2 text-sm text-foreground focus:border-brand focus:outline-none"
              />
            </div>

            <label className="flex cursor-pointer items-start gap-2.5 py-1 text-xs text-muted-foreground">
              <input
                type="checkbox"
                checked={quoteConsent}
                onChange={(e) => setQuoteConsent(e.target.checked)}
                className="mt-0.5 size-4 shrink-0 accent-brand"
              />
              <span>
                I agree to share these details with FindMyBites and the vendors it chooses to
                respond to my request.{' '}
                {onOpenPrivacyPolicy ? (
                  <button
                    type="button"
                    onClick={(e) => {
                      e.preventDefault();
                      onOpenPrivacyPolicy();
                    }}
                    className="cursor-pointer font-semibold text-brand underline"
                  >
                    Privacy Policy
                  </button>
                ) : (
                  <a
                    href="/privacy#privacy-quote-requests"
                    className="font-semibold text-brand underline"
                  >
                    Privacy Policy
                  </a>
                )}
              </span>
            </label>

            {quoteError && (
              <p className="rounded-lg border border-destructive/30 bg-destructive/10 px-3 py-2 text-xs font-medium text-destructive">
                {quoteError}
              </p>
            )}

            <button
              type="submit"
              disabled={quoteSubmitting}
              className="inline-flex h-11 w-full cursor-pointer items-center justify-center gap-2 rounded-xl bg-brand px-4 text-sm font-bold text-brand-foreground shadow-sm transition-colors hover:bg-brand-hover disabled:opacity-60"
            >
              {quoteSubmitting ? (
                <>
                  <Loader2 className="size-4 animate-spin" aria-hidden="true" />
                  Sending Event Brief…
                </>
              ) : (
                <>
                  <Megaphone className="size-4" aria-hidden="true" />
                  Send Whole Event Brief &amp; Get Quotes
                </>
              )}
            </button>
          </form>
        )}
      </div>
    ) : null;

  const completedChecklistCount = generatedPlan
    ? generatedPlan.checklist.filter((_, idx) => Boolean(checkedTasks[idx])).length
    : 0;

  return (
    <>
      {/* Compact floating launcher (desktop only — mobile bottom nav already has Plan Event) */}
      {!isOpen && !footerVisible && (
        <button
          type="button"
          onClick={() => onOpenChange(true)}
          aria-label="Open Plan your Event"
          title="Plan your Event"
          className={`fixed bottom-6 right-6 z-40 hidden cursor-pointer items-center justify-center rounded-full bg-gradient-to-r from-[#FF6B35] to-[#EC4899] text-xs font-semibold text-white shadow-lg transition-transform duration-200 hover:scale-105 lg:inline-flex ${
            collapsedOnScroll ? 'size-10 p-0' : 'gap-1.5 px-4 py-2.5'
          }`}
        >
          <Sparkles className="size-4 shrink-0" aria-hidden="true" />
          {!collapsedOnScroll && <span className="whitespace-nowrap">Plan your Event</span>}
        </button>
      )}

      {/* Drawer overlay */}
      {isOpen && (
        <div
          className="fixed inset-0 z-50 flex justify-end bg-black/50 backdrop-blur-[2px]"
          onClick={() => onOpenChange(false)}
        >
          <aside
            role="dialog"
            aria-modal="true"
            aria-label="Plan your Event"
            onClick={(e) => e.stopPropagation()}
            className="flex h-[100dvh] w-full max-w-full flex-col border-l border-border bg-card text-card-foreground shadow-2xl sm:max-w-xl md:max-w-2xl"
          >
            {/* Header */}
            <div className="border-b border-border bg-card px-4 py-3.5 sm:px-5 sm:py-4">
              <div className="flex items-center justify-between gap-3">
                <div className="flex min-w-0 items-center gap-3">
                  <div className="grid size-10 shrink-0 place-items-center rounded-xl bg-gradient-to-br from-[#FF6B35] to-[#EC4899] text-white shadow-sm">
                    <Sparkles className="size-5" aria-hidden="true" />
                  </div>
                  <div className="min-w-0">
                    <h2 className="truncate text-base font-bold text-foreground">
                      Plan your Event
                    </h2>
                    <p className="truncate text-xs text-muted-foreground">
                      Whole-event planner &amp; local concierge ·{' '}
                      {userLocationLabel || selectedCountry || 'Hyderabad'}
                    </p>
                  </div>
                </div>
                <div className="flex shrink-0 items-center gap-1.5">
                  <button
                    type="button"
                    onClick={handleResetAll}
                    aria-label="Reset event planner"
                    title="Start fresh"
                    className="grid size-10 cursor-pointer place-items-center rounded-lg border border-border text-muted-foreground transition-colors hover:bg-accent hover:text-foreground sm:size-9"
                  >
                    <RotateCcw className="size-4 sm:size-3.5" aria-hidden="true" />
                  </button>
                  <button
                    type="button"
                    onClick={() => onOpenChange(false)}
                    aria-label="Close Plan your Event"
                    className="grid size-10 cursor-pointer place-items-center rounded-lg border border-border text-muted-foreground transition-colors hover:bg-accent hover:text-foreground sm:size-9"
                  >
                    <X className="size-4" aria-hidden="true" />
                  </button>
                </div>
              </div>

              {/* Clean Segmented Mode Tabs */}
              <div
                role="tablist"
                aria-label="Planner mode"
                className="mt-3 grid grid-cols-2 gap-1 rounded-xl bg-muted p-1"
              >
                <button
                  type="button"
                  role="tab"
                  aria-selected={activeTab === 'whole_event'}
                  onClick={() => setActiveTab('whole_event')}
                  className={`inline-flex h-9 cursor-pointer items-center justify-center gap-1.5 whitespace-nowrap rounded-lg px-3 text-xs font-semibold transition-colors ${
                    activeTab === 'whole_event'
                      ? 'bg-card text-foreground shadow-xs'
                      : 'text-muted-foreground hover:text-foreground'
                  }`}
                >
                  <SlidersHorizontal className="size-3.5 shrink-0" aria-hidden="true" />
                  Plan Whole Event
                </button>
                <button
                  type="button"
                  role="tab"
                  aria-selected={activeTab === 'chat'}
                  onClick={() => setActiveTab('chat')}
                  className={`inline-flex h-9 cursor-pointer items-center justify-center gap-1.5 whitespace-nowrap rounded-lg px-3 text-xs font-semibold transition-colors ${
                    activeTab === 'chat'
                      ? 'bg-card text-foreground shadow-xs'
                      : 'text-muted-foreground hover:text-foreground'
                  }`}
                >
                  <MessageSquare className="size-3.5 shrink-0" aria-hidden="true" />
                  Ask Concierge
                </button>
              </div>
            </div>

            {/* Body */}
            <div ref={scrollRef} className="flex-1 overflow-y-auto p-4 sm:p-5">
              {activeTab === 'whole_event' ? (
                generatedPlan ? (
                  /* =====================================================
                     GENERATED WHOLE-EVENT BLUEPRINT
                     ===================================================== */
                  <div className="space-y-6 pb-4">
                    {/* Blueprint Summary Header */}
                    <div>
                      <h3 className="text-lg font-bold leading-snug text-foreground [text-wrap:balance] sm:text-xl">
                        {generatedPlan.blueprint.headline}
                      </h3>
                      <p className="mt-1.5 text-xs text-muted-foreground">
                        {generatedPlan.brief.occasion} · {generatedPlan.brief.eventDate} ·{' '}
                        {generatedPlan.brief.timeSlot} ·{' '}
                        <span className="tabular-nums">
                          {generatedPlan.brief.guestCount} guests
                        </span>{' '}
                        · {generatedPlan.brief.locality} · {generatedPlan.brief.dietary}
                      </p>

                      <div className="mt-4 flex flex-wrap items-baseline justify-between gap-3 border-y border-border py-3">
                        <div>
                          <p className="text-xs text-muted-foreground">Total Planned Budget</p>
                          <p className="text-2xl font-bold tabular-nums text-foreground">
                            {formatInrAmount(generatedPlan.blueprint.totalEstimatedInr)}
                          </p>
                        </div>
                        <div className="flex flex-wrap items-center gap-2">
                          <button
                            type="button"
                            onClick={() => {
                              setGeneratedPlan(null);
                              setQuoteOpen(false);
                            }}
                            className="inline-flex h-9 cursor-pointer items-center gap-1.5 whitespace-nowrap rounded-lg border border-border bg-background px-3 text-xs font-semibold text-foreground transition-colors hover:border-brand"
                          >
                            <SlidersHorizontal className="size-3.5" aria-hidden="true" />
                            Edit Details
                          </button>
                          <button
                            type="button"
                            onClick={() => void handleCopyBlueprint()}
                            className="inline-flex h-9 cursor-pointer items-center gap-1.5 whitespace-nowrap rounded-lg border border-border bg-background px-3 text-xs font-semibold text-foreground transition-colors hover:border-brand"
                          >
                            {copiedPlan ? (
                              <>
                                <Check className="size-3.5 text-emerald-600" aria-hidden="true" />
                                Copied
                              </>
                            ) : (
                              <>
                                <ClipboardCopy className="size-3.5" aria-hidden="true" />
                                Copy Plan
                              </>
                            )}
                          </button>
                          <button
                            type="button"
                            onClick={handleRefineInChat}
                            className="inline-flex h-9 cursor-pointer items-center gap-1.5 whitespace-nowrap rounded-lg border border-border bg-background px-3 text-xs font-semibold text-foreground transition-colors hover:border-brand"
                          >
                            <MessageSquare className="size-3.5" aria-hidden="true" />
                            Refine in Chat
                          </button>
                        </div>
                      </div>
                    </div>

                    {/* Style Direction & Cake/Food Portion Guide */}
                    <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
                      <div className="rounded-xl border border-border bg-muted/40 p-3.5">
                        <p className="text-xs font-semibold text-foreground">
                          Event Vibe &amp; Setup Direction
                        </p>
                        <p className="mt-1.5 text-xs leading-relaxed text-muted-foreground">
                          {generatedPlan.blueprint.styleDirection}
                        </p>
                      </div>
                      <div className="rounded-xl border border-border bg-muted/40 p-3.5">
                        <div className="flex items-center gap-1.5 text-xs font-semibold text-foreground">
                          <UtensilsCrossed className="size-3.5 text-brand" aria-hidden="true" />
                          Cake &amp; Food Portion Guide
                        </div>
                        <p className="mt-1.5 text-xs leading-relaxed text-muted-foreground">
                          {generatedPlan.blueprint.foodAndCakeGuide}
                        </p>
                      </div>
                    </div>

                    {/* Primary Concierge Handoff CTA */}
                    <div className="rounded-xl border border-brand-border bg-brand-soft/60 p-4">
                      <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
                        <div>
                          <p className="text-sm font-bold text-foreground">
                            Want us to arrange quotes for the entire event?
                          </p>
                          <p className="mt-0.5 text-xs text-muted-foreground">
                            Send this blueprint once — FindMyBites Concierge matches every service
                            with verified local vendors.
                          </p>
                        </div>
                        <button
                          type="button"
                          onClick={() => openQuoteForWholeEvent(generatedPlan.brief, generatedPlan)}
                          className="inline-flex h-11 shrink-0 cursor-pointer items-center justify-center gap-1.5 whitespace-nowrap rounded-xl bg-brand px-4 text-xs font-bold text-brand-foreground shadow-sm transition-colors hover:bg-brand-hover"
                        >
                          <Megaphone className="size-4 shrink-0" aria-hidden="true" />
                          Get Quotes for Whole Event
                        </button>
                      </div>
                    </div>

                    {renderInlineQuoteCard()}

                    {/* Budget Breakdown + Matched Local Vendors per Service */}
                    <section>
                      <div className="flex items-baseline justify-between gap-2">
                        <h4 className="text-sm font-bold text-foreground">
                          Budget Split &amp; Vendor Shortlist
                        </h4>
                        <span className="text-xs text-muted-foreground tabular-nums">
                          {generatedPlan.blueprint.budgetBreakdown.length} services
                        </span>
                      </div>

                      <div className="mt-3 divide-y divide-border border-y border-border">
                        {generatedPlan.blueprint.budgetBreakdown.map((item, idx) => {
                          const matchedVendors = item.matchedVendorIds
                            .map((id) => vendors.find((v) => v.id === id))
                            .filter((v): v is Vendor => Boolean(v && !v.isDemo));

                          return (
                            <div key={`${item.service}-${idx}`} className="py-4">
                              <div className="flex items-baseline justify-between gap-3">
                                <p className="text-sm font-semibold text-foreground">
                                  {idx + 1}. {item.service}
                                </p>
                                <p className="shrink-0 text-sm font-bold tabular-nums text-foreground">
                                  {formatInrAmount(item.estimatedInr)}{' '}
                                  <span className="text-xs font-normal text-muted-foreground">
                                    · {item.sharePercent}%
                                  </span>
                                </p>
                              </div>

                              <div className="mt-2 h-1.5 w-full overflow-hidden rounded-full bg-muted">
                                <div
                                  className="h-full rounded-full bg-brand"
                                  style={{
                                    width: `${Math.max(6, Math.min(100, item.sharePercent))}%`,
                                  }}
                                />
                              </div>

                              <p className="mt-2 text-xs leading-relaxed text-muted-foreground">
                                {item.recommendation}
                              </p>

                              {matchedVendors.length > 0 ? (
                                <div className="mt-3 space-y-2">
                                  {matchedVendors.map((v) =>
                                    renderVendorRow(
                                      v,
                                      `${generatedPlan.brief.occasion} — ${item.service}`
                                    )
                                  )}
                                </div>
                              ) : (
                                <p className="mt-2 text-xs text-muted-foreground">
                                  Concierge sourcing: submit the event brief above to receive
                                  verified local quotes for {item.service}.
                                </p>
                              )}
                            </div>
                          );
                        })}
                      </div>
                    </section>

                    {/* Special Platform Shortcuts */}
                    {generatedPlan.suggestedAction === 'box_and_bite' && onOpenBoxAndBite && (
                      <button
                        type="button"
                        onClick={() => {
                          onOpenChange(false);
                          onOpenBoxAndBite();
                        }}
                        className="inline-flex h-10 cursor-pointer items-center gap-2 rounded-xl bg-[#38231E] px-4 text-xs font-bold text-[#FFF8EF] transition-colors hover:bg-[#2A1915]"
                      >
                        <Briefcase className="size-4 text-[#C58B55]" aria-hidden="true" />
                        Explore BOX &amp; BITE Corporate &amp; Return Gift Boxes
                      </button>
                    )}

                    {generatedPlan.suggestedAction === 'christmas_menu' && onJumpToChristmas && (
                      <button
                        type="button"
                        onClick={() => {
                          onOpenChange(false);
                          onJumpToChristmas();
                        }}
                        className="inline-flex h-10 cursor-pointer items-center gap-2 rounded-xl bg-emerald-700 px-4 text-xs font-bold text-white transition-colors hover:bg-emerald-800"
                      >
                        <Snowflake className="size-4 text-amber-200" aria-hidden="true" />
                        Open Custom Christmas Feast Menu
                      </button>
                    )}

                    {/* Timeline */}
                    {generatedPlan.blueprint.timeline.length > 0 && (
                      <section>
                        <h4 className="text-sm font-bold text-foreground">
                          Event Planning &amp; Day-Of Timeline
                        </h4>
                        <ol className="mt-3 divide-y divide-border border-y border-border">
                          {generatedPlan.blueprint.timeline.map((step, idx) => (
                            <li key={idx} className="grid grid-cols-1 gap-1 py-3 sm:grid-cols-[140px_1fr] sm:gap-4">
                              <span className="text-xs font-semibold tabular-nums text-brand">
                                {step.timing}
                              </span>
                              <div>
                                <p className="text-xs font-bold text-foreground">{step.title}</p>
                                <p className="mt-0.5 text-xs leading-relaxed text-muted-foreground">
                                  {step.detail}
                                </p>
                              </div>
                            </li>
                          ))}
                        </ol>
                      </section>
                    )}

                    {/* Interactive Checklist */}
                    {generatedPlan.checklist.length > 0 && (
                      <section>
                        <div className="flex items-baseline justify-between gap-2">
                          <h4 className="text-sm font-bold text-foreground">
                            Your Event Checklist
                          </h4>
                          <span className="text-xs tabular-nums text-muted-foreground">
                            {completedChecklistCount} / {generatedPlan.checklist.length} done
                          </span>
                        </div>
                        <ul className="mt-2.5 space-y-2">
                          {generatedPlan.checklist.map((task, idx) => {
                            const done = Boolean(checkedTasks[idx]);
                            return (
                              <li key={idx}>
                                <label className="flex cursor-pointer items-start gap-2.5 rounded-lg border border-border bg-background px-3 py-2.5 text-xs transition-colors hover:border-brand/50">
                                  <input
                                    type="checkbox"
                                    checked={done}
                                    onChange={() =>
                                      setCheckedTasks((prev) => ({ ...prev, [idx]: !prev[idx] }))
                                    }
                                    className="mt-0.5 size-4 shrink-0 accent-brand"
                                  />
                                  <span
                                    className={
                                      done
                                        ? 'text-muted-foreground line-through'
                                        : 'text-foreground'
                                    }
                                  >
                                    {task}
                                  </span>
                                </label>
                              </li>
                            );
                          })}
                        </ul>
                      </section>
                    )}

                    {/* Smart Budget Tips */}
                    {generatedPlan.blueprint.moneySavingTips.length > 0 && (
                      <section className="rounded-xl border border-border bg-muted/40 p-3.5">
                        <h4 className="text-xs font-bold text-foreground">
                          Practical Coordination &amp; Budget Tips
                        </h4>
                        <ul className="mt-2 space-y-1.5 text-xs text-muted-foreground">
                          {generatedPlan.blueprint.moneySavingTips.map((tip, idx) => (
                            <li key={idx} className="leading-relaxed">
                              · {tip}
                            </li>
                          ))}
                        </ul>
                      </section>
                    )}
                  </div>
                ) : (
                  /* =====================================================
                     WHOLE-EVENT GUIDED BUILDER FORM
                     ===================================================== */
                  <div className="space-y-4 pb-4">
                  <form onSubmit={(e) => void handleGenerateWholeEvent(e)} className="space-y-6">
                    <div>
                      <h3 className="text-base font-bold text-foreground [text-wrap:balance] sm:text-lg">
                        Plan your entire celebration in 60 seconds
                      </h3>
                      <p className="mt-1 text-xs leading-relaxed text-muted-foreground">
                        Tell us your occasion, guest count, budget, and services needed. We build a
                        complete budget split, portion guide, timeline, and match real local vendors.
                      </p>
                    </div>

                    {/* 01. Occasion */}
                    <section className="space-y-2.5">
                      <p className="text-xs font-bold text-foreground">01. What are you celebrating?</p>
                      <div className="grid grid-cols-2 gap-2 sm:grid-cols-4">
                        {OCCASION_PRESETS.map((preset) => {
                          const active = occasion === preset.label;
                          return (
                            <button
                              key={preset.label}
                              type="button"
                              onClick={() => handleSelectOccasion(preset)}
                              className={`min-h-10 cursor-pointer rounded-xl border px-2.5 py-2 text-center text-xs font-semibold transition-colors ${
                                active
                                  ? 'border-brand bg-brand/10 text-foreground'
                                  : 'border-border bg-background text-muted-foreground hover:border-brand/50 hover:text-foreground'
                              }`}
                            >
                              {preset.label}
                            </button>
                          );
                        })}
                      </div>
                    </section>

                    {/* 02. Date, Time & Area */}
                    <section className="space-y-3 border-t border-border pt-5">
                      <p className="text-xs font-bold text-foreground">02. When &amp; where?</p>
                      <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
                        <div>
                          <label
                            htmlFor="whole-event-date"
                            className="flex items-center gap-1.5 text-xs font-medium text-muted-foreground"
                          >
                            <Calendar className="size-3.5" aria-hidden="true" />
                            Event Date
                          </label>
                          <input
                            id="whole-event-date"
                            type="date"
                            min={todayIso}
                            required
                            value={eventDate}
                            onChange={(e) => setEventDate(e.target.value)}
                            className="mt-1 h-11 w-full rounded-xl border border-border bg-background px-3 font-mono text-xs tabular-nums text-foreground focus:border-brand focus:outline-none"
                          />
                        </div>
                        <div>
                          <label
                            htmlFor="whole-event-slot"
                            className="flex items-center gap-1.5 text-xs font-medium text-muted-foreground"
                          >
                            <Clock className="size-3.5" aria-hidden="true" />
                            Time Slot
                          </label>
                          <select
                            id="whole-event-slot"
                            value={timeSlot}
                            onChange={(e) => setTimeSlot(e.target.value)}
                            className="mt-1 h-11 w-full rounded-xl border border-border bg-background px-3 text-sm text-foreground focus:border-brand focus:outline-none"
                          >
                            {TIME_SLOT_OPTIONS.map((slot) => (
                              <option key={slot} value={slot}>
                                {slot}
                              </option>
                            ))}
                          </select>
                        </div>
                      </div>

                      <div>
                        <label
                          htmlFor="whole-event-locality"
                          className="flex items-center gap-1.5 text-xs font-medium text-muted-foreground"
                        >
                          <MapPin className="size-3.5" aria-hidden="true" />
                          Locality / City
                        </label>
                        <input
                          id="whole-event-locality"
                          type="text"
                          required
                          value={locality}
                          onChange={(e) => {
                            setLocalityTouched(true);
                            setLocality(e.target.value);
                          }}
                          placeholder="e.g. Kukatpally, Hyderabad"
                          className="mt-1 h-11 w-full rounded-xl border border-border bg-background px-3 text-sm text-foreground focus:border-brand focus:outline-none"
                        />
                        <div className="mt-2 flex flex-wrap gap-1.5">
                          {HYDERABAD_AREAS.map((area) => (
                            <button
                              key={area}
                              type="button"
                              onClick={() => {
                                setLocalityTouched(true);
                                setLocality(`${area}, Hyderabad`);
                              }}
                              className={`cursor-pointer whitespace-nowrap rounded-lg border px-2.5 py-1 text-[11px] font-medium transition-colors ${
                                locality.toLowerCase().includes(area.toLowerCase())
                                  ? 'border-brand bg-brand/10 text-foreground'
                                  : 'border-border bg-background text-muted-foreground hover:border-brand/50 hover:text-foreground'
                              }`}
                            >
                              {area}
                            </button>
                          ))}
                        </div>
                      </div>
                    </section>

                    {/* 03. Guests, Budget, Dietary & Venue */}
                    <section className="space-y-4 border-t border-border pt-5">
                      <p className="text-xs font-bold text-foreground">
                        03. Guests, budget &amp; preferences
                      </p>

                      <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
                        <div>
                          <label
                            htmlFor="whole-event-guests"
                            className="flex items-center gap-1.5 text-xs font-medium text-muted-foreground"
                          >
                            <Users className="size-3.5" aria-hidden="true" />
                            Estimated Guests
                          </label>
                          <input
                            id="whole-event-guests"
                            type="number"
                            inputMode="numeric"
                            min={5}
                            max={5000}
                            required
                            value={guestCountInput}
                            onChange={(e) => {
                              const raw = e.target.value;
                              setGuestCountInput(raw);
                              const num = Number(raw);
                              if (Number.isFinite(num) && num > 0) setGuestCount(Math.round(num));
                            }}
                            onBlur={() => {
                              const clamped = Math.max(5, Math.min(5000, Math.round(Number(guestCountInput) || guestCount) || 30));
                              setGuestCount(clamped);
                              setGuestCountInput(String(clamped));
                            }}
                            className="mt-1 h-11 w-full rounded-xl border border-border bg-background px-3 font-mono text-sm tabular-nums text-foreground focus:border-brand focus:outline-none"
                          />
                          <div className="mt-1.5 flex flex-wrap gap-1.5">
                            {GUEST_PRESETS.map((g) => (
                              <button
                                key={g}
                                type="button"
                                onClick={() => {
                                  setGuestCount(g);
                                  setGuestCountInput(String(g));
                                }}
                                className={`cursor-pointer rounded-lg border px-2 py-1 font-mono text-[11px] tabular-nums transition-colors ${
                                  guestCount === g
                                    ? 'border-brand bg-brand/10 font-semibold text-foreground'
                                    : 'border-border bg-background text-muted-foreground hover:text-foreground'
                                }`}
                              >
                                {g}
                              </button>
                            ))}
                          </div>
                        </div>

                        <div>
                          <label
                            htmlFor="whole-event-budget"
                            className="block text-xs font-medium text-muted-foreground"
                          >
                            Total Event Budget (₹)
                          </label>
                          <input
                            id="whole-event-budget"
                            type="number"
                            inputMode="numeric"
                            min={1000}
                            max={10000000}
                            step={500}
                            required
                            value={budgetInrInput}
                            onChange={(e) => {
                              const raw = e.target.value;
                              setBudgetInrInput(raw);
                              const num = Number(raw);
                              if (Number.isFinite(num) && num > 0) setBudgetInr(Math.round(num));
                            }}
                            onBlur={() => {
                              const clamped = Math.max(1000, Math.min(10000000, Math.round(Number(budgetInrInput) || budgetInr) || 20000));
                              setBudgetInr(clamped);
                              setBudgetInrInput(String(clamped));
                            }}
                            className="mt-1 h-11 w-full rounded-xl border border-border bg-background px-3 font-mono text-sm tabular-nums text-foreground focus:border-brand focus:outline-none"
                          />
                          <div className="mt-1.5 flex flex-wrap gap-1.5">
                            {BUDGET_PRESETS.map((b) => (
                              <button
                                key={b}
                                type="button"
                                onClick={() => {
                                  setBudgetInr(b);
                                  setBudgetInrInput(String(b));
                                }}
                                className={`cursor-pointer rounded-lg border px-2 py-1 font-mono text-[11px] tabular-nums transition-colors ${
                                  budgetInr === b
                                    ? 'border-brand bg-brand/10 font-semibold text-foreground'
                                    : 'border-border bg-background text-muted-foreground hover:text-foreground'
                                }`}
                              >
                                {formatBudgetShort(b)}
                              </button>
                            ))}
                          </div>
                        </div>
                      </div>

                      <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
                        <div>
                          <label
                            htmlFor="whole-event-dietary"
                            className="block text-xs font-medium text-muted-foreground"
                          >
                            Food &amp; Cake Preference
                          </label>
                          <select
                            id="whole-event-dietary"
                            value={dietary}
                            onChange={(e) => setDietary(e.target.value)}
                            className="mt-1 h-11 w-full rounded-xl border border-border bg-background px-3 text-sm text-foreground focus:border-brand focus:outline-none"
                          >
                            {DIETARY_OPTIONS.map((opt) => (
                              <option key={opt} value={opt}>
                                {opt}
                              </option>
                            ))}
                          </select>
                        </div>

                        <div>
                          <label
                            htmlFor="whole-event-venue"
                            className="block text-xs font-medium text-muted-foreground"
                          >
                            Venue / Setting
                          </label>
                          <select
                            id="whole-event-venue"
                            value={venueType}
                            onChange={(e) => setVenueType(e.target.value)}
                            className="mt-1 h-11 w-full rounded-xl border border-border bg-background px-3 text-sm text-foreground focus:border-brand focus:outline-none"
                          >
                            {VENUE_OPTIONS.map((opt) => (
                              <option key={opt} value={opt}>
                                {opt}
                              </option>
                            ))}
                          </select>
                        </div>
                      </div>
                    </section>

                    {/* 04. Multi-Select Services */}
                    <section className="space-y-2.5 border-t border-border pt-5">
                      <div className="flex items-baseline justify-between gap-2">
                        <p className="text-xs font-bold text-foreground">
                          04. Select everything you need
                        </p>
                        <span className="text-xs tabular-nums text-muted-foreground">
                          {selectedServices.length} selected
                        </span>
                      </div>
                      <div className="grid grid-cols-1 gap-2 sm:grid-cols-2">
                        {EVENT_SERVICES.map((svc) => {
                          const checked = selectedServices.includes(svc.id);
                          return (
                            <button
                              key={svc.id}
                              type="button"
                              onClick={() => handleToggleService(svc.id)}
                              className={`flex min-h-12 cursor-pointer items-start gap-2.5 rounded-xl border p-3 text-left transition-colors ${
                                checked
                                  ? 'border-brand bg-brand/10'
                                  : 'border-border bg-background hover:border-brand/50'
                              }`}
                            >
                              <span
                                className={`mt-0.5 grid size-4 shrink-0 place-items-center rounded border ${
                                  checked
                                    ? 'border-brand bg-brand text-brand-foreground'
                                    : 'border-muted-foreground/40 bg-card'
                                }`}
                              >
                                {checked && <Check className="size-3" aria-hidden="true" />}
                              </span>
                              <span className="min-w-0">
                                <span className="block text-xs font-semibold text-foreground">
                                  {svc.label}
                                </span>
                                <span className="block text-[11px] text-muted-foreground">
                                  {svc.hint}
                                </span>
                              </span>
                            </button>
                          );
                        })}
                      </div>
                    </section>

                    {/* Optional Theme / Notes */}
                    <div>
                      <label
                        htmlFor="whole-event-notes"
                        className="block text-xs font-medium text-muted-foreground"
                      >
                        Theme, flavors or special notes (optional)
                      </label>
                      <textarea
                        id="whole-event-notes"
                        rows={2}
                        maxLength={350}
                        value={themeNotes}
                        onChange={(e) => setThemeNotes(e.target.value)}
                        placeholder="e.g. Pastel floral backdrop, 2-tier eggless chocolate truffle cake, nut-free kids snacks"
                        className="mt-1 w-full rounded-xl border border-border bg-background px-3 py-2 text-sm text-foreground placeholder:text-muted-foreground focus:border-brand focus:outline-none"
                      />
                    </div>

                    {blueprintError && (
                      <p className="rounded-xl border border-destructive/30 bg-destructive/10 px-3.5 py-2.5 text-xs font-medium text-destructive">
                        {blueprintError}
                      </p>
                    )}

                    {/* Actions */}
                    <div className="space-y-2.5 pt-1">
                      <button
                        type="submit"
                        disabled={blueprintLoading || selectedServices.length === 0}
                        className="inline-flex h-12 w-full cursor-pointer items-center justify-center gap-2 rounded-xl bg-brand px-5 text-sm font-bold text-brand-foreground shadow-sm transition-colors hover:bg-brand-hover disabled:cursor-not-allowed disabled:opacity-60"
                      >
                        {blueprintLoading ? (
                          <>
                            <Loader2 className="size-4 animate-spin" aria-hidden="true" />
                            Building your full event plan…
                          </>
                        ) : (
                          <>
                            <Sparkles className="size-4" aria-hidden="true" />
                            Build My Full Event Plan
                          </>
                        )}
                      </button>

                      <button
                        type="button"
                        onClick={() => openQuoteForWholeEvent()}
                        className="inline-flex h-10 w-full cursor-pointer items-center justify-center gap-1.5 rounded-xl border border-border bg-background px-4 text-xs font-semibold text-foreground transition-colors hover:border-brand hover:text-brand"
                      >
                        <Megaphone className="size-3.5" aria-hidden="true" />
                        Or send this brief straight to FindMyBites Concierge
                      </button>
                    </div>
                  </form>
                  {renderInlineQuoteCard()}
                  </div>
                )
              ) : (
                /* =====================================================
                   ASK CONCIERGE (CONVERSATIONAL CHAT TAB)
                   ===================================================== */
                <div className="space-y-4">
                  {messages.map((msg) => {
                    const matchedVendors = (msg.recommendedVendorIds ?? [])
                      .map((id) => vendors.find((v) => v.id === id))
                      .filter((v): v is Vendor => Boolean(v && !v.isDemo));

                    return (
                      <div
                        key={msg.id}
                        className={`flex flex-col ${msg.role === 'user' ? 'items-end' : 'items-start'}`}
                      >
                        <div
                          className={`max-w-[92%] rounded-2xl px-4 py-3 text-sm leading-relaxed whitespace-pre-line ${
                            msg.role === 'user'
                              ? 'rounded-br-sm bg-brand text-brand-foreground'
                              : msg.isError
                                ? 'rounded-bl-sm border border-destructive/30 bg-destructive/10 text-destructive'
                                : 'rounded-bl-sm border border-border bg-muted/60 text-foreground'
                          }`}
                        >
                          {msg.role === 'assistant' ? renderFormattedReply(msg.text) : msg.text}
                        </div>

                        {msg.estimatedBudget && (
                          <p className="mt-1.5 text-xs text-muted-foreground">
                            Estimated budget:{' '}
                            <span className="font-mono font-semibold tabular-nums text-foreground">
                              {msg.estimatedBudget}
                            </span>
                          </p>
                        )}

                        {matchedVendors.length > 0 && (
                          <div className="mt-3 w-full space-y-2">
                            <p className="text-xs font-semibold text-muted-foreground">
                              Verified Local Matches
                            </p>
                            {matchedVendors.map((v) => renderVendorRow(v))}
                          </div>
                        )}

                        {msg.suggestedAction === 'box_and_bite' && onOpenBoxAndBite && (
                          <button
                            type="button"
                            onClick={() => {
                              onOpenChange(false);
                              onOpenBoxAndBite();
                            }}
                            className="mt-2.5 inline-flex h-10 cursor-pointer items-center gap-1.5 rounded-xl bg-[#38231E] px-3.5 text-xs font-bold text-[#FFF8EF] shadow-xs hover:bg-[#2A1915]"
                          >
                            <Briefcase className="size-3.5 text-[#C58B55]" aria-hidden="true" />
                            Open BOX &amp; BITE Corporate Gifting
                          </button>
                        )}

                        {msg.suggestedAction === 'list_business' && onOpenListBusiness && (
                          <button
                            type="button"
                            onClick={() => {
                              onOpenChange(false);
                              onOpenListBusiness();
                            }}
                            className="mt-2.5 inline-flex h-10 cursor-pointer items-center gap-1.5 rounded-xl bg-brand px-3.5 text-xs font-bold text-brand-foreground shadow-xs hover:bg-brand-hover"
                          >
                            <Store className="size-3.5" aria-hidden="true" />
                            List Your Business Free (2 Mins)
                          </button>
                        )}

                        {msg.suggestedAction === 'christmas_menu' && onJumpToChristmas && (
                          <button
                            type="button"
                            onClick={() => {
                              onOpenChange(false);
                              onJumpToChristmas();
                            }}
                            className="mt-2.5 inline-flex h-10 cursor-pointer items-center gap-1.5 rounded-xl bg-emerald-700 px-3.5 text-xs font-bold text-white shadow-xs hover:bg-emerald-800"
                          >
                            <Snowflake className="size-3.5 text-amber-200" aria-hidden="true" />
                            Explore Christmas Specials &amp; Menu
                          </button>
                        )}

                        {msg.checklist && msg.checklist.length > 0 && (
                          <div className="mt-3 w-full rounded-xl border border-border bg-background/80 p-3">
                            <p className="mb-1.5 text-xs font-semibold text-muted-foreground">
                              Action Checklist
                            </p>
                            <ul className="space-y-1.5">
                              {msg.checklist.map((step, idx) => (
                                <li
                                  key={idx}
                                  className="flex items-start gap-2 text-xs text-foreground"
                                >
                                  <CheckCircle2
                                    className="mt-0.5 size-3.5 shrink-0 text-emerald-500"
                                    aria-hidden="true"
                                  />
                                  <span>{step}</span>
                                </li>
                              ))}
                            </ul>
                          </div>
                        )}

                        {msg.role === 'assistant' && !msg.isError && msg.id !== 'welcome-planner' && (
                          <button
                            type="button"
                            onClick={() => openQuoteForMessage(msg)}
                            className="mt-2.5 inline-flex min-h-10 cursor-pointer items-center gap-1.5 rounded-xl border border-brand-border bg-brand-soft/80 px-3.5 py-2 text-xs font-bold text-brand transition-colors hover:bg-brand hover:text-brand-foreground"
                          >
                            <Megaphone className="size-3.5 shrink-0" aria-hidden="true" />
                            Get Vendor Quotes for This Plan
                          </button>
                        )}
                      </div>
                    );
                  })}

                  {renderInlineQuoteCard()}

                  {loading && (
                    <div className="flex items-center gap-2 rounded-xl border border-border bg-muted/50 px-3.5 py-2.5 text-xs text-muted-foreground">
                      <Loader2 className="size-4 animate-spin text-brand" aria-hidden="true" />
                      <span>Checking live menus, local bakers &amp; event packages…</span>
                    </div>
                  )}

                  {messages.length <= 1 && !loading && (
                    <div className="space-y-2 pt-2">
                      <p className="text-xs font-semibold text-muted-foreground">
                        Quick Ideas to Get Started
                      </p>
                      <div className="flex flex-col gap-1.5">
                        {quickPrompts.map((prompt) => (
                          <button
                            key={prompt}
                            type="button"
                            onClick={() => void sendMessage(prompt)}
                            className="cursor-pointer rounded-xl border border-border bg-background px-3 py-2.5 text-left text-xs font-medium text-foreground transition-colors hover:border-brand hover:bg-brand-soft/60"
                          >
                            “{prompt}”
                          </button>
                        ))}
                      </div>
                    </div>
                  )}
                </div>
              )}
            </div>

            {/* Chat Input Bar (only in Ask Concierge tab) */}
            {activeTab === 'chat' && (
              <form
                onSubmit={handleSubmitChat}
                className="border-t border-border bg-background p-3 pb-[max(0.75rem,env(safe-area-inset-bottom))]"
              >
                <div className="flex items-center gap-2">
                  <input
                    type="text"
                    value={input}
                    onChange={(e) => setInput(e.target.value)}
                    placeholder="Ask for eggless cakes, catering, decor, or tweak your plan…"
                    disabled={loading}
                    className="h-11 flex-1 rounded-xl border border-border bg-card px-3.5 text-sm text-foreground placeholder:text-muted-foreground focus:border-brand focus:outline-none disabled:opacity-60"
                  />
                  <button
                    type="submit"
                    disabled={loading || !input.trim()}
                    aria-label="Send message to Event Planner"
                    className="grid size-11 shrink-0 cursor-pointer place-items-center rounded-xl bg-brand text-brand-foreground shadow-sm transition-colors hover:bg-brand-hover disabled:cursor-not-allowed disabled:opacity-50"
                  >
                    <Send className="size-4" aria-hidden="true" />
                  </button>
                </div>
              </form>
            )}
          </aside>
        </div>
      )}
    </>
  );
}
