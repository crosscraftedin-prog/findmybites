import { ChangeEvent, FormEvent, useEffect, useMemo, useState } from 'react';
import QRCode from 'qrcode';
import {
  AlertCircle,
  Cake,
  Calendar,
  Check,
  CheckCircle2,
  Clock,
  Copy,
  CreditCard,
  ExternalLink,
  Gift,
  ImagePlus,
  Loader2,
  MapPin,
  MessageCircle,
  QrCode,
  ShieldCheck,
  ShoppingBag,
  Smartphone,
  Store,
  Tag,
  Trash2,
  Truck,
  X,
} from 'lucide-react';
import {
  BookingEnquiry,
  CURRENCIES,
  CurrencyCode,
  DEFAULT_ORDERING_TIME_SLOTS,
  Vendor,
  VendorProduct,
  VendorPromoCode,
  buildWhatsAppUrl,
  formatMoney,
  isPaidPlanTier,
  sanitizeSafeHttpUrl,
} from '../data/vendors';
import {
  createDirectOrderInCloud,
  fetchVendorDailyOrderCounts,
} from '../services/firestoreService';
import {
  createRazorpayOrder,
  getStorefrontRazorpayEligibility,
  launchRazorpayOrderCheckout,
  verifyRazorpayOrder,
} from '../services/razorpayService';
import { compressImageFile } from '../utils/imageUpload';
import { getConfirmedAdvanceNoticeHours } from '../utils/vendorCatalogRules';
import { OrderConfirmationTicket } from './TactileStorefrontElements';
import { LiveOrderTrackerCard } from './LiveOrderTracker';

export interface DirectCheckoutItem {
  key: string;
  product: VendorProduct;
  displayName: string;
  unitPriceUsd: number;
  qty: number;
}

interface DirectOrderCheckoutModalProps {
  vendor: Vendor | null;
  items: DirectCheckoutItem[];
  currency: CurrencyCode;
  razorpayLive?: boolean;
  leadModeActive?: boolean;
  defaultCustomerName?: string;
  defaultCustomerContact?: string;
  onClose: () => void;
  onOrderPlaced: (order: BookingEnquiry) => void;
  onTrackWhatsAppClick?: (vendorId: string) => void;
}

type FulfillmentMode = 'delivery' | 'pickup';
type PaymentChoice = 'razorpay' | 'upi' | 'payment_link' | 'cod';

const CAKE_WEIGHT_OPTIONS = ['0.5 kg', '1 kg', '1.5 kg', '2 kg', '3 kg+'] as const;
const CAKE_FLAVOUR_OPTIONS = [
  'Belgian Chocolate',
  'Dutch Truffle',
  'Vanilla Bean',
  'Red Velvet',
  'Butterscotch',
  'Rasmalai',
  'Pineapple',
  'Lotus Biscoff',
  'Strawberry Cream',
  'Custom Flavour',
] as const;
const CAKE_TIER_OPTIONS = ['1 Tier', '2 Tiers', '3 Tiers'] as const;

function toLocalDateIso(d: Date): string {
  const year = d.getFullYear();
  const month = String(d.getMonth() + 1).padStart(2, '0');
  const day = String(d.getDate()).padStart(2, '0');
  return `${year}-${month}-${day}`;
}

function addDaysIso(iso: string, days: number): string {
  const [y, m, d] = iso.split('-').map(Number);
  const dt = new Date(y, (m || 1) - 1, d || 1);
  dt.setDate(dt.getDate() + days);
  return toLocalDateIso(dt);
}

function parseSlotStartHour24(slot: string): number | null {
  const match = /(\d{1,2})(?::(\d{2}))?\s*(AM|PM)/i.exec(slot);
  if (!match) return null;
  let hour = Number(match[1]);
  const mins = Number(match[2] || 0);
  const meridiem = match[3].toUpperCase();
  if (meridiem === 'PM' && hour < 12) hour += 12;
  if (meridiem === 'AM' && hour === 12) hour = 0;
  return hour + mins / 60;
}

function isSlotAvailableForDate(
  slot: string,
  selectedDateIso: string,
  advanceHours: number
): boolean {
  if (!selectedDateIso || advanceHours <= 0) return true;
  const earliest = new Date(Date.now() + advanceHours * 60 * 60 * 1000);
  const earliestIso = toLocalDateIso(earliest);
  if (selectedDateIso > earliestIso) return true;
  if (selectedDateIso < earliestIso) return false;
  const slotHour = parseSlotStartHour24(slot);
  if (slotHour === null) return true;
  const earliestHour = earliest.getHours() + earliest.getMinutes() / 60;
  return slotHour >= earliestHour;
}

function getMinOrderDateIso(advanceHours: number, slots: string[]): string {
  const target = new Date(Date.now() + Math.max(0, advanceHours) * 60 * 60 * 1000);
  const baseIso = toLocalDateIso(target);
  if (advanceHours > 0 && slots.length > 0) {
    const anySlotFits = slots.some((s) => isSlotAvailableForDate(s, baseIso, advanceHours));
    if (!anySlotFits) {
      return addDaysIso(baseIso, 1);
    }
  }
  return baseIso;
}

function buildCustomerWaHref(phoneRaw: string, message: string): string {
  let digits = phoneRaw.replace(/\D/g, '');
  if (digits.length === 10) digits = `91${digits}`;
  if (digits.length >= 10) {
    return `https://wa.me/${digits}?text=${encodeURIComponent(message)}`;
  }
  return `https://wa.me/?text=${encodeURIComponent(message)}`;
}

function triggerExternalWhatsApp(href: string) {
  try {
    const a = document.createElement('a');
    a.href = href;
    a.target = '_blank';
    a.rel = 'noopener noreferrer';
    document.body.appendChild(a);
    a.click();
    document.body.removeChild(a);
  } catch {
    // User can always tap the explicit WhatsApp button in the confirmation modal
  }
}

export function DirectOrderCheckoutModal({
  vendor,
  items,
  currency,
  razorpayLive = false,
  leadModeActive = false,
  defaultCustomerName = '',
  defaultCustomerContact = '',
  onClose,
  onOrderPlaced,
  onTrackWhatsAppClick,
}: DirectOrderCheckoutModalProps) {
  const cfg = vendor?.orderingConfig;
  const isPaidVendor = Boolean(vendor && isPaidPlanTier(vendor.planTier));
  const deliveryAllowed = cfg?.deliveryEnabled !== false;
  const pickupAllowed = cfg?.pickupEnabled !== false;
  const hasUpi = !leadModeActive && Boolean(cfg?.upiId && cfg.upiId.trim());
  const safePaymentLink =
    !leadModeActive && cfg?.paymentLinkUrl
      ? sanitizeSafeHttpUrl(cfg.paymentLinkUrl)
      : null;
  const codAllowed = cfg?.codEnabled !== false || (!hasUpi && !safePaymentLink);

  const blockedDates = useMemo(
    () => (isPaidVendor && Array.isArray(cfg?.blockedDates) ? cfg.blockedDates : []),
    [isPaidVendor, cfg?.blockedDates]
  );
  const maxOrdersPerDay = isPaidVendor && cfg?.maxOrdersPerDay && cfg.maxOrdersPerDay > 0
    ? cfg.maxOrdersPerDay
    : 0;

  const isCakeContext = useMemo(() => {
    if (!vendor) return false;
    const hay = `${vendor.category} ${items.map((i) => i.displayName).join(' ')}`.toLowerCase();
    return /(cake|baker|bento|pastry|cupcake|tier|fondant|brownie)/i.test(hay);
  }, [vendor, items]);

  const timeSlots = useMemo(
    () => (cfg?.timeSlots && cfg.timeSlots.length > 0 ? cfg.timeSlots : DEFAULT_ORDERING_TIME_SLOTS),
    [cfg?.timeSlots]
  );

  const requiredAdvanceHours = useMemo(() => {
    const storeHours = getConfirmedAdvanceNoticeHours(cfg) ?? 0;
    const itemMax = items.reduce((max, i) => Math.max(max, i.product.advanceHours ?? 0), 0);
    return Math.max(storeHours, itemMax);
  }, [cfg, items]);

  const minDateIso = useMemo(
    () => getMinOrderDateIso(requiredAdvanceHours, timeSlots),
    [requiredAdvanceHours, timeSlots]
  );

  const [dailyOrderCounts, setDailyOrderCounts] = useState<Record<string, number>>({});
  const [fulfillment, setFulfillment] = useState<FulfillmentMode>(
    deliveryAllowed ? 'delivery' : 'pickup'
  );
  const [orderDate, setOrderDate] = useState(minDateIso);
  const [timeSlot, setTimeSlot] = useState(timeSlots[0] || DEFAULT_ORDERING_TIME_SLOTS[0]);
  const [customerName, setCustomerName] = useState(defaultCustomerName);
  const [customerPhone, setCustomerPhone] = useState(defaultCustomerContact);
  const [whatsappOptIn, setWhatsappOptIn] = useState(false);
  const [whatsappMarketingOptIn, setWhatsappMarketingOptIn] = useState(false);
  const [deliveryAddress, setDeliveryAddress] = useState('');
  const [cakeMessage, setCakeMessage] = useState('');

  // PART 5: Custom Cake Order Form state (Business Plan)
  const [includeCustomCakeForm, setIncludeCustomCakeForm] = useState(false);
  const [cakeWeight, setCakeWeight] = useState<string>('1 kg');
  const [cakeFlavour, setCakeFlavour] = useState<string>('Belgian Chocolate');
  const [cakeEggless, setCakeEggless] = useState<boolean>(true);
  const [cakeTiers, setCakeTiers] = useState<string>('1 Tier');
  const [cakeRefPhotoDataUrl, setCakeRefPhotoDataUrl] = useState<string>('');
  const [cakeRefPhotoUploading, setCakeRefPhotoUploading] = useState(false);

  const [promoInput, setPromoInput] = useState('');
  const [appliedPromo, setAppliedPromo] = useState<VendorPromoCode | null>(null);
  const [promoError, setPromoError] = useState<string | null>(null);
  const [razorpayAvailable, setRazorpayAvailable] = useState(false);
  const [razorpayMode, setRazorpayMode] = useState<'test' | 'live'>('test');
  const [paymentChoice, setPaymentChoice] = useState<PaymentChoice>(
    hasUpi ? 'upi' : safePaymentLink ? 'payment_link' : 'cod'
  );
  const [submitting, setSubmitting] = useState(false);
  const [verifyingRazorpay, setVerifyingRazorpay] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [confirmedOrder, setConfirmedOrder] = useState<{
    order: BookingEnquiry;
    vendorWhatsapp?: string;
    upiUri?: string;
    whatsappMessage: string;
    customerWhatsappMessage: string;
    customerWaHref: string;
    totalFormatted: string;
    advanceFormatted?: string;
    balanceFormatted?: string;
    advancePercent?: number;
    payNowFormatted: string;
    razorpay?: {
      orderId: string;
      razorpayOrderId: string;
      keyId: string;
      amountPaise: number;
      mode: 'test' | 'live';
      paid: boolean;
      razorpayPaymentId?: string;
      statusMessage?: string;
    };
  } | null>(null);
  const [upiQrDataUrl, setUpiQrDataUrl] = useState<string>('');
  const [copiedUpi, setCopiedUpi] = useState(false);
  const [copiedCustomerMsg, setCopiedCustomerMsg] = useState(false);

  const findNextAvailableDate = useMemo(
    () => (startIso: string, counts: Record<string, number>) => {
      if (!isPaidVendor) return startIso;
      for (let i = 0; i < 60; i += 1) {
        const candidate = addDaysIso(startIso, i);
        const isBlocked = blockedDates.includes(candidate);
        const isFull = maxOrdersPerDay > 0 && (counts[candidate] || 0) >= maxOrdersPerDay;
        if (!isBlocked && !isFull) return candidate;
      }
      return startIso;
    },
    [isPaidVendor, blockedDates, maxOrdersPerDay]
  );

  useEffect(() => {
    if (!vendor) return;
    setFulfillment(deliveryAllowed ? 'delivery' : 'pickup');
    setOrderDate(findNextAvailableDate(minDateIso, {}));
    setIncludeCustomCakeForm(isPaidVendor && isCakeContext);
    setCakeWeight('1 kg');
    setCakeFlavour('Belgian Chocolate');
    setCakeEggless(true);
    setCakeTiers('1 Tier');
    setCakeRefPhotoDataUrl('');
    setPaymentChoice(hasUpi ? 'upi' : safePaymentLink ? 'payment_link' : 'cod');
    setRazorpayAvailable(false);
    setAppliedPromo(null);
    setPromoInput('');
    setPromoError(null);
    setError(null);
    setConfirmedOrder(null);
    setUpiQrDataUrl('');

    let active = true;
    if (isPaidVendor && (maxOrdersPerDay > 0 || blockedDates.length > 0)) {
      fetchVendorDailyOrderCounts(vendor.id)
        .then((counts) => {
          if (!active) return;
          setDailyOrderCounts(counts);
          setOrderDate((prev) => {
            const blocked = blockedDates.includes(prev);
            const full = maxOrdersPerDay > 0 && (counts[prev] || 0) >= maxOrdersPerDay;
            return blocked || full ? findNextAvailableDate(minDateIso, counts) : prev;
          });
        })
        .catch(() => undefined);
    } else {
      setDailyOrderCounts({});
    }

    if (razorpayLive) {
      getStorefrontRazorpayEligibility(vendor.id)
        .then((res) => {
          if (!active) return;
          if (res.razorpayAvailable && res.configured) {
            setRazorpayAvailable(true);
            setRazorpayMode(res.mode);
            setPaymentChoice('razorpay');
          }
        })
        .catch(() => {
          // Keep existing direct UPI / COD options if check fails
        });
    } else {
      setRazorpayAvailable(false);
    }
    return () => {
      active = false;
    };
  }, [
    vendor,
    razorpayLive,
    deliveryAllowed,
    minDateIso,
    hasUpi,
    safePaymentLink,
    isPaidVendor,
    isCakeContext,
    maxOrdersPerDay,
    blockedDates,
    findNextAvailableDate,
  ]);

  const availableTimeSlots = useMemo(
    () => timeSlots.filter((slot) => isSlotAvailableForDate(slot, orderDate, requiredAdvanceHours)),
    [timeSlots, orderDate, requiredAdvanceHours]
  );

  useEffect(() => {
    if (availableTimeSlots.length > 0 && !availableTimeSlots.includes(timeSlot)) {
      setTimeSlot(availableTimeSlots[0]);
    }
  }, [availableTimeSlots, timeSlot]);

  const isSelectedDateBlocked = isPaidVendor && blockedDates.includes(orderDate);
  const selectedDateOrderCount = dailyOrderCounts[orderDate] || 0;
  const isSelectedDateFull =
    isPaidVendor && maxOrdersPerDay > 0 && selectedDateOrderCount >= maxOrdersPerDay;
  const remainingSlotsToday =
    isPaidVendor && maxOrdersPerDay > 0
      ? Math.max(0, maxOrdersPerDay - selectedDateOrderCount)
      : null;
  const isDateUnavailable =
    isSelectedDateBlocked || isSelectedDateFull || availableTimeSlots.length === 0;

  useEffect(() => {
    if (!vendor) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [vendor, onClose]);

  const activePromos = useMemo(
    () => (cfg?.promoCodes || []).filter((p) => p.active !== false && p.code),
    [cfg?.promoCodes]
  );

  const subtotalUsd = useMemo(
    () => items.reduce((sum, item) => sum + item.unitPriceUsd * item.qty, 0),
    [items]
  );

  const deliveryFeeUsd = useMemo(() => {
    if (fulfillment !== 'delivery') return 0;
    const baseFee = cfg?.deliveryFeeUsd ?? 0;
    if (baseFee <= 0) return 0;
    if (cfg?.freeDeliveryAboveUsd && subtotalUsd >= cfg.freeDeliveryAboveUsd) return 0;
    return baseFee;
  }, [fulfillment, cfg?.deliveryFeeUsd, cfg?.freeDeliveryAboveUsd, subtotalUsd]);

  const discountUsd = useMemo(() => {
    if (!appliedPromo) return 0;
    if (appliedPromo.minOrderUsd && subtotalUsd < appliedPromo.minOrderUsd) return 0;
    if (appliedPromo.type === 'percent') {
      return Number(((subtotalUsd * Math.min(80, appliedPromo.value)) / 100).toFixed(2));
    }
    return Math.min(subtotalUsd, appliedPromo.value);
  }, [appliedPromo, subtotalUsd]);

  const grandTotalUsd = Math.max(0, Number((subtotalUsd + deliveryFeeUsd - discountUsd).toFixed(2)));
  const grandTotalLocal = Math.round(grandTotalUsd * (CURRENCIES[currency]?.rate || 1));

  // PART 3: Advance Payment calculation (Business Plan only)
  const advancePercent =
    isPaidVendor && cfg?.advancePaymentEnabled
      ? Math.max(10, Math.min(90, Math.round(cfg.advancePercent || 30)))
      : 0;
  const advanceRequired =
    advancePercent > 0 &&
    (includeCustomCakeForm || isCakeContext || Boolean(cakeMessage.trim())) &&
    (hasUpi || Boolean(safePaymentLink) || razorpayAvailable);
  const advanceDueUsd = advanceRequired
    ? Number(((grandTotalUsd * advancePercent) / 100).toFixed(2))
    : 0;
  const balanceDueUsd = advanceRequired
    ? Math.max(0, Number((grandTotalUsd - advanceDueUsd).toFixed(2)))
    : paymentChoice === 'cod'
      ? grandTotalUsd
      : 0;
  const payNowUsd = advanceRequired ? advanceDueUsd : grandTotalUsd;
  const payNowLocal = Math.max(1, Math.round(payNowUsd * (CURRENCIES[currency]?.rate || 1)));
  const payNowInr = Math.max(1, Math.round(payNowUsd * (CURRENCIES.INR?.rate || 84)));
  const grandTotalInr = Math.max(1, Math.round(grandTotalUsd * (CURRENCIES.INR?.rate || 84)));

  useEffect(() => {
    if (advanceRequired && paymentChoice === 'cod') {
      setPaymentChoice(razorpayAvailable ? 'razorpay' : hasUpi ? 'upi' : 'payment_link');
    }
  }, [advanceRequired, paymentChoice, razorpayAvailable, hasUpi]);

  useEffect(() => {
    if (!confirmedOrder?.upiUri) {
      setUpiQrDataUrl('');
      return;
    }
    let active = true;
    QRCode.toDataURL(confirmedOrder.upiUri, {
      width: 240,
      margin: 2,
      color: { dark: '#111111', light: '#ffffff' },
    })
      .then((url) => {
        if (active) setUpiQrDataUrl(url);
      })
      .catch(() => {
        if (active) setUpiQrDataUrl('');
      });
    return () => {
      active = false;
    };
  }, [confirmedOrder?.upiUri]);

  if (!vendor || items.length === 0) return null;

  const handleCakeRefPhotoChange = async (e: ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    setCakeRefPhotoUploading(true);
    try {
      const dataUrl = await compressImageFile(file, {
        maxWidth: 720,
        maxHeight: 720,
        quality: 0.72,
        maxChars: 160_000,
      });
      setCakeRefPhotoDataUrl(dataUrl);
    } catch {
      setError('Could not process that reference photo. Please choose a smaller JPG or PNG image.');
    } finally {
      setCakeRefPhotoUploading(false);
      e.target.value = '';
    }
  };

  const handleApplyPromo = (rawCode?: string) => {
    const clean = (rawCode ?? promoInput).trim().toUpperCase();
    setPromoError(null);
    if (!clean) {
      setAppliedPromo(null);
      return;
    }
    const found = activePromos.find((p) => p.code.toUpperCase() === clean);
    if (!found) {
      setAppliedPromo(null);
      setPromoError(`Promo code "${clean}" is not valid for ${vendor.name}.`);
      return;
    }
    if (found.minOrderUsd && subtotalUsd < found.minOrderUsd) {
      setAppliedPromo(null);
      setPromoError(
        `Minimum order of ${formatMoney(found.minOrderUsd, currency)} required for ${found.code}.`
      );
      return;
    }
    setPromoInput(found.code);
    setAppliedPromo(found);
  };

  const handlePlaceOrder = async (e: FormEvent) => {
    e.preventDefault();
    setError(null);
    if (isSelectedDateBlocked) {
      setError(`${vendor.name} is closed on ${orderDate} (holiday). Please choose another date.`);
      return;
    }
    if (isSelectedDateFull) {
      setError(`All ${maxOrdersPerDay} orders for ${orderDate} are booked. Please choose another date.`);
      return;
    }
    if (availableTimeSlots.length === 0) {
      setError(`No time slots are available on ${orderDate} with the ${requiredAdvanceHours}h notice requirement. Please pick a later date.`);
      return;
    }
    if (!customerName.trim() || !customerPhone.trim()) {
      setError('Please enter your name and WhatsApp / phone number.');
      return;
    }
    if (fulfillment === 'delivery' && !deliveryAddress.trim()) {
      setError('Please enter your delivery address.');
      return;
    }

    setSubmitting(true);
    const randomCode = Math.floor(1000 + Math.random() * 9000);
    const reference = `ORD-${randomCode}`;
    const totalQty = items.reduce((s, i) => s + i.qty, 0);
    const itemsSummary = items
      .map((i) => `${i.qty}× ${i.displayName} (${formatMoney(i.unitPriceUsd * i.qty, currency)})`)
      .join(', ');

    const totalFormatted = formatMoney(grandTotalUsd, currency);
    const advanceFormatted = advanceRequired ? formatMoney(advanceDueUsd, currency) : undefined;
    const balanceFormatted = formatMoney(balanceDueUsd, currency);
    const payNowFormatted = formatMoney(payNowUsd, currency);

    const paymentLabel =
      paymentChoice === 'razorpay'
        ? advanceRequired
          ? `Advance (${advancePercent}% · ${advanceFormatted}) via Razorpay`
          : 'Online Payment · Razorpay (UPI / Cards / NetBanking)'
        : paymentChoice === 'upi'
          ? advanceRequired
            ? `Advance (${advancePercent}% · ${advanceFormatted}) via Direct UPI (${cfg?.upiId})`
            : `Direct UPI (${cfg?.upiId})`
          : paymentChoice === 'payment_link'
            ? advanceRequired
              ? `Advance (${advancePercent}% · ${advanceFormatted}) via Payment Link`
              : 'Online Payment Link'
            : fulfillment === 'delivery'
              ? 'Pay on Delivery'
              : 'Pay on Pickup';

    if (paymentChoice === 'razorpay' && customerPhone.replace(/\D/g, '').length < 10) {
      setError('Please enter a valid 10-digit Indian mobile number for Razorpay online payment.');
      setSubmitting(false);
      return;
    }

    const customCakeSummary =
      isPaidVendor && includeCustomCakeForm
        ? [
            cakeWeight,
            cakeFlavour,
            cakeEggless ? '100% Eggless' : 'With Egg',
            cakeTiers,
            cakeRefPhotoDataUrl ? 'Ref Photo attached' : '',
          ]
            .filter(Boolean)
            .join(' · ')
        : '';

    const structuredNotes = [
      `Type: ${fulfillment === 'delivery' ? 'Delivery' : 'Self Pickup'}`,
      `Slot: ${orderDate} · ${timeSlot}`,
      fulfillment === 'delivery'
        ? `Address: ${deliveryAddress.trim()}`
        : `Pickup at: ${vendor.area}, ${vendor.city}`,
      customCakeSummary ? `Custom Cake: ${customCakeSummary}` : '',
      cakeMessage.trim() ? `Message on Cake: ${cakeMessage.trim()}` : '',
      appliedPromo ? `Promo Applied: ${appliedPromo.code} (-${formatMoney(discountUsd, currency)})` : '',
      advanceRequired && advanceFormatted
        ? `Advance Paid: ${advanceFormatted} (${advancePercent}%) | Balance Due: ${balanceFormatted}`
        : paymentChoice === 'cod'
          ? `Balance Due: ${totalFormatted}`
          : `Advance Paid: ${totalFormatted} (100%) | Balance Due: ${formatMoney(0, currency)}`,
      `Payment: ${paymentLabel}`,
      `Items: ${itemsSummary}`,
    ]
      .filter(Boolean)
      .join(' | ');

    const draftOrder: BookingEnquiry = {
      id: `ord-${Date.now()}-${randomCode}`,
      reference,
      vendorId: vendor.id,
      vendorName: vendor.name,
      vendorCity: vendor.city,
      vendorCategory: vendor.category,
      packageName:
        items.length === 1
          ? `${items[0].qty}× ${items[0].displayName}`
          : `${totalQty} items · ${items[0].displayName} +${items.length - 1} more`,
      estimatedUsd: grandTotalUsd,
      eventDate: orderDate,
      guests: totalQty,
      customerName: customerName.trim(),
      customerEmail: customerPhone.trim(),
      notes: structuredNotes,
      createdAt: new Date().toLocaleDateString('en-US', {
        month: 'short',
        day: 'numeric',
        year: 'numeric',
      }),
      status: 'New Order',
    };

    let savedOrder: BookingEnquiry & { postOrderVendorWhatsapp?: string } = draftOrder;
    try {
      savedOrder = await createDirectOrderInCloud(draftOrder, vendor.ownerId, {
        items: items.map((i) => ({
          productId: i.product.id,
          variantLabel: i.displayName.includes(' · ')
            ? i.displayName.split(' · ').slice(1).join(' · ')
            : undefined,
          qty: i.qty,
        })),
        fulfillment,
        timeSlot,
        promoCode: appliedPromo?.code,
        customerPhone: customerPhone.trim(),
        whatsappOptIn,
        whatsappMarketingOptIn,
      });
    } catch (cloudErr) {
      const msg = cloudErr instanceof Error ? cloudErr.message : '';
      if (/closed on|slots for|holiday|booked|advance|lead time|promo|expired|minimum|rate limit|too many/i.test(msg)) {
        setError(msg);
        setSubmitting(false);
        return;
      }
      // Fallback to local order receipt if demo vendor or offline
    }
    const postOrderVendor = savedOrder.postOrderVendorWhatsapp
      ? { ...vendor, whatsappNumber: savedOrder.postOrderVendorWhatsapp }
      : vendor;

    const upiUri =
      paymentChoice === 'upi' && cfg?.upiId
        ? `upi://pay?pa=${encodeURIComponent(cfg.upiId)}&pn=${encodeURIComponent(
            cfg.upiPayeeName || vendor.name
          )}&am=${encodeURIComponent(String(payNowLocal))}&cu=INR&tn=${encodeURIComponent(
            `${advanceRequired ? `Advance ${advancePercent}% ` : ''}Order ${savedOrder.reference} - ${vendor.name}`
          )}`
        : undefined;

    const buildWaMessage = (paymentLine: string) =>
      [
        `🛍️ *NEW DIRECT ORDER #${savedOrder.reference}*`,
        `Store: ${vendor.name} (${vendor.city})`,
        ``,
        `*Items:*`,
        ...items.map(
          (i) => `• ${i.qty}× ${i.displayName} — ${formatMoney(i.unitPriceUsd * i.qty, currency)}`
        ),
        ...(customCakeSummary ? [``, `*Custom Cake Specs:* ${customCakeSummary}`] : []),
        ...(cakeMessage.trim() ? [`*Message on Cake:* "${cakeMessage.trim()}"`] : []),
        ...(cakeRefPhotoDataUrl ? [`*Reference Photo:* Sharing in this WhatsApp chat`] : []),
        ``,
        ...(deliveryFeeUsd > 0 ? [`Delivery Fee: ${formatMoney(deliveryFeeUsd, currency)}`] : []),
        ...(discountUsd > 0 && appliedPromo
          ? [`Promo (${appliedPromo.code}): -${formatMoney(discountUsd, currency)}`]
          : []),
        `*Order Total: ${totalFormatted}*`,
        ...(advanceRequired && advanceFormatted
          ? [
              `*Advance (${advancePercent}%): ${advanceFormatted}*`,
              `*Balance Due: ${balanceFormatted}*`,
            ]
          : [`*Balance Due: ${balanceFormatted}*`]),
        ``,
        `Fulfillment: ${fulfillment === 'delivery' ? 'Delivery' : 'Self Pickup'}`,
        `Date & Slot: ${orderDate} (${timeSlot})`,
        ...(fulfillment === 'delivery' ? [`Address: ${deliveryAddress.trim()}`] : []),
        `Payment: ${paymentLine}`,
        `Customer: ${customerName.trim()} (${customerPhone.trim()})`,
      ].join('\n');

    const buildCustomerConfirmationMessage = (balanceText: string) =>
      [
        `✅ *Order Confirmed — #${savedOrder.reference}*`,
        `Hi ${customerName.trim()}, your order with *${vendor.name}* (${vendor.city}) has been placed!`,
        ``,
        `*Items:* ${itemsSummary}`,
        ...(customCakeSummary ? [`*Custom Cake:* ${customCakeSummary}`] : []),
        ...(cakeMessage.trim() ? [`*Message on Cake:* "${cakeMessage.trim()}"`] : []),
        `*Date & Time Slot:* ${orderDate} · ${timeSlot}`,
        `*Fulfillment:* ${fulfillment === 'delivery' ? `Delivery (${deliveryAddress.trim()})` : `Self Pickup (${vendor.area}, ${vendor.city})`}`,
        `*Order Total:* ${totalFormatted}`,
        ...(advanceRequired && advanceFormatted
          ? [`*Advance (${advancePercent}%):* ${advanceFormatted}`]
          : []),
        `*Balance Due:* ${balanceText}`,
      ].join('\n');

    const customerConfirmationText = buildCustomerConfirmationMessage(balanceFormatted);
    const customerWaHref = buildCustomerWaHref(customerPhone.trim(), customerConfirmationText);

    if (paymentChoice === 'razorpay') {
      try {
        const pgOrder = await createRazorpayOrder({
          source: 'storefront',
          vendorId: vendor.id,
          vendorName: vendor.name,
          bookingId: savedOrder.id,
          orderRef: savedOrder.reference,
          items: items.map((i) => ({
            productId: i.product.id,
            variantLabel: i.displayName.includes(' · ')
              ? i.displayName.split(' · ').slice(1).join(' · ')
              : undefined,
            qty: i.qty,
          })),
          fulfillment,
          promoCode: appliedPromo?.code,
          applyAdvance: advanceRequired,
          customerName: customerName.trim(),
          customerPhone: customerPhone.trim(),
          note: `${vendor.name} ${advanceRequired ? `Advance (${advancePercent}%) ` : ''}Order ${savedOrder.reference}`,
        });

        onOrderPlaced(savedOrder);

        const baseReceipt = {
          order: savedOrder,
          vendorWhatsapp: postOrderVendor.whatsappNumber,
          whatsappMessage: buildWaMessage(`Razorpay Online Pending (${pgOrder.razorpayOrderId})`),
          customerWhatsappMessage: customerConfirmationText,
          customerWaHref,
          totalFormatted,
          advanceFormatted,
          balanceFormatted,
          advancePercent: advanceRequired ? advancePercent : undefined,
          payNowFormatted,
          razorpay: {
            orderId: pgOrder.orderId,
            razorpayOrderId: pgOrder.razorpayOrderId,
            keyId: pgOrder.keyId,
            amountPaise: pgOrder.amountPaise,
            mode: pgOrder.mode,
            paid: false,
            statusMessage: 'Opening Razorpay checkout…',
          },
        };
        setConfirmedOrder(baseReceipt);
        setSubmitting(false);

        const checkoutRes = await launchRazorpayOrderCheckout({
          keyId: pgOrder.keyId,
          razorpayOrderId: pgOrder.razorpayOrderId,
          amountPaise: pgOrder.amountPaise,
          currency: pgOrder.currency,
          name: vendor.name,
          description: `Order #${savedOrder.reference}`,
          customerName: customerName.trim(),
          customerPhone: customerPhone.replace(/\D/g, '').slice(-10),
        });

        if (checkoutRes.error) {
          setConfirmedOrder((prev) =>
            prev?.razorpay
              ? {
                  ...prev,
                  razorpay: {
                    ...prev.razorpay,
                    statusMessage: checkoutRes.error,
                  },
                }
              : prev
          );
          return;
        }

        if (checkoutRes.cancelled) {
          setConfirmedOrder((prev) =>
            prev?.razorpay
              ? {
                  ...prev,
                  razorpay: {
                    ...prev.razorpay,
                    statusMessage: 'Checkout closed. Tap Pay Now below to complete payment.',
                  },
                }
              : prev
          );
          return;
        }

        if (checkoutRes.completed) {
          setVerifyingRazorpay(true);
          try {
            const verifyRes = await verifyRazorpayOrder({
              orderId: pgOrder.orderId,
              razorpayOrderId: checkoutRes.razorpay_order_id || pgOrder.razorpayOrderId,
              razorpayPaymentId: checkoutRes.razorpay_payment_id,
              razorpaySignature: checkoutRes.razorpay_signature,
            });
            setConfirmedOrder((prev) =>
              prev?.razorpay
                ? {
                    ...prev,
                    order: verifyRes.paid ? { ...prev.order, status: 'Accepted' } : prev.order,
                    whatsappMessage: verifyRes.paid
                      ? buildWaMessage(
                          `PAID Online via Razorpay (${verifyRes.razorpayPaymentId || pgOrder.razorpayOrderId})`
                        )
                      : prev.whatsappMessage,
                    razorpay: {
                      ...prev.razorpay,
                      paid: verifyRes.paid,
                      razorpayPaymentId: verifyRes.razorpayPaymentId || prev.razorpay.razorpayPaymentId,
                      statusMessage: verifyRes.message,
                    },
                  }
                : prev
            );
          } catch (vErr) {
            setConfirmedOrder((prev) =>
              prev?.razorpay
                ? {
                    ...prev,
                    razorpay: {
                      ...prev.razorpay,
                      statusMessage:
                        vErr instanceof Error ? vErr.message : 'Tap "Verify Payment" to refresh status.',
                    },
                  }
                : prev
            );
          } finally {
            setVerifyingRazorpay(false);
          }
        }
        return;
      } catch (rzpErr) {
        setError(
          rzpErr instanceof Error
            ? rzpErr.message
            : 'Could not start Razorpay checkout. Try again or pick another payment method.'
        );
        setSubmitting(false);
        return;
      }
    }

    onOrderPlaced(savedOrder);

    const vendorWaMessage = buildWaMessage(paymentLabel);
    setConfirmedOrder({
      order: savedOrder,
      vendorWhatsapp: postOrderVendor.whatsappNumber,
      upiUri,
      whatsappMessage: vendorWaMessage,
      customerWhatsappMessage: customerConfirmationText,
      customerWaHref,
      totalFormatted,
      advanceFormatted,
      balanceFormatted,
      advancePercent: advanceRequired ? advancePercent : undefined,
      payNowFormatted,
    });
    setSubmitting(false);

    // PART 4: Pre-filled WhatsApp alert to vendor on order placement (for Business Plan direct orders)
    if (isPaidVendor && !upiUri) {
      triggerExternalWhatsApp(buildWhatsAppUrl(postOrderVendor, vendorWaMessage));
      onTrackWhatsAppClick?.(vendor.id);
    }
  };

  const handleRetryRazorpayPayment = async () => {
    if (!confirmedOrder?.razorpay) return;
    setError(null);
    const { keyId, razorpayOrderId, amountPaise, orderId } = confirmedOrder.razorpay;
    try {
      const checkoutRes = await launchRazorpayOrderCheckout({
        keyId,
        razorpayOrderId,
        amountPaise,
        currency: 'INR',
        name: vendor.name,
        description: `Order #${confirmedOrder.order.reference}`,
        customerName: customerName.trim(),
        customerPhone: customerPhone.replace(/\D/g, '').slice(-10),
      });
      if (checkoutRes.error) {
        setConfirmedOrder((prev) =>
          prev?.razorpay
            ? { ...prev, razorpay: { ...prev.razorpay, statusMessage: checkoutRes.error } }
            : prev
        );
        return;
      }
      if (checkoutRes.completed) {
        await handleVerifyRazorpayPayment(orderId, {
          razorpayOrderId: checkoutRes.razorpay_order_id || razorpayOrderId,
          razorpayPaymentId: checkoutRes.razorpay_payment_id,
          razorpaySignature: checkoutRes.razorpay_signature,
        });
      }
    } catch (err) {
      setConfirmedOrder((prev) =>
        prev?.razorpay
          ? {
              ...prev,
              razorpay: {
                ...prev.razorpay,
                statusMessage: err instanceof Error ? err.message : 'Unable to launch Razorpay checkout.',
              },
            }
          : prev
      );
    }
  };

  const handleVerifyRazorpayPayment = async (
    orderIdOverride?: string,
    rzpPayload?: {
      razorpayOrderId?: string;
      razorpayPaymentId?: string;
      razorpaySignature?: string;
    }
  ) => {
    const orderId = orderIdOverride || confirmedOrder?.razorpay?.orderId;
    if (!orderId) return;
    setVerifyingRazorpay(true);
    try {
      const verifyRes = await verifyRazorpayOrder({
        orderId,
        razorpayOrderId: rzpPayload?.razorpayOrderId || confirmedOrder?.razorpay?.razorpayOrderId,
        razorpayPaymentId: rzpPayload?.razorpayPaymentId,
        razorpaySignature: rzpPayload?.razorpaySignature,
      });
      setConfirmedOrder((prev) =>
        prev?.razorpay
          ? {
              ...prev,
              order: verifyRes.paid ? { ...prev.order, status: 'Accepted' } : prev.order,
              whatsappMessage: verifyRes.paid
                ? prev.whatsappMessage.replace(
                    /Payment: .*/,
                    `Payment: PAID Online via Razorpay (${verifyRes.razorpayPaymentId || verifyRes.razorpayOrderId})`
                  )
                : prev.whatsappMessage,
              razorpay: {
                ...prev.razorpay,
                paid: verifyRes.paid,
                razorpayPaymentId: verifyRes.razorpayPaymentId || prev.razorpay.razorpayPaymentId,
                statusMessage: verifyRes.message,
              },
            }
          : prev
      );
    } catch (err) {
      setConfirmedOrder((prev) =>
        prev?.razorpay
          ? {
              ...prev,
              razorpay: {
                ...prev.razorpay,
                statusMessage: err instanceof Error ? err.message : 'Could not verify payment status yet.',
              },
            }
          : prev
      );
    } finally {
      setVerifyingRazorpay(false);
    }
  };

  const handleCopyUpi = () => {
    if (!cfg?.upiId) return;
    navigator.clipboard?.writeText(cfg.upiId).catch(() => undefined);
    setCopiedUpi(true);
    window.setTimeout(() => setCopiedUpi(false), 2000);
  };

  return (
    <div
      className="fixed inset-0 z-[75] flex items-center justify-center bg-black/70 p-3 backdrop-blur-sm sm:p-4"
      role="dialog"
      aria-modal="true"
      aria-labelledby="direct-checkout-title"
      onClick={onClose}
    >
      <div
        className="flex max-h-[92dvh] w-full max-w-2xl flex-col overflow-hidden rounded-2xl border border-border bg-card shadow-2xl"
        onClick={(e) => e.stopPropagation()}
      >
        {/* Header */}
        <div className="flex items-start justify-between gap-3 border-b border-border bg-background/90 px-5 py-4">
          <div className="min-w-0">
            <p className="text-xs font-semibold text-brand">
              FindMyBites Online Order
            </p>
            <h2
              id="direct-checkout-title"
              className="mt-0.5 truncate text-lg font-extrabold text-foreground"
            >
              {confirmedOrder
                ? `Order Confirmed · ${confirmedOrder.order.reference}`
                : `Checkout with ${vendor.name}`}
            </h2>
            <p className="text-xs text-muted-foreground">
              {vendor.area}, {vendor.city} · {items.reduce((s, i) => s + i.qty, 0)} items ·{' '}
              <span className="font-mono font-bold text-foreground">
                {formatMoney(grandTotalUsd, currency)}
              </span>
            </p>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close checkout"
            className="grid size-9 shrink-0 cursor-pointer place-items-center rounded-lg border border-border bg-card text-foreground hover:bg-accent"
          >
            <X className="size-4" aria-hidden="true" />
          </button>
        </div>

        {/* Body */}
        {confirmedOrder ? (
          <div className="space-y-5 overflow-y-auto p-5 sm:p-6">
            <OrderConfirmationTicket
              customerName={customerName}
              vendorName={vendor.name}
              reference={confirmedOrder.order.reference}
              orderDateLabel={orderDate}
              timeSlot={timeSlot}
              fulfillmentLabel={
                fulfillment === 'pickup' ? 'Self-pickup' : 'Doorstep delivery'
              }
              totalFormatted={confirmedOrder.totalFormatted}
            />

            <LiveOrderTrackerCard
              order={{
                reference: confirmedOrder.order.reference,
                vendorId: vendor.id,
                vendorName: vendor.name,
                vendorCity: vendor.city,
                packageName: confirmedOrder.order.packageName,
                eventDate: orderDate,
                status: confirmedOrder.order.status || 'New Order',
                fulfillment: fulfillment === 'pickup' ? 'Self-pickup' : 'Doorstep delivery',
                timeSlot,
              }}
              showCopyLink
            />

            {/* Razorpay Online Payment Status Card */}
            {confirmedOrder.razorpay && (
              <div
                className={`rounded-xl border p-4 ${
                  confirmedOrder.razorpay.paid
                    ? 'border-emerald-500/40 bg-emerald-500/10'
                    : 'border-amber-500/40 bg-amber-500/10'
                }`}
              >
                <div className="flex items-start justify-between gap-3">
                  <div className="flex items-start gap-2.5">
                    <ShieldCheck
                      className={`mt-0.5 size-5 shrink-0 ${
                        confirmedOrder.razorpay.paid ? 'text-emerald-600' : 'text-amber-600'
                      }`}
                      aria-hidden="true"
                    />
                    <div>
                      <p className="text-sm font-extrabold text-foreground">
                        {confirmedOrder.razorpay.paid
                          ? 'Paid & Verified via Razorpay'
                          : 'Complete Online Payment via Razorpay'}
                      </p>
                      <p className="mt-0.5 text-xs text-muted-foreground">
                        {confirmedOrder.razorpay.statusMessage ||
                          'Pay with GPay, PhonePe, Paytm, UPI QR, Cards, or NetBanking.'}
                      </p>
                      {confirmedOrder.razorpay.razorpayPaymentId && (
                        <p className="mt-1 font-mono text-[11px] font-semibold text-foreground">
                          Razorpay Payment ID: {confirmedOrder.razorpay.razorpayPaymentId}
                        </p>
                      )}
                    </div>
                  </div>
                  {confirmedOrder.razorpay.mode === 'test' && (
                    <span className="rounded-md bg-amber-200/80 px-2 py-0.5 text-[10px] font-bold uppercase text-amber-900">
                      Test Mode
                    </span>
                  )}
                </div>

                {!confirmedOrder.razorpay.paid && (
                  <div className="mt-3 flex flex-wrap gap-2">
                    <button
                      type="button"
                      onClick={() => void handleRetryRazorpayPayment()}
                      disabled={verifyingRazorpay}
                      className="inline-flex cursor-pointer items-center gap-1.5 rounded-lg bg-brand px-4 py-2 text-xs font-extrabold text-brand-foreground hover:bg-brand-hover disabled:opacity-60"
                    >
                      <CreditCard className="size-3.5" aria-hidden="true" />
                      Pay ₹{grandTotalInr.toLocaleString('en-IN')} Now
                    </button>
                    <button
                      type="button"
                      onClick={() => void handleVerifyRazorpayPayment()}
                      disabled={verifyingRazorpay}
                      className="inline-flex cursor-pointer items-center gap-1.5 rounded-lg border border-border bg-background px-3.5 py-2 text-xs font-bold text-foreground hover:bg-accent disabled:opacity-60"
                    >
                      {verifyingRazorpay ? (
                        <>
                          <Loader2 className="size-3.5 animate-spin" aria-hidden="true" />
                          Checking…
                        </>
                      ) : (
                        <>I&apos;ve Paid — Verify Now</>
                      )}
                    </button>
                  </div>
                )}
              </div>
            )}

            {/* Direct UPI Payment QR / 1-Tap Pay */}
            {confirmedOrder.upiUri && cfg?.upiId && (
              <div className="rounded-xl border border-brand-border bg-brand-soft/30 p-4">
                <div className="flex flex-col items-center gap-4 sm:flex-row sm:items-start">
                  {upiQrDataUrl ? (
                    <div className="shrink-0 rounded-xl border border-border bg-white p-2 shadow-xs">
                      <img
                        src={upiQrDataUrl}
                        alt={`UPI QR code for ${vendor.name}`}
                        className="size-36 object-contain"
                        width={144}
                        height={144}
                        loading="lazy"
                        decoding="async"
                      />
                    </div>
                  ) : (
                    <div className="grid size-36 shrink-0 place-items-center rounded-xl border border-border bg-white text-muted-foreground">
                      <QrCode className="size-10" />
                    </div>
                  )}
                  <div className="min-w-0 flex-1 space-y-2.5 text-center sm:text-left">
                    <div>
                      <p className="text-xs font-bold uppercase tracking-wide text-brand">
                        {confirmedOrder.advanceFormatted
                          ? `Pay ${confirmedOrder.advancePercent}% Advance (${confirmedOrder.advanceFormatted}) via UPI`
                          : `Pay ${confirmedOrder.payNowFormatted} Directly via UPI`}
                      </p>
                      <p className="mt-0.5 text-xs text-muted-foreground">
                        Scan with GPay, PhonePe, Paytm, or any UPI app to pay{' '}
                        <strong className="text-foreground">{cfg.upiPayeeName || vendor.name}</strong>.
                        {confirmedOrder.advanceFormatted && confirmedOrder.balanceFormatted && (
                          <>
                            {' '}
                            Balance due on handover:{' '}
                            <strong className="font-mono text-foreground">
                              {confirmedOrder.balanceFormatted}
                            </strong>
                            .
                          </>
                        )}
                      </p>
                    </div>
                    <div className="flex flex-wrap items-center justify-center gap-2 sm:justify-start">
                      <a
                        href={confirmedOrder.upiUri}
                        className="inline-flex items-center gap-1.5 rounded-lg bg-brand px-4 py-2 text-xs font-bold text-brand-foreground hover:bg-brand-hover"
                      >
                        <Smartphone className="size-3.5" aria-hidden="true" />
                        Open UPI App ({confirmedOrder.payNowFormatted})
                      </a>
                      <button
                        type="button"
                        onClick={handleCopyUpi}
                        className="inline-flex cursor-pointer items-center gap-1.5 rounded-lg border border-border bg-background px-3 py-2 font-mono text-xs font-semibold text-foreground hover:border-brand"
                      >
                        {copiedUpi ? (
                          <>
                            <Check className="size-3.5 text-emerald-600" />
                            Copied UPI
                          </>
                        ) : (
                          <>
                            <Copy className="size-3.5" />
                            {cfg.upiId}
                          </>
                        )}
                      </button>
                    </div>
                    <p className="text-[11px] text-muted-foreground">
                      After paying, tap the green WhatsApp button below to alert the vendor &amp; share your payment screenshot.
                    </p>
                  </div>
                </div>
              </div>
            )}

            {/* Optional Payment Link */}
            {paymentChoice === 'payment_link' && safePaymentLink && (
              <div className="rounded-xl border border-brand-border bg-brand-soft/30 p-4">
                <p className="text-xs font-bold text-foreground">
                  {confirmedOrder.advanceFormatted
                    ? `Pay ${confirmedOrder.advancePercent}% advance (${confirmedOrder.advanceFormatted}) via ${vendor.name}'s Payment Link:`
                    : `Complete payment (${confirmedOrder.payNowFormatted}) via ${vendor.name}'s Payment Link:`}
                </p>
                {confirmedOrder.advanceFormatted && confirmedOrder.balanceFormatted && (
                  <p className="mt-1 text-[11px] text-muted-foreground">
                    Remaining balance due on delivery/pickup:{' '}
                    <strong className="font-mono text-foreground">
                      {confirmedOrder.balanceFormatted}
                    </strong>
                  </p>
                )}
                <a
                  href={safePaymentLink}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="mt-2.5 inline-flex items-center gap-2 rounded-lg bg-brand px-4 py-2.5 text-xs font-bold text-brand-foreground hover:bg-brand-hover"
                >
                  Pay {confirmedOrder.payNowFormatted} Now
                  <ExternalLink className="size-3.5" aria-hidden="true" />
                </a>
              </div>
            )}

            {/* Order Summary Card */}
            <div className="rounded-xl border border-border bg-background p-4 text-xs space-y-1.5">
              <div className="flex justify-between">
                <span className="text-muted-foreground">Order ID</span>
                <span className="font-mono font-bold text-foreground">
                  {confirmedOrder.order.reference}
                </span>
              </div>
              <div className="flex justify-between">
                <span className="text-muted-foreground">Date &amp; Slot</span>
                <span className="font-semibold text-foreground">
                  {orderDate} · {timeSlot}
                </span>
              </div>
              <div className="flex justify-between">
                <span className="text-muted-foreground">Fulfillment</span>
                <span className="font-semibold text-foreground">
                  {fulfillment === 'delivery' ? 'Delivery' : 'Self Pickup'}
                </span>
              </div>
              <div className="flex justify-between border-t border-border pt-2 text-sm">
                <span className="font-bold text-foreground">Order Total</span>
                <span className="font-mono font-extrabold text-brand">
                  {confirmedOrder.totalFormatted}
                </span>
              </div>
              {confirmedOrder.advanceFormatted && (
                <div className="flex justify-between text-emerald-700 dark:text-emerald-400">
                  <span className="font-semibold">
                    Advance ({confirmedOrder.advancePercent}%)
                  </span>
                  <span className="font-mono font-bold">{confirmedOrder.advanceFormatted}</span>
                </div>
              )}
              {confirmedOrder.balanceFormatted && (
                <div className="flex justify-between text-amber-700 dark:text-amber-300">
                  <span className="font-semibold">Balance Due</span>
                  <span className="font-mono font-bold">{confirmedOrder.balanceFormatted}</span>
                </div>
              )}
            </div>

            {/* PART 4: Dual WhatsApp Alerts (Vendor Alert + Customer Confirmation) */}
            <div className="rounded-xl border border-[#25D366]/35 bg-[#25D366]/10 p-3.5 space-y-2.5">
              <p className="text-xs font-extrabold text-foreground">
                WhatsApp Order Alerts (Vendor &amp; Customer Confirmation)
              </p>
              <div className="flex flex-wrap items-center gap-2">
                {!leadModeActive && (confirmedOrder.vendorWhatsapp || vendor.whatsappNumber) && (
                  <a
                    href={buildWhatsAppUrl(
                      confirmedOrder.vendorWhatsapp
                        ? { ...vendor, whatsappNumber: confirmedOrder.vendorWhatsapp }
                        : vendor,
                      confirmedOrder.whatsappMessage
                    )}
                    target="_blank"
                    rel="noopener noreferrer"
                    onClick={() => onTrackWhatsAppClick?.(vendor.id)}
                    className="inline-flex items-center gap-2 rounded-xl bg-[#25D366] px-4 py-2.5 text-xs font-extrabold text-white shadow-sm hover:bg-[#1ebe5d]"
                  >
                    <MessageCircle className="size-4" aria-hidden="true" />
                    Alert Vendor on WhatsApp
                  </a>
                )}
                <a
                  href={confirmedOrder.customerWaHref}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="inline-flex items-center gap-2 rounded-xl border border-[#25D366]/50 bg-background px-4 py-2.5 text-xs font-bold text-foreground hover:bg-accent"
                >
                  <MessageCircle className="size-4 text-[#25D366]" aria-hidden="true" />
                  Customer Confirmation on WhatsApp
                </a>
                <button
                  type="button"
                  onClick={() => {
                    navigator.clipboard
                      ?.writeText(confirmedOrder.customerWhatsappMessage)
                      .catch(() => undefined);
                    setCopiedCustomerMsg(true);
                    window.setTimeout(() => setCopiedCustomerMsg(false), 2000);
                  }}
                  className="inline-flex cursor-pointer items-center gap-1.5 rounded-xl border border-border bg-background px-3 py-2.5 text-xs font-semibold text-foreground hover:bg-accent"
                >
                  {copiedCustomerMsg ? (
                    <>
                      <Check className="size-3.5 text-emerald-600" />
                      Copied
                    </>
                  ) : (
                    <>
                      <Copy className="size-3.5" />
                      Copy Receipt
                    </>
                  )}
                </button>
              </div>
            </div>

            <div className="flex flex-wrap items-center justify-end gap-2.5">
              <button
                type="button"
                onClick={onClose}
                className="cursor-pointer rounded-xl border border-border bg-background px-4 py-2.5 text-xs font-semibold text-foreground hover:bg-accent"
              >
                Back to Storefront
              </button>
            </div>
          </div>
        ) : (
          <form onSubmit={(e) => void handlePlaceOrder(e)} className="space-y-5 overflow-y-auto p-5 sm:p-6">
            {/* Fulfillment Toggle */}
            <div>
              <p className="text-xs font-bold uppercase tracking-wide text-muted-foreground">
                1. Fulfillment Method
              </p>
              <div className="mt-2 grid grid-cols-2 gap-2 rounded-xl bg-muted p-1">
                <button
                  type="button"
                  disabled={!deliveryAllowed}
                  onClick={() => setFulfillment('delivery')}
                  className={`inline-flex cursor-pointer items-center justify-center gap-2 rounded-lg py-2.5 text-xs font-bold transition-colors disabled:cursor-not-allowed disabled:opacity-40 ${
                    fulfillment === 'delivery'
                      ? 'bg-card text-foreground shadow-xs'
                      : 'text-muted-foreground hover:text-foreground'
                  }`}
                >
                  <Truck className="size-4 text-brand" aria-hidden="true" />
                  Home Delivery
                </button>
                <button
                  type="button"
                  disabled={!pickupAllowed}
                  onClick={() => setFulfillment('pickup')}
                  className={`inline-flex cursor-pointer items-center justify-center gap-2 rounded-lg py-2.5 text-xs font-bold transition-colors disabled:cursor-not-allowed disabled:opacity-40 ${
                    fulfillment === 'pickup'
                      ? 'bg-card text-foreground shadow-xs'
                      : 'text-muted-foreground hover:text-foreground'
                  }`}
                >
                  <Store className="size-4 text-brand" aria-hidden="true" />
                  Self Pickup ({vendor.area})
                </button>
              </div>
            </div>

            {/* Date & Time Slot */}
            <div className="space-y-3">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <p className="text-xs font-bold uppercase tracking-wide text-muted-foreground">
                  2. Preferred Date &amp; Time Slot
                </p>
                <div className="flex flex-wrap items-center gap-2">
                  {requiredAdvanceHours > 0 && (
                    <span className="text-xs font-semibold text-amber-700 dark:text-amber-300">
                      Min {requiredAdvanceHours}h notice
                    </span>
                  )}
                  {remainingSlotsToday !== null && !isSelectedDateBlocked && (
                    <span
                      className={`text-xs font-semibold ${
                        remainingSlotsToday === 0
                          ? 'text-rose-600 dark:text-rose-400'
                          : 'text-emerald-700 dark:text-emerald-400'
                      }`}
                    >
                      {remainingSlotsToday === 0
                        ? 'Fully booked on this date'
                        : `${remainingSlotsToday} of ${maxOrdersPerDay} slots left`}
                    </span>
                  )}
                </div>
              </div>

              <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
                <div>
                  <label htmlFor="ord-date" className="flex items-center gap-1.5 text-xs font-semibold text-foreground">
                    <Calendar className="size-3.5 text-brand" aria-hidden="true" />
                    Order Date
                  </label>
                  <input
                    id="ord-date"
                    type="date"
                    required
                    min={minDateIso}
                    value={orderDate}
                    onChange={(e) => setOrderDate(e.target.value)}
                    className={`mt-1.5 w-full rounded-lg border bg-background px-3 py-2 font-mono text-sm text-foreground focus:outline-none ${
                      isSelectedDateBlocked || isSelectedDateFull
                        ? 'border-rose-500 focus:border-rose-500'
                        : 'border-border focus:border-brand'
                    }`}
                  />
                </div>
                <div>
                  <label className="flex items-center gap-1.5 text-xs font-semibold text-foreground">
                    <Clock className="size-3.5 text-brand" aria-hidden="true" />
                    Time Slot
                  </label>
                  <select
                    value={timeSlot}
                    disabled={isDateUnavailable}
                    onChange={(e) => setTimeSlot(e.target.value)}
                    className="mt-1.5 w-full rounded-lg border border-border bg-background px-3 py-2 text-sm text-foreground focus:border-brand focus:outline-none disabled:opacity-50"
                  >
                    {availableTimeSlots.length === 0 ? (
                      <option value="">No slots available on this date</option>
                    ) : (
                      timeSlots.map((slot) => {
                        const slotOk = isSlotAvailableForDate(
                          slot,
                          orderDate,
                          requiredAdvanceHours
                        );
                        return (
                          <option key={slot} value={slot} disabled={!slotOk}>
                            {slotOk ? slot : `${slot} (Requires ${requiredAdvanceHours}h notice)`}
                          </option>
                        );
                      })
                    )}
                  </select>
                </div>
              </div>

              {isDateUnavailable && (
                <div className="flex items-start gap-2 rounded-lg border border-rose-500/35 bg-rose-500/10 px-3 py-2 text-xs font-semibold text-rose-700 dark:text-rose-300">
                  <AlertCircle className="mt-0.5 size-4 shrink-0" aria-hidden="true" />
                  <span>
                    {isSelectedDateBlocked
                      ? `${vendor.name} is closed on ${orderDate} (holiday). Please choose another date.`
                      : isSelectedDateFull
                        ? `All ${maxOrdersPerDay} daily order slots for ${orderDate} are booked. Please pick another date.`
                        : `No time slots remain on ${orderDate} with ${requiredAdvanceHours}h minimum notice. Please select the next day.`}
                  </span>
                </div>
              )}

              {blockedDates.length > 0 && (
                <p className="text-[11px] text-muted-foreground">
                  Closed / Holiday dates:{' '}
                  <span className="font-mono font-semibold text-foreground">
                    {blockedDates.slice(0, 6).join(', ')}
                    {blockedDates.length > 6 ? ` +${blockedDates.length - 6} more` : ''}
                  </span>
                </p>
              )}
            </div>

            {/* Customer Contact & Address */}
            <div className="space-y-3">
              <p className="text-xs font-bold uppercase tracking-wide text-muted-foreground">
                3. Your Details &amp; Customisation
              </p>
              <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
                <div>
                  <label htmlFor="ord-name" className="block text-xs font-semibold text-foreground">
                    Full Name
                  </label>
                  <input
                    id="ord-name"
                    type="text"
                    required
                    value={customerName}
                    onChange={(e) => setCustomerName(e.target.value)}
                    placeholder="Priya Sharma"
                    className="mt-1 w-full rounded-lg border border-border bg-background px-3 py-2 text-sm text-foreground focus:border-brand focus:outline-none"
                  />
                </div>
                <div>
                  <label htmlFor="ord-phone" className="block text-xs font-semibold text-foreground">
                    WhatsApp / Phone Number
                  </label>
                  <input
                    id="ord-phone"
                    type="tel"
                    required
                    value={customerPhone}
                    onChange={(e) => setCustomerPhone(e.target.value)}
                    placeholder="+91 98765 43210"
                    className="mt-1 w-full rounded-lg border border-border bg-background px-3 py-2 font-mono text-sm text-foreground focus:border-brand focus:outline-none"
                  />
                </div>
              </div>

              <label className="flex cursor-pointer items-start gap-2.5 rounded-xl border border-border/70 bg-muted/20 p-2.5 text-xs">
                <input
                  type="checkbox"
                  checked={whatsappOptIn}
                  onChange={(e) => setWhatsappOptIn(e.target.checked)}
                  className="mt-0.5 size-4 shrink-0 accent-[#16a34a]"
                />
                <span className="leading-relaxed text-muted-foreground">
                  <strong className="text-foreground">Optional:</strong> Send me WhatsApp order
                  confirmation &amp; post-order review invite updates (reply <strong>STOP</strong>{' '}
                  anytime to opt out).
                </span>
              </label>

              <label className="flex cursor-pointer items-start gap-2.5 rounded-xl border border-border/70 bg-muted/20 p-2.5 text-xs">
                <input
                  type="checkbox"
                  checked={whatsappMarketingOptIn}
                  onChange={(e) => setWhatsappMarketingOptIn(e.target.checked)}
                  className="mt-0.5 size-4 shrink-0 accent-[#16a34a]"
                />
                <span className="leading-relaxed text-muted-foreground">
                  <strong className="text-foreground">Optional offers:</strong> Send me cake and
                  event offers near me on WhatsApp (reply <strong>STOP</strong> anytime to opt out).
                </span>
              </label>

              {fulfillment === 'delivery' && (
                <div>
                  <label htmlFor="ord-addr" className="flex items-center gap-1.5 text-xs font-semibold text-foreground">
                    <MapPin className="size-3.5 text-brand" aria-hidden="true" />
                    Delivery Address &amp; Landmark
                  </label>
                  <textarea
                    id="ord-addr"
                    rows={2}
                    required
                    value={deliveryAddress}
                    onChange={(e) => setDeliveryAddress(e.target.value)}
                    placeholder={`Flat / House No., Street, Area in ${vendor.city}...`}
                    className="mt-1 w-full rounded-lg border border-border bg-background px-3 py-2 text-sm text-foreground focus:border-brand focus:outline-none"
                  />
                </div>
              )}

              {/* PART 5: Custom Cake Order Form (Business Plan vendors) */}
              {isPaidVendor && (
                <div className="rounded-xl border border-brand-border/70 bg-brand-soft/20 p-3.5 space-y-3">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <label className="inline-flex cursor-pointer items-center gap-2 text-xs font-extrabold text-foreground">
                      <input
                        type="checkbox"
                        checked={includeCustomCakeForm}
                        onChange={(e) => setIncludeCustomCakeForm(e.target.checked)}
                        className="size-4 accent-[#ef6c22]"
                      />
                      <Cake className="size-4 text-brand" aria-hidden="true" />
                      Custom Cake Order Form (Weight, Flavour, Tiers &amp; Ref Photo)
                    </label>
                  </div>

                  {includeCustomCakeForm && (
                    <div className="space-y-3 border-t border-brand-border/50 pt-3">
                      <div className="grid grid-cols-1 gap-2.5 sm:grid-cols-3">
                        <div>
                          <label className="block text-[11px] font-semibold text-foreground">
                            Weight
                          </label>
                          <select
                            value={cakeWeight}
                            onChange={(e) => setCakeWeight(e.target.value)}
                            className="mt-1 w-full rounded-lg border border-border bg-background px-2.5 py-2 text-xs font-semibold text-foreground focus:border-brand focus:outline-none"
                          >
                            {CAKE_WEIGHT_OPTIONS.map((w) => (
                              <option key={w} value={w}>
                                {w}
                              </option>
                            ))}
                          </select>
                        </div>
                        <div>
                          <label className="block text-[11px] font-semibold text-foreground">
                            Flavour
                          </label>
                          <select
                            value={cakeFlavour}
                            onChange={(e) => setCakeFlavour(e.target.value)}
                            className="mt-1 w-full rounded-lg border border-border bg-background px-2.5 py-2 text-xs font-semibold text-foreground focus:border-brand focus:outline-none"
                          >
                            {CAKE_FLAVOUR_OPTIONS.map((f) => (
                              <option key={f} value={f}>
                                {f}
                              </option>
                            ))}
                          </select>
                        </div>
                        <div>
                          <label className="block text-[11px] font-semibold text-foreground">
                            Tiers
                          </label>
                          <select
                            value={cakeTiers}
                            onChange={(e) => setCakeTiers(e.target.value)}
                            className="mt-1 w-full rounded-lg border border-border bg-background px-2.5 py-2 text-xs font-semibold text-foreground focus:border-brand focus:outline-none"
                          >
                            {CAKE_TIER_OPTIONS.map((t) => (
                              <option key={t} value={t}>
                                {t}
                              </option>
                            ))}
                          </select>
                        </div>
                      </div>

                      <div className="flex flex-wrap items-center justify-between gap-2.5">
                        <label className="inline-flex cursor-pointer items-center gap-2 rounded-lg border border-emerald-500/40 bg-emerald-500/10 px-3 py-1.5 text-xs font-bold text-emerald-800 dark:text-emerald-300">
                          <input
                            type="checkbox"
                            checked={cakeEggless}
                            onChange={(e) => setCakeEggless(e.target.checked)}
                            className="size-3.5 accent-emerald-600"
                          />
                          100% Eggless
                        </label>

                        <div className="flex items-center gap-2">
                          <label className="inline-flex cursor-pointer items-center gap-1.5 rounded-lg border border-border bg-background px-3 py-1.5 text-xs font-semibold text-foreground hover:border-brand hover:text-brand">
                            <ImagePlus className="size-3.5 text-brand" aria-hidden="true" />
                            {cakeRefPhotoUploading
                              ? 'Optimizing…'
                              : cakeRefPhotoDataUrl
                                ? 'Change Reference Photo'
                                : 'Upload Reference Photo'}
                            <input
                              type="file"
                              accept="image/*"
                              onChange={(e) => void handleCakeRefPhotoChange(e)}
                              className="hidden"
                            />
                          </label>
                          {cakeRefPhotoDataUrl && (
                            <button
                              type="button"
                              onClick={() => setCakeRefPhotoDataUrl('')}
                              aria-label="Remove reference photo"
                              className="inline-flex cursor-pointer items-center gap-1 rounded-lg border border-rose-500/35 px-2 py-1.5 text-xs font-semibold text-rose-600 hover:bg-rose-500/10"
                            >
                              <Trash2 className="size-3.5" aria-hidden="true" />
                              Remove
                            </button>
                          )}
                        </div>
                      </div>

                      {cakeRefPhotoDataUrl && (
                        <div className="flex items-center gap-3 rounded-lg border border-border bg-background p-2">
                          <img
                            src={cakeRefPhotoDataUrl}
                            alt="Cake design reference"
                            className="size-14 rounded-md object-cover"
                            width={56}
                            height={56}
                            loading="lazy"
                            decoding="async"
                          />
                          <p className="text-[11px] text-muted-foreground">
                            Reference design ready! Share this image directly in the vendor WhatsApp
                            chat after placing your order.
                          </p>
                        </div>
                      )}
                    </div>
                  )}
                </div>
              )}

              <div>
                <label htmlFor="ord-cake-msg" className="flex items-center gap-1.5 text-xs font-semibold text-foreground">
                  <Gift className="size-3.5 text-brand" aria-hidden="true" />
                  Message on Cake / Item Customisation (Optional)
                </label>
                <input
                  id="ord-cake-msg"
                  type="text"
                  maxLength={200}
                  value={cakeMessage}
                  onChange={(e) => setCakeMessage(e.target.value)}
                  placeholder='e.g. "Happy Birthday Aarav!" · Less cream · Gold topper'
                  className="mt-1 w-full rounded-lg border border-border bg-background px-3 py-2 text-sm text-foreground focus:border-brand focus:outline-none"
                />
              </div>
            </div>

            {/* Promo Code */}
            {activePromos.length > 0 && (
              <div className="rounded-xl border border-border bg-background p-3.5">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <label htmlFor="ord-promo" className="flex items-center gap-1.5 text-xs font-bold text-foreground">
                    <Tag className="size-3.5 text-brand" aria-hidden="true" />
                    Apply Promo / Discount Code
                  </label>
                  <div className="flex flex-wrap items-center gap-1.5 text-[11px] text-muted-foreground">
                    <span>Available:</span>
                    {activePromos.slice(0, 3).map((p) => (
                      <button
                        key={p.code}
                        type="button"
                        onClick={() => handleApplyPromo(p.code)}
                        className="cursor-pointer font-mono font-bold text-brand hover:underline"
                      >
                        {p.code}
                      </button>
                    ))}
                  </div>
                </div>
                <div className="mt-2 flex gap-2">
                  <input
                    id="ord-promo"
                    type="text"
                    value={promoInput}
                    onChange={(e) => setPromoInput(e.target.value.toUpperCase())}
                    placeholder="Enter coupon code"
                    className="flex-1 rounded-lg border border-border bg-card px-3 py-2 font-mono text-xs uppercase text-foreground focus:border-brand focus:outline-none"
                  />
                  <button
                    type="button"
                    onClick={() => handleApplyPromo()}
                    className="cursor-pointer rounded-lg border border-brand bg-brand/10 px-4 py-2 text-xs font-bold text-brand hover:bg-brand hover:text-brand-foreground"
                  >
                    Apply
                  </button>
                </div>
                {promoError && <p className="mt-1.5 text-xs text-rose-600">{promoError}</p>}
                {appliedPromo && discountUsd > 0 && (
                  <p className="mt-1.5 text-xs font-semibold text-emerald-600 dark:text-emerald-400">
                    Code {appliedPromo.code} applied — you save {formatMoney(discountUsd, currency)}!
                  </p>
                )}
              </div>
            )}

            {/* Payment Method */}
            <div>
              <p className="text-xs font-bold uppercase tracking-wide text-muted-foreground">
                4. Payment Method
              </p>
              {advanceRequired && (
                <p className="mt-1.5 rounded-lg border border-amber-500/40 bg-amber-500/10 px-3 py-1.5 text-[11px] font-semibold text-amber-800 dark:text-amber-300">
                  {vendor.name} requires a {advancePercent}% advance ({formatMoney(advanceDueUsd, currency)})
                  for custom / cake orders. Pay the remaining {formatMoney(balanceDueUsd, currency)} on{' '}
                  {fulfillment === 'delivery' ? 'delivery' : 'pickup'}.
                </p>
              )}
              <div className="mt-2 grid grid-cols-1 gap-2 sm:grid-cols-2">
                {razorpayAvailable && (
                  <button
                    type="button"
                    onClick={() => setPaymentChoice('razorpay')}
                    className={`cursor-pointer rounded-xl border p-3 text-left transition-colors ${
                      paymentChoice === 'razorpay'
                        ? 'border-brand bg-brand-soft/45 ring-2 ring-brand/20'
                        : 'border-border bg-background hover:border-brand/50'
                    }`}
                  >
                    <div className="flex items-center justify-between gap-1">
                      <p className="flex items-center gap-1.5 text-xs font-extrabold text-foreground">
                        <ShieldCheck className="size-3.5 text-brand" aria-hidden="true" />
                        Pay Online · Razorpay
                      </p>
                      {razorpayMode === 'test' && (
                        <span className="rounded bg-amber-100 px-1.5 py-0.5 text-[9px] font-bold uppercase text-amber-800">
                          Test
                        </span>
                      )}
                    </div>
                    <p className="mt-0.5 text-[11px] text-muted-foreground">
                      {advanceRequired
                        ? `Pay ${advancePercent}% advance (${formatMoney(advanceDueUsd, currency)}) now`
                        : 'GPay, PhonePe, UPI QR, Cards & NetBanking'}
                    </p>
                  </button>
                )}
                {hasUpi && (
                  <button
                    type="button"
                    onClick={() => setPaymentChoice('upi')}
                    className={`cursor-pointer rounded-xl border p-3 text-left transition-colors ${
                      paymentChoice === 'upi'
                        ? 'border-brand bg-brand-soft/45 ring-2 ring-brand/20'
                        : 'border-border bg-background hover:border-brand/50'
                    }`}
                  >
                    <p className="text-xs font-extrabold text-foreground">Direct UPI / QR</p>
                    <p className="mt-0.5 text-[11px] text-muted-foreground">
                      {advanceRequired
                        ? `Pay ${advancePercent}% advance (${formatMoney(advanceDueUsd, currency)}) via GPay / PhonePe`
                        : 'GPay, PhonePe, Paytm'}
                    </p>
                  </button>
                )}
                {safePaymentLink && (
                  <button
                    type="button"
                    onClick={() => setPaymentChoice('payment_link')}
                    className={`cursor-pointer rounded-xl border p-3 text-left transition-colors ${
                      paymentChoice === 'payment_link'
                        ? 'border-brand bg-brand-soft/45 ring-2 ring-brand/20'
                        : 'border-border bg-background hover:border-brand/50'
                    }`}
                  >
                    <p className="text-xs font-extrabold text-foreground">Online Payment Link</p>
                    <p className="mt-0.5 text-[11px] text-muted-foreground">
                      {advanceRequired
                        ? `Pay ${advancePercent}% advance (${formatMoney(advanceDueUsd, currency)}) via link`
                        : 'Cards / Netbanking / UPI'}
                    </p>
                  </button>
                )}
                {codAllowed && !advanceRequired && (
                  <button
                    type="button"
                    onClick={() => setPaymentChoice('cod')}
                    className={`cursor-pointer rounded-xl border p-3 text-left transition-colors ${
                      paymentChoice === 'cod'
                        ? 'border-brand bg-brand-soft/45 ring-2 ring-brand/20'
                        : 'border-border bg-background hover:border-brand/50'
                    }`}
                  >
                    <p className="text-xs font-extrabold text-foreground">
                      {fulfillment === 'delivery' ? 'Pay on Delivery' : 'Pay on Pickup'}
                    </p>
                    <p className="mt-0.5 text-[11px] text-muted-foreground">
                      Cash or UPI on handover
                    </p>
                  </button>
                )}
              </div>
            </div>

            {/* Order Bill Summary */}
            <div className="rounded-xl border border-border bg-muted/35 p-4 text-xs space-y-1.5">
              <div className="flex items-center gap-1.5 font-bold text-foreground">
                <ShoppingBag className="size-3.5 text-brand" aria-hidden="true" />
                Order Summary
              </div>
              {items.map((item) => (
                <div key={item.key} className="flex justify-between gap-2 text-muted-foreground">
                  <span className="truncate">
                    {item.qty}× {item.displayName}
                  </span>
                  <span className="shrink-0 font-mono font-semibold text-foreground">
                    {formatMoney(item.unitPriceUsd * item.qty, currency)}
                  </span>
                </div>
              ))}
              <div className="flex justify-between border-t border-border pt-1.5 text-muted-foreground">
                <span>Subtotal</span>
                <span className="font-mono font-semibold text-foreground">
                  {formatMoney(subtotalUsd, currency)}
                </span>
              </div>
              {fulfillment === 'delivery' && (
                <div className="flex justify-between text-muted-foreground">
                  <span>Delivery Fee</span>
                  <span className="font-mono font-semibold text-foreground">
                    {deliveryFeeUsd > 0 ? formatMoney(deliveryFeeUsd, currency) : 'Free / As confirmed'}
                  </span>
                </div>
              )}
              {discountUsd > 0 && appliedPromo && (
                <div className="flex justify-between text-emerald-700 dark:text-emerald-400">
                  <span>Discount ({appliedPromo.code})</span>
                  <span className="font-mono font-semibold">
                    −{formatMoney(discountUsd, currency)}
                  </span>
                </div>
              )}
              <div className="flex justify-between border-t border-border pt-2 text-sm font-extrabold text-foreground">
                <span>Order Total</span>
                <span className="font-mono text-brand">{formatMoney(grandTotalUsd, currency)}</span>
              </div>
              {advanceRequired && (
                <>
                  <div className="flex justify-between text-emerald-700 dark:text-emerald-400 font-bold">
                    <span>Advance to Pay Now ({advancePercent}%)</span>
                    <span className="font-mono">{formatMoney(advanceDueUsd, currency)}</span>
                  </div>
                  <div className="flex justify-between text-muted-foreground font-semibold">
                    <span>Balance Due on {fulfillment === 'delivery' ? 'Delivery' : 'Pickup'}</span>
                    <span className="font-mono text-foreground">
                      {formatMoney(balanceDueUsd, currency)}
                    </span>
                  </div>
                </>
              )}
            </div>

            {error && (
              <p className="rounded-lg border border-rose-500/30 bg-rose-500/10 px-3 py-2 text-xs font-semibold text-rose-600 dark:text-rose-400">
                {error}
              </p>
            )}

            <div className="flex flex-wrap items-center justify-end gap-2.5 pt-1">
              <button
                type="button"
                onClick={onClose}
                className="cursor-pointer rounded-xl border border-border bg-background px-4 py-2.5 text-xs font-semibold text-foreground hover:bg-accent"
              >
                Cancel
              </button>
              <button
                type="submit"
                disabled={submitting || isDateUnavailable}
                className="inline-flex cursor-pointer items-center gap-2 rounded-xl bg-brand px-6 py-2.5 text-sm font-extrabold text-brand-foreground shadow-sm hover:bg-brand-hover disabled:opacity-50"
              >
                {submitting ? (
                  <>
                    <Loader2 className="size-4 animate-spin" aria-hidden="true" />
                    {paymentChoice === 'razorpay' ? 'Opening Razorpay…' : 'Placing Order…'}
                  </>
                ) : paymentChoice === 'razorpay' ? (
                  <>
                    <ShieldCheck className="size-4" aria-hidden="true" />
                    {advanceRequired
                      ? `Pay ${advancePercent}% Advance (${formatMoney(advanceDueUsd, currency)})`
                      : `Pay ${formatMoney(grandTotalUsd, currency)} via Razorpay`}
                  </>
                ) : advanceRequired ? (
                  <>Place Order · {formatMoney(advanceDueUsd, currency)} Advance</>
                ) : (
                  <>Place Order · {formatMoney(grandTotalUsd, currency)}</>
                )}
              </button>
            </div>
          </form>
        )}
      </div>
    </div>
  );
}
