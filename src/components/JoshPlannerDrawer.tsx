import { FormEvent, useEffect, useMemo, useRef, useState } from 'react';
import type { User } from 'firebase/auth';
import {
  Briefcase,
  CheckCircle2,
  Crown,
  ExternalLink,
  Loader2,
  MapPin,
  Megaphone,
  MessageCircle,
  RotateCcw,
  Send,
  Snowflake,
  Sparkles,
  Store,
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

function getDefaultEventDateIso(daysAhead = 7): string {
  const d = new Date(Date.now() + daysAhead * 24 * 60 * 60 * 1000);
  return d.toISOString().slice(0, 10);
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
    locationLabel || (country && country !== 'All' ? country : 'your city');
  return [
    {
      id: 'welcome-planner',
      role: 'assistant',
      text: `Hi! Welcome to **Plan your Event** on FindMyBites × PimpMyParty. Tell me what you're celebrating or craving in **${locText}** (occasion, area, guests & budget) and I'll match you with real local bakers, caterers, party vendors & a complete checklist.`,
    },
  ];
}

function renderFormattedReply(text: string) {
  // Lightweight safe bold renderer (**bold**) without dangerouslySetInnerHTML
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
  const [messages, setMessages] = useState<ChatMessage[]>(() =>
    createInitialMessages(selectedCountry, userLocationLabel)
  );
  const [input, setInput] = useState('');
  const [loading, setLoading] = useState(false);
  const [collapsedOnScroll, setCollapsedOnScroll] = useState(false);
  const [quoteOpen, setQuoteOpen] = useState(false);
  const [quoteName, setQuoteName] = useState('');
  const [quotePhone, setQuotePhone] = useState('');
  const [quoteLocality, setQuoteLocality] = useState('');
  const [quoteDate, setQuoteDate] = useState(() => getDefaultEventDateIso(7));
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

  const publicVendors = useMemo(
    () => vendors.filter((v) => !v.isDemo),
    [vendors]
  );

  const quickPrompts = useMemo(
    () => buildQuickPrompts(selectedCountry, userLocationLabel),
    [selectedCountry, userLocationLabel]
  );

  useEffect(() => {
    if (scrollRef.current) {
      scrollRef.current.scrollTop = scrollRef.current.scrollHeight;
    }
  }, [messages, loading, isOpen]);

  useEffect(() => {
    if (!isOpen) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onOpenChange(false);
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [isOpen, onOpenChange]);

  const handleResetChat = () => {
    setMessages(createInitialMessages(selectedCountry, userLocationLabel));
    setInput('');
    setQuoteOpen(false);
    setQuoteError(null);
    setQuoteSuccess(null);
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
      // Feed ONLY active non-demo vendors with full menus, dietary tags, coverage & Christmas offers
      const vendorPayload = publicVendors
        .filter((v) => v.status !== 'paused' && v.status !== 'pending_review')
        .map((v) => ({
          id: v.id,
          name: v.name,
          slug: v.slug,
          bioHandle: getVendorBioHandle(v),
          marketplace: v.marketplace,
          category: v.category,
          area: v.area,
          city: v.city,
          state: v.state,
          country: v.country,
          allStatesCoverage: v.allStatesCoverage,
          serviceStates: v.serviceStates,
          serviceAreas: v.serviceAreas,
          planTier: v.planTier,
          startingPriceUsd: v.startingPriceUsd,
          rating: v.rating,
          reviewCount: v.reviewCount,
          tagline: v.tagline,
          specialties: v.specialties,
          christmasSpecial: v.christmasSpecial,
          christmasOffer: v.christmasOffer,
          products: (v.products || []).slice(0, 8).map((p) => ({
            name: p.name,
            priceUsd: p.priceUsd,
            unit: p.serves,
            foodType: p.foodType,
            dietaryTags: p.dietaryTags,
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

      const res = await fetch('/api/ai/event-planner', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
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

      const data = await res.json();
      if (!res.ok) {
        throw new Error(data.error || 'Could not reach the Event Planner right now.');
      }

      const aiMsg: ChatMessage = {
        id: `planner-${Date.now()}`,
        role: 'assistant',
        text: data.reply || 'Here is your personalized plan!',
        recommendedVendorIds: Array.isArray(data.recommendedVendorIds)
          ? data.recommendedVendorIds
          : [],
        estimatedBudget: data.estimatedBudget,
        checklist: Array.isArray(data.checklist) ? data.checklist : [],
        suggestedAction: data.suggestedAction || 'none',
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

  const handleSubmit = (e: FormEvent) => {
    e.preventDefault();
    void sendMessage(input);
  };

  return (
    <>
      {/* Compact floating launcher (desktop only — mobile bottom nav already has AI Plan) */}
      {!isOpen && !footerVisible && (
        <button
          type="button"
          onClick={() => onOpenChange(true)}
          aria-label="Open Plan your Event"
          title="Plan your Event"
          className={`fixed bottom-6 right-6 z-40 hidden cursor-pointer items-center justify-center rounded-full bg-gradient-to-r from-[#FF6B35] to-[#EC4899] text-xs font-semibold text-white shadow-lg transition-all duration-200 hover:scale-105 lg:inline-flex ${
            collapsedOnScroll ? 'size-10 p-0' : 'gap-1.5 px-3 py-2'
          }`}
        >
          <Sparkles className="size-4 shrink-0" aria-hidden="true" />
          {!collapsedOnScroll && (
            <span className="whitespace-nowrap">Plan your Event</span>
          )}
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
            className="flex h-[100dvh] w-full max-w-full flex-col border-l border-border bg-card text-card-foreground shadow-2xl sm:max-w-lg md:max-w-xl"
          >
            {/* Header */}
            <div className="flex items-center justify-between border-b border-border bg-gradient-to-r from-[#FF6B35]/10 to-[#EC4899]/10 px-4 py-3.5 sm:px-5 sm:py-4">
              <div className="flex min-w-0 items-center gap-2.5 sm:gap-3">
                <div className="grid size-10 shrink-0 place-items-center rounded-xl bg-gradient-to-br from-[#FF6B35] to-[#EC4899] text-white shadow-sm">
                  <Sparkles className="size-5" aria-hidden="true" />
                </div>
                <div className="min-w-0">
                  <div className="flex items-center gap-2">
                    <h2 className="truncate text-sm font-bold text-foreground sm:text-base">
                      Plan your Event
                    </h2>
                    <span className="inline-flex shrink-0 items-center gap-1 rounded-full bg-emerald-500/15 px-2 py-0.5 text-[10px] font-bold text-emerald-700 dark:text-emerald-300">
                      <span className="size-1.5 rounded-full bg-emerald-500" />
                      Live
                    </span>
                  </div>
                  <p className="truncate text-xs text-muted-foreground">
                    {userLocationLabel
                      ? `Local catalog · ${userLocationLabel}`
                      : selectedCountry && selectedCountry !== 'All'
                        ? `Local catalog · ${selectedCountry}`
                        : 'Cakes, brownies, catering, decor & corporate boxes'}
                  </p>
                </div>
              </div>
              <div className="flex items-center gap-1.5 shrink-0">
                <button
                  type="button"
                  onClick={handleResetChat}
                  aria-label="Reset conversation"
                  title="New chat"
                  className="grid size-11 cursor-pointer place-items-center rounded-lg border border-border text-muted-foreground hover:bg-accent hover:text-foreground sm:size-9"
                >
                  <RotateCcw className="size-4 sm:size-3.5" aria-hidden="true" />
                </button>
                <button
                  type="button"
                  onClick={() => onOpenChange(false)}
                  aria-label="Close Plan your Event"
                  className="grid size-11 cursor-pointer place-items-center rounded-lg border border-border text-muted-foreground hover:bg-accent hover:text-foreground sm:size-9"
                >
                  <X className="size-4" aria-hidden="true" />
                </button>
              </div>
            </div>

            {/* Messages */}
            <div ref={scrollRef} className="flex-1 space-y-4 overflow-y-auto p-4 sm:p-5">
              {messages.map((msg) => {
                const matchedVendors = (msg.recommendedVendorIds ?? [])
                  .map((id) => vendors.find((v) => v.id === id))
                  .filter((v): v is Vendor => Boolean(v));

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

                    {/* Budget badge */}
                    {msg.estimatedBudget && (
                      <div className="mt-2 inline-flex items-center gap-1.5 rounded-full border border-brand-border bg-brand-soft px-3 py-1 text-xs font-semibold text-brand-soft-foreground">
                        <span>Estimated Budget:</span>
                        <span className="font-mono font-bold">{msg.estimatedBudget}</span>
                      </div>
                    )}

                    {/* Recommended clickable vendor cards */}
                    {matchedVendors.length > 0 && (
                      <div className="mt-3 w-full space-y-2">
                        <p className="text-[11px] font-semibold uppercase tracking-wide text-muted-foreground">
                          Verified Local Matches
                        </p>
                        {matchedVendors
                          .filter((v) => !v.isDemo)
                          .map((v) => (
                          <div
                            key={v.id}
                            className="flex flex-col gap-2 rounded-xl border border-border bg-background p-2.5 transition-all hover:border-brand hover:shadow-sm"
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
                                className="size-13 shrink-0 rounded-lg object-cover"
                                width={640}
                                height={400}
                              />
                              <div className="min-w-0 flex-1">
                                <div className="flex flex-wrap items-center gap-1.5">
                                  <p className="truncate text-sm font-bold text-foreground">
                                    {v.name}
                                  </p>
                                  {hasActiveBusinessPlan(v) && (
                                    <span className="inline-flex shrink-0 items-center gap-0.5 rounded-full bg-brand px-1.5 py-0.5 text-[10px] font-extrabold text-brand-foreground">
                                      <Crown className="size-2.5" aria-hidden="true" />
                                      Featured partner
                                    </span>
                                  )}
                                  {v.reviewCount === 0 && (
                                    <span className="inline-flex shrink-0 items-center rounded-full bg-emerald-500/15 px-1.5 py-0.5 text-[10px] font-bold text-emerald-700 dark:text-emerald-300">
                                      New
                                    </span>
                                  )}
                                </div>
                                <p className="flex items-center gap-1 truncate text-xs text-muted-foreground">
                                  <MapPin className="size-3 shrink-0 text-brand" aria-hidden="true" />
                                  {v.area ? `${v.area}, ` : ''}
                                  {v.city}, {v.country}
                                </p>
                                <p className="mt-0.5 truncate text-xs font-semibold text-brand">
                                  {v.category} · From {formatMoney(v.startingPriceUsd, currency)}
                                </p>
                              </div>
                              <ExternalLink
                                className="size-4 shrink-0 text-muted-foreground"
                                aria-hidden="true"
                              />
                            </button>

                            <div className="grid grid-cols-2 gap-1.5 border-t border-border/60 pt-2">
                              <button
                                type="button"
                                onClick={() => {
                                  onSelectVendor(v);
                                  onOpenChange(false);
                                }}
                                className="inline-flex h-8 cursor-pointer items-center justify-center gap-1 rounded-lg border border-border bg-card px-2.5 text-[11px] font-bold text-foreground hover:border-brand hover:text-brand"
                              >
                                <Store className="size-3" aria-hidden="true" />
                                View Menu
                              </button>
                              {isVendorLeadModeActive(v, siteSettings) || !v.whatsappNumber ? (
                                <button
                                  type="button"
                                  onClick={() => {
                                    if (onGetQuote) {
                                      onOpenChange(false);
                                      onGetQuote(v, v.category);
                                    } else {
                                      onSelectVendor(v);
                                      onOpenChange(false);
                                    }
                                  }}
                                  className="inline-flex h-8 cursor-pointer items-center justify-center gap-1 rounded-lg bg-brand px-2.5 text-[11px] font-bold text-brand-foreground hover:bg-brand-hover"
                                >
                                  <MessageCircle className="size-3" aria-hidden="true" />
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
                                  className="inline-flex h-8 items-center justify-center gap-1 rounded-lg bg-[#25D366] px-2.5 text-[11px] font-bold text-white hover:bg-[#1ebe5d]"
                                >
                                  <MessageCircle className="size-3" aria-hidden="true" />
                                  WhatsApp
                                </a>
                              )}
                            </div>
                          </div>
                        ))}
                      </div>
                    )}

                    {/* Platform Quick Action CTA when relevant */}
                    {msg.suggestedAction === 'box_and_bite' && onOpenBoxAndBite && (
                      <button
                        type="button"
                        onClick={() => {
                          onOpenChange(false);
                          onOpenBoxAndBite();
                        }}
                        className="mt-2.5 inline-flex cursor-pointer items-center gap-1.5 rounded-xl bg-[#38231E] px-3.5 py-2 text-xs font-bold text-[#FFF8EF] shadow-xs hover:bg-[#2A1915]"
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
                        className="mt-2.5 inline-flex cursor-pointer items-center gap-1.5 rounded-xl bg-brand px-3.5 py-2 text-xs font-bold text-brand-foreground shadow-xs hover:bg-brand-hover"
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
                        className="mt-2.5 inline-flex cursor-pointer items-center gap-1.5 rounded-xl bg-emerald-700 px-3.5 py-2 text-xs font-bold text-white shadow-xs hover:bg-emerald-800"
                      >
                        <Snowflake className="size-3.5 text-amber-200" aria-hidden="true" />
                        Explore Christmas Specials &amp; Menu
                      </button>
                    )}

                    {/* Actionable checklist */}
                    {msg.checklist && msg.checklist.length > 0 && (
                      <div className="mt-3 w-full rounded-xl border border-border bg-background/80 p-3">
                        <p className="mb-1.5 text-[11px] font-semibold uppercase tracking-wide text-muted-foreground">
                          Your Action Checklist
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

                    {/* One-tap lead capture CTA on real AI replies */}
                    {msg.role === 'assistant' && !msg.isError && msg.id !== 'welcome-planner' && (
                      <button
                        type="button"
                        onClick={() => openQuoteForMessage(msg)}
                        className="mt-2.5 inline-flex min-h-11 cursor-pointer items-center gap-1.5 rounded-xl border border-brand-border bg-brand-soft/80 px-3.5 py-2 text-xs font-bold text-brand transition-colors hover:bg-brand hover:text-brand-foreground"
                      >
                        <Megaphone className="size-3.5 shrink-0" aria-hidden="true" />
                        Get Vendor Quotes for This Plan
                      </button>
                    )}
                  </div>
                );
              })}

              {/* Inline guest-friendly Quote Request Card */}
              {quoteOpen && (
                <div
                  ref={quoteCardRef}
                  className="rounded-2xl border border-brand-border bg-background p-4 shadow-sm"
                >
                  <div className="flex items-start justify-between gap-2">
                    <div>
                      <p className="text-sm font-extrabold text-foreground">
                        Get Vendor Quotes for This Plan
                      </p>
                      <p className="text-[11px] text-muted-foreground">
                        No sign-in needed. FindMyBites matches you with verified local vendors.
                      </p>
                    </div>
                    <button
                      type="button"
                      onClick={() => setQuoteOpen(false)}
                      aria-label="Close quote form"
                      className="grid size-11 shrink-0 cursor-pointer place-items-center rounded-lg border border-border text-muted-foreground hover:bg-accent hover:text-foreground sm:size-8"
                    >
                      <X className="size-4" aria-hidden="true" />
                    </button>
                  </div>

                  {quoteSuccess ? (
                    <div className="mt-3 rounded-xl border border-emerald-500/30 bg-emerald-500/10 p-3.5 text-xs text-foreground">
                      <div className="flex items-center gap-2 font-bold text-emerald-700 dark:text-emerald-300">
                        <CheckCircle2 className="size-4 shrink-0" aria-hidden="true" />
                        Ref: {quoteSuccess.reference}
                      </div>
                      <p className="mt-1 font-medium text-foreground">
                        Request received. We will match you with the right baker and they will reply
                        to you soon.
                      </p>
                    </div>
                  ) : (
                    <form onSubmit={(e) => void handleSubmitPlanQuote(e)} className="mt-3 space-y-2.5">
                      {/* Honeypot */}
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
                          <label htmlFor="planner-q-name" className="block text-[11px] font-semibold text-foreground">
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
                          <label htmlFor="planner-q-phone" className="block text-[11px] font-semibold text-foreground">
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
                            className="mt-1 h-11 w-full rounded-lg border border-border bg-card px-3 text-sm text-foreground focus:border-brand focus:outline-none"
                          />
                        </div>
                      </div>

                      <div className="grid grid-cols-1 gap-2 sm:grid-cols-3">
                        <div>
                          <label htmlFor="planner-q-locality" className="block text-[11px] font-semibold text-foreground">
                            Area / City *
                          </label>
                          <input
                            id="planner-q-locality"
                            type="text"
                            required
                            value={quoteLocality}
                            onChange={(e) => setQuoteLocality(e.target.value)}
                            placeholder="Jubilee Hills, Hyderabad"
                            className="mt-1 h-11 w-full rounded-lg border border-border bg-card px-3 text-sm text-foreground focus:border-brand focus:outline-none"
                          />
                        </div>
                        <div>
                          <label htmlFor="planner-q-date" className="block text-[11px] font-semibold text-foreground">
                            Event Date *
                          </label>
                          <input
                            id="planner-q-date"
                            type="date"
                            required
                            value={quoteDate}
                            onChange={(e) => setQuoteDate(e.target.value)}
                            className="mt-1 h-11 w-full rounded-lg border border-border bg-card px-3 font-mono text-xs text-foreground focus:border-brand focus:outline-none"
                          />
                        </div>
                        <div>
                          <label htmlFor="planner-q-budget" className="block text-[11px] font-semibold text-foreground">
                            Budget (₹, optional)
                          </label>
                          <input
                            id="planner-q-budget"
                            type="number"
                            min={0}
                            max={10000000}
                            value={quoteBudget}
                            onChange={(e) => setQuoteBudget(e.target.value)}
                            placeholder="e.g. 8000"
                            className="mt-1 h-11 w-full rounded-lg border border-border bg-card px-3 font-mono text-sm text-foreground focus:border-brand focus:outline-none"
                          />
                        </div>
                      </div>

                      <div>
                        <label htmlFor="planner-q-item" className="block text-[11px] font-semibold text-foreground">
                          What do you need? *
                        </label>
                        <textarea
                          id="planner-q-item"
                          rows={2}
                          required
                          maxLength={160}
                          value={quoteItem}
                          onChange={(e) => setQuoteItem(e.target.value)}
                          placeholder="e.g. Eggless birthday cake + brownies for 25 guests"
                          className="mt-1 w-full rounded-lg border border-border bg-card px-3 py-2 text-sm text-foreground focus:border-brand focus:outline-none"
                        />
                      </div>

                      <label className="flex cursor-pointer items-start gap-2.5 py-1 text-[11px] text-muted-foreground">
                        <input
                          type="checkbox"
                          checked={quoteConsent}
                          onChange={(e) => setQuoteConsent(e.target.checked)}
                          className="mt-0.5 size-4 shrink-0 accent-brand"
                        />
                        <span>
                          I agree to share these details with FindMyBites and the vendors it chooses
                          to respond to my request.{' '}
                          {onOpenPrivacyPolicy ? (
                            <button
                              type="button"
                              onClick={(e) => {
                                e.preventDefault();
                                onOpenPrivacyPolicy();
                              }}
                              className="cursor-pointer font-bold text-brand underline"
                            >
                              Privacy Policy (Quote requests)
                            </button>
                          ) : (
                            <a
                              href="/privacy#privacy-quote-requests"
                              className="font-bold text-brand underline"
                            >
                              Privacy Policy (Quote requests)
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
                            Sending Request…
                          </>
                        ) : (
                          <>
                            <Megaphone className="size-4" aria-hidden="true" />
                            Send Plan &amp; Get Quotes
                          </>
                        )}
                      </button>
                    </form>
                  )}
                </div>
              )}

              {loading && (
                <div className="flex items-center gap-2 rounded-xl border border-border bg-muted/50 px-3.5 py-2.5 text-xs text-muted-foreground">
                  <Loader2 className="size-4 animate-spin text-brand" aria-hidden="true" />
                  <span>Checking live menus, local bakers &amp; event packages…</span>
                </div>
              )}

              {/* Quick suggestion chips on initial view */}
              {messages.length <= 1 && !loading && (
                <div className="space-y-2 pt-2">
                  <p className="text-[11px] font-semibold uppercase tracking-wide text-muted-foreground">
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

            {/* Input bar */}
            <form
              onSubmit={handleSubmit}
              className="border-t border-border bg-background p-3 pb-[max(0.75rem,env(safe-area-inset-bottom))]"
            >
              <div className="flex items-center gap-2">
                <input
                  type="text"
                  value={input}
                  onChange={(e) => setInput(e.target.value)}
                  placeholder="Ask for eggless cakes, brownies, catering, decor…"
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
          </aside>
        </div>
      )}
    </>
  );
}
