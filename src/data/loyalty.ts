import type { Vendor } from './vendors';

export type FoodOutletCategory =
  | 'Cafes & Coffee Shops'
  | 'Restaurants'
  | 'Hotels & Fine Dining'
  | 'Bakeries & Cake Shops'
  | 'Juice & Dessert Bars'
  | 'Cloud Kitchens'
  | 'Quick Bites & Street Food';

export const FOOD_OUTLET_CATEGORIES: FoodOutletCategory[] = [
  'Cafes & Coffee Shops',
  'Restaurants',
  'Hotels & Fine Dining',
  'Bakeries & Cake Shops',
  'Juice & Dessert Bars',
  'Cloud Kitchens',
  'Quick Bites & Street Food',
];

export function classifyFoodOutletCategory(
  vendor: Pick<Vendor, 'category' | 'name' | 'tagline' | 'specialties'>
): FoodOutletCategory {
  const hay = `${vendor.category || ''} ${vendor.name || ''} ${vendor.tagline || ''} ${(vendor.specialties || []).join(' ')}`.toLowerCase();
  if (/(cafe|coffee|espresso|roast|latte|tea house|chai|brew)/i.test(hay)) {
    return 'Cafes & Coffee Shops';
  }
  if (/(hotel|fine dining|banquet|resort|lounge)/i.test(hay)) {
    return 'Hotels & Fine Dining';
  }
  if (/(juice|dessert|ice cream|gelato|waffle|shake|smoothie|boba|falooda|brownie bar|kulfi)/i.test(hay)) {
    return 'Juice & Dessert Bars';
  }
  if (/(cloud kitchen|tiffin|meal box|home chef|home kitchen|delivery kitchen|biryani box)/i.test(hay)) {
    return 'Cloud Kitchens';
  }
  if (/(chaat|street food|quick bite|burger|sandwich|momos|rolls|shawarma|snacks|pani puri|dosa)/i.test(hay)) {
    return 'Quick Bites & Street Food';
  }
  if (/(baker|cake|pastry|cupcake|bakery|patisserie|cookie|macaron|mithai|sweet)/i.test(hay)) {
    return 'Bakeries & Cake Shops';
  }
  return 'Restaurants';
}

export type LoyaltyPlanId = 'launchpad' | 'storefront' | 'accelerator' | 'empire';

export interface YearlyPlanDefinition {
  id: LoyaltyPlanId;
  name: string;
  tagline: string;
  priceInr: number;
  billingLabel: string;
  popular?: boolean;
  maxOutlets: number;
  maxCustomers: number | null; // null = unlimited
  featuredSpotlightDaysPerYear: number;
  extraOutletPriceInr?: number;
  highlights: string[];
  features: {
    publicListing: boolean;
    qrMenu: boolean;
    gamification: boolean;
    flashDeals: boolean;
    giftCards: boolean;
    googleReviewBooster: boolean;
    whatsappCloudApi: boolean;
    winBackCampaigns: boolean;
    vipTiers: boolean;
    antiFraudAlerts: boolean;
    csvImportExport: boolean;
    branchComparison: boolean;
    gstInvoice: boolean;
  };
}

export interface GrowthAddonDefinition {
  id: 'spotlight_7d' | 'spotlight_30d' | 'extra_outlet_yr' | 'acrylic_standee';
  name: string;
  priceInr: number;
  unitLabel: string;
  description: string;
}

export const DEFAULT_YEARLY_PLANS: YearlyPlanDefinition[] = [
  {
    id: 'launchpad',
    name: 'Launchpad',
    tagline: 'For single-counter cafes & bakeries starting digital loyalty',
    priceInr: 0,
    billingLabel: '₹0 / forever',
    maxOutlets: 1,
    maxCustomers: 150,
    featuredSpotlightDaysPerYear: 0,
    highlights: [
      '1 Outlet · up to 150 loyalty customers',
      '1 Digital Stamp Card programme',
      'Print-ready QR Counter Standee (300 DPI PNG & PDF)',
      '7-Language Customer Digital Wallet (WhatsApp OTP)',
    ],
    features: {
      publicListing: true,
      qrMenu: true,
      gamification: false,
      flashDeals: false,
      giftCards: false,
      googleReviewBooster: true,
      whatsappCloudApi: false,
      winBackCampaigns: false,
      vipTiers: false,
      antiFraudAlerts: false,
      csvImportExport: false,
      branchComparison: false,
      gstInvoice: false,
    },
  },
  {
    id: 'storefront',
    name: 'Storefront',
    tagline: 'For busy restaurants, bakeries & dessert bars growing repeat visits',
    priceInr: 1799,
    billingLabel: '₹1,799 / year',
    maxOutlets: 1,
    maxCustomers: null,
    featuredSpotlightDaysPerYear: 0,
    highlights: [
      '1 Outlet · Unlimited loyalty customers',
      'Public /b/:slug page & /discover listing',
      'Digital QR Menu with Veg/Non-Veg tags & WhatsApp order',
      'Spin-the-Wheel, Scratch & Win & Time-Bound Flash Deals',
      'Digital Gift Cards (FMBGC) & Google Review Booster',
    ],
    features: {
      publicListing: true,
      qrMenu: true,
      gamification: true,
      flashDeals: true,
      giftCards: true,
      googleReviewBooster: true,
      whatsappCloudApi: false,
      winBackCampaigns: false,
      vipTiers: false,
      antiFraudAlerts: false,
      csvImportExport: false,
      branchComparison: false,
      gstInvoice: true,
    },
  },
  {
    id: 'accelerator',
    name: 'Accelerator',
    tagline: 'Most Popular — For growing brands automating WhatsApp retention',
    priceInr: 3999,
    billingLabel: '₹3,999 / year',
    popular: true,
    maxOutlets: 3,
    maxCustomers: null,
    featuredSpotlightDaysPerYear: 14,
    highlights: [
      'Up to 3 Outlets with branch-isolated Staff POS',
      'Official Meta WhatsApp Business Cloud API (BYO number)',
      'Automated 30/60-Day Win-Back & Birthday Campaigns',
      'VIP Tiers & Referral Rewards',
      '14 Days/year Featured Spotlight on /discover',
      'Real-Time Staff Anti-Fraud Alerts & GST Tax Invoice',
    ],
    features: {
      publicListing: true,
      qrMenu: true,
      gamification: true,
      flashDeals: true,
      giftCards: true,
      googleReviewBooster: true,
      whatsappCloudApi: true,
      winBackCampaigns: true,
      vipTiers: true,
      antiFraudAlerts: true,
      csvImportExport: true,
      branchComparison: true,
      gstInvoice: true,
    },
  },
  {
    id: 'empire',
    name: 'Empire',
    tagline: 'For multi-branch cafes, hotel groups & franchise chains',
    priceInr: 7999,
    billingLabel: '₹7,999 / year',
    maxOutlets: 10,
    maxCustomers: null,
    featuredSpotlightDaysPerYear: 30,
    extraOutletPriceInr: 699,
    highlights: [
      'Up to 10 Outlets (+ ₹699/yr per extra outlet)',
      '30 Days/year Top-of-City Featured Spotlight Boost',
      'Full Customer CRM with Consent CSV Import & Safe CSV Export',
      'Multi-Branch Performance Comparison Dashboard',
      'Official Meta WhatsApp Cloud API & Anti-Fraud Suite',
      'Dedicated GST Tax Invoices (SAC 998314)',
    ],
    features: {
      publicListing: true,
      qrMenu: true,
      gamification: true,
      flashDeals: true,
      giftCards: true,
      googleReviewBooster: true,
      whatsappCloudApi: true,
      winBackCampaigns: true,
      vipTiers: true,
      antiFraudAlerts: true,
      csvImportExport: true,
      branchComparison: true,
      gstInvoice: true,
    },
  },
];

export const DEFAULT_GROWTH_ADDONS: GrowthAddonDefinition[] = [
  {
    id: 'spotlight_7d',
    name: '7-Day City Spotlight',
    priceInr: 299,
    unitLabel: 'one-time',
    description: 'Pin your outlet to the top of FindMyBites /discover in your city for 7 days.',
  },
  {
    id: 'spotlight_30d',
    name: '30-Day City Spotlight',
    priceInr: 899,
    unitLabel: 'one-time',
    description: 'Full month of featured placement at the top of local food discovery.',
  },
  {
    id: 'extra_outlet_yr',
    name: 'Extra Outlet Branch',
    priceInr: 699,
    unitLabel: 'per year',
    description: 'Add another physical branch with its own QR standees and Staff POS.',
  },
  {
    id: 'acrylic_standee',
    name: 'Printed Acrylic QR Standee',
    priceInr: 499,
    unitLabel: 'per standee',
    description: 'Premium counter-ready acrylic tabletop standee printed and shipped to your outlet.',
  },
];

export type LoyaltyProgramType = 'stamps' | 'points' | 'visits' | 'vip_tier' | 'referral';

export interface LoyaltyProgram {
  id: string;
  type: LoyaltyProgramType;
  title: string;
  description: string;
  targetCount: number; // e.g., 8 stamps or 500 points or 5 visits
  pointsPer100Inr?: number;
  rewardTitle: string; // e.g., "Free Cappuccino or Brownie"
  rewardValueInr?: number;
  vipTiers?: Array<{ name: string; minVisits: number; perk: string }>;
  referralRewardCustomer?: string;
  referralRewardFriend?: string;
  active: boolean;
  createdAtIso: string;
}

export type RewardCatalogType =
  | 'free_product'
  | 'percent_off'
  | 'fixed_off'
  | 'bogo'
  | 'free_delivery';

export interface RewardCatalogItem {
  id: string;
  title: string;
  description?: string;
  rewardType: RewardCatalogType;
  valueLabel: string;
  pointsCost: number;
  stockRemaining: number; // -1 = unlimited
  active: boolean;
  createdAtIso: string;
}

export interface FlashDeal {
  id: string;
  title: string;
  description: string;
  discountLabel: string; // e.g. "20% OFF" or "₹100 OFF"
  code?: string;
  startsAtIso: string;
  endsAtIso: string;
  maxClaims?: number;
  claimedCount: number;
  active: boolean;
}

export interface GamificationPrize {
  id: string;
  label: string;
  rewardType: 'discount' | 'free_item' | 'points' | 'better_luck';
  valueLabel: string;
  weight: number; // integer weight for server crypto.randomInt
  stockRemaining: number; // -1 for unlimited
  colorHex?: string;
}

export interface GamificationCampaign {
  id: string;
  kind: 'scratch' | 'spin';
  title: string;
  subtitle: string;
  cooldownHours: number; // e.g., 24 or 168
  active: boolean;
  prizes: GamificationPrize[];
}

export interface OutletBranch {
  id: string;
  name: string;
  locality: string;
  city: string;
  pincode?: string;
  address?: string;
  hours?: string;
  phone?: string;
  lat?: number;
  lng?: number;
}

export interface OutletStaffMember {
  id: string;
  name: string;
  role: 'cashier' | 'manager';
  branchId: string;
  pinHash?: string; // server only; omitted in client view
  pinLast2?: string;
  active: boolean;
  createdAtIso: string;
}

export interface OutletWhatsappPublicConfig {
  connected: boolean;
  phoneNumberId?: string;
  wabaId?: string;
  displayPhone?: string;
  tokenLast4?: string;
  connectedAtIso?: string;
  templates: Array<{
    name: string;
    language: string;
    category: 'AUTHENTICATION' | 'UTILITY' | 'MARKETING';
    status: 'APPROVED' | 'PENDING' | 'REJECTED';
    bodyPreview: string;
  }>;
  lastCampaignSentAtIso?: string;
  totalMessagesSent: number;
}

export interface OutletLoyaltyConfig {
  vendorId: string;
  vendorSlug: string;
  vendorName: string;
  foodCategory?: FoodOutletCategory;
  address?: string;
  pincode?: string;
  hours?: string;
  phone?: string;
  googleMapsUrl?: string;
  googleReviewUrl?: string;
  gstin?: string;
  businessState?: string;
  planId: LoyaltyPlanId;
  planActivatedAtIso?: string;
  planExpiresAtIso?: string;
  featuredUntilIso?: string;
  extraOutletsPurchased?: number;
  branches: OutletBranch[];
  programs: LoyaltyProgram[];
  rewardCatalogue?: RewardCatalogItem[];
  flashDeals: FlashDeal[];
  scratchCampaign?: GamificationCampaign;
  spinCampaign?: GamificationCampaign;
  staff: OutletStaffMember[];
  whatsapp: OutletWhatsappPublicConfig;
  updatedAtIso: string;
}

export interface WalletVoucher {
  id: string;
  code: string;
  vendorId: string;
  vendorName: string;
  vendorSlug: string;
  title: string;
  source: 'stamp_reward' | 'points_reward' | 'scratch' | 'spin' | 'referral' | 'flash_deal' | 'winback';
  issuedAtIso: string;
  expiresAtIso?: string;
  redeemedAtIso?: string;
  redeemedBranchId?: string;
  status: 'active' | 'redeemed' | 'expired';
}

export interface WalletMembership {
  vendorId: string;
  vendorSlug: string;
  vendorName: string;
  vendorImage?: string;
  vendorCategory?: string;
  joinedAtIso: string;
  stamps: number;
  points: number;
  visits: number;
  totalSpentInr: number;
  lastVisitAtIso?: string;
  marketingConsent: boolean;
  birthdayMonthDay?: string;
  vipTierName?: string;
  referralCode: string;
  branchVisits: Record<string, number>;
}

export interface DigitalGiftCard {
  code: string; // FMBGC-XXXX-XXXX
  vendorId: string;
  vendorName: string;
  vendorSlug: string;
  recipientPhone: string;
  recipientName: string;
  senderName?: string;
  message?: string;
  originalAmountInr: number;
  balanceInr: number;
  status: 'active' | 'depleted' | 'cancelled';
  issuedAtIso: string;
  expiresAtIso?: string;
  transactions: Array<{
    id: string;
    type: 'issue' | 'redeem';
    amountInr: number;
    balanceAfterInr: number;
    branchId?: string;
    staffName?: string;
    note?: string;
    atIso: string;
  }>;
}

export interface WalletCustomerProfile {
  phone: string; // 10-digit Indian mobile
  name: string;
  language: WalletLanguageCode;
  whatsappVerified?: boolean;
  whatsappVerifiedAtIso?: string;
  followedVendorIds: string[];
  visitStreakCount: number;
  lastStreakWeekKey?: string;
  memberships: WalletMembership[];
  vouchers: WalletVoucher[];
  giftCards: DigitalGiftCard[];
  createdAtIso: string;
  updatedAtIso: string;
}

export interface LoyaltyTransaction {
  id: string;
  vendorId: string;
  branchId: string;
  branchName?: string;
  customerPhone: string;
  customerName?: string;
  staffId: string;
  staffName: string;
  type:
    | 'award_stamp'
    | 'award_points'
    | 'redeem_voucher'
    | 'redeem_points_reward'
    | 'issue_gift_card'
    | 'redeem_gift_card'
    | 'play_scratch'
    | 'play_spin'
    | 'csv_import'
    | 'reversal';
  deltaStamps?: number;
  deltaPoints?: number;
  amountInr?: number;
  referenceCode?: string;
  note?: string;
  flaggedReason?: string;
  status?: 'completed' | 'reversed';
  reversedAtIso?: string;
  reversedBy?: string;
  reversalReason?: string;
  reversalOfTxId?: string;
  atIso: string;
}

export interface StaffFraudAlert {
  id: string;
  vendorId: string;
  branchId: string;
  branchName: string;
  staffId: string;
  staffName: string;
  severity: 'medium' | 'high';
  reason: string;
  details: string;
  atIso: string;
  resolved?: boolean;
}

export interface StampApprovalRequest {
  id: string;
  vendorId: string;
  branchId: string;
  branchName: string;
  customerPhone: string;
  customerName: string;
  stampsRequested: number;
  billAmountInr?: number;
  note?: string;
  status: 'pending' | 'approved' | 'rejected';
  createdAtIso: string;
  resolvedAtIso?: string;
  resolvedBy?: string;
}

export interface AiExtractedMenuItem {
  name: string;
  menuSection: string;
  priceInr: number;
  foodType: 'veg' | 'non-veg';
  description: string;
}

export interface GstTaxInvoice {
  invoiceNumber: string;
  sacCode: '998314';
  vendorId: string;
  vendorName: string;
  vendorEmail?: string;
  vendorGstin?: string;
  vendorState: string;
  platformLegalName: string;
  platformGstin: string;
  platformState: string;
  itemDescription: string;
  planId?: LoyaltyPlanId;
  addonId?: GrowthAddonDefinition['id'];
  subtotalInr: number;
  cgstInr: number;
  sgstInr: number;
  igstInr: number;
  totalInr: number;
  couponCode?: string;
  discountInr?: number;
  paymentProvider: 'razorpay' | 'admin_manual';
  paymentRef: string;
  issuedAtIso: string;
  periodStartIso?: string;
  periodEndIso?: string;
}

export interface PlatformPromoCoupon {
  id: string;
  code: string;
  description: string;
  discountType: 'percent' | 'fixed';
  discountValue: number;
  maxUses: number | null;
  usedCount: number;
  expiresAtIso?: string;
  applicablePlanIds?: LoyaltyPlanId[];
  active: boolean;
  createdAtIso: string;
}

export interface BusinessSupportTicket {
  id: string;
  vendorId: string;
  vendorName: string;
  ownerEmail?: string;
  category: 'billing' | 'whatsapp' | 'qr_standee' | 'pos' | 'other';
  subject: string;
  message: string;
  priority: 'normal' | 'high';
  status: 'open' | 'in_progress' | 'resolved';
  adminReply?: string;
  createdAtIso: string;
  updatedAtIso: string;
}

export type DirectoryReportReason =
  | 'permanently_closed'
  | 'wrong_menu_or_price'
  | 'fake_or_spam'
  | 'wrong_location_or_phone'
  | 'inappropriate_content';

export interface DirectoryListingReport {
  id: string;
  vendorId: string;
  vendorSlug: string;
  vendorName: string;
  reason: DirectoryReportReason;
  details: string;
  reporterContact?: string;
  status: 'open' | 'reviewed' | 'dismissed' | 'action_taken';
  adminNote?: string;
  createdAtIso: string;
  updatedAtIso: string;
}

export interface LoyaltyDailyMetric {
  dateKey: string;
  label: string;
  scans: number;
  stamps: number;
  points: number;
  redemptions: number;
  revenueInr: number;
}

export interface ResellerPartner {
  id: string;
  partnerCode: string;
  name: string;
  phone: string;
  email: string;
  cityTerritory: string;
  commissionPct: number;
  onboardedVendorIds: string[];
  totalEarnedInr: number;
  totalPaidInr: number;
  status: 'active' | 'paused';
  payouts: Array<{
    id: string;
    amountInr: number;
    reference: string;
    note?: string;
    paidAtIso: string;
  }>;
  createdAtIso: string;
}

export type WalletLanguageCode = 'en' | 'hi' | 'kn' | 'ta' | 'te' | 'mr' | 'gu';

export const WALLET_LANGUAGES: Array<{ code: WalletLanguageCode; label: string; native: string }> = [
  { code: 'en', label: 'English', native: 'English' },
  { code: 'hi', label: 'Hindi', native: 'हिन्दी' },
  { code: 'kn', label: 'Kannada', native: 'ಕನ್ನಡ' },
  { code: 'ta', label: 'Tamil', native: 'தமிழ்' },
  { code: 'te', label: 'Telugu', native: 'తెలుగు' },
  { code: 'mr', label: 'Marathi', native: 'मराठी' },
  { code: 'gu', label: 'Gujarati', native: 'ગુજરાતી' },
];

export interface WalletStrings {
  walletTitle: string;
  walletSubtitle: string;
  loginHeading: string;
  phoneLabel: string;
  sendOtp: string;
  enterOtp: string;
  verifyLogin: string;
  tabCards: string;
  tabPlay: string;
  tabGifts: string;
  tabVouchers: string;
  stamps: string;
  points: string;
  visits: string;
  visitStreak: string;
  showCounterQr: string;
  downloadPass: string;
  scratchCard: string;
  spinWheel: string;
  giftBalance: string;
  noCardsYet: string;
  exploreOutlets: string;
  logout: string;
}

export const WALLET_I18N: Record<WalletLanguageCode, WalletStrings> = {
  en: {
    walletTitle: 'FindMyBites Rewards Wallet',
    walletSubtitle: 'One wallet for all your favourite cafes, bakeries & restaurants',
    loginHeading: 'Login with WhatsApp OTP',
    phoneLabel: '10-digit Indian WhatsApp Number',
    sendOtp: 'Send WhatsApp OTP',
    enterOtp: 'Enter 6-digit OTP',
    verifyLogin: 'Verify & Open Wallet',
    tabCards: 'My Cards',
    tabPlay: 'Play & Win',
    tabGifts: 'Gift Cards',
    tabVouchers: 'Vouchers',
    stamps: 'Stamps',
    points: 'Points',
    visits: 'Visits',
    visitStreak: 'Visit Streak',
    showCounterQr: 'Show Counter QR',
    downloadPass: 'Download Pass PNG',
    scratchCard: 'Scratch & Win',
    spinWheel: 'Spin the Wheel',
    giftBalance: 'Available Balance',
    noCardsYet: 'Scan a cafe tabletop QR or join any outlet on Discover to start earning rewards.',
    exploreOutlets: 'Explore Food Outlets',
    logout: 'Sign Out',
  },
  hi: {
    walletTitle: 'FindMyBites रिवॉर्ड्स वॉलेट',
    walletSubtitle: 'आपके सभी पसंदीदा कैफ़े, बेकरी और रेस्टोरेंट के लिए एक वॉलेट',
    loginHeading: 'WhatsApp OTP से लॉगिन करें',
    phoneLabel: '10 अंकों का WhatsApp नंबर',
    sendOtp: 'WhatsApp OTP भेजें',
    enterOtp: '6 अंकों का OTP दर्ज करें',
    verifyLogin: 'सत्यापित करें और वॉलेट खोलें',
    tabCards: 'मेरे कार्ड',
    tabPlay: 'खेलें और जीतें',
    tabGifts: 'गिफ्ट कार्ड',
    tabVouchers: 'वाउचर',
    stamps: 'स्टैम्प',
    points: 'पॉइंट्स',
    visits: 'विज़िट',
    visitStreak: 'विज़िट स्ट्रीक',
    showCounterQr: 'काउंटर QR दिखाएं',
    downloadPass: 'वॉलेट पास PNG डाउनलोड करें',
    scratchCard: 'स्क्रैच और जीतें',
    spinWheel: 'व्हील घुमाएं',
    giftBalance: 'उपलब्ध बैलेंस',
    noCardsYet: 'रिवॉर्ड्स कमाने के लिए किसी कैफ़े का QR स्कैन करें या Discover से जुड़ें।',
    exploreOutlets: 'आउटलेट्स देखें',
    logout: 'लॉग आउट',
  },
  kn: {
    walletTitle: 'FindMyBites ರಿವಾರ್ಡ್ಸ್ ವ್ಯಾಲೆಟ್',
    walletSubtitle: 'ನಿಮ್ಮ ನೆಚ್ಚಿನ ಕೆಫೆ, ಬೇಕರಿ ಮತ್ತು ರೆಸ್ಟೋರೆಂಟ್‌ಗಳಿಗೆ ಒಂದೇ ವ್ಯಾಲೆಟ್',
    loginHeading: 'WhatsApp OTP ಮೂಲಕ ಲಾಗಿನ್ ಮಾಡಿ',
    phoneLabel: '10 ಅಂಕಿಯ WhatsApp ಸಂಖ್ಯೆ',
    sendOtp: 'WhatsApp OTP ಕಳುಹಿಸಿ',
    enterOtp: '6 ಅಂಕಿಯ OTP ನಮೂದಿಸಿ',
    verifyLogin: 'ಪರಿಶೀಲಿಸಿ ಮತ್ತು ವ್ಯಾಲೆಟ್ ತೆರೆಯಿರಿ',
    tabCards: 'ನನ್ನ ಕಾರ್ಡ್‌ಗಳು',
    tabPlay: 'ಆಡಿ ಮತ್ತು ಗೆಲ್ಲಿರಿ',
    tabGifts: 'ಗಿಫ್ಟ್ ಕಾರ್ಡ್‌ಗಳು',
    tabVouchers: 'ವೌಚರ್‌ಗಳು',
    stamps: 'ಸ್ಟ್ಯಾಂಪ್‌ಗಳು',
    points: 'ಪಾಯಿಂಟ್‌ಗಳು',
    visits: 'ಭೇಟಿಗಳು',
    visitStreak: 'ಭೇಟಿ ಸ್ಟ್ರೀಕ್',
    showCounterQr: 'ಕೌಂಟರ್ QR ತೋರಿಸಿ',
    downloadPass: 'ವ್ಯಾಲೆಟ್ ಪಾಸ್ PNG ಡೌನ್‌ಲೋಡ್',
    scratchCard: 'ಸ್ಕ್ರ್ಯಾಚ್ ಮಾಡಿ ಗೆಲ್ಲಿರಿ',
    spinWheel: 'ಚಕ್ರ ತಿರುಗಿಸಿ',
    giftBalance: 'ಲಭ್ಯವಿರುವ ಬ್ಯಾಲೆನ್ಸ್',
    noCardsYet: 'ರಿವಾರ್ಡ್‌ಗಳನ್ನು ಗಳಿಸಲು ಕೆಫೆ QR ಸ್ಕ್ಯಾನ್ ಮಾಡಿ ಅಥವಾ Discover ನಲ್ಲಿ ಸೇರಿಕೊಳ್ಳಿ.',
    exploreOutlets: 'ಔಟ್‌ಲೆಟ್‌ಗಳನ್ನು ನೋಡಿ',
    logout: 'ಲಾಗ್ ಔಟ್',
  },
  ta: {
    walletTitle: 'FindMyBites ரிவார்ட்ஸ் வாலெட்',
    walletSubtitle: 'உங்களுக்கு பிடித்த கஃபே, பேக்கரி மற்றும் உணவகங்களுக்கு ஒரே வாலெட்',
    loginHeading: 'WhatsApp OTP மூலம் உள்நுழையவும்',
    phoneLabel: '10 இலக்க WhatsApp எண்',
    sendOtp: 'WhatsApp OTP அனுப்புக',
    enterOtp: '6 இலக்க OTP ஐ உள்ளிடவும்',
    verifyLogin: 'சரிபார்த்து வாலெட்டை திறக்கவும்',
    tabCards: 'என் கார்டுகள்',
    tabPlay: 'விளையாடி வெல்லுங்கள்',
    tabGifts: 'பரிசு அட்டைகள்',
    tabVouchers: 'வவுச்சர்கள்',
    stamps: 'ஸ்டாம்ப்',
    points: 'புள்ளிகள்',
    visits: 'வருகைகள்',
    visitStreak: 'தொடர் வருகை',
    showCounterQr: 'கவுண்டர் QR காட்டு',
    downloadPass: 'வாலெட் பாஸ் PNG பதிவிறக்கம்',
    scratchCard: 'ஸ்கிராட்ச் & வின்',
    spinWheel: 'சக்கரத்தை சுழற்று',
    giftBalance: 'இருப்பு தொகை',
    noCardsYet: 'வெகுமதிகளை பெற கஃபே QR ஐ ஸ்கேன் செய்யுங்கள் அல்லது Discover இல் இணையுங்கள்.',
    exploreOutlets: 'உணவகங்களை பார்க்கவும்',
    logout: 'வெளியேறு',
  },
  te: {
    walletTitle: 'FindMyBites రివార్డ్స్ వాలెట్',
    walletSubtitle: 'మీకు ఇష్టమైన కేఫ్‌లు, బేకరీలు & రెస్టారెంట్ల కోసం ఒకే వాలెట్',
    loginHeading: 'WhatsApp OTP తో లాగిన్ అవ్వండి',
    phoneLabel: '10 అంకెల WhatsApp నంబర్',
    sendOtp: 'WhatsApp OTP పంపండి',
    enterOtp: '6 అంకెల OTP నమోదు చేయండి',
    verifyLogin: 'నిర్ధారించి వాలెట్ తెరవండి',
    tabCards: 'నా కార్డులు',
    tabPlay: 'ఆడి గెలవండి',
    tabGifts: 'గిఫ్ట్ కార్డులు',
    tabVouchers: 'వౌచర్లు',
    stamps: 'స్టాంపులు',
    points: 'పాయింట్లు',
    visits: 'సందర్శనలు',
    visitStreak: 'వరుస సందర్శనలు',
    showCounterQr: 'కౌంటర్ QR చూపండి',
    downloadPass: 'వాలెట్ పాస్ PNG డౌన్‌లోడ్',
    scratchCard: 'స్క్రాచ్ & విన్',
    spinWheel: 'వీల్ తిప్పండి',
    giftBalance: 'అందుబాటులో ఉన్న బ్యాలెన్స్',
    noCardsYet: 'రివార్డులు పొందడానికి ఏదైనా కేఫ్ QR స్కాన్ చేయండి లేదా Discover లో చేరండి.',
    exploreOutlets: 'అవుట్‌లెట్లను చూడండి',
    logout: 'సైన్ అవుట్',
  },
  mr: {
    walletTitle: 'FindMyBites रिवॉर्ड्स वॉलेट',
    walletSubtitle: 'तुमच्या सर्व आवडत्या कॅफे, बेकरी आणि रेस्टॉरंटसाठी एकच वॉलेट',
    loginHeading: 'WhatsApp OTP ने लॉगिन करा',
    phoneLabel: '10 अंकी WhatsApp नंबर',
    sendOtp: 'WhatsApp OTP पाठवा',
    enterOtp: '6 अंकी OTP टाका',
    verifyLogin: 'पडताळणी करा आणि वॉलेट उघडा',
    tabCards: 'माझी कार्डे',
    tabPlay: 'खेळा आणि जिंका',
    tabGifts: 'गिफ्ट कार्ड',
    tabVouchers: 'व्हाउचर',
    stamps: 'स्टॅम्प',
    points: 'पॉइंट्स',
    visits: 'भेटी',
    visitStreak: 'भेट स्ट्रीक',
    showCounterQr: 'काउंटर QR दाखवा',
    downloadPass: 'वॉलेट पास PNG डाउनलोड करा',
    scratchCard: 'स्क्रॅच आणि जिंका',
    spinWheel: 'चाक फिरवा',
    giftBalance: 'उपलब्ध शिल्लक',
    noCardsYet: 'रिवॉर्ड्स मिळवण्यासाठी कॅफेचा QR स्कॅन करा किंवा Discover मधून सामील व्हा.',
    exploreOutlets: 'आउटलेट्स पहा',
    logout: 'लॉग आउट',
  },
  gu: {
    walletTitle: 'FindMyBites રિવોર્ડ્સ વૉલેટ',
    walletSubtitle: 'તમારા બધા મનપસંદ કેફે, બેકરી અને રેસ્ટોરન્ટ માટે એક જ વૉલેટ',
    loginHeading: 'WhatsApp OTP થી લોગિન કરો',
    phoneLabel: '10 અંકનો WhatsApp નંબર',
    sendOtp: 'WhatsApp OTP મોકલો',
    enterOtp: '6 અંકનો OTP દાખલ કરો',
    verifyLogin: 'ચકાસો અને વૉલેટ ખોલો',
    tabCards: 'મારા કાર્ડ્સ',
    tabPlay: 'રમો અને જીતો',
    tabGifts: 'ગિફ્ટ કાર્ડ્સ',
    tabVouchers: 'વાઉચર્સ',
    stamps: 'સ્ટેમ્પ્સ',
    points: 'પોઇન્ટ્સ',
    visits: 'મુલાકાતો',
    visitStreak: 'મુલાકાત સ્ટ્રીક',
    showCounterQr: 'કાઉન્ટર QR બતાવો',
    downloadPass: 'વૉલેટ પાસ PNG ડાઉનલોડ કરો',
    scratchCard: 'સ્ક્રેચ અને જીતો',
    spinWheel: 'વ્હીલ ફેરવો',
    giftBalance: 'ઉપલબ્ધ બેલેન્સ',
    noCardsYet: 'રિવોર્ડ્સ મેળવવા માટે કેફેનો QR સ્કેન કરો અથવા Discover પર જોડાઓ.',
    exploreOutlets: 'આઉટલેટ્સ જુઓ',
    logout: 'સાઇન આઉટ',
  },
};

export function createDefaultOutletLoyaltyConfig(vendor: {
  id: string;
  slug: string;
  name: string;
  city?: string;
  area?: string;
  category?: string;
  tagline?: string;
  specialties?: string[];
  googleMapsUrl?: string;
  googleReviewUrl?: string;
  whatsappNumber?: string;
}): OutletLoyaltyConfig {
  const nowIso = new Date().toISOString();
  return {
    vendorId: vendor.id,
    vendorSlug: vendor.slug,
    vendorName: vendor.name,
    foodCategory: classifyFoodOutletCategory({
      category: vendor.category || '',
      name: vendor.name,
      tagline: vendor.tagline || '',
      specialties: vendor.specialties || [],
    }),
    address: [vendor.area, vendor.city].filter(Boolean).join(', '),
    hours: '10:00 AM – 10:30 PM',
    phone: vendor.whatsappNumber || '',
    googleMapsUrl: vendor.googleMapsUrl,
    googleReviewUrl: vendor.googleReviewUrl,
    businessState: 'Telangana',
    planId: 'launchpad',
    branches: [
      {
        id: 'main',
        name: `${vendor.name} — Main Outlet`,
        locality: vendor.area || vendor.city || 'Hyderabad',
        city: vendor.city || 'Hyderabad',
        hours: '10:00 AM – 10:30 PM',
      },
    ],
    programs: [],
    rewardCatalogue: [],
    flashDeals: [],
    staff: [],
    whatsapp: {
      connected: false,
      templates: [],
      totalMessagesSent: 0,
    },
    updatedAtIso: nowIso,
  };
}

export function sanitizeCsvCell(value: unknown): string {
  const raw = value === null || value === undefined ? '' : String(value);
  const cleaned = raw.replace(/\r?\n/g, ' ').trim();
  const neutralized = /^[=+\-@\t\r]/.test(cleaned) ? `'${cleaned}` : cleaned;
  if (/[",]/.test(neutralized)) {
    return `"${neutralized.replace(/"/g, '""')}"`;
  }
  return neutralized;
}
