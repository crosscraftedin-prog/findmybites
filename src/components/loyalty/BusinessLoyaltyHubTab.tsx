import { ChangeEvent, FormEvent, useEffect, useState } from 'react';
import type { User } from 'firebase/auth';
import {
  AlertTriangle,
  BarChart3,
  Camera,
  Check,
  CreditCard,
  Download,
  ExternalLink,
  Gift,
  LifeBuoy,
  Loader2,
  MapPin,
  MessageCircle,
  Plus,
  Printer,
  QrCode,
  RefreshCw,
  RotateCcw,
  Save,
  ScanLine,
  Send,
  ShieldAlert,
  Sparkles,
  Tag,
  Trash2,
  Upload,
  Users,
  X,
} from 'lucide-react';
import { CURRENCIES, type Vendor, type VendorProduct } from '../../data/vendors';
import {
  FOOD_OUTLET_CATEGORIES,
  type AiExtractedMenuItem,
  type BusinessSupportTicket,
  type FlashDeal,
  type FoodOutletCategory,
  type GrowthAddonDefinition,
  type LoyaltyPlanId,
  type LoyaltyProgram,
  type LoyaltyProgramType,
  type OutletLoyaltyConfig,
  type RewardCatalogItem,
  type RewardCatalogType,
} from '../../data/loyalty';
import {
  addOutletStaffMember,
  connectOutletWhatsApp,
  createBusinessSupportTicket,
  exportOutletCrmCsv,
  fetchOwnerLoyaltyDashboard,
  importOutletCrmCsv,
  issueOwnerGiftCard,
  redeemOwnerGiftCard,
  removeOutletStaffMember,
  resolveStampRequest,
  reversePosTransaction,
  saveOwnerLoyaltyConfig,
  scanCustomerCounterQr,
  scanMenuWithAi,
  sendOutletWhatsAppCampaign,
  startLoyaltySubscriptionCheckout,
  syncOutletWhatsAppTemplates,
  validatePromoCoupon,
  verifyLoyaltyRazorpayPayment,
  type OwnerLoyaltyDashboardData,
} from '../../services/loyaltyService';
import { updateVendorInCloud } from '../../services/firestoreService';
import { printGstTaxInvoicePdf } from '../../utils/gstInvoicePrint';
import { LoyaltyAnalyticsPanel } from './LoyaltyAnalyticsPanel';
import { QrStandeeStudioModal } from './QrStandeeStudioModal';
import { YearlyPricingRoiSection } from './YearlyPricingRoiSection';

interface BusinessLoyaltyHubTabProps {
  user: User;
  myVendors: Vendor[];
  onOpenPublicOutlet: (slug: string) => void;
  onToast: (msg: string) => void;
}

type HubSection = 'programs' | 'aimenu' | 'pos' | 'crm' | 'whatsapp' | 'billing' | 'support';

export function BusinessLoyaltyHubTab({
  user,
  myVendors,
  onOpenPublicOutlet,
  onToast,
}: BusinessLoyaltyHubTabProps) {
  const [selectedVendorId, setSelectedVendorId] = useState<string>(myVendors[0]?.id || '');
  const [section, setSection] = useState<HubSection>('programs');
  const [loading, setLoading] = useState(false);
  const [saving, setSaving] = useState(false);
  const [data, setData] = useState<OwnerLoyaltyDashboardData | null>(null);
  const [draft, setDraft] = useState<OutletLoyaltyConfig | null>(null);
  const [studioOpen, setStudioOpen] = useState(false);

  // Add Program Form
  const [newProgType, setNewProgType] = useState<LoyaltyProgramType>('stamps');
  const [newProgTitle, setNewProgTitle] = useState('Coffee & Cake Stamp Card');
  const [newProgTarget, setNewProgTarget] = useState(6);
  const [newProgReward, setNewProgReward] = useState('Free Specialty Coffee or Pastry');

  // Add Flash Deal Form
  const [dealTitle, setDealTitle] = useState('');
  const [dealDiscount, setDealDiscount] = useState('20% OFF');
  const [dealHours, setDealHours] = useState(24);
  const [dealCode, setDealCode] = useState('');

  // Branch Form (with optional GPS for same-QR multi-branch detection)
  const [branchName, setBranchName] = useState('');
  const [branchLocality, setBranchLocality] = useState('');
  const [branchLat, setBranchLat] = useState('');
  const [branchLng, setBranchLng] = useState('');

  // AI Digital Menu Scanner State
  const [aiMenuImageDataUrl, setAiMenuImageDataUrl] = useState('');
  const [aiMenuCsvText, setAiMenuCsvText] = useState('');
  const [aiMenuScanning, setAiMenuScanning] = useState(false);
  const [aiMenuItems, setAiMenuItems] = useState<AiExtractedMenuItem[]>([]);
  const [aiMenuPublishing, setAiMenuPublishing] = useState(false);
  const [aiMenuMode, setAiMenuMode] = useState<'append' | 'replace'>('append');

  // Staff POS State & 1-Tap Stamp Approval Queue
  const [posBranchId, setPosBranchId] = useState('main');
  const [posStaffId, setPosStaffId] = useState('');
  const [posStaffPin, setPosStaffPin] = useState('');
  const [posTokenInput, setPosTokenInput] = useState('');
  const [posAction, setPosAction] = useState<'award_stamp' | 'award_points' | 'redeem_voucher'>('award_stamp');
  const [posStampsCount, setPosStampsCount] = useState(1);
  const [posBillInr, setPosBillInr] = useState(350);
  const [posVoucherCode, setPosVoucherCode] = useState('');
  const [posBusy, setPosBusy] = useState(false);
  const [resolvingReqId, setResolvingReqId] = useState<string | null>(null);

  // Add Staff Form
  const [staffName, setStaffName] = useState('');
  const [staffRole, setStaffRole] = useState<'cashier' | 'manager'>('cashier');
  const [staffBranchId, setStaffBranchId] = useState('main');
  const [staffPin, setStaffPin] = useState('');

  // Gift Cards POS
  const [gcPhone, setGcPhone] = useState('');
  const [gcName, setGcName] = useState('');
  const [gcAmount, setGcAmount] = useState(500);
  const [redeemCode, setRedeemCode] = useState('');
  const [redeemAmt, setRedeemAmt] = useState(200);

  // CRM CSV Import
  const [csvText, setCsvText] = useState('');
  const [csvConsentConfirmed, setCsvConsentConfirmed] = useState(false);

  // WhatsApp Cloud Connect
  const [waPhoneId, setWaPhoneId] = useState('');
  const [waWabaId, setWaWabaId] = useState('');
  const [waDisplayPhone, setWaDisplayPhone] = useState('');
  const [waAccessToken, setWaAccessToken] = useState('');
  const [waTemplateName, setWaTemplateName] = useState('fmb_winback_offer');
  const [waCohort, setWaCohort] = useState('inactive30d');
  const [waOfferParam, setWaOfferParam] = useState('15% OFF your next visit');

  // Billing GST & Promo Coupon fields
  const [billingGstin, setBillingGstin] = useState('');
  const [billingState, setBillingState] = useState('Telangana');
  const [couponInput, setCouponInput] = useState('');
  const [appliedCoupon, setAppliedCoupon] = useState<{
    code: string;
    description: string;
    discountType: 'percent' | 'fixed';
    discountValue: number;
    discountInr: number;
    finalAmountInr: number;
    planId: LoyaltyPlanId;
  } | null>(null);
  const [validatingCoupon, setValidatingCoupon] = useState(false);

  // Points Reward Catalogue Form
  const [rwdTitle, setRwdTitle] = useState('');
  const [rwdType, setRwdType] = useState<RewardCatalogType>('free_product');
  const [rwdValueLabel, setRwdValueLabel] = useState('Free Cappuccino');
  const [rwdPointsCost, setRwdPointsCost] = useState(150);
  const [rwdStock, setRwdStock] = useState('');

  // POS Transaction Reversal State
  const [reversingTxId, setReversingTxId] = useState<string | null>(null);
  const [reversalReason, setReversalReason] = useState('');
  const [reversalBusy, setReversalBusy] = useState(false);

  // Business Support Ticket Form
  const [ticketCategory, setTicketCategory] =
    useState<BusinessSupportTicket['category']>('billing');
  const [ticketSubject, setTicketSubject] = useState('');
  const [ticketMessage, setTicketMessage] = useState('');
  const [ticketPriority, setTicketPriority] = useState<'normal' | 'high'>('normal');
  const [submittingTicket, setSubmittingTicket] = useState(false);

  const activeVendor = myVendors.find((v) => v.id === selectedVendorId) || myVendors[0] || null;

  useEffect(() => {
    if (!selectedVendorId && myVendors[0]?.id) {
      setSelectedVendorId(myVendors[0].id);
    }
  }, [myVendors, selectedVendorId]);

  const loadHub = async (vendorId: string) => {
    if (!vendorId) return;
    setLoading(true);
    try {
      const res = await fetchOwnerLoyaltyDashboard(user, vendorId);
      setData(res);
      setDraft(res.outlet);
      setBillingGstin(res.outlet.gstin || '');
      setBillingState(res.outlet.businessState || 'Telangana');
      if (res.outlet.branches?.[0]?.id) {
        setPosBranchId(res.outlet.branches[0].id);
        setStaffBranchId(res.outlet.branches[0].id);
      }
      if (res.outlet.whatsapp?.phoneNumberId) setWaPhoneId(res.outlet.whatsapp.phoneNumberId);
      if (res.outlet.whatsapp?.wabaId) setWaWabaId(res.outlet.whatsapp.wabaId);
      if (res.outlet.whatsapp?.displayPhone) setWaDisplayPhone(res.outlet.whatsapp.displayPhone);
    } catch (err) {
      onToast(err instanceof Error ? err.message : 'Could not load loyalty dashboard.');
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    if (activeVendor?.id) {
      void loadHub(activeVendor.id);
    }
  }, [activeVendor?.id]);

  if (!activeVendor) {
    return (
      <div className="rounded-2xl border border-border bg-card p-8 text-center text-sm text-muted-foreground">
        Create your outlet storefront first to unlock Digital Loyalty, Printable QR Counter Standees,
        Staff Counter POS, and Official Meta WhatsApp Cloud API.
      </div>
    );
  }

  const handleSaveConfig = async (nextDraft?: OutletLoyaltyConfig) => {
    const payload = nextDraft || draft;
    if (!payload) return;
    setSaving(true);
    try {
      const res = await saveOwnerLoyaltyConfig(user, activeVendor.id, payload);
      setDraft(res.outlet);
      setData((prev) => (prev ? { ...prev, outlet: res.outlet } : prev));
      onToast('Loyalty & outlet configuration saved!');
    } catch (err) {
      onToast(err instanceof Error ? err.message : 'Could not save changes.');
    } finally {
      setSaving(false);
    }
  };

  const handleAddProgram = async (e: FormEvent) => {
    e.preventDefault();
    if (!draft) return;
    const prog: LoyaltyProgram = {
      id: `prg-${Date.now()}`,
      type: newProgType,
      title: newProgTitle.trim() || 'Loyalty Card',
      description:
        newProgType === 'points'
          ? 'Earn 10 points per ₹100 spent and unlock rewards'
          : newProgType === 'vip_tier'
            ? 'Unlock Silver, Gold & Platinum perks as you visit more'
            : `Collect ${newProgTarget} ${newProgType} to unlock your free reward`,
      targetCount: Math.max(1, Number(newProgTarget) || 6),
      pointsPer100Inr: newProgType === 'points' ? 10 : undefined,
      rewardTitle: newProgReward.trim() || 'Free Treat',
      vipTiers:
        newProgType === 'vip_tier'
          ? [
              { name: 'Silver', minVisits: 3, perk: '5% off every bill' },
              { name: 'Gold', minVisits: 8, perk: '10% off + free dessert' },
              { name: 'Platinum', minVisits: 15, perk: '15% off + priority table' },
            ]
          : undefined,
      referralRewardCustomer: newProgType === 'referral' ? '₹100 voucher when friend visits' : undefined,
      referralRewardFriend: newProgType === 'referral' ? '₹100 off first bill' : undefined,
      active: true,
      createdAtIso: new Date().toISOString(),
    };
    const next = { ...draft, programs: [prog, ...draft.programs] };
    setDraft(next);
    await handleSaveConfig(next);
  };

  const handleAddRewardCatalogItem = async (e: FormEvent) => {
    e.preventDefault();
    if (!draft || !rwdTitle.trim()) return;
    const stockVal = rwdStock.trim() === '' ? -1 : Math.max(0, Math.round(Number(rwdStock) || 0));
    const item: RewardCatalogItem = {
      id: `rwd-${Date.now()}`,
      title: rwdTitle.trim(),
      rewardType: rwdType,
      valueLabel: rwdValueLabel.trim() || rwdTitle.trim(),
      pointsCost: Math.max(10, Math.round(Number(rwdPointsCost) || 100)),
      stockRemaining: stockVal,
      active: true,
      createdAtIso: new Date().toISOString(),
    };
    const next: OutletLoyaltyConfig = {
      ...draft,
      rewardCatalogue: [item, ...(draft.rewardCatalogue || [])],
    };
    setDraft(next);
    setRwdTitle('');
    setRwdStock('');
    await handleSaveConfig(next);
  };

  const handleReverseTransaction = async (txId: string) => {
    setReversalBusy(true);
    try {
      await reversePosTransaction(user, activeVendor.id, txId, {
        reason: reversalReason.trim() || 'Mistaken entry reversed by counter manager',
        staffId: posStaffId || undefined,
        staffPin: posStaffPin || undefined,
      });
      setReversingTxId(null);
      setReversalReason('');
      onToast('Transaction reversed & customer balance adjusted with immutable audit log.');
      await loadHub(activeVendor.id);
    } catch (err) {
      onToast(err instanceof Error ? err.message : 'Could not reverse transaction.');
    } finally {
      setReversalBusy(false);
    }
  };

  const handleValidateCoupon = async (e: FormEvent) => {
    e.preventDefault();
    const code = couponInput.trim().toUpperCase();
    if (!code) return;
    setValidatingCoupon(true);
    try {
      const targetPlan: LoyaltyPlanId =
        draft?.planId === 'storefront' ? 'accelerator' : 'accelerator';
      const res = await validatePromoCoupon(user, { couponCode: code, planId: targetPlan });
      setAppliedCoupon({
        ...res.coupon,
        discountInr: res.discountInr,
        finalAmountInr: res.finalAmountInr,
        planId: targetPlan,
      });
      onToast(
        `Promo ${res.coupon.code} applied! Saves ${
          res.coupon.discountType === 'percent'
            ? `${res.coupon.discountValue}%`
            : `₹${res.coupon.discountValue}`
        } on eligible yearly plans.`
      );
    } catch (err) {
      setAppliedCoupon(null);
      onToast(err instanceof Error ? err.message : 'Invalid promo coupon.');
    } finally {
      setValidatingCoupon(false);
    }
  };

  const handleSubmitSupportTicket = async (e: FormEvent) => {
    e.preventDefault();
    if (!ticketSubject.trim() || !ticketMessage.trim()) return;
    setSubmittingTicket(true);
    try {
      await createBusinessSupportTicket(user, activeVendor.id, {
        category: ticketCategory,
        subject: ticketSubject.trim(),
        message: ticketMessage.trim(),
        priority: ticketPriority,
      });
      setTicketSubject('');
      setTicketMessage('');
      onToast('Support ticket sent to FindMyBites team!');
      await loadHub(activeVendor.id);
    } catch (err) {
      onToast(err instanceof Error ? err.message : 'Could not submit support ticket.');
    } finally {
      setSubmittingTicket(false);
    }
  };

  const handleAddFlashDeal = async (e: FormEvent) => {
    e.preventDefault();
    if (!draft || !dealTitle.trim()) return;
    const now = Date.now();
    const deal: FlashDeal = {
      id: `deal-${now}`,
      title: dealTitle.trim(),
      description: `Valid for the next ${dealHours} hours at ${activeVendor.name}`,
      discountLabel: dealDiscount.trim() || '15% OFF',
      code: dealCode.trim().toUpperCase() || undefined,
      startsAtIso: new Date(now).toISOString(),
      endsAtIso: new Date(now + Math.max(1, dealHours) * 3600_000).toISOString(),
      claimedCount: 0,
      active: true,
    };
    const next = { ...draft, flashDeals: [deal, ...draft.flashDeals] };
    setDraft(next);
    setDealTitle('');
    setDealCode('');
    await handleSaveConfig(next);
  };

  const handleToggleGame = async (kind: 'scratch' | 'spin') => {
    if (!draft) return;
    if (kind === 'scratch') {
      const enabled = !draft.scratchCampaign?.active;
      const next: OutletLoyaltyConfig = {
        ...draft,
        scratchCampaign: draft.scratchCampaign
          ? { ...draft.scratchCampaign, active: enabled }
          : {
              id: `scratch-${activeVendor.id}`,
              kind: 'scratch',
              title: `${activeVendor.name} Scratch & Win`,
              subtitle: 'Scratch once per day to win instant counter vouchers!',
              cooldownHours: 24,
              active: true,
              prizes: [
                { id: 's1', label: '10% OFF Bill', rewardType: 'discount', valueLabel: '10% OFF', weight: 40, stockRemaining: 100 },
                { id: 's2', label: 'Free Coffee / Brownie', rewardType: 'free_item', valueLabel: 'Free Item', weight: 15, stockRemaining: 30 },
                { id: 's3', label: '+50 Bonus Points', rewardType: 'points', valueLabel: '50 pts', weight: 30, stockRemaining: -1 },
                { id: 's4', label: 'Better Luck Tomorrow', rewardType: 'better_luck', valueLabel: 'Try again in 24h', weight: 15, stockRemaining: -1 },
              ],
            },
      };
      setDraft(next);
      await handleSaveConfig(next);
    } else {
      const enabled = !draft.spinCampaign?.active;
      const next: OutletLoyaltyConfig = {
        ...draft,
        spinCampaign: draft.spinCampaign
          ? { ...draft.spinCampaign, active: enabled }
          : {
              id: `spin-${activeVendor.id}`,
              kind: 'spin',
              title: `${activeVendor.name} Spin & Win`,
              subtitle: 'Spin the wheel for instant verified rewards!',
              cooldownHours: 24,
              active: true,
              prizes: [
                { id: 'w1', label: '15% OFF', rewardType: 'discount', valueLabel: '15% OFF', weight: 25, stockRemaining: 80, colorHex: '#ef6c22' },
                { id: 'w2', label: 'Free Dessert', rewardType: 'free_item', valueLabel: 'Free Dessert', weight: 10, stockRemaining: 25, colorHex: '#0f766e' },
                { id: 'w3', label: '₹100 OFF', rewardType: 'discount', valueLabel: '₹100 OFF', weight: 20, stockRemaining: 60, colorHex: '#ca8a04' },
                { id: 'w4', label: '+40 Points', rewardType: 'points', valueLabel: '40 pts', weight: 25, stockRemaining: -1, colorHex: '#4338ca' },
                { id: 'w5', label: '5% OFF', rewardType: 'discount', valueLabel: '5% OFF', weight: 20, stockRemaining: -1, colorHex: '#be185d' },
              ],
            },
      };
      setDraft(next);
      await handleSaveConfig(next);
    }
  };

  const handleAddBranch = async (e: FormEvent) => {
    e.preventDefault();
    if (!draft || !branchName.trim()) return;
    const parsedLat = branchLat.trim() ? Number(branchLat) : undefined;
    const parsedLng = branchLng.trim() ? Number(branchLng) : undefined;
    const next: OutletLoyaltyConfig = {
      ...draft,
      branches: [
        ...draft.branches,
        {
          id: `br-${Date.now()}`,
          name: branchName.trim(),
          locality: branchLocality.trim() || activeVendor.area || activeVendor.city,
          city: activeVendor.city,
          hours: draft.hours,
          lat: typeof parsedLat === 'number' && Number.isFinite(parsedLat) ? parsedLat : undefined,
          lng: typeof parsedLng === 'number' && Number.isFinite(parsedLng) ? parsedLng : undefined,
        },
      ],
    };
    setDraft(next);
    setBranchName('');
    setBranchLocality('');
    setBranchLat('');
    setBranchLng('');
    await handleSaveConfig(next);
  };

  const handleCaptureBranchGps = () => {
    if (!navigator.geolocation) {
      onToast('Browser geolocation is unavailable on this device.');
      return;
    }
    navigator.geolocation.getCurrentPosition(
      (pos) => {
        setBranchLat(pos.coords.latitude.toFixed(6));
        setBranchLng(pos.coords.longitude.toFixed(6));
        onToast('Captured branch GPS coordinates!');
      },
      () => {
        onToast('Could not read GPS location. You can paste latitude/longitude manually.');
      },
      { enableHighAccuracy: true, timeout: 8000 }
    );
  };

  const handleMenuPhotoUpload = (e: ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    if (file.size > 7 * 1024 * 1024) {
      onToast('Please choose a menu photo under 7 MB.');
      return;
    }
    const reader = new FileReader();
    reader.onload = () => {
      if (typeof reader.result === 'string') {
        setAiMenuImageDataUrl(reader.result);
      }
    };
    reader.readAsDataURL(file);
  };

  const handleRunAiMenuScan = async (e: FormEvent) => {
    e.preventDefault();
    if (!aiMenuImageDataUrl && !aiMenuCsvText.trim()) {
      onToast('Upload a photo of your printed menu or paste menu items first.');
      return;
    }
    setAiMenuScanning(true);
    try {
      const res = await scanMenuWithAi(user, activeVendor.id, {
        imageBase64: aiMenuImageDataUrl || undefined,
        csvText: aiMenuCsvText.trim() || undefined,
        outletName: activeVendor.name,
      });
      setAiMenuItems(res.items);
      onToast(`Extracted ${res.items.length} dishes! Review and click Publish to Live QR Menu.`);
    } catch (err) {
      onToast(err instanceof Error ? err.message : 'AI menu scan failed.');
    } finally {
      setAiMenuScanning(false);
    }
  };

  const handlePublishAiMenu = async () => {
    if (aiMenuItems.length === 0) return;
    setAiMenuPublishing(true);
    try {
      const inrRate = CURRENCIES.INR.rate || 84;
      const converted: VendorProduct[] = aiMenuItems
        .filter((it) => it.name.trim().length > 0)
        .map((it, idx) => ({
          id: `aimenu-${Date.now()}-${idx}`,
          name: it.name.trim(),
          serves: '1 serving',
          foodType: it.foodType,
          priceUsd: it.priceInr > 0 ? Math.round((it.priceInr / inrRate) * 100) / 100 : 0,
          description: it.description.trim() || `${it.name.trim()} from ${activeVendor.name}`,
          image: activeVendor.image,
          menuSection: it.menuSection.trim() || 'Menu Specials',
          inStock: true,
          showInShop: true,
        }));
      const nextProducts =
        aiMenuMode === 'replace'
          ? converted
          : [...(activeVendor.products || []), ...converted];
      await updateVendorInCloud(activeVendor.id, { products: nextProducts });
      onToast(
        `Published ${converted.length} items to ${activeVendor.name}'s Live QR Menu (/b/${activeVendor.slug})!`
      );
      setAiMenuItems([]);
      setAiMenuImageDataUrl('');
      setAiMenuCsvText('');
    } catch (err) {
      onToast(err instanceof Error ? err.message : 'Could not publish menu items.');
    } finally {
      setAiMenuPublishing(false);
    }
  };

  const handleResolveStampRequest = async (
    requestId: string,
    decision: 'approve' | 'reject'
  ) => {
    setResolvingReqId(requestId);
    try {
      const res = await resolveStampRequest(user, activeVendor.id, requestId, {
        decision,
        staffId: posStaffId || undefined,
        staffPin: posStaffPin || undefined,
      });
      if (decision === 'approve') {
        onToast(
          res.autoIssuedReward
            ? `Approved! Reward unlocked automatically: ${res.autoIssuedReward.title} (${res.autoIssuedReward.code})`
            : `Approved +${res.request.stampsRequested} stamp for ${res.request.customerName}!`
        );
      } else {
        onToast(`Rejected stamp request from ${res.request.customerName}.`);
      }
      await loadHub(activeVendor.id);
    } catch (err) {
      onToast(err instanceof Error ? err.message : 'Could not resolve stamp request.');
    } finally {
      setResolvingReqId(null);
    }
  };

  const handlePosScan = async (e: FormEvent) => {
    e.preventDefault();
    if (!posTokenInput.trim()) return;
    setPosBusy(true);
    try {
      const res = await scanCustomerCounterQr(user, activeVendor.id, {
        qrToken: posTokenInput.trim(),
        branchId: posBranchId,
        staffId: posStaffId || undefined,
        staffPin: posStaffPin || undefined,
        action: posAction,
        stampsCount: posStampsCount,
        billAmountInr: posBillInr,
        voucherCode: posVoucherCode.trim() || undefined,
      });
      setPosTokenInput('');
      setPosVoucherCode('');
      onToast(
        res.autoIssuedReward
          ? `Verified! Reward unlocked automatically: ${res.autoIssuedReward.title} (${res.autoIssuedReward.code})`
          : `Verified counter action: ${res.transaction.note || res.transaction.type}`
      );
      if (res.fraudAlert) {
        onToast(`Anti-Fraud Alert flagged: ${res.fraudAlert.reason}`);
      }
      await loadHub(activeVendor.id);
    } catch (err) {
      onToast(err instanceof Error ? err.message : 'Counter POS scan failed.');
    } finally {
      setPosBusy(false);
    }
  };

  const handleAddStaff = async (e: FormEvent) => {
    e.preventDefault();
    try {
      await addOutletStaffMember(user, activeVendor.id, {
        name: staffName.trim(),
        branchId: staffBranchId,
        role: staffRole,
        pin: staffPin,
      });
      setStaffName('');
      setStaffPin('');
      onToast('Branch staff account created!');
      await loadHub(activeVendor.id);
    } catch (err) {
      onToast(err instanceof Error ? err.message : 'Could not add staff.');
    }
  };

  const handleIssueGiftCard = async (e: FormEvent) => {
    e.preventDefault();
    try {
      const res = await issueOwnerGiftCard(user, activeVendor.id, {
        recipientPhone: gcPhone,
        recipientName: gcName || 'Guest',
        amountInr: gcAmount,
      });
      setGcPhone('');
      setGcName('');
      onToast(`Issued Gift Card ${res.giftCard.code} (₹${res.giftCard.originalAmountInr})`);
      await loadHub(activeVendor.id);
    } catch (err) {
      onToast(err instanceof Error ? err.message : 'Could not issue gift card.');
    }
  };

  const handleRedeemGiftCard = async (e: FormEvent) => {
    e.preventDefault();
    try {
      const res = await redeemOwnerGiftCard(user, activeVendor.id, redeemCode.trim(), {
        amountInr: redeemAmt,
        branchId: posBranchId,
      });
      onToast(
        `Redeemed ₹${redeemAmt} from ${res.giftCard.code}. Remaining balance: ₹${res.giftCard.balanceInr}`
      );
      setRedeemCode('');
      await loadHub(activeVendor.id);
    } catch (err) {
      onToast(err instanceof Error ? err.message : 'Could not redeem gift card.');
    }
  };

  const handleCsvImport = async (e: FormEvent) => {
    e.preventDefault();
    const lines = csvText
      .split(/\r?\n/)
      .map((l) => l.trim())
      .filter(Boolean);
    const rows = lines
      .map((line) => {
        const [phone, name, stamps] = line.split(',').map((c) => c.trim());
        return {
          phone: phone || '',
          name: name || undefined,
          stamps: stamps ? Number(stamps) : undefined,
        };
      })
      .filter((r) => /\d{10}/.test(r.phone.replace(/\D/g, '')));
    try {
      const res = await importOutletCrmCsv(user, activeVendor.id, {
        marketingConsentConfirmed: csvConsentConfirmed,
        rows,
      });
      setCsvText('');
      onToast(`Imported ${res.imported} opted-in diners (${res.skipped} skipped).`);
      await loadHub(activeVendor.id);
    } catch (err) {
      onToast(err instanceof Error ? err.message : 'CSV import failed.');
    }
  };

  const handleCsvExport = async () => {
    try {
      const res = await exportOutletCrmCsv(user, activeVendor.id);
      const blob = new Blob([res.csv], { type: 'text/csv;charset=utf-8' });
      const url = URL.createObjectURL(blob);
      const a = document.createElement('a');
      a.download = res.filename;
      a.href = url;
      a.click();
      window.setTimeout(() => URL.revokeObjectURL(url), 1000);
      onToast(`Exported ${res.rowCount} customer rows (formula-injection safe).`);
    } catch (err) {
      onToast(err instanceof Error ? err.message : 'CSV export failed.');
    }
  };

  const handleConnectWhatsApp = async (e: FormEvent) => {
    e.preventDefault();
    try {
      await connectOutletWhatsApp(user, activeVendor.id, {
        phoneNumberId: waPhoneId,
        wabaId: waWabaId,
        displayPhone: waDisplayPhone,
        accessToken: waAccessToken,
      });
      setWaAccessToken('');
      onToast('Official Meta WhatsApp Cloud API connected & token encrypted (AES-256-GCM) on server!');
      await loadHub(activeVendor.id);
    } catch (err) {
      onToast(err instanceof Error ? err.message : 'Could not connect Meta WhatsApp.');
    }
  };

  const handleSyncTemplates = async () => {
    try {
      const res = await syncOutletWhatsAppTemplates(user, activeVendor.id);
      onToast(
        res.syncedFromMeta
          ? `Synced ${res.templates.length} approved templates directly from Meta!`
          : `Loaded ${res.templates.length} ready templates.`
      );
      await loadHub(activeVendor.id);
    } catch (err) {
      onToast(err instanceof Error ? err.message : 'Template sync failed.');
    }
  };

  const handleSendCampaign = async (e: FormEvent) => {
    e.preventDefault();
    try {
      const res = await sendOutletWhatsAppCampaign(user, activeVendor.id, {
        templateName: waTemplateName,
        cohort: waCohort,
        offerParam: waOfferParam,
      });
      onToast(
        `Campaign processed for ${res.targeted} opted-in diners (${res.delivered} sent via Meta, ${res.failedOrSandbox} sandbox).`
      );
      await loadHub(activeVendor.id);
    } catch (err) {
      onToast(err instanceof Error ? err.message : 'Could not send campaign.');
    }
  };

  const handleCheckout = async (
    planId?: LoyaltyPlanId,
    addonId?: GrowthAddonDefinition['id']
  ) => {
    try {
      const couponCodeToUse = planId && appliedCoupon?.code ? appliedCoupon.code : undefined;
      const res = await startLoyaltySubscriptionCheckout(user, activeVendor.id, {
        planId,
        addonId,
        couponCode: couponCodeToUse,
        vendorGstin: billingGstin.trim() || undefined,
        vendorState: billingState.trim() || 'Telangana',
      });
      if (res.mode === 'razorpay_live' && res.orderId && res.keyId) {
        const RazorpayCtor = (window as unknown as { Razorpay?: new (opts: Record<string, unknown>) => { open: () => void } }).Razorpay;
        if (!RazorpayCtor) {
          onToast('Razorpay Checkout script not loaded — please refresh and retry.');
          return;
        }
        const rzp = new RazorpayCtor({
          key: res.keyId,
          order_id: res.orderId,
          amount: Math.round((res.amountInr || 0) * 100),
          currency: 'INR',
          name: 'FindMyBites Loyalty',
          description: res.description || 'Yearly Plan',
          handler: async (resp: {
            razorpay_order_id: string;
            razorpay_payment_id: string;
            razorpay_signature: string;
          }) => {
            try {
              const verified = await verifyLoyaltyRazorpayPayment(user, activeVendor.id, {
                ...resp,
                planId,
                addonId,
                couponCode: couponCodeToUse,
                vendorGstin: billingGstin.trim() || undefined,
                vendorState: billingState.trim() || 'Telangana',
              });
              onToast(
                verified.invoice
                  ? `Payment verified! GST Invoice ${verified.invoice.invoiceNumber} issued.`
                  : verified.invoiceNotice || 'Payment verified and plan activated!'
              );
              await loadHub(activeVendor.id);
            } catch (verErr) {
              onToast(verErr instanceof Error ? verErr.message : 'Payment verification failed.');
            }
          },
        });
        rzp.open();
      } else {
        onToast(
          res.invoice
            ? `Activated! GST Invoice ${res.invoice.invoiceNumber} generated.`
            : 'Plan updated successfully!'
        );
        await loadHub(activeVendor.id);
      }
    } catch (err) {
      onToast(err instanceof Error ? err.message : 'Checkout failed.');
    }
  };

  const renewalDaysLeft =
    draft?.planExpiresAtIso
      ? Math.ceil((Date.parse(draft.planExpiresAtIso) - Date.now()) / 86400_000)
      : null;

  return (
    <div className="space-y-5">
      {/* Top Outlet Bar & Quick Studio Launch */}
      <div className="flex flex-wrap items-center justify-between gap-3 rounded-2xl border border-border bg-card p-4">
        <div className="flex flex-wrap items-center gap-3">
          {myVendors.length > 1 ? (
            <select
              value={activeVendor.id}
              onChange={(e) => setSelectedVendorId(e.target.value)}
              className="h-10 rounded-xl border border-input bg-background px-3 text-xs font-bold text-foreground"
            >
              {myVendors.map((v) => (
                <option key={v.id} value={v.id}>
                  {v.name} ({v.city})
                </option>
              ))}
            </select>
          ) : (
            <div>
              <p className="text-sm font-bold text-foreground">{activeVendor.name}</p>
              <p className="text-xs text-muted-foreground">
                Plan: <strong className="capitalize text-brand">{draft?.planId || 'launchpad'}</strong>
                {renewalDaysLeft !== null ? ` · Renews in ${renewalDaysLeft} days` : ''}
              </p>
            </div>
          )}
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <button
            type="button"
            onClick={() => onOpenPublicOutlet(activeVendor.slug)}
            className="inline-flex min-h-[38px] cursor-pointer items-center gap-1.5 rounded-xl border border-border bg-background px-3 text-xs font-semibold text-foreground hover:border-brand hover:text-brand whitespace-nowrap"
          >
            <ExternalLink className="size-3.5" aria-hidden="true" />
            <span>View /b/{activeVendor.slug}</span>
          </button>
          <button
            type="button"
            onClick={() => setStudioOpen(true)}
            className="inline-flex min-h-[38px] cursor-pointer items-center gap-1.5 rounded-xl bg-brand px-3.5 text-xs font-semibold text-brand-foreground hover:bg-brand-hover whitespace-nowrap"
          >
            <Printer className="size-3.5" aria-hidden="true" />
            <span>QR Standee Studio (300 DPI)</span>
          </button>
        </div>
      </div>

      {/* Sub-Navigation */}
      <div className="flex items-center gap-1.5 overflow-x-auto rounded-xl border border-border bg-secondary p-1">
        {(
          [
            { id: 'programs', label: 'Programs & Rewards', icon: Sparkles },
            { id: 'aimenu', label: 'AI Menu Scanner', icon: Camera },
            {
              id: 'pos',
              label:
                data && data.pendingStampRequests.length > 0
                  ? `Counter POS (${data.pendingStampRequests.length})`
                  : 'Counter POS & Staff',
              icon: ScanLine,
            },
            { id: 'crm', label: 'Analytics & CRM', icon: BarChart3 },
            { id: 'whatsapp', label: 'WhatsApp Cloud API', icon: MessageCircle },
            { id: 'billing', label: 'Plan & Coupons', icon: CreditCard },
            {
              id: 'support',
              label:
                data && data.supportTickets.filter((t) => t.status !== 'resolved').length > 0
                  ? `Support (${data.supportTickets.filter((t) => t.status !== 'resolved').length})`
                  : 'Support',
              icon: LifeBuoy,
            },
          ] as const
        ).map((tab) => (
          <button
            key={tab.id}
            type="button"
            onClick={() => setSection(tab.id)}
            className={`inline-flex min-h-[38px] flex-1 cursor-pointer items-center justify-center gap-1.5 rounded-lg px-3 text-xs font-semibold transition-colors whitespace-nowrap shrink-0 ${
              section === tab.id
                ? 'bg-background text-foreground shadow-sm'
                : 'text-muted-foreground hover:text-foreground'
            }`}
          >
            <tab.icon className="size-3.5" aria-hidden="true" />
            <span>{tab.label}</span>
          </button>
        ))}
      </div>

      {loading || !draft || !data ? (
        <div className="flex items-center justify-center gap-2 rounded-2xl border border-border bg-card p-10 text-xs text-muted-foreground">
          <Loader2 className="size-4 animate-spin" />
          <span>Loading Loyalty &amp; QR Hub...</span>
        </div>
      ) : (
        <>
          {/* SECTION 1: PROGRAMS, FLASH DEALS, GAMIFICATION & BRANCHES */}
          {section === 'programs' && (
            <div className="space-y-6">
              {/* Outlet Profile Details */}
              <div className="rounded-2xl border border-border bg-card p-5">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <h3 className="text-sm font-bold text-foreground">Public Outlet Info &amp; Google Review Booster</h3>
                  <button
                    type="button"
                    disabled={saving}
                    onClick={() => handleSaveConfig()}
                    className="inline-flex min-h-[36px] cursor-pointer items-center gap-1.5 rounded-lg bg-brand px-3.5 text-xs font-semibold text-brand-foreground hover:bg-brand-hover disabled:opacity-50"
                  >
                    <Save className="size-3.5" aria-hidden="true" />
                    <span>{saving ? 'Saving...' : 'Save Changes'}</span>
                  </button>
                </div>
                <div className="mt-4 grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
                  <div>
                    <label className="block text-[11px] font-semibold text-muted-foreground">Food Category</label>
                    <select
                      value={draft.foodCategory || FOOD_OUTLET_CATEGORIES[0]}
                      onChange={(e) =>
                        setDraft({ ...draft, foodCategory: e.target.value as FoodOutletCategory })
                      }
                      className="mt-1 h-9 w-full rounded-lg border border-input bg-background px-2.5 text-xs text-foreground"
                    >
                      {FOOD_OUTLET_CATEGORIES.map((c) => (
                        <option key={c} value={c}>
                          {c}
                        </option>
                      ))}
                    </select>
                  </div>
                  <div>
                    <label className="block text-[11px] font-semibold text-muted-foreground">Opening Hours</label>
                    <input
                      type="text"
                      value={draft.hours || ''}
                      onChange={(e) => setDraft({ ...draft, hours: e.target.value })}
                      placeholder="10:00 AM – 10:30 PM"
                      className="mt-1 h-9 w-full rounded-lg border border-input bg-background px-2.5 text-xs text-foreground"
                    />
                  </div>
                  <div>
                    <label className="block text-[11px] font-semibold text-muted-foreground">PIN Code</label>
                    <input
                      type="text"
                      value={draft.pincode || ''}
                      onChange={(e) =>
                        setDraft({ ...draft, pincode: e.target.value.replace(/\D/g, '').slice(0, 6) })
                      }
                      placeholder="500072"
                      className="mt-1 h-9 w-full rounded-lg border border-input bg-background px-2.5 font-mono text-xs text-foreground"
                    />
                  </div>
                  <div>
                    <label className="block text-[11px] font-semibold text-muted-foreground">Google Maps Review URL</label>
                    <input
                      type="url"
                      value={draft.googleReviewUrl || ''}
                      onChange={(e) => setDraft({ ...draft, googleReviewUrl: e.target.value })}
                      placeholder="https://g.page/r/..."
                      className="mt-1 h-9 w-full rounded-lg border border-input bg-background px-2.5 text-xs text-foreground"
                    />
                  </div>
                </div>
              </div>

              {/* Loyalty Programs + Quick Create */}
              <div className="grid gap-5 lg:grid-cols-12">
                <form
                  onSubmit={handleAddProgram}
                  className="space-y-3 rounded-2xl border border-border bg-card p-5 lg:col-span-5"
                >
                  <h3 className="text-sm font-bold text-foreground">Create Loyalty Programme</h3>
                  <select
                    value={newProgType}
                    onChange={(e) => setNewProgType(e.target.value as LoyaltyProgramType)}
                    className="h-9 w-full rounded-lg border border-input bg-background px-2.5 text-xs text-foreground"
                  >
                    <option value="stamps">Digital Stamp Card</option>
                    <option value="points">Points Programme (per ₹100)</option>
                    <option value="visits">Visit Tracker Card</option>
                    <option value="vip_tier">VIP Tiers (Silver / Gold / Platinum)</option>
                    <option value="referral">Referral Reward</option>
                  </select>
                  <input
                    type="text"
                    required
                    value={newProgTitle}
                    onChange={(e) => setNewProgTitle(e.target.value)}
                    placeholder="Programme title"
                    className="h-9 w-full rounded-lg border border-input bg-background px-2.5 text-xs text-foreground"
                  />
                  <div className="grid grid-cols-2 gap-2">
                    <input
                      type="number"
                      min={1}
                      max={10000}
                      value={newProgTarget}
                      onChange={(e) => setNewProgTarget(Number(e.target.value))}
                      placeholder="Target (e.g. 6)"
                      className="h-9 w-full rounded-lg border border-input bg-background px-2.5 font-mono text-xs text-foreground"
                    />
                    <input
                      type="text"
                      required
                      value={newProgReward}
                      onChange={(e) => setNewProgReward(e.target.value)}
                      placeholder="Reward (e.g. Free Coffee)"
                      className="h-9 w-full rounded-lg border border-input bg-background px-2.5 text-xs text-foreground"
                    />
                  </div>
                  <button
                    type="submit"
                    className="inline-flex min-h-[38px] w-full cursor-pointer items-center justify-center gap-1.5 rounded-xl bg-brand px-3 text-xs font-semibold text-brand-foreground hover:bg-brand-hover"
                  >
                    <Plus className="size-3.5" aria-hidden="true" />
                    <span>Add Programme</span>
                  </button>
                </form>

                <div className="space-y-3 rounded-2xl border border-border bg-card p-5 lg:col-span-7">
                  <div className="flex items-center justify-between">
                    <h3 className="text-sm font-bold text-foreground">
                      Active Programmes ({draft.programs.length})
                    </h3>
                    <div className="flex items-center gap-2">
                      <button
                        type="button"
                        onClick={() => handleToggleGame('scratch')}
                        className={`min-h-[32px] cursor-pointer rounded-lg border px-2.5 text-[11px] font-semibold ${
                          draft.scratchCampaign?.active
                            ? 'border-emerald-500/50 bg-emerald-500/10 text-emerald-700 dark:text-emerald-300'
                            : 'border-border bg-background text-muted-foreground'
                        }`}
                      >
                        {draft.scratchCampaign?.active ? 'Scratch & Win: ON' : 'Enable Scratch & Win'}
                      </button>
                      <button
                        type="button"
                        onClick={() => handleToggleGame('spin')}
                        className={`min-h-[32px] cursor-pointer rounded-lg border px-2.5 text-[11px] font-semibold ${
                          draft.spinCampaign?.active
                            ? 'border-emerald-500/50 bg-emerald-500/10 text-emerald-700 dark:text-emerald-300'
                            : 'border-border bg-background text-muted-foreground'
                        }`}
                      >
                        {draft.spinCampaign?.active ? 'Spin Wheel: ON' : 'Enable Spin Wheel'}
                      </button>
                    </div>
                  </div>
                  {draft.programs.length === 0 ? (
                    <p className="text-xs text-muted-foreground">
                      Add your first stamp card or points programme on the left — it will automatically appear on your `/b/{activeVendor.slug}` page and QR Counter Standee.
                    </p>
                  ) : (
                    <div className="space-y-2">
                      {draft.programs.map((p) => (
                        <div
                          key={p.id}
                          className="flex items-center justify-between gap-2 rounded-xl border border-border bg-background p-3 text-xs"
                        >
                          <div>
                            <p className="font-bold text-foreground">
                              {p.title}{' '}
                              <span className="font-normal text-muted-foreground capitalize">
                                ({p.type.replace('_', ' ')})
                              </span>
                            </p>
                            <p className="text-muted-foreground">
                              Target: {p.targetCount} · Reward: <strong className="text-foreground">{p.rewardTitle}</strong>
                            </p>
                          </div>
                          <button
                            type="button"
                            onClick={() => {
                              const next = {
                                ...draft,
                                programs: draft.programs.filter((x) => x.id !== p.id),
                              };
                              setDraft(next);
                              void handleSaveConfig(next);
                            }}
                            aria-label="Remove programme"
                            className="grid size-8 cursor-pointer place-items-center rounded-lg text-muted-foreground hover:bg-rose-500/10 hover:text-rose-600"
                          >
                            <Trash2 className="size-3.5" />
                          </button>
                        </div>
                      ))}
                    </div>
                  )}
                </div>
              </div>

              {/* Points Reward Catalogue Builder */}
              <div className="grid gap-5 lg:grid-cols-12">
                <form
                  onSubmit={handleAddRewardCatalogItem}
                  className="space-y-3 rounded-2xl border border-border bg-card p-5 lg:col-span-5"
                >
                  <div className="flex items-center gap-2">
                    <Gift className="size-4 text-brand" aria-hidden="true" />
                    <h3 className="text-sm font-bold text-foreground">
                      Add Points Reward Catalogue Item
                    </h3>
                  </div>
                  <p className="text-[11px] text-muted-foreground">
                    Let regulars redeem accumulated points in their wallet for instant counter vouchers.
                  </p>
                  <select
                    value={rwdType}
                    onChange={(e) => {
                      const nextType = e.target.value as RewardCatalogType;
                      setRwdType(nextType);
                      if (nextType === 'free_product') setRwdValueLabel('Free Item');
                      if (nextType === 'percent_off') setRwdValueLabel('15% OFF');
                      if (nextType === 'fixed_off') setRwdValueLabel('₹150 OFF');
                      if (nextType === 'bogo') setRwdValueLabel('Buy 1 Get 1 Free');
                      if (nextType === 'free_delivery') setRwdValueLabel('Free Delivery');
                    }}
                    className="h-9 w-full rounded-lg border border-input bg-background px-2.5 text-xs text-foreground"
                  >
                    <option value="free_product">Free Product / Dish</option>
                    <option value="percent_off">% Off Entire Bill</option>
                    <option value="fixed_off">Fixed ₹ Off Bill</option>
                    <option value="bogo">Buy 1 Get 1 (BOGO)</option>
                    <option value="free_delivery">Free Local Delivery</option>
                  </select>
                  <input
                    type="text"
                    required
                    value={rwdTitle}
                    onChange={(e) => setRwdTitle(e.target.value)}
                    placeholder="e.g. Free Belgian Brownie or 20% Off Coffee"
                    className="h-9 w-full rounded-lg border border-input bg-background px-2.5 text-xs text-foreground"
                  />
                  <div className="grid grid-cols-3 gap-2">
                    <input
                      type="text"
                      required
                      value={rwdValueLabel}
                      onChange={(e) => setRwdValueLabel(e.target.value)}
                      placeholder="Value label"
                      className="h-9 rounded-lg border border-input bg-background px-2.5 text-xs text-foreground"
                    />
                    <input
                      type="number"
                      min={10}
                      max={100000}
                      value={rwdPointsCost}
                      onChange={(e) => setRwdPointsCost(Number(e.target.value))}
                      placeholder="Pts cost"
                      className="h-9 rounded-lg border border-input bg-background px-2.5 font-mono text-xs text-foreground"
                    />
                    <input
                      type="number"
                      min={0}
                      value={rwdStock}
                      onChange={(e) => setRwdStock(e.target.value)}
                      placeholder="Stock (∞)"
                      className="h-9 rounded-lg border border-input bg-background px-2.5 font-mono text-xs text-foreground"
                    />
                  </div>
                  <button
                    type="submit"
                    className="inline-flex min-h-[38px] w-full cursor-pointer items-center justify-center gap-1.5 rounded-xl bg-foreground px-3 text-xs font-semibold text-background hover:opacity-90"
                  >
                    <Plus className="size-3.5" aria-hidden="true" />
                    <span>Add Reward to Catalogue</span>
                  </button>
                </form>

                <div className="space-y-3 rounded-2xl border border-border bg-card p-5 lg:col-span-7">
                  <div className="flex items-center justify-between gap-2">
                    <h3 className="text-sm font-bold text-foreground">
                      Points Reward Catalogue ({(draft.rewardCatalogue || []).length})
                    </h3>
                    <span className="text-[11px] text-muted-foreground">
                      Visible on /b/{activeVendor.slug} &amp; Customer Wallet
                    </span>
                  </div>
                  {(draft.rewardCatalogue || []).length === 0 ? (
                    <p className="text-xs text-muted-foreground">
                      No points rewards yet. Add free items, % discounts, ₹ off vouchers, BOGO deals, or free delivery perks on the left.
                    </p>
                  ) : (
                    <div className="grid gap-2 sm:grid-cols-2">
                      {(draft.rewardCatalogue || []).map((item) => (
                        <div
                          key={item.id}
                          className="flex items-start justify-between gap-2 rounded-xl border border-border bg-background p-3 text-xs"
                        >
                          <div className="min-w-0">
                            <p className="font-bold text-foreground truncate">{item.title}</p>
                            <p className="mt-0.5 text-[11px] text-muted-foreground">
                              <span className="font-mono font-bold text-brand">
                                {item.pointsCost} pts
                              </span>{' '}
                              · {item.valueLabel}
                              {item.stockRemaining >= 0 ? ` · ${item.stockRemaining} left` : ' · Unlimited'}
                            </p>
                          </div>
                          <button
                            type="button"
                            onClick={() => {
                              const next: OutletLoyaltyConfig = {
                                ...draft,
                                rewardCatalogue: (draft.rewardCatalogue || []).filter(
                                  (x) => x.id !== item.id
                                ),
                              };
                              setDraft(next);
                              void handleSaveConfig(next);
                            }}
                            aria-label="Remove reward item"
                            className="grid size-7 shrink-0 cursor-pointer place-items-center rounded-lg text-muted-foreground hover:bg-rose-500/10 hover:text-rose-600"
                          >
                            <Trash2 className="size-3.5" aria-hidden="true" />
                          </button>
                        </div>
                      ))}
                    </div>
                  )}
                </div>
              </div>

              {/* Flash Deals & Branches */}
              <div className="grid gap-5 lg:grid-cols-2">
                <div className="rounded-2xl border border-border bg-card p-5">
                  <h3 className="text-sm font-bold text-foreground">Time-Bound Flash Deals</h3>
                  <form onSubmit={handleAddFlashDeal} className="mt-3 grid grid-cols-2 gap-2">
                    <input
                      type="text"
                      required
                      value={dealTitle}
                      onChange={(e) => setDealTitle(e.target.value)}
                      placeholder="Happy Hour Cold Brew"
                      className="col-span-2 h-9 rounded-lg border border-input bg-background px-2.5 text-xs text-foreground"
                    />
                    <input
                      type="text"
                      value={dealDiscount}
                      onChange={(e) => setDealDiscount(e.target.value)}
                      placeholder="20% OFF"
                      className="h-9 rounded-lg border border-input bg-background px-2.5 text-xs text-foreground"
                    />
                    <input
                      type="number"
                      min={1}
                      max={168}
                      value={dealHours}
                      onChange={(e) => setDealHours(Number(e.target.value))}
                      placeholder="Duration (hrs)"
                      className="h-9 rounded-lg border border-input bg-background px-2.5 font-mono text-xs text-foreground"
                    />
                    <input
                      type="text"
                      value={dealCode}
                      onChange={(e) => setDealCode(e.target.value)}
                      placeholder="Optional code (e.g. BREW20)"
                      className="h-9 rounded-lg border border-input bg-background px-2.5 font-mono text-xs text-foreground"
                    />
                    <button
                      type="submit"
                      className="inline-flex h-9 cursor-pointer items-center justify-center gap-1 rounded-lg bg-foreground px-3 text-xs font-semibold text-background"
                    >
                      <Plus className="size-3.5" />
                      <span>Publish Deal</span>
                    </button>
                  </form>
                  <div className="mt-3 space-y-2">
                    {draft.flashDeals.map((d) => (
                      <div key={d.id} className="flex items-center justify-between rounded-lg border border-border bg-background px-3 py-2 text-xs">
                        <span>
                          <strong className="text-brand">{d.discountLabel}</strong> · {d.title}
                        </span>
                        <button
                          type="button"
                          onClick={() => {
                            const next = { ...draft, flashDeals: draft.flashDeals.filter((x) => x.id !== d.id) };
                            setDraft(next);
                            void handleSaveConfig(next);
                          }}
                          className="cursor-pointer text-muted-foreground hover:text-rose-600"
                        >
                          <Trash2 className="size-3.5" />
                        </button>
                      </div>
                    ))}
                  </div>
                </div>

                <div className="rounded-2xl border border-border bg-card p-5">
                  <div className="flex items-center justify-between gap-2">
                    <h3 className="text-sm font-bold text-foreground">
                      Outlet Branches &amp; GPS ({draft.branches.length})
                    </h3>
                    <button
                      type="button"
                      onClick={handleCaptureBranchGps}
                      className="inline-flex cursor-pointer items-center gap-1 text-[11px] font-semibold text-brand hover:underline"
                    >
                      <MapPin className="size-3" aria-hidden="true" />
                      <span>Use Current GPS</span>
                    </button>
                  </div>
                  <p className="mt-1 text-[11px] text-muted-foreground">
                    Add GPS coordinates so your single QR standee auto-detects the nearest branch on customer phones.
                  </p>
                  <form onSubmit={handleAddBranch} className="mt-3 grid grid-cols-2 gap-2">
                    <input
                      type="text"
                      required
                      value={branchName}
                      onChange={(e) => setBranchName(e.target.value)}
                      placeholder="Branch name (e.g. Jubilee Hills)"
                      className="h-9 rounded-lg border border-input bg-background px-2.5 text-xs text-foreground"
                    />
                    <input
                      type="text"
                      value={branchLocality}
                      onChange={(e) => setBranchLocality(e.target.value)}
                      placeholder="Locality"
                      className="h-9 rounded-lg border border-input bg-background px-2.5 text-xs text-foreground"
                    />
                    <input
                      type="text"
                      value={branchLat}
                      onChange={(e) => setBranchLat(e.target.value)}
                      placeholder="Latitude (optional, e.g. 17.4326)"
                      className="h-9 rounded-lg border border-input bg-background px-2.5 font-mono text-xs text-foreground"
                    />
                    <input
                      type="text"
                      value={branchLng}
                      onChange={(e) => setBranchLng(e.target.value)}
                      placeholder="Longitude (optional, e.g. 78.4071)"
                      className="h-9 rounded-lg border border-input bg-background px-2.5 font-mono text-xs text-foreground"
                    />
                    <button
                      type="submit"
                      className="col-span-2 inline-flex h-9 cursor-pointer items-center justify-center gap-1 rounded-lg border border-border bg-background text-xs font-semibold text-foreground hover:border-brand"
                    >
                      <Plus className="size-3.5" />
                      <span>Add Physical Branch</span>
                    </button>
                  </form>
                  <div className="mt-3 space-y-1.5">
                    {draft.branches.map((b) => (
                      <div key={b.id} className="flex items-center justify-between gap-2 rounded-lg border border-border bg-background px-3 py-2 text-xs">
                        <span>
                          <strong>{b.name}</strong> · {b.locality}
                          {typeof b.lat === 'number' && typeof b.lng === 'number' ? (
                            <span className="ml-1.5 font-mono text-[10px] text-emerald-700 dark:text-emerald-400">
                              GPS OK
                            </span>
                          ) : null}
                        </span>
                        <span className="font-mono text-[10px] text-muted-foreground">{b.id}</span>
                      </div>
                    ))}
                  </div>
                </div>
              </div>
            </div>
          )}

          {/* SECTION 1B: AI DIGITAL MENU SCANNER (PRINTED MENU PHOTO / CSV -> LIVE QR MENU) */}
          {section === 'aimenu' && (
            <div className="space-y-5">
              <div className="grid gap-5 lg:grid-cols-12">
                <form
                  onSubmit={handleRunAiMenuScan}
                  className="space-y-4 rounded-2xl border border-border bg-card p-5 lg:col-span-5"
                >
                  <div>
                    <div className="flex items-center gap-2">
                      <Camera className="size-4 text-brand" aria-hidden="true" />
                      <h3 className="text-sm font-bold text-foreground">
                        AI Photo-to-Digital Menu Scanner
                      </h3>
                    </div>
                    <p className="mt-1 text-xs text-muted-foreground">
                      Snap a photo of your printed cafe/restaurant menu or paste items from Excel/CSV.
                      AI categorizes every item with Veg/Non-Veg tags and INR prices for your{' '}
                      <span className="font-mono text-foreground">/b/{activeVendor.slug}</span> QR menu.
                    </p>
                  </div>

                  <div>
                    <label className="block text-[11px] font-semibold text-muted-foreground">
                      1. Upload Printed Menu Photo (JPEG, PNG, WEBP · max 7 MB)
                    </label>
                    <label className="mt-1.5 flex min-h-[112px] cursor-pointer flex-col items-center justify-center rounded-xl border border-dashed border-border bg-background p-4 text-center transition-colors hover:border-brand">
                      {aiMenuImageDataUrl ? (
                        <img
                          src={aiMenuImageDataUrl}
                          alt="Uploaded printed menu preview"
                          className="max-h-36 rounded-lg object-contain"
                        />
                      ) : (
                        <>
                          <Upload className="size-5 text-brand" aria-hidden="true" />
                          <span className="mt-1.5 text-xs font-semibold text-foreground">
                            Click to upload printed menu photo
                          </span>
                          <span className="text-[11px] text-muted-foreground">
                            Supports tabletop cards, counter boards &amp; menu pages
                          </span>
                        </>
                      )}
                      <input
                        type="file"
                        accept="image/jpeg,image/png,image/webp"
                        onChange={handleMenuPhotoUpload}
                        className="sr-only"
                      />
                    </label>
                    {aiMenuImageDataUrl && (
                      <button
                        type="button"
                        onClick={() => setAiMenuImageDataUrl('')}
                        className="mt-1.5 cursor-pointer text-[11px] font-semibold text-muted-foreground hover:text-rose-600"
                      >
                        Remove photo
                      </button>
                    )}
                  </div>

                  <div>
                    <label className="block text-[11px] font-semibold text-muted-foreground">
                      2. Or Paste Menu / CSV / WhatsApp Price List
                    </label>
                    <textarea
                      rows={5}
                      value={aiMenuCsvText}
                      onChange={(e) => setAiMenuCsvText(e.target.value)}
                      placeholder={'Cold Coffee - 180\nHazelnut Latte - 220\nEggless Belgian Chocolate Pastry - 240\nGrilled Chicken Sandwich - 260'}
                      className="mt-1 w-full rounded-xl border border-input bg-background p-3 font-mono text-xs text-foreground placeholder:text-muted-foreground"
                    />
                  </div>

                  <button
                    type="submit"
                    disabled={aiMenuScanning || (!aiMenuImageDataUrl && !aiMenuCsvText.trim())}
                    className="inline-flex min-h-[42px] w-full cursor-pointer items-center justify-center gap-2 rounded-xl bg-brand px-4 text-xs font-semibold text-brand-foreground hover:bg-brand-hover disabled:opacity-50"
                  >
                    {aiMenuScanning ? (
                      <>
                        <Loader2 className="size-4 animate-spin" aria-hidden="true" />
                        <span>Scanning Menu with AI...</span>
                      </>
                    ) : (
                      <>
                        <Sparkles className="size-4" aria-hidden="true" />
                        <span>Extract Digital Menu with AI</span>
                      </>
                    )}
                  </button>
                </form>

                {/* Editable Review & 1-Click Publish Panel */}
                <div className="space-y-4 rounded-2xl border border-border bg-card p-5 lg:col-span-7">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <div>
                      <h3 className="text-sm font-bold text-foreground">
                        Extracted Menu Preview ({aiMenuItems.length} items)
                      </h3>
                      <p className="text-[11px] text-muted-foreground">
                        Edit any name, section, price, or Veg/Non-Veg tag before publishing live.
                      </p>
                    </div>
                    {aiMenuItems.length > 0 && (
                      <div className="flex items-center gap-2">
                        <select
                          value={aiMenuMode}
                          onChange={(e) => setAiMenuMode(e.target.value as 'append' | 'replace')}
                          className="h-9 rounded-lg border border-input bg-background px-2.5 text-xs font-semibold"
                        >
                          <option value="append">Add to Existing Menu</option>
                          <option value="replace">Replace Existing Menu</option>
                        </select>
                        <button
                          type="button"
                          disabled={aiMenuPublishing}
                          onClick={handlePublishAiMenu}
                          className="inline-flex h-9 cursor-pointer items-center gap-1.5 rounded-lg bg-emerald-600 px-3.5 text-xs font-semibold text-white hover:bg-emerald-700 disabled:opacity-50 whitespace-nowrap"
                        >
                          <Check className="size-3.5" aria-hidden="true" />
                          <span>{aiMenuPublishing ? 'Publishing...' : 'Publish to Live QR Menu'}</span>
                        </button>
                      </div>
                    )}
                  </div>

                  {aiMenuItems.length === 0 ? (
                    <div className="rounded-xl border border-dashed border-border bg-background p-8 text-center text-xs text-muted-foreground">
                      Upload a printed menu photo or paste your price list on the left. Extracted
                      dishes will appear here ready for 1-click publishing to your customer QR page.
                    </div>
                  ) : (
                    <div className="max-h-[420px] space-y-2.5 overflow-y-auto pr-1">
                      {aiMenuItems.map((item, idx) => (
                        <div
                          key={`${item.name}-${idx}`}
                          className="grid gap-2 rounded-xl border border-border bg-background p-3 sm:grid-cols-12"
                        >
                          <input
                            type="text"
                            value={item.name}
                            onChange={(e) =>
                              setAiMenuItems((prev) =>
                                prev.map((x, i) => (i === idx ? { ...x, name: e.target.value } : x))
                              )
                            }
                            aria-label="Dish name"
                            className="h-8 rounded-lg border border-input bg-card px-2 text-xs font-semibold sm:col-span-4"
                          />
                          <input
                            type="text"
                            value={item.menuSection}
                            onChange={(e) =>
                              setAiMenuItems((prev) =>
                                prev.map((x, i) =>
                                  i === idx ? { ...x, menuSection: e.target.value } : x
                                )
                              )
                            }
                            aria-label="Menu section"
                            className="h-8 rounded-lg border border-input bg-card px-2 text-xs sm:col-span-3"
                          />
                          <input
                            type="number"
                            min={0}
                            value={item.priceInr}
                            onChange={(e) =>
                              setAiMenuItems((prev) =>
                                prev.map((x, i) =>
                                  i === idx ? { ...x, priceInr: Number(e.target.value) || 0 } : x
                                )
                              )
                            }
                            aria-label="Price in INR"
                            className="h-8 rounded-lg border border-input bg-card px-2 font-mono text-xs sm:col-span-2"
                          />
                          <select
                            value={item.foodType}
                            onChange={(e) =>
                              setAiMenuItems((prev) =>
                                prev.map((x, i) =>
                                  i === idx
                                    ? { ...x, foodType: e.target.value as 'veg' | 'non-veg' }
                                    : x
                                )
                              )
                            }
                            aria-label="Veg or Non-Veg"
                            className="h-8 rounded-lg border border-input bg-card px-1.5 text-xs sm:col-span-2"
                          >
                            <option value="veg">Veg</option>
                            <option value="non-veg">Non-Veg</option>
                          </select>
                          <button
                            type="button"
                            onClick={() =>
                              setAiMenuItems((prev) => prev.filter((_, i) => i !== idx))
                            }
                            aria-label="Remove item"
                            className="grid h-8 cursor-pointer place-items-center rounded-lg text-muted-foreground hover:bg-rose-500/10 hover:text-rose-600 sm:col-span-1"
                          >
                            <Trash2 className="size-3.5" aria-hidden="true" />
                          </button>
                          <input
                            type="text"
                            value={item.description}
                            onChange={(e) =>
                              setAiMenuItems((prev) =>
                                prev.map((x, i) =>
                                  i === idx ? { ...x, description: e.target.value } : x
                                )
                              )
                            }
                            placeholder="Short description"
                            className="h-8 rounded-lg border border-input bg-card px-2 text-[11px] text-muted-foreground sm:col-span-12"
                          />
                        </div>
                      ))}
                    </div>
                  )}
                </div>
              </div>
            </div>
          )}

          {/* SECTION 2: STAFF COUNTER POS, 1-TAP STAMP APPROVAL QUEUE, GIFT CARDS, ANTI-FRAUD & BRANCH COMPARISON */}
          {section === 'pos' && (
            <div className="space-y-6">
              {/* Live 1-Tap Customer Stamp Approval Queue (Druto style) */}
              <div className="rounded-2xl border border-brand-border bg-brand-soft/20 p-5">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div>
                    <h3 className="text-sm font-bold text-foreground">
                      Live 1-Tap Stamp Approval Queue ({data.pendingStampRequests.length})
                    </h3>
                    <p className="text-xs text-muted-foreground">
                      When guests scan your table QR and tap &ldquo;Request Stamp&rdquo;, approve
                      or reject their stamp here in 1 tap — no scanner hardware needed.
                    </p>
                  </div>
                  <button
                    type="button"
                    onClick={() => loadHub(activeVendor.id)}
                    className="inline-flex min-h-[34px] cursor-pointer items-center gap-1.5 rounded-lg border border-border bg-background px-3 text-xs font-semibold hover:border-brand"
                  >
                    <RefreshCw className="size-3.5" aria-hidden="true" />
                    <span>Refresh Queue</span>
                  </button>
                </div>

                {data.pendingStampRequests.length === 0 ? (
                  <p className="mt-3 rounded-xl border border-border bg-background px-4 py-3 text-xs text-muted-foreground">
                    No pending customer stamp requests right now. Share your `/b/{activeVendor.slug}` QR standee at tables and billing!
                  </p>
                ) : (
                  <div className="mt-3 grid gap-3 sm:grid-cols-2">
                    {data.pendingStampRequests.map((reqItem) => {
                      const busy = resolvingReqId === reqItem.id;
                      return (
                        <div
                          key={reqItem.id}
                          className="flex items-center justify-between gap-3 rounded-xl border border-border bg-background p-3.5"
                        >
                          <div className="min-w-0">
                            <p className="truncate text-xs font-bold text-foreground">
                              {reqItem.customerName}{' '}
                              <span className="font-mono font-normal text-muted-foreground">
                                (+91 {reqItem.customerPhone})
                              </span>
                            </p>
                            <p className="mt-0.5 text-[11px] text-muted-foreground">
                              +{reqItem.stampsRequested} stamp{reqItem.stampsRequested > 1 ? 's' : ''} ·{' '}
                              {reqItem.branchName}
                              {reqItem.billAmountInr ? ` · Bill ₹${reqItem.billAmountInr}` : ''}
                            </p>
                            {reqItem.note && (
                              <p className="mt-0.5 truncate text-[11px] text-muted-foreground">
                                Note: {reqItem.note}
                              </p>
                            )}
                          </div>
                          <div className="flex shrink-0 items-center gap-1.5">
                            <button
                              type="button"
                              disabled={busy}
                              onClick={() => handleResolveStampRequest(reqItem.id, 'approve')}
                              className="inline-flex min-h-[34px] cursor-pointer items-center gap-1 rounded-lg bg-emerald-600 px-3 text-xs font-semibold text-white hover:bg-emerald-700 disabled:opacity-50"
                            >
                              <Check className="size-3.5" aria-hidden="true" />
                              <span>Approve</span>
                            </button>
                            <button
                              type="button"
                              disabled={busy}
                              onClick={() => handleResolveStampRequest(reqItem.id, 'reject')}
                              aria-label="Reject stamp request"
                              className="grid size-[34px] cursor-pointer place-items-center rounded-lg border border-border bg-card text-muted-foreground hover:border-rose-500/50 hover:text-rose-600 disabled:opacity-50"
                            >
                              <X className="size-3.5" aria-hidden="true" />
                            </button>
                          </div>
                        </div>
                      );
                    })}
                  </div>
                )}
              </div>
              <div className="grid gap-5 lg:grid-cols-12">
                {/* Counter QR Token Verifier */}
                <form
                  onSubmit={handlePosScan}
                  className="space-y-3 rounded-2xl border border-border bg-card p-5 lg:col-span-7"
                >
                  <div className="flex items-center justify-between">
                    <div className="flex items-center gap-2">
                      <QrCode className="size-4 text-brand" aria-hidden="true" />
                      <h3 className="text-sm font-bold text-foreground">
                        Branch Staff Counter POS Scanner
                      </h3>
                    </div>
                    <span className="text-[11px] text-muted-foreground">Branch-isolated · Single-use QR</span>
                  </div>

                  <div className="grid grid-cols-2 gap-2.5">
                    <div>
                      <label className="block text-[11px] font-semibold text-muted-foreground">Branch</label>
                      <select
                        value={posBranchId}
                        onChange={(e) => setPosBranchId(e.target.value)}
                        className="mt-1 h-9 w-full rounded-lg border border-input bg-background px-2.5 text-xs"
                      >
                        {draft.branches.map((b) => (
                          <option key={b.id} value={b.id}>
                            {b.name}
                          </option>
                        ))}
                      </select>
                    </div>
                    <div>
                      <label className="block text-[11px] font-semibold text-muted-foreground">Action</label>
                      <select
                        value={posAction}
                        onChange={(e) =>
                          setPosAction(e.target.value as 'award_stamp' | 'award_points' | 'redeem_voucher')
                        }
                        className="mt-1 h-9 w-full rounded-lg border border-input bg-background px-2.5 text-xs"
                      >
                        <option value="award_stamp">Award Stamp(s)</option>
                        <option value="award_points">Award Bill Points</option>
                        <option value="redeem_voucher">Redeem Customer Voucher</option>
                      </select>
                    </div>
                  </div>

                  {draft.staff.length > 0 && (
                    <div className="grid grid-cols-2 gap-2.5">
                      <select
                        value={posStaffId}
                        onChange={(e) => setPosStaffId(e.target.value)}
                        className="h-9 rounded-lg border border-input bg-background px-2.5 text-xs"
                      >
                        <option value="">Signed-in Owner Mode</option>
                        {draft.staff.map((s) => (
                          <option key={s.id} value={s.id}>
                            Staff: {s.name} ({s.branchId})
                          </option>
                        ))}
                      </select>
                      <input
                        type="password"
                        value={posStaffPin}
                        onChange={(e) => setPosStaffPin(e.target.value.replace(/\D/g, '').slice(0, 6))}
                        placeholder="Staff PIN (if Staff selected)"
                        className="h-9 rounded-lg border border-input bg-background px-2.5 font-mono text-xs"
                      />
                    </div>
                  )}

                  <div>
                    <label className="block text-[11px] font-semibold text-muted-foreground">
                      Customer&apos;s One-Time Counter QR Token (FMB-SCAN-...)
                    </label>
                    <input
                      type="text"
                      required
                      value={posTokenInput}
                      onChange={(e) => setPosTokenInput(e.target.value)}
                      placeholder="Paste scanned QR JSON or FMB-SCAN-XXXXXX token"
                      className="mt-1 h-10 w-full rounded-lg border border-input bg-background px-3 font-mono text-xs"
                    />
                  </div>

                  <div className="grid grid-cols-2 gap-2.5">
                    {posAction === 'award_stamp' && (
                      <div>
                        <label className="block text-[11px] font-semibold text-muted-foreground">Stamps to Award</label>
                        <input
                          type="number"
                          min={1}
                          max={20}
                          value={posStampsCount}
                          onChange={(e) => setPosStampsCount(Number(e.target.value))}
                          className="mt-1 h-9 w-full rounded-lg border border-input bg-background px-2.5 font-mono text-xs"
                        />
                      </div>
                    )}
                    <div>
                      <label className="block text-[11px] font-semibold text-muted-foreground">Bill Amount (₹)</label>
                      <input
                        type="number"
                        min={0}
                        value={posBillInr}
                        onChange={(e) => setPosBillInr(Number(e.target.value))}
                        className="mt-1 h-9 w-full rounded-lg border border-input bg-background px-2.5 font-mono text-xs"
                      />
                    </div>
                    {posAction === 'redeem_voucher' && (
                      <div>
                        <label className="block text-[11px] font-semibold text-muted-foreground">Voucher Code (optional)</label>
                        <input
                          type="text"
                          value={posVoucherCode}
                          onChange={(e) => setPosVoucherCode(e.target.value.toUpperCase())}
                          placeholder="e.g. STP-A1B2C3"
                          className="mt-1 h-9 w-full rounded-lg border border-input bg-background px-2.5 font-mono text-xs"
                        />
                      </div>
                    )}
                  </div>

                  <button
                    type="submit"
                    disabled={posBusy}
                    className="inline-flex min-h-[42px] w-full cursor-pointer items-center justify-center gap-2 rounded-xl bg-brand px-4 text-xs font-semibold text-brand-foreground hover:bg-brand-hover disabled:opacity-50"
                  >
                    <Check className="size-4" aria-hidden="true" />
                    <span>{posBusy ? 'Verifying Token...' : 'Verify Counter QR & Record'}</span>
                  </button>
                </form>

                {/* Digital Gift Card Counter Issue & Partial Redemption */}
                <div className="space-y-4 rounded-2xl border border-border bg-card p-5 lg:col-span-5">
                  <div className="flex items-center gap-2">
                    <Gift className="size-4 text-brand" aria-hidden="true" />
                    <h3 className="text-sm font-bold text-foreground">Counter Gift Cards (FMBGC)</h3>
                  </div>

                  <form onSubmit={handleIssueGiftCard} className="space-y-2 border-b border-border pb-4">
                    <p className="text-[11px] font-semibold text-muted-foreground">Issue New Gift Card</p>
                    <div className="grid grid-cols-2 gap-2">
                      <input
                        type="tel"
                        required
                        maxLength={10}
                        value={gcPhone}
                        onChange={(e) => setGcPhone(e.target.value.replace(/\D/g, '').slice(0, 10))}
                        placeholder="10-digit WhatsApp"
                        className="h-9 rounded-lg border border-input bg-background px-2.5 font-mono text-xs"
                      />
                      <input
                        type="text"
                        value={gcName}
                        onChange={(e) => setGcName(e.target.value)}
                        placeholder="Guest Name"
                        className="h-9 rounded-lg border border-input bg-background px-2.5 text-xs"
                      />
                    </div>
                    <div className="flex gap-2">
                      <input
                        type="number"
                        min={50}
                        max={50000}
                        value={gcAmount}
                        onChange={(e) => setGcAmount(Number(e.target.value))}
                        className="h-9 w-28 rounded-lg border border-input bg-background px-2.5 font-mono text-xs"
                      />
                      <button
                        type="submit"
                        className="flex-1 cursor-pointer rounded-lg bg-foreground px-3 text-xs font-semibold text-background"
                      >
                        Issue ₹{gcAmount} Card
                      </button>
                    </div>
                  </form>

                  <form onSubmit={handleRedeemGiftCard} className="space-y-2">
                    <p className="text-[11px] font-semibold text-muted-foreground">
                      Partial Counter Redemption (blocks over-redemption)
                    </p>
                    <input
                      type="text"
                      required
                      value={redeemCode}
                      onChange={(e) => setRedeemCode(e.target.value.toUpperCase())}
                      placeholder="FMBGC-XXXX-XXXX"
                      className="h-9 w-full rounded-lg border border-input bg-background px-2.5 font-mono text-xs"
                    />
                    <div className="flex gap-2">
                      <input
                        type="number"
                        min={1}
                        value={redeemAmt}
                        onChange={(e) => setRedeemAmt(Number(e.target.value))}
                        className="h-9 w-28 rounded-lg border border-input bg-background px-2.5 font-mono text-xs"
                      />
                      <button
                        type="submit"
                        className="flex-1 cursor-pointer rounded-lg bg-emerald-600 px-3 text-xs font-semibold text-white hover:bg-emerald-700"
                      >
                        Deduct ₹{redeemAmt}
                      </button>
                    </div>
                  </form>
                </div>
              </div>

              {/* Staff Management, Anti-Fraud Alerts & Branch Performance */}
              <div className="grid gap-5 lg:grid-cols-3">
                {/* Staff List */}
                <div className="rounded-2xl border border-border bg-card p-5">
                  <h3 className="text-sm font-bold text-foreground">Branch Staff Accounts</h3>
                  <form onSubmit={handleAddStaff} className="mt-3 space-y-2">
                    <input
                      type="text"
                      required
                      value={staffName}
                      onChange={(e) => setStaffName(e.target.value)}
                      placeholder="Cashier name"
                      className="h-9 w-full rounded-lg border border-input bg-background px-2.5 text-xs"
                    />
                    <div className="grid grid-cols-2 gap-2">
                      <select
                        value={staffBranchId}
                        onChange={(e) => setStaffBranchId(e.target.value)}
                        className="h-9 rounded-lg border border-input bg-background px-2 text-xs"
                      >
                        {draft.branches.map((b) => (
                          <option key={b.id} value={b.id}>
                            {b.name}
                          </option>
                        ))}
                      </select>
                      <select
                        value={staffRole}
                        onChange={(e) => setStaffRole(e.target.value as 'cashier' | 'manager')}
                        className="h-9 rounded-lg border border-input bg-background px-2 text-xs"
                      >
                        <option value="cashier">Cashier</option>
                        <option value="manager">Manager</option>
                      </select>
                    </div>
                    <div className="flex gap-2">
                      <input
                        type="password"
                        required
                        minLength={4}
                        maxLength={6}
                        value={staffPin}
                        onChange={(e) => setStaffPin(e.target.value.replace(/\D/g, '').slice(0, 6))}
                        placeholder="4-6 digit PIN"
                        className="h-9 flex-1 rounded-lg border border-input bg-background px-2.5 font-mono text-xs"
                      />
                      <button
                        type="submit"
                        className="cursor-pointer rounded-lg bg-brand px-3 text-xs font-semibold text-brand-foreground"
                      >
                        Add
                      </button>
                    </div>
                  </form>
                  <div className="mt-3 space-y-1.5">
                    {draft.staff.map((s) => (
                      <div key={s.id} className="flex items-center justify-between rounded-lg border border-border bg-background px-3 py-2 text-xs">
                        <span>
                          <strong>{s.name}</strong> · {s.role} ({s.branchId})
                        </span>
                        <button
                          type="button"
                          onClick={async () => {
                            await removeOutletStaffMember(user, activeVendor.id, s.id);
                            await loadHub(activeVendor.id);
                          }}
                          className="cursor-pointer text-muted-foreground hover:text-rose-600"
                        >
                          <Trash2 className="size-3.5" />
                        </button>
                      </div>
                    ))}
                  </div>
                </div>

                {/* Staff Anti-Fraud Alerts */}
                <div className="rounded-2xl border border-border bg-card p-5">
                  <div className="flex items-center gap-2">
                    <ShieldAlert className="size-4 text-amber-500" aria-hidden="true" />
                    <h3 className="text-sm font-bold text-foreground">
                      Staff Anti-Fraud Alerts ({data.fraudAlerts.length})
                    </h3>
                  </div>
                  {data.fraudAlerts.length === 0 ? (
                    <p className="mt-3 text-xs text-muted-foreground">
                      No anomalies detected. Rapid repeat stamps, bulk single-bill grants, and high-frequency bursts are flagged automatically.
                    </p>
                  ) : (
                    <div className="mt-3 space-y-2">
                      {data.fraudAlerts.slice(0, 5).map((a) => (
                        <div key={a.id} className="rounded-xl border border-amber-500/40 bg-amber-500/10 p-3 text-xs">
                          <div className="flex items-center gap-1.5 font-bold text-amber-700 dark:text-amber-300">
                            <AlertTriangle className="size-3.5" />
                            <span>{a.reason}</span>
                          </div>
                          <p className="mt-1 text-foreground">{a.details}</p>
                        </div>
                      ))}
                    </div>
                  )}
                </div>

                {/* Branch Performance Comparison */}
                <div className="rounded-2xl border border-border bg-card p-5">
                  <div className="flex items-center gap-2">
                    <BarChart3 className="size-4 text-brand" aria-hidden="true" />
                    <h3 className="text-sm font-bold text-foreground">Branch Comparison</h3>
                  </div>
                  <div className="mt-3 space-y-2">
                    {data.branchStats.map((bs) => (
                      <div key={bs.branchId} className="rounded-xl border border-border bg-background p-3 text-xs">
                        <p className="font-bold text-foreground">{bs.branchName}</p>
                        <p className="mt-1 text-muted-foreground tabular-nums">
                          {bs.totalScans} scans · {bs.stampsAwarded} stamps · {bs.redemptions} redemptions · {bs.uniqueDiners} diners
                        </p>
                      </div>
                    ))}
                  </div>
                </div>
              </div>

              {/* Recent Counter POS Ledger with Terminal Audit Reversal */}
              <div className="rounded-2xl border border-border bg-card p-5">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div>
                    <h3 className="text-sm font-bold text-foreground">
                      Recent Counter POS Ledger &amp; Reversals ({data.transactions.length})
                    </h3>
                    <p className="text-[11px] text-muted-foreground">
                      Owners &amp; Branch Managers can reverse mistakenly awarded stamps or points once (locked permanently after reversal).
                    </p>
                  </div>
                  <RotateCcw className="size-4 text-brand shrink-0" aria-hidden="true" />
                </div>

                {data.transactions.length === 0 ? (
                  <p className="mt-3 text-xs text-muted-foreground">
                    No counter transactions recorded yet.
                  </p>
                ) : (
                  <div className="mt-3 overflow-x-auto">
                    <table className="w-full text-left text-xs">
                      <thead>
                        <tr className="border-b border-border text-muted-foreground">
                          <th className="py-2 pr-3">Time</th>
                          <th className="py-2 pr-3">Diner</th>
                          <th className="py-2 pr-3">Action / Note</th>
                          <th className="py-2 pr-3">Staff</th>
                          <th className="py-2 text-right">Audit / Reverse</th>
                        </tr>
                      </thead>
                      <tbody>
                        {data.transactions.slice(0, 20).map((tx) => {
                          const canReverse =
                            (tx.type === 'award_stamp' || tx.type === 'award_points') &&
                            tx.status !== 'reversed';
                          const isReversingThis = reversingTxId === tx.id;
                          return (
                            <tr key={tx.id} className="border-b border-border/60 align-top">
                              <td className="py-2.5 pr-3 font-mono text-[11px] text-muted-foreground whitespace-nowrap">
                                {new Date(tx.atIso).toLocaleString('en-IN', {
                                  day: '2-digit',
                                  month: 'short',
                                  hour: '2-digit',
                                  minute: '2-digit',
                                })}
                              </td>
                              <td className="py-2.5 pr-3 whitespace-nowrap">
                                <span className="font-semibold text-foreground">
                                  {tx.customerName || `••••${tx.customerPhone.slice(-4)}`}
                                </span>
                                <span className="ml-1 font-mono text-[10px] text-muted-foreground">
                                  ({tx.customerPhone.slice(-4)})
                                </span>
                              </td>
                              <td className="py-2.5 pr-3">
                                <span
                                  className={
                                    tx.status === 'reversed'
                                      ? 'line-through text-muted-foreground'
                                      : tx.type === 'reversal'
                                        ? 'font-semibold text-amber-600 dark:text-amber-400'
                                        : 'text-foreground'
                                  }
                                >
                                  {tx.note || tx.type}
                                </span>
                                {tx.status === 'reversed' && tx.reversalReason && (
                                  <p className="mt-0.5 text-[10px] text-amber-700 dark:text-amber-400">
                                    Reversed by {tx.reversedBy}: {tx.reversalReason}
                                  </p>
                                )}
                              </td>
                              <td className="py-2.5 pr-3 text-muted-foreground whitespace-nowrap">
                                {tx.staffName}
                              </td>
                              <td className="py-2.5 text-right whitespace-nowrap">
                                {tx.status === 'reversed' ? (
                                  <span className="font-mono text-[11px] font-bold text-amber-600 dark:text-amber-400">
                                    REVERSED
                                  </span>
                                ) : tx.type === 'reversal' ? (
                                  <span className="font-mono text-[11px] text-muted-foreground">
                                    AUDIT ENTRY
                                  </span>
                                ) : canReverse ? (
                                  isReversingThis ? (
                                    <div className="inline-flex flex-wrap items-center justify-end gap-1.5">
                                      <input
                                        type="text"
                                        value={reversalReason}
                                        onChange={(e) => setReversalReason(e.target.value)}
                                        placeholder="Reason (e.g. wrong bill)"
                                        className="h-7 w-40 rounded-lg border border-input bg-background px-2 text-[11px]"
                                      />
                                      <button
                                        type="button"
                                        disabled={reversalBusy}
                                        onClick={() => handleReverseTransaction(tx.id)}
                                        className="h-7 cursor-pointer rounded-lg bg-rose-600 px-2.5 text-[11px] font-semibold text-white hover:bg-rose-700 disabled:opacity-50"
                                      >
                                        {reversalBusy ? '...' : 'Confirm'}
                                      </button>
                                      <button
                                        type="button"
                                        onClick={() => {
                                          setReversingTxId(null);
                                          setReversalReason('');
                                        }}
                                        className="h-7 cursor-pointer rounded-lg border border-border px-2 text-[11px] text-muted-foreground"
                                      >
                                        Cancel
                                      </button>
                                    </div>
                                  ) : (
                                    <button
                                      type="button"
                                      onClick={() => {
                                        setReversingTxId(tx.id);
                                        setReversalReason('');
                                      }}
                                      className="inline-flex h-7 cursor-pointer items-center gap-1 rounded-lg border border-border bg-background px-2.5 text-[11px] font-semibold text-foreground hover:border-rose-500/60 hover:text-rose-600"
                                    >
                                      <RotateCcw className="size-3" aria-hidden="true" />
                                      <span>Reverse</span>
                                    </button>
                                  )
                                ) : (
                                  <span className="text-[11px] text-muted-foreground">Locked</span>
                                )}
                              </td>
                            </tr>
                          );
                        })}
                      </tbody>
                    </table>
                  </div>
                )}
              </div>
            </div>
          )}

          {/* SECTION 3: ANALYTICS CHARTS, CUSTOMER CRM, AUTOMATED WIN-BACK COHORTS & SAFE CSV IMPORT/EXPORT */}
          {section === 'crm' && (
            <div className="space-y-5">
              {/* Visual 14-Day Activity & Branch Comparison Charts */}
              <LoyaltyAnalyticsPanel
                dailyAnalytics={data.dailyAnalytics || []}
                branchStats={data.branchStats || []}
              />

              {/* Win-Back Cohort Cards */}
              <div className="grid gap-4 sm:grid-cols-3">
                <div className="rounded-2xl border border-border bg-card p-4">
                  <p className="text-xs text-muted-foreground">30-Day Inactive Diners</p>
                  <p className="mt-1 font-mono text-2xl font-extrabold text-foreground tabular-nums">
                    {data.cohorts.inactive30d}
                  </p>
                  <button
                    type="button"
                    onClick={() => {
                      setWaCohort('inactive30d');
                      setSection('whatsapp');
                    }}
                    className="mt-2 cursor-pointer text-xs font-semibold text-brand hover:underline"
                  >
                    Send WhatsApp Win-Back →
                  </button>
                </div>
                <div className="rounded-2xl border border-border bg-card p-4">
                  <p className="text-xs text-muted-foreground">60-Day Inactive Diners</p>
                  <p className="mt-1 font-mono text-2xl font-extrabold text-foreground tabular-nums">
                    {data.cohorts.inactive60d}
                  </p>
                  <button
                    type="button"
                    onClick={() => {
                      setWaCohort('inactive60d');
                      setSection('whatsapp');
                    }}
                    className="mt-2 cursor-pointer text-xs font-semibold text-brand hover:underline"
                  >
                    Send Deep Re-Engagement →
                  </button>
                </div>
                <div className="rounded-2xl border border-border bg-card p-4">
                  <p className="text-xs text-muted-foreground">Diners with Unused Rewards</p>
                  <p className="mt-1 font-mono text-2xl font-extrabold text-emerald-600 dark:text-emerald-400 tabular-nums">
                    {data.cohorts.unusedRewards}
                  </p>
                  <button
                    type="button"
                    onClick={() => {
                      setWaCohort('unusedRewards');
                      setSection('whatsapp');
                    }}
                    className="mt-2 cursor-pointer text-xs font-semibold text-brand hover:underline"
                  >
                    Remind on WhatsApp →
                  </button>
                </div>
              </div>

              {/* CSV Import & Safe Export */}
              <div className="grid gap-5 lg:grid-cols-12">
                <form
                  onSubmit={handleCsvImport}
                  className="space-y-3 rounded-2xl border border-border bg-card p-5 lg:col-span-5"
                >
                  <div className="flex items-center justify-between">
                    <h3 className="text-sm font-bold text-foreground">Bulk CSV Customer Import</h3>
                    <button
                      type="button"
                      onClick={handleCsvExport}
                      className="inline-flex min-h-[34px] cursor-pointer items-center gap-1.5 rounded-lg border border-border bg-background px-3 text-xs font-semibold hover:border-brand"
                    >
                      <Download className="size-3.5" aria-hidden="true" />
                      <span>Safe CSV Export</span>
                    </button>
                  </div>
                  <p className="text-[11px] text-muted-foreground">
                    Format one diner per line: <code>9876543210, Priya Nair, 2</code> (Phone, Name, Stamps)
                  </p>
                  <textarea
                    rows={4}
                    value={csvText}
                    onChange={(e) => setCsvText(e.target.value)}
                    placeholder="9876543210, Rahul Verma, 3"
                    className="w-full rounded-xl border border-input bg-background p-3 font-mono text-xs"
                  />
                  <label className="flex items-start gap-2 text-xs text-foreground">
                    <input
                      type="checkbox"
                      checked={csvConsentConfirmed}
                      onChange={(e) => setCsvConsentConfirmed(e.target.checked)}
                      className="mt-0.5 accent-[var(--brand)]"
                    />
                    <span>
                      I confirm every imported diner explicitly opted in to receive WhatsApp loyalty &amp; offer updates from {activeVendor.name}.
                    </span>
                  </label>
                  <button
                    type="submit"
                    disabled={!csvConsentConfirmed || !csvText.trim()}
                    className="inline-flex min-h-[40px] w-full cursor-pointer items-center justify-center gap-1.5 rounded-xl bg-brand px-4 text-xs font-semibold text-brand-foreground disabled:opacity-50"
                  >
                    <Upload className="size-3.5" aria-hidden="true" />
                    <span>Import Opted-In Contacts</span>
                  </button>
                </form>

                {/* Customer Table */}
                <div className="overflow-x-auto rounded-2xl border border-border bg-card p-5 lg:col-span-7">
                  <h3 className="text-sm font-bold text-foreground">
                    Outlet Loyalty Members ({data.customers.length})
                  </h3>
                  {data.customers.length === 0 ? (
                    <p className="mt-3 text-xs text-muted-foreground">
                      No diners have joined yet. Print your QR Standee and place it at billing!
                    </p>
                  ) : (
                    <table className="mt-3 w-full text-left text-xs">
                      <thead>
                        <tr className="border-b border-border text-muted-foreground">
                          <th className="py-2 pr-3">Diner</th>
                          <th className="py-2 pr-3">Phone</th>
                          <th className="py-2 pr-3 text-right">Stamps</th>
                          <th className="py-2 pr-3 text-right">Visits</th>
                          <th className="py-2 text-right">Vouchers</th>
                        </tr>
                      </thead>
                      <tbody>
                        {data.customers.slice(0, 25).map((c) => (
                          <tr key={c.phone} className="border-b border-border/60">
                            <td className="py-2 pr-3 font-semibold text-foreground">{c.name}</td>
                            <td className="py-2 pr-3 font-mono text-muted-foreground">+91 {c.phone}</td>
                            <td className="py-2 pr-3 text-right font-mono tabular-nums">{c.stamps}</td>
                            <td className="py-2 pr-3 text-right font-mono tabular-nums">{c.visits}</td>
                            <td className="py-2 text-right font-mono tabular-nums">{c.activeVouchers}</td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  )}
                </div>
              </div>
            </div>
          )}

          {/* SECTION 4: OFFICIAL META WHATSAPP BUSINESS CLOUD API (PER-OUTLET MULTI-TENANT) */}
          {section === 'whatsapp' && (
            <div className="grid gap-5 lg:grid-cols-12">
              <form
                onSubmit={handleConnectWhatsApp}
                className="space-y-3 rounded-2xl border border-border bg-card p-5 lg:col-span-6"
              >
                <div className="flex items-center justify-between">
                  <h3 className="text-sm font-bold text-foreground">
                    Connect Official Meta WhatsApp Cloud API
                  </h3>
                  <span
                    className={`text-xs font-semibold ${
                      draft.whatsapp.connected
                        ? 'text-emerald-600 dark:text-emerald-400'
                        : 'text-muted-foreground'
                    }`}
                  >
                    {draft.whatsapp.connected
                      ? `Connected (••••${draft.whatsapp.tokenLast4 || ''})`
                      : 'Not Connected'}
                  </span>
                </div>
                <p className="text-xs text-muted-foreground">
                  Permanent access tokens are encrypted on the server with <strong>AES-256-GCM</strong> and
                  never returned to the browser. Webhook URL:{' '}
                  <code className="text-foreground">https://www.findmybites.com/api/whatsapp/webhook</code>
                </p>
                <div>
                  <label className="block text-[11px] font-semibold text-muted-foreground">Meta Phone Number ID</label>
                  <input
                    type="text"
                    required
                    value={waPhoneId}
                    onChange={(e) => setWaPhoneId(e.target.value.replace(/\D/g, ''))}
                    placeholder="e.g. 109283746512345"
                    className="mt-1 h-9 w-full rounded-lg border border-input bg-background px-3 font-mono text-xs"
                  />
                </div>
                <div>
                  <label className="block text-[11px] font-semibold text-muted-foreground">WhatsApp Business Account (WABA) ID</label>
                  <input
                    type="text"
                    required
                    value={waWabaId}
                    onChange={(e) => setWaWabaId(e.target.value.replace(/\D/g, ''))}
                    placeholder="e.g. 102938475612345"
                    className="mt-1 h-9 w-full rounded-lg border border-input bg-background px-3 font-mono text-xs"
                  />
                </div>
                <div>
                  <label className="block text-[11px] font-semibold text-muted-foreground">Display Business Phone (optional)</label>
                  <input
                    type="text"
                    value={waDisplayPhone}
                    onChange={(e) => setWaDisplayPhone(e.target.value)}
                    placeholder="+91 77998 74374"
                    className="mt-1 h-9 w-full rounded-lg border border-input bg-background px-3 text-xs"
                  />
                </div>
                <div>
                  <label className="block text-[11px] font-semibold text-muted-foreground">
                    Permanent System User Access Token (encrypted at rest)
                  </label>
                  <input
                    type="password"
                    required
                    value={waAccessToken}
                    onChange={(e) => setWaAccessToken(e.target.value)}
                    placeholder="EAAG..."
                    className="mt-1 h-9 w-full rounded-lg border border-input bg-background px-3 font-mono text-xs"
                  />
                </div>
                <div className="flex gap-2">
                  <button
                    type="submit"
                    className="flex-1 cursor-pointer rounded-xl bg-emerald-600 py-2.5 text-xs font-semibold text-white hover:bg-emerald-700"
                  >
                    Save &amp; Encrypt Credentials
                  </button>
                  {draft.whatsapp.connected && (
                    <button
                      type="button"
                      onClick={handleSyncTemplates}
                      className="inline-flex cursor-pointer items-center gap-1 rounded-xl border border-border bg-background px-3 text-xs font-semibold hover:border-brand"
                    >
                      <RefreshCw className="size-3.5" />
                      <span>Sync Templates</span>
                    </button>
                  )}
                </div>
              </form>

              <form
                onSubmit={handleSendCampaign}
                className="space-y-3 rounded-2xl border border-border bg-card p-5 lg:col-span-6"
              >
                <h3 className="text-sm font-bold text-foreground">
                  Send Compliant WhatsApp Template Campaign
                </h3>
                <div>
                  <label className="block text-[11px] font-semibold text-muted-foreground">Approved Meta Template</label>
                  <select
                    value={waTemplateName}
                    onChange={(e) => setWaTemplateName(e.target.value)}
                    className="mt-1 h-9 w-full rounded-lg border border-input bg-background px-3 text-xs"
                  >
                    {(draft.whatsapp.templates || []).length > 0 ? (
                      draft.whatsapp.templates.map((tpl) => (
                        <option key={tpl.name} value={tpl.name}>
                          {tpl.name} ({tpl.status})
                        </option>
                      ))
                    ) : (
                      <option value="fmb_winback_offer">fmb_winback_offer (APPROVED)</option>
                    )}
                  </select>
                </div>
                <div>
                  <label className="block text-[11px] font-semibold text-muted-foreground">Target Opted-In Cohort</label>
                  <select
                    value={waCohort}
                    onChange={(e) => setWaCohort(e.target.value)}
                    className="mt-1 h-9 w-full rounded-lg border border-input bg-background px-3 text-xs"
                  >
                    <option value="inactive30d">30-Day Inactive Diners ({data.cohorts.inactive30d})</option>
                    <option value="inactive60d">60-Day Inactive Diners ({data.cohorts.inactive60d})</option>
                    <option value="unusedRewards">Unused Active Rewards ({data.cohorts.unusedRewards})</option>
                    <option value="all">All Opted-In Members ({data.customers.length})</option>
                  </select>
                </div>
                <div>
                  <label className="block text-[11px] font-semibold text-muted-foreground">Offer Parameter (&#123;&#123;2&#125;&#125;)</label>
                  <input
                    type="text"
                    value={waOfferParam}
                    onChange={(e) => setWaOfferParam(e.target.value)}
                    className="mt-1 h-9 w-full rounded-lg border border-input bg-background px-3 text-xs"
                  />
                </div>
                <button
                  type="submit"
                  disabled={!draft.whatsapp.connected}
                  className="inline-flex min-h-[42px] w-full cursor-pointer items-center justify-center gap-2 rounded-xl bg-brand px-4 text-xs font-semibold text-brand-foreground hover:bg-brand-hover disabled:opacity-50"
                >
                  <Send className="size-3.5" aria-hidden="true" />
                  <span>Send Template Campaign</span>
                </button>
              </form>
            </div>
          )}

          {/* SECTION 5: YEARLY SUBSCRIPTION BILLING & GST TAX INVOICES */}
          {section === 'billing' && (
            <div className="space-y-6">
              <div className="grid gap-3 rounded-2xl border border-border bg-card p-5 sm:grid-cols-3">
                <div>
                  <label className="block text-[11px] font-semibold text-muted-foreground">Your Business GSTIN (Optional)</label>
                  <input
                    type="text"
                    value={billingGstin}
                    onChange={(e) => setBillingGstin(e.target.value.toUpperCase().slice(0, 15))}
                    placeholder="36ABCDE1234F1Z5"
                    className="mt-1 h-9 w-full rounded-lg border border-input bg-background px-3 font-mono text-xs"
                  />
                </div>
                <div>
                  <label className="block text-[11px] font-semibold text-muted-foreground">Place of Supply (State)</label>
                  <input
                    type="text"
                    value={billingState}
                    onChange={(e) => setBillingState(e.target.value)}
                    placeholder="Telangana (CGST+SGST) or other (IGST)"
                    className="mt-1 h-9 w-full rounded-lg border border-input bg-background px-3 text-xs"
                  />
                </div>
                <div className="flex flex-col justify-end">
                  <p className="text-xs text-muted-foreground">
                    Current Plan:{' '}
                    <strong className="capitalize text-foreground">{draft.planId}</strong>
                  </p>
                  {renewalDaysLeft !== null && (
                    <p
                      className={`text-xs font-semibold tabular-nums ${
                        renewalDaysLeft <= 30 ? 'text-amber-600' : 'text-emerald-600'
                      }`}
                    >
                      Renewal in {renewalDaysLeft} days
                    </p>
                  )}
                </div>
              </div>

              {/* Promo Coupon Code Bar */}
              <form
                onSubmit={handleValidateCoupon}
                className="flex flex-wrap items-center justify-between gap-3 rounded-2xl border border-brand-border bg-brand-soft/20 p-4"
              >
                <div className="flex items-center gap-2">
                  <Tag className="size-4 text-brand shrink-0" aria-hidden="true" />
                  <div>
                    <p className="text-xs font-bold text-foreground">
                      Have a FindMyBites Promo Coupon?
                    </p>
                    <p className="text-[11px] text-muted-foreground">
                      {appliedCoupon
                        ? `Active: ${appliedCoupon.code} (${appliedCoupon.description}) — discount applied automatically when you choose a paid yearly plan below.`
                        : 'Enter a promo code from your sales agent or launch campaign before selecting a paid yearly plan.'}
                    </p>
                  </div>
                </div>
                <div className="flex items-center gap-2">
                  <input
                    type="text"
                    value={couponInput}
                    onChange={(e) => setCouponInput(e.target.value.toUpperCase().replace(/[^A-Z0-9_-]/g, ''))}
                    placeholder="e.g. LAUNCH25"
                    className="h-9 w-36 rounded-lg border border-input bg-background px-3 font-mono text-xs uppercase"
                  />
                  <button
                    type="submit"
                    disabled={validatingCoupon || !couponInput.trim()}
                    className="h-9 cursor-pointer rounded-lg bg-brand px-3.5 text-xs font-semibold text-brand-foreground hover:bg-brand-hover disabled:opacity-50"
                  >
                    {validatingCoupon ? 'Checking...' : 'Apply'}
                  </button>
                  {appliedCoupon && (
                    <button
                      type="button"
                      onClick={() => {
                        setAppliedCoupon(null);
                        setCouponInput('');
                      }}
                      className="h-9 cursor-pointer rounded-lg border border-border bg-background px-2.5 text-xs text-muted-foreground hover:text-foreground"
                    >
                      Clear
                    </button>
                  )}
                </div>
              </form>

              <YearlyPricingRoiSection
                compact
                plans={data.plans}
                addons={data.addons}
                currentPlanId={draft.planId}
                onSelectPlan={(planId) => handleCheckout(planId, undefined)}
                onSelectAddon={(addonId) => handleCheckout(undefined, addonId)}
              />

              {/* Printable GST Tax Invoices */}
              <div className="rounded-2xl border border-border bg-card p-5">
                <h3 className="text-sm font-bold text-foreground">
                  GST Tax Invoices (SAC 998314) · ({data.invoices.length})
                </h3>
                {data.invoices.length === 0 ? (
                  <p className="mt-2 text-xs text-muted-foreground">
                    Your printable GST invoices (CGST+SGST / IGST) will appear here once you activate any yearly plan or growth add-on.
                  </p>
                ) : (
                  <div className="mt-3 space-y-2">
                    {data.invoices.map((inv) => (
                      <div
                        key={inv.invoiceNumber}
                        className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-border bg-background p-3 text-xs"
                      >
                        <div>
                          <p className="font-mono font-bold text-foreground">{inv.invoiceNumber}</p>
                          <p className="text-muted-foreground">
                            {inv.itemDescription} · ₹{inv.totalInr.toLocaleString('en-IN')} (
                            {inv.igstInr > 0
                              ? `IGST ₹${inv.igstInr}`
                              : `CGST ₹${inv.cgstInr} + SGST ₹${inv.sgstInr}`}
                            )
                          </p>
                        </div>
                        <button
                          type="button"
                          onClick={() => printGstTaxInvoicePdf(inv)}
                          className="inline-flex min-h-[34px] cursor-pointer items-center gap-1.5 rounded-lg border border-border bg-card px-3 text-xs font-semibold hover:border-brand"
                        >
                          <Printer className="size-3.5" aria-hidden="true" />
                          <span>Print / Save PDF</span>
                        </button>
                      </div>
                    ))}
                  </div>
                )}
              </div>
            </div>
          )}

          {/* SECTION 6: BUSINESS SUPPORT DESK TICKETS */}
          {section === 'support' && (
            <div className="grid gap-5 lg:grid-cols-12">
              <form
                onSubmit={handleSubmitSupportTicket}
                className="space-y-3 rounded-2xl border border-border bg-card p-5 lg:col-span-5"
              >
                <div className="flex items-center gap-2">
                  <LifeBuoy className="size-4 text-brand" aria-hidden="true" />
                  <h3 className="text-sm font-bold text-foreground">
                    Raise a Support Ticket
                  </h3>
                </div>
                <p className="text-xs text-muted-foreground">
                  Need help with Meta WhatsApp onboarding, GST billing, acrylic QR standees, or Staff POS? Reach the FindMyBites team directly.
                </p>
                <div className="grid grid-cols-2 gap-2">
                  <select
                    value={ticketCategory}
                    onChange={(e) =>
                      setTicketCategory(e.target.value as BusinessSupportTicket['category'])
                    }
                    className="h-9 rounded-lg border border-input bg-background px-2.5 text-xs"
                  >
                    <option value="billing">Billing &amp; GST</option>
                    <option value="whatsapp">WhatsApp Cloud API</option>
                    <option value="qr_standee">QR Standees</option>
                    <option value="pos">Counter POS &amp; Staff</option>
                    <option value="other">Other</option>
                  </select>
                  <select
                    value={ticketPriority}
                    onChange={(e) => setTicketPriority(e.target.value as 'normal' | 'high')}
                    className="h-9 rounded-lg border border-input bg-background px-2.5 text-xs"
                  >
                    <option value="normal">Normal Priority</option>
                    <option value="high">High Priority</option>
                  </select>
                </div>
                <input
                  type="text"
                  required
                  value={ticketSubject}
                  onChange={(e) => setTicketSubject(e.target.value)}
                  placeholder="Short subject (e.g. Need help approving Meta template)"
                  className="h-9 w-full rounded-lg border border-input bg-background px-3 text-xs"
                />
                <textarea
                  rows={4}
                  required
                  value={ticketMessage}
                  onChange={(e) => setTicketMessage(e.target.value)}
                  placeholder="Share details so our team can resolve this quickly..."
                  className="w-full rounded-xl border border-input bg-background p-3 text-xs"
                />
                <button
                  type="submit"
                  disabled={submittingTicket}
                  className="inline-flex min-h-[40px] w-full cursor-pointer items-center justify-center gap-1.5 rounded-xl bg-brand px-4 text-xs font-semibold text-brand-foreground hover:bg-brand-hover disabled:opacity-50"
                >
                  <Send className="size-3.5" aria-hidden="true" />
                  <span>{submittingTicket ? 'Submitting...' : 'Submit Ticket'}</span>
                </button>
              </form>

              <div className="space-y-3 rounded-2xl border border-border bg-card p-5 lg:col-span-7">
                <h3 className="text-sm font-bold text-foreground">
                  Your Support Tickets ({(data.supportTickets || []).length})
                </h3>
                {(data.supportTickets || []).length === 0 ? (
                  <p className="text-xs text-muted-foreground">
                    No support tickets raised yet. Submit any question on the left and track updates here.
                  </p>
                ) : (
                  <div className="space-y-2.5">
                    {(data.supportTickets || []).map((tkt) => (
                      <div
                        key={tkt.id}
                        className="rounded-xl border border-border bg-background p-3.5 text-xs"
                      >
                        <div className="flex flex-wrap items-center justify-between gap-2">
                          <p className="font-bold text-foreground">
                            {tkt.subject}{' '}
                            <span className="font-normal text-muted-foreground capitalize">
                              · {tkt.category.replace('_', ' ')}
                            </span>
                          </p>
                          <span
                            className={`font-mono text-[11px] font-bold uppercase ${
                              tkt.status === 'resolved'
                                ? 'text-emerald-600 dark:text-emerald-400'
                                : tkt.status === 'in_progress'
                                  ? 'text-brand'
                                  : 'text-amber-600 dark:text-amber-400'
                            }`}
                          >
                            {tkt.status.replace('_', ' ')}
                          </span>
                        </div>
                        <p className="mt-1 text-muted-foreground">{tkt.message}</p>
                        {tkt.adminReply && (
                          <div className="mt-2 rounded-lg border border-emerald-500/30 bg-emerald-500/10 p-2.5 text-foreground">
                            <p className="text-[10px] font-bold uppercase text-emerald-700 dark:text-emerald-300">
                              FindMyBites Support Reply
                            </p>
                            <p className="mt-0.5">{tkt.adminReply}</p>
                          </div>
                        )}
                      </div>
                    ))}
                  </div>
                )}
              </div>
            </div>
          )}
        </>
      )}

      {/* Print-Ready QR Counter Standee & Poster Studio Modal */}
      {draft && (
        <QrStandeeStudioModal
          open={studioOpen}
          vendor={activeVendor}
          outlet={draft}
          onClose={() => setStudioOpen(false)}
          onToast={onToast}
        />
      )}
    </div>
  );
}
