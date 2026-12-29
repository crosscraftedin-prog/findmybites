import {
  DEFAULT_LEAD_AUTO_SEND_MINUTES,
  DEFAULT_LEAD_DASHBOARD_URL,
  DEFAULT_LEAD_REMINDER_TEMPLATE,
  DEFAULT_LEAD_RETENTION_DAYS,
  DEFAULT_LEAD_ROUTING_MODE,
  type LeadRoutingMode,
  type LeadUnlockMode,
} from './leads';
import { APPROVED_OFFER_TEXT, normalizeOfferPolicyText } from './forBakersContent';
import { HYDERABAD_LOCALITY_COORDS, normalizeLocationSlug } from '../utils/locationNormalization';
import { isVendorVerified } from '../utils/vendorCatalogRules';

export type MarketplaceMode = 'all' | 'food' | 'party';

export type LaunchCountry =
  | 'All'
  | 'India'
  | 'Dubai / UAE'
  | 'Sri Lanka'
  | 'Pakistan'
  | 'Bangladesh'
  | 'Nepal';

export type PlanTier = 'business' | 'pro' | 'free';
export type BillingCycle = 'monthly' | 'annual';

export type PriceTier = '$' | '$$' | '$$$' | '$$$$';

export type CurrencyCode = 'INR' | 'AED' | 'LKR' | 'PKR' | 'BDT' | 'NPR' | 'USD';

export interface CurrencyConfig {
  code: CurrencyCode;
  symbol: string;
  rate: number; // conversion from 1 USD
}

export const CURRENCIES: Record<CurrencyCode, CurrencyConfig> = {
  INR: { code: 'INR', symbol: '₹', rate: 84 },
  AED: { code: 'AED', symbol: 'AED ', rate: 3.67 },
  LKR: { code: 'LKR', symbol: 'LKR ', rate: 295 },
  PKR: { code: 'PKR', symbol: 'PKR ', rate: 278 },
  BDT: { code: 'BDT', symbol: '৳', rate: 119 },
  NPR: { code: 'NPR', symbol: 'NPR ', rate: 134 },
  USD: { code: 'USD', symbol: '$', rate: 1 },
};

export const COUNTRY_DEFAULT_CURRENCY: Record<Exclude<LaunchCountry, 'All'>, CurrencyCode> = {
  India: 'INR',
  'Dubai / UAE': 'AED',
  'Sri Lanka': 'LKR',
  Pakistan: 'PKR',
  Bangladesh: 'BDT',
  Nepal: 'NPR',
};

export function localToUsd(localAmount: number, currency: CurrencyCode): number {
  const rate = CURRENCIES[currency].rate || 1;
  return Number((Math.max(0, localAmount) / rate).toFixed(4));
}

export function usdToLocal(usdAmount: number, currency: CurrencyCode): number {
  const rate = CURRENCIES[currency].rate || 1;
  return Math.round(Math.max(0, usdAmount) * rate);
}

export interface StateRegion {
  name: string;
  cities: string[];
  lat: number;
  lng: number;
}

export const COUNTRY_REGION_LABEL: Record<Exclude<LaunchCountry, 'All'>, string> = {
  India: 'State',
  'Dubai / UAE': 'Emirate',
  'Sri Lanka': 'Province',
  Pakistan: 'Province',
  Bangladesh: 'Division',
  Nepal: 'Province',
};

export const STATES_BY_COUNTRY: Record<Exclude<LaunchCountry, 'All'>, StateRegion[]> = {
  India: [
    { name: 'Telangana', cities: ['Hyderabad', 'Secunderabad', 'Warangal', 'Nizamabad'], lat: 17.385, lng: 78.4867 },
    { name: 'Maharashtra', cities: ['Mumbai', 'Pune', 'Nagpur', 'Nashik', 'Thane'], lat: 19.076, lng: 72.8777 },
    { name: 'Karnataka', cities: ['Bengaluru', 'Mysuru', 'Mangaluru', 'Hubballi'], lat: 12.9716, lng: 77.5946 },
    { name: 'Delhi NCR', cities: ['Delhi NCR', 'New Delhi', 'Gurugram', 'Noida', 'Ghaziabad', 'Faridabad'], lat: 28.6139, lng: 77.209 },
    { name: 'Kerala', cities: ['Kochi', 'Thiruvananthapuram', 'Kozhikode', 'Thrissur'], lat: 9.9312, lng: 76.2673 },
    { name: 'Tamil Nadu', cities: ['Chennai', 'Coimbatore', 'Madurai', 'Tiruchirappalli'], lat: 13.0827, lng: 80.2707 },
    { name: 'Gujarat', cities: ['Ahmedabad', 'Surat', 'Vadodara', 'Rajkot'], lat: 23.0225, lng: 72.5714 },
    { name: 'West Bengal', cities: ['Kolkata', 'Siliguri', 'Howrah', 'Durgapur'], lat: 22.5726, lng: 88.3639 },
    { name: 'Rajasthan', cities: ['Jaipur', 'Udaipur', 'Jodhpur', 'Kota'], lat: 26.9124, lng: 75.7873 },
    { name: 'Punjab & Chandigarh', cities: ['Chandigarh', 'Ludhiana', 'Amritsar', 'Jalandhar'], lat: 30.7333, lng: 76.7794 },
    { name: 'Uttar Pradesh', cities: ['Lucknow', 'Agra', 'Kanpur', 'Varanasi', 'Prayagraj'], lat: 26.8467, lng: 80.9462 },
    { name: 'Goa', cities: ['Panaji', 'North Goa', 'South Goa', 'Margao'], lat: 15.2993, lng: 74.124 },
    { name: 'Andhra Pradesh', cities: ['Visakhapatnam', 'Vijayawada', 'Tirupati', 'Guntur'], lat: 17.6868, lng: 83.2185 },
    { name: 'Madhya Pradesh', cities: ['Indore', 'Bhopal', 'Gwalior', 'Jabalpur'], lat: 22.7196, lng: 75.8577 },
    { name: 'Haryana', cities: ['Gurugram', 'Faridabad', 'Panipat', 'Ambala', 'Karnal'], lat: 29.0588, lng: 76.0856 },
    { name: 'Bihar', cities: ['Patna', 'Gaya', 'Muzaffarpur', 'Bhagalpur'], lat: 25.5941, lng: 85.1376 },
    { name: 'Odisha', cities: ['Bhubaneswar', 'Cuttack', 'Puri', 'Rourkela'], lat: 20.2961, lng: 85.8245 },
    { name: 'Assam', cities: ['Guwahati', 'Silchar', 'Dibrugarh', 'Jorhat'], lat: 26.1445, lng: 91.7362 },
    { name: 'Jharkhand', cities: ['Ranchi', 'Jamshedpur', 'Dhanbad', 'Bokaro'], lat: 23.3441, lng: 85.3096 },
    { name: 'Chhattisgarh', cities: ['Raipur', 'Bilaspur', 'Bhilai', 'Durg'], lat: 21.2514, lng: 81.6296 },
    { name: 'Uttarakhand', cities: ['Dehradun', 'Haridwar', 'Rishikesh', 'Nainital'], lat: 30.3165, lng: 78.0322 },
    { name: 'Himachal Pradesh', cities: ['Shimla', 'Manali', 'Dharamshala', 'Solan'], lat: 31.1048, lng: 77.1734 },
    { name: 'Jammu & Kashmir', cities: ['Srinagar', 'Jammu', 'Leh'], lat: 34.0837, lng: 74.7973 },
    { name: 'Puducherry', cities: ['Puducherry', 'Karaikal'], lat: 11.9416, lng: 79.8083 },
    { name: 'Tripura', cities: ['Agartala'], lat: 23.8315, lng: 91.2868 },
    { name: 'Meghalaya', cities: ['Shillong'], lat: 25.5788, lng: 91.8933 },
    { name: 'Manipur', cities: ['Imphal'], lat: 24.817, lng: 93.9368 },
    { name: 'Nagaland', cities: ['Kohima', 'Dimapur'], lat: 25.6751, lng: 94.1086 },
    { name: 'Mizoram', cities: ['Aizawl'], lat: 23.7271, lng: 92.7176 },
    { name: 'Arunachal Pradesh', cities: ['Itanagar'], lat: 27.0844, lng: 93.6053 },
    { name: 'Sikkim', cities: ['Gangtok'], lat: 27.3389, lng: 88.6065 },
    { name: 'Andaman & Nicobar Islands', cities: ['Port Blair'], lat: 11.6234, lng: 92.7265 },
  ],
  'Dubai / UAE': [
    { name: 'Dubai', cities: ['Dubai', 'Downtown Dubai', 'Dubai Marina', 'Palm Jumeirah'], lat: 25.2048, lng: 55.2708 },
    { name: 'Abu Dhabi', cities: ['Abu Dhabi', 'Al Ain'], lat: 24.4539, lng: 54.3773 },
    { name: 'Sharjah', cities: ['Sharjah'], lat: 25.3463, lng: 55.4209 },
    { name: 'Ajman', cities: ['Ajman'], lat: 25.4052, lng: 55.5136 },
    { name: 'Ras Al Khaimah', cities: ['Ras Al Khaimah'], lat: 25.7895, lng: 55.9432 },
    { name: 'Fujairah', cities: ['Fujairah'], lat: 25.1288, lng: 56.3265 },
  ],
  'Sri Lanka': [
    { name: 'Western Province', cities: ['Colombo', 'Dehiwala', 'Mount Lavinia', 'Negombo'], lat: 6.9271, lng: 79.8612 },
    { name: 'Central Province', cities: ['Kandy', 'Nuwara Eliya'], lat: 7.2906, lng: 80.6337 },
    { name: 'Southern Province', cities: ['Galle', 'Matara', 'Bentota'], lat: 6.0535, lng: 80.221 },
    { name: 'North Western Province', cities: ['Kurunegala'], lat: 7.4818, lng: 80.3609 },
    { name: 'Northern Province', cities: ['Jaffna'], lat: 9.6615, lng: 80.0255 },
  ],
  Pakistan: [
    { name: 'Punjab', cities: ['Lahore', 'Rawalpindi', 'Faisalabad', 'Multan'], lat: 31.5204, lng: 74.3587 },
    { name: 'Sindh', cities: ['Karachi', 'Hyderabad'], lat: 24.8607, lng: 67.0011 },
    { name: 'Islamabad Capital Territory', cities: ['Islamabad'], lat: 33.6844, lng: 73.0479 },
    { name: 'Khyber Pakhtunkhwa', cities: ['Peshawar', 'Abbottabad'], lat: 34.0151, lng: 71.5249 },
    { name: 'Balochistan', cities: ['Quetta'], lat: 30.1798, lng: 66.975 },
  ],
  Bangladesh: [
    { name: 'Dhaka Division', cities: ['Dhaka', 'Gazipur', 'Narayanganj'], lat: 23.8103, lng: 90.4125 },
    { name: 'Chattogram Division', cities: ['Chattogram', "Cox's Bazar"], lat: 22.3569, lng: 91.7832 },
    { name: 'Sylhet Division', cities: ['Sylhet'], lat: 24.8949, lng: 91.8687 },
    { name: 'Rajshahi Division', cities: ['Rajshahi'], lat: 24.3745, lng: 88.6042 },
    { name: 'Khulna Division', cities: ['Khulna'], lat: 22.8456, lng: 89.5403 },
  ],
  Nepal: [
    { name: 'Bagmati Province', cities: ['Kathmandu', 'Lalitpur / Patan', 'Bhaktapur'], lat: 27.7172, lng: 85.324 },
    { name: 'Gandaki Province', cities: ['Pokhara'], lat: 28.2096, lng: 83.9856 },
    { name: 'Lumbini Province', cities: ['Butwal', 'Bhairahawa'], lat: 27.7006, lng: 83.4483 },
    { name: 'Koshi Province', cities: ['Biratnagar', 'Dharan'], lat: 26.4525, lng: 87.2718 },
    { name: 'Madhesh Province', cities: ['Janakpur', 'Birgunj'], lat: 26.7271, lng: 85.9407 },
  ],
};

export interface LaunchCityPreset {
  city: string;
  state: string;
  country: Exclude<LaunchCountry, 'All'>;
  lat: number;
  lng: number;
}

export const LAUNCH_CITY_PRESETS: LaunchCityPreset[] = [
  { city: 'Hyderabad', state: 'Telangana', country: 'India', lat: 17.385, lng: 78.4867 },
  { city: 'Mumbai', state: 'Maharashtra', country: 'India', lat: 19.076, lng: 72.8777 },
  { city: 'Bengaluru', state: 'Karnataka', country: 'India', lat: 12.9716, lng: 77.5946 },
  { city: 'Delhi NCR', state: 'Delhi NCR', country: 'India', lat: 28.6139, lng: 77.209 },
  { city: 'Kochi', state: 'Kerala', country: 'India', lat: 9.9312, lng: 76.2673 },
  { city: 'Chennai', state: 'Tamil Nadu', country: 'India', lat: 13.0827, lng: 80.2707 },
  { city: 'Dubai', state: 'Dubai', country: 'Dubai / UAE', lat: 25.2048, lng: 55.2708 },
  { city: 'Abu Dhabi', state: 'Abu Dhabi', country: 'Dubai / UAE', lat: 24.4539, lng: 54.3773 },
  { city: 'Colombo', state: 'Western Province', country: 'Sri Lanka', lat: 6.9271, lng: 79.8612 },
  { city: 'Lahore', state: 'Punjab', country: 'Pakistan', lat: 31.5204, lng: 74.3587 },
  { city: 'Karachi', state: 'Sindh', country: 'Pakistan', lat: 24.8607, lng: 67.0011 },
  { city: 'Dhaka', state: 'Dhaka Division', country: 'Bangladesh', lat: 23.8103, lng: 90.4125 },
  { city: 'Kathmandu', state: 'Bagmati Province', country: 'Nepal', lat: 27.7172, lng: 85.324 },
];

export type ProductUnitType = 'kg' | 'g' | 'pcs' | 'set' | 'box' | 'dozen' | 'pax' | 'custom';

export const PRODUCT_UNIT_OPTIONS: Array<{ value: ProductUnitType; label: string }> = [
  { value: 'kg', label: 'kg' },
  { value: 'g', label: 'grams (g)' },
  { value: 'pcs', label: 'pieces (pcs)' },
  { value: 'set', label: 'set / combo' },
  { value: 'box', label: 'box / kit' },
  { value: 'dozen', label: 'dozen (12 pcs)' },
  { value: 'pax', label: 'pax / guests' },
  { value: 'custom', label: 'Custom text' },
];

export const PRODUCT_DIETARY_OPTIONS = [
  'Sugar-Free',
  'Jaggery',
  'Stevia',
  'Eggless',
  'Gluten-Free',
  'Vegan',
  'Dates / Honey Sweetened',
  'Keto / Low-Carb',
] as const;

export function formatProductServesLabel(
  unitQty: string,
  unitType: ProductUnitType,
  customServes?: string
): string {
  if (unitType === 'custom') {
    return (customServes || '').trim() || 'Custom';
  }
  const cleanQty = (unitQty || '').trim() || '1';
  switch (unitType) {
    case 'kg':
      return `${cleanQty} kg`;
    case 'g':
      return `${cleanQty} g`;
    case 'pcs':
      return `${cleanQty} ${cleanQty === '1' ? 'piece' : 'pieces'}`;
    case 'set':
      return `${cleanQty} ${cleanQty === '1' ? 'set' : 'sets'}`;
    case 'box':
      return `${cleanQty} ${cleanQty === '1' ? 'box' : 'boxes'}`;
    case 'dozen':
      return `${cleanQty} dozen`;
    case 'pax':
      return `Serves ${cleanQty} pax`;
  }
}

export function parseProductUnitFromServes(
  serves: string,
  unitQuantity?: string,
  unitType?: ProductUnitType
): { qty: string; unit: ProductUnitType; custom: string } {
  if (unitType && unitType !== 'custom') {
    return { qty: unitQuantity || '1', unit: unitType, custom: serves };
  }
  const s = (serves || '').trim();
  const kgMatch = s.match(/^(\d+(?:\.\d+)?)\s*kgs?\b/i);
  if (kgMatch) return { qty: kgMatch[1], unit: 'kg', custom: s };
  const gMatch = s.match(/^(\d+(?:\.\d+)?)\s*(?:g|gm|gms|grams?)\b/i);
  if (gMatch) return { qty: gMatch[1], unit: 'g', custom: s };
  const pcsMatch = s.match(/^(\d+(?:\.\d+)?)\s*(?:pcs?|pieces?)\b/i);
  if (pcsMatch) return { qty: pcsMatch[1], unit: 'pcs', custom: s };
  const setMatch = s.match(/^(\d+(?:\.\d+)?)\s*(?:set|sets|combo|combos)\b/i);
  if (setMatch) return { qty: setMatch[1], unit: 'set', custom: s };
  const boxMatch = s.match(/^(\d+(?:\.\d+)?)\s*(?:box|boxes|kit|kits)\b/i);
  if (boxMatch) return { qty: boxMatch[1], unit: 'box', custom: s };
  const dozMatch = s.match(/^(\d+(?:\.\d+)?)\s*dozen\b/i);
  if (dozMatch) return { qty: dozMatch[1], unit: 'dozen', custom: s };
  const paxMatch = s.match(/^(?:serves\s+)?(\d+(?:\.\d+)?)\s*pax\b/i);
  if (paxMatch) return { qty: paxMatch[1], unit: 'pax', custom: s };
  return { qty: '1', unit: 'custom', custom: s || 'Custom' };
}

export type ProductFoodType = 'veg' | 'non-veg';

export type CustomBuilderMode = 'snackbox' | 'mealbox' | 'catering';
export type BuilderPresetId = 'veg' | 'non-veg' | 'party';

export interface CustomBuilderModeConfig {
  id: CustomBuilderMode;
  label: string;
  customerTitle: string;
  subtitle: string;
  unitSingular: string;
  unitPlural: string;
  defaultMinQty: number;
  sections: string[];
}

export const CUSTOM_BUILDER_MODES: CustomBuilderModeConfig[] = [
  {
    id: 'snackbox',
    label: 'Snack Box Builder',
    customerTitle: 'Build Your Own Snack Box',
    subtitle: 'Pick each snack, sandwich, sweet & drink to assemble your custom box.',
    unitSingular: 'box',
    unitPlural: 'boxes',
    defaultMinQty: 10,
    sections: [
      'Savory Snacks',
      'Sandwiches & Wraps',
      'Samosas & Puffs',
      'Sweets & Muffins',
      'Drinks & Juices',
      'Dips & Extras',
    ],
  },
  {
    id: 'mealbox',
    label: 'Meal Box Builder',
    customerTitle: 'Build Your Own Meal Box',
    subtitle: 'Pick your starters, rice/biryani, curries, breads & dessert per meal box.',
    unitSingular: 'meal box',
    unitPlural: 'meal boxes',
    defaultMinQty: 10,
    sections: [
      'Starters & Sides',
      'Biryani & Rice',
      'Main Curries & Dal',
      'Breads & Rotis',
      'Sweets & Desserts',
      'Beverages',
    ],
  },
  {
    id: 'catering',
    label: 'Catering Plate Builder',
    customerTitle: 'Build Your Own Catering Plate',
    subtitle: 'Select every starter, main course, bread & dessert with transparent per-plate pricing.',
    unitSingular: 'plate',
    unitPlural: 'plates',
    defaultMinQty: 15,
    sections: [
      'Starters & Kebabs',
      'Biryani & Rice',
      'Curries & Dal',
      'Breads',
      'Soups & Chinese',
      'Sweets & Desserts',
      'Beverages & Sides',
    ],
  },
];

export const BUILDER_PRESET_OPTIONS: Array<{
  id: BuilderPresetId;
  shortLabel: string;
  modeLabels: Record<CustomBuilderMode, string>;
  modeSubtitles: Record<CustomBuilderMode, string>;
}> = [
  {
    id: 'veg',
    shortLabel: 'Veg',
    modeLabels: {
      snackbox: 'Veg Snack Box',
      mealbox: 'Veg Meal Box',
      catering: 'Veg Catering Plate',
    },
    modeSubtitles: {
      snackbox: 'Curated all-veg snack box combo',
      mealbox: 'Curated vegetarian meal box',
      catering: 'Curated vegetarian catering plate',
    },
  },
  {
    id: 'non-veg',
    shortLabel: 'Non-Veg',
    modeLabels: {
      snackbox: 'Non-Veg Snack Box',
      mealbox: 'Non-Veg Meal Box',
      catering: 'Non-Veg Catering Plate',
    },
    modeSubtitles: {
      snackbox: 'Signature non-veg snack box combo',
      mealbox: 'Signature non-veg meal box',
      catering: 'Signature non-veg catering plate',
    },
  },
  {
    id: 'party',
    shortLabel: 'Cocktail / Party',
    modeLabels: {
      snackbox: 'Cocktail / Party Box',
      mealbox: 'Corporate / Party Box',
      catering: 'Cocktail Snacks',
    },
    modeSubtitles: {
      snackbox: 'Office tea, birthday & party favorites',
      mealbox: 'Group event & corporate favorites',
      catering: 'Party starters, finger foods & drinks',
    },
  },
];

export function getCustomBuilderModeConfig(mode?: CustomBuilderMode): CustomBuilderModeConfig {
  return CUSTOM_BUILDER_MODES.find((m) => m.id === mode) ?? CUSTOM_BUILDER_MODES[0];
}

export function suggestBuilderModeForCategory(category: string): CustomBuilderMode {
  const c = (category || '').toLowerCase();
  if (c.includes('snack') || c.includes('platter') || c.includes('hamper')) return 'snackbox';
  if (c.includes('cloud kitchen') || c.includes('healthy') || c.includes('diet')) return 'mealbox';
  return 'catering';
}

export function isBuilderSuggestedCategory(category: string): boolean {
  const c = (category || '').toLowerCase();
  return (
    c.includes('catering') ||
    c.includes('snack') ||
    c.includes('platter') ||
    c.includes('cloud kitchen') ||
    c.includes('private chef') ||
    c.includes('live counter') ||
    c.includes('food truck')
  );
}

export interface VendorProductVariant {
  id: string;
  label: string;
  priceUsd: number;
  serves?: string;
}

export const CAKE_WEIGHT_PRESETS: ReadonlyArray<{
  id: string;
  label: string;
  kgRatio: number;
  serves: string;
}> = [
  { id: 'w-250g', label: '250g', kgRatio: 0.3, serves: 'Serves 2-3' },
  { id: 'w-500g', label: '500g', kgRatio: 0.55, serves: 'Serves 4-6' },
  { id: 'w-1kg', label: '1 kg', kgRatio: 1, serves: 'Serves 8-10' },
  { id: 'w-1-5kg', label: '1.5 kg', kgRatio: 1.5, serves: 'Serves 12-15' },
  { id: 'w-2kg', label: '2 kg', kgRatio: 2, serves: 'Serves 18-20' },
  { id: 'w-3kg', label: '3 kg', kgRatio: 3, serves: 'Serves 25-30' },
  { id: 'w-4kg', label: '4 kg', kgRatio: 4, serves: 'Serves 35-40' },
  { id: 'w-5kg', label: '5 kg', kgRatio: 5, serves: 'Serves 45-50' },
];

export interface BalloonColorPreset {
  name: string;
  hex: string;
  group: 'classic' | 'chrome' | 'pastel';
}

export const BALLOON_COLOR_PRESETS: ReadonlyArray<BalloonColorPreset> = [
  { name: 'Red', hex: '#E11D48', group: 'classic' },
  { name: 'Hot Pink', hex: '#EC4899', group: 'classic' },
  { name: 'Royal Blue', hex: '#2563EB', group: 'classic' },
  { name: 'Navy Blue', hex: '#1E3A8A', group: 'classic' },
  { name: 'Purple', hex: '#7C3AED', group: 'classic' },
  { name: 'Emerald Green', hex: '#059669', group: 'classic' },
  { name: 'Yellow', hex: '#FACC15', group: 'classic' },
  { name: 'Orange', hex: '#F97316', group: 'classic' },
  { name: 'White', hex: '#FFFFFF', group: 'classic' },
  { name: 'Black', hex: '#171717', group: 'classic' },
  { name: 'Gold Chrome', hex: '#D4AF37', group: 'chrome' },
  { name: 'Rose Gold', hex: '#E09F98', group: 'chrome' },
  { name: 'Silver Chrome', hex: '#C0C5CE', group: 'chrome' },
  { name: 'Pastel Pink', hex: '#F9A8D4', group: 'pastel' },
  { name: 'Baby Blue', hex: '#93C5FD', group: 'pastel' },
  { name: 'Lavender', hex: '#C4B5FD', group: 'pastel' },
  { name: 'Mint Green', hex: '#86EFAC', group: 'pastel' },
  { name: 'Peach', hex: '#FDBA74', group: 'pastel' },
  { name: 'Cream / Ivory', hex: '#FEF3C7', group: 'pastel' },
  { name: 'Sage Green', hex: '#84A98C', group: 'pastel' },
];

export const DEFAULT_BALLOON_COLOR_OPTIONS: ReadonlyArray<string> = [
  'Red',
  'Hot Pink',
  'Pastel Pink',
  'Royal Blue',
  'Baby Blue',
  'Purple',
  'Lavender',
  'Gold Chrome',
  'Rose Gold',
  'Silver Chrome',
  'White',
  'Black',
];

export const BALLOON_COLOR_QUICK_PACKS: ReadonlyArray<{
  label: string;
  colors: ReadonlyArray<string>;
}> = [
  {
    label: 'Pastel Pack',
    colors: ['Pastel Pink', 'Baby Blue', 'Lavender', 'Mint Green', 'Peach', 'Cream / Ivory', 'White'],
  },
  {
    label: 'Gold & Chrome',
    colors: ['Gold Chrome', 'Rose Gold', 'Silver Chrome', 'White', 'Black'],
  },
  {
    label: 'Popular Mix',
    colors: DEFAULT_BALLOON_COLOR_OPTIONS,
  },
];

export function isBalloonDecorProduct(
  vendor: Pick<Vendor, 'marketplace' | 'category' | 'extraCategories'>,
  product: Pick<VendorProduct, 'name' | 'description' | 'menuSection'>
): boolean {
  if (vendor.marketplace !== 'party') return false;
  const name = (product.name || '').toLowerCase();
  const section = (product.menuSection || '').toLowerCase();
  const desc = (product.description || '').toLowerCase();
  const titleAndSection = `${name} ${section}`;

  // Exclude kids entertainment activities that mention balloons (e.g. Balloon Sculptor / Balloon Shooting)
  if (/(sculptor|shooting|twisting|dart|game|mascot|magician|clown|caricature|tattoo|mehendi|mehndi)/i.test(name)) {
    return false;
  }

  if (/(balloon|decor|arch|backdrop|garland)/i.test(titleAndSection)) {
    return true;
  }
  if (/(balloon arch|balloon decor|balloon theme|premium balloons|chrome metallic|select colors)/i.test(desc)) {
    return true;
  }
  return false;
}

export function getEffectiveProductColorOptions(
  vendor: Pick<Vendor, 'marketplace' | 'category' | 'extraCategories'>,
  product: Pick<VendorProduct, 'name' | 'description' | 'menuSection' | 'colorOptions' | 'disableColorSelector'>
): string[] {
  if (product.disableColorSelector) return [];
  if (Array.isArray(product.colorOptions) && product.colorOptions.length > 0) {
    return product.colorOptions;
  }
  if (isBalloonDecorProduct(vendor, product)) {
    return [...DEFAULT_BALLOON_COLOR_OPTIONS];
  }
  return [];
}

export function getBalloonColorSwatchHex(colorName: string): string {
  const clean = (colorName || '').trim().toLowerCase();
  const exact = BALLOON_COLOR_PRESETS.find((c) => c.name.toLowerCase() === clean);
  if (exact) return exact.hex;
  if (clean.includes('rose gold')) return '#E09F98';
  if (clean.includes('gold')) return '#D4AF37';
  if (clean.includes('silver') || clean.includes('grey') || clean.includes('gray')) return '#C0C5CE';
  if (clean.includes('pastel pink') || clean.includes('baby pink') || clean.includes('blush')) return '#F9A8D4';
  if (clean.includes('pink') || clean.includes('magenta') || clean.includes('fuchsia')) return '#EC4899';
  if (clean.includes('red') || clean.includes('maroon') || clean.includes('burgundy') || clean.includes('wine')) return '#E11D48';
  if (clean.includes('navy')) return '#1E3A8A';
  if (clean.includes('sky') || clean.includes('baby blue') || clean.includes('light blue')) return '#93C5FD';
  if (clean.includes('teal') || clean.includes('turquoise') || clean.includes('aqua')) return '#14B8A6';
  if (clean.includes('blue')) return '#2563EB';
  if (clean.includes('lavender') || clean.includes('lilac')) return '#C4B5FD';
  if (clean.includes('purple') || clean.includes('violet')) return '#7C3AED';
  if (clean.includes('mint')) return '#86EFAC';
  if (clean.includes('sage') || clean.includes('olive')) return '#84A98C';
  if (clean.includes('green')) return '#059669';
  if (clean.includes('peach') || clean.includes('coral')) return '#FDBA74';
  if (clean.includes('orange')) return '#F97316';
  if (clean.includes('yellow') || clean.includes('lemon')) return '#FACC15';
  if (clean.includes('cream') || clean.includes('ivory') || clean.includes('beige') || clean.includes('champagne')) return '#FEF3C7';
  if (clean.includes('brown') || clean.includes('chocolate') || clean.includes('mocha')) return '#92400E';
  if (clean.includes('black')) return '#171717';
  if (clean.includes('white')) return '#FFFFFF';
  return '#E879F9';
}

export type ShopItemType = 'product' | 'menu_item' | 'package';
export type VendorShopVisibility = 'selected_items' | 'hide_all';

export interface VendorProduct {
  id: string;
  name: string;
  serves: string;
  unitQuantity?: string;
  unitType?: ProductUnitType;
  foodType?: ProductFoodType;
  dietaryTags?: string[];
  colorOptions?: string[];
  disableColorSelector?: boolean;
  builderSection?: string;
  builderPresets?: BuilderPresetId[];
  variants?: VendorProductVariant[];
  priceUsd: number;
  priceUnconfirmed?: boolean;
  priceConfirmed?: boolean;
  description: string;
  image: string;
  tag?: string;
  inStock?: boolean;
  menuSection?: string;
  advanceHours?: number;
  isPackage?: boolean;
  includedItems?: string[];
  minOrderQty?: number;
  showInShop?: boolean;
  itemType?: ShopItemType;
  adminHiddenFromShop?: boolean;
  adminHiddenReason?: string;
  adminFeaturedInShop?: boolean;
}

export type ReviewModerationStatus = 'pending' | 'approved' | 'rejected';

export interface VendorReview {
  id: string;
  authorId?: string;
  author: string;
  role: string;
  date: string;
  rating: number;
  comment: string;
  isCloud?: boolean;
  status?: ReviewModerationStatus;
  orderReference?: string;
  verificationSource?: string;
  moderationReason?: string;
  vendorReply?: string;
  vendorRepliedAt?: string;
}

export type BioTheme = 'saffron' | 'midnight' | 'party' | 'cream';

export interface VendorBioLink {
  id: string;
  title: string;
  url: string;
  badge?: string;
}

export interface Vendor {
  id: string;
  ownerId?: string;
  status?: 'active' | 'pending_review' | 'paused';
  slug: string;
  name: string;
  marketplace: 'food' | 'party';
  category: string;
  extraCategories?: string[];
  city: string;
  area: string;
  state: string;
  country: Exclude<LaunchCountry, 'All'>;
  lat: number;
  lng: number;
  whatsappNumber: string; // digits only with country code
  planTier: PlanTier;
  monthlyAutoPay: boolean;
  priceTier: PriceTier;
  startingPriceUsd: number;
  rating: number;
  reviewCount: number;
  responseTime: string;
  verified: boolean;
  tagline: string;
  description: string;
  promoBanner?: string;
  christmasSpecial?: boolean;
  christmasOffer?: string;
  bioHandle?: string;
  bioTheme?: BioTheme;
  instagramHandle?: string;
  googleMapsUrl?: string;
  googleReviewUrl?: string;
  customLinks?: VendorBioLink[];
  serviceAreas: string[];
  allStatesCoverage?: boolean;
  serviceStates?: string[];
  specialties: string[];
  image: string;
  logo?: string;
  ownerName?: string;
  ownerPhoto?: string;
  gallery?: string[];
  products: VendorProduct[];
  customBuilderEnabled?: boolean;
  customBuilderMode?: CustomBuilderMode;
  customBuilderMinQty?: number;
  customBuilderPackagingUsd?: number;
  reviews: VendorReview[];
  claimStatus?: 'none' | 'pending' | 'claimed';
  seoTitle?: string;
  seoDescription?: string;
  seoKeywords?: string;
  orderingConfig?: VendorOrderingConfig;
  shopVisibility?: VendorShopVisibility;
  leadTermsAcceptedAt?: string;
  leadTermsVersion?: string;
  utmAttribution?: {
    utm_source?: string;
    utm_medium?: string;
    utm_campaign?: string;
    utm_content?: string;
    landingPath?: string;
    capturedAt?: string;
  };
  whatsappFlowMeta?: {
    source?: 'whatsapp_flow' | 'web';
    ownerName?: string;
    duplicatePhoneFlaggedAtIso?: string;
    duplicatePhoneAttempts?: number;
    whatsappNotificationsOptIn?: boolean;
    whatsappNotificationsOptInAtIso?: string;
    whatsappNotificationsOptInSource?: string;
    marketingOptIn?: boolean;
    marketingOptInAtIso?: string;
    marketingOptInSource?: string;
  };
  createdAt?: string;
  isCloud?: boolean;
  isDemo?: boolean;
}

export function getExactPlanTier(planTier?: PlanTier): PlanTier {
  if (planTier === 'pro') return 'pro';
  if (planTier === 'business') return 'business';
  return 'free';
}

export function planTierRank(planTier?: PlanTier): number {
  if (planTier === 'pro') return 2;
  if (planTier === 'business') return 1;
  return 0;
}

export function isPaidPlanTier(planTier?: PlanTier): boolean {
  return planTier === 'business' || planTier === 'pro';
}

export function hasLoyaltyPlanTier(planTier?: PlanTier): boolean {
  return planTier === 'pro';
}

export function isPhysicalShopCategory(category?: string): boolean {
  if (!category) return false;
  const lower = category.toLowerCase();
  if (
    lower.includes('home baker') ||
    lower.includes('cater') ||
    lower.includes('event') ||
    lower.includes('party') ||
    lower.includes('freelance') ||
    lower.includes('private chef') ||
    lower.includes('tiffin') ||
    lower.includes('decor') ||
    lower.includes('dj') ||
    lower.includes('photo')
  ) {
    return false;
  }
  return (
    lower.includes('cafe') ||
    lower.includes('coffee') ||
    lower.includes('restaurant') ||
    lower.includes('hotel') ||
    lower.includes('dining') ||
    lower.includes('bakery') ||
    lower.includes('cake shop') ||
    lower.includes('juice') ||
    lower.includes('dessert') ||
    lower.includes('ice cream') ||
    lower.includes('sweet') ||
    lower.includes('quick bite') ||
    lower.includes('street food') ||
    lower.includes('outlet') ||
    lower.includes('shop')
  );
}

export function hasActiveBusinessPlan(
  vendor: Pick<Vendor, 'planTier' | 'status'>
): boolean {
  return (
    isPaidPlanTier(vendor.planTier) &&
    vendor.status !== 'paused' &&
    vendor.status !== 'pending_review'
  );
}

export function isCustomBuilderActive(
  vendor: Pick<Vendor, 'planTier' | 'customBuilderEnabled'>
): boolean {
  return Boolean(vendor.customBuilderEnabled) && isPaidPlanTier(vendor.planTier);
}

export interface VendorPromoCode {
  code: string;
  type: 'percent' | 'flat';
  value: number; // percent (1–80) OR flat USD value (auto-converted to local currency)
  minOrderUsd?: number;
  expiresAt?: string; // Optional YYYY-MM-DD expiry date
  active?: boolean;
}

export const FESTIVAL_PREORDER_OPTIONS = ['New Year', 'Diwali', "Valentine's", 'Christmas'] as const;
export type FestivalPreorderName = (typeof FESTIVAL_PREORDER_OPTIONS)[number];

export interface VendorOrderingConfig {
  enabled: boolean;
  acceptingOrders?: boolean;
  pickupEnabled?: boolean;
  deliveryEnabled?: boolean;
  deliveryFeeUsd?: number; // Stored in internal USD base (1 USD = 84 INR); always rendered in ₹/INR in UI, SSR & JSON-LD
  freeDeliveryAboveUsd?: number; // Stored in internal USD base; always rendered in ₹/INR
  minOrderUsd?: number; // Stored in internal USD base matching startingPriceUsd/deliveryFeeUsd for backward compatibility; always displayed in ₹/INR
  minAdvanceHours?: number;
  minAdvanceHoursConfirmed?: boolean;
  maxOrdersPerDay?: number;
  blockedDates?: string[];
  advancePaymentEnabled?: boolean;
  advancePercent?: number;
  festivalPreorderOpen?: boolean;
  festivalName?: FestivalPreorderName;
  fssaiNumber?: string;
  phoneVerified?: boolean;
  timeSlots?: string[];
  upiId?: string;
  upiPayeeName?: string;
  paymentLinkUrl?: string;
  razorpayEnabled?: boolean;
  codEnabled?: boolean;
  promoCodes?: VendorPromoCode[];
  billingCycle?: BillingCycle;
  startingPriceUnit?: string;
  startingPriceLabel?: string;
  customStartingPrice?: boolean;
  secondaryStartingPriceUsd?: number;
  secondaryStartingPriceUnit?: string;
  secondaryStartingPriceLabel?: string;
  leadModeEnabled?: boolean;
  shopVisibility?: VendorShopVisibility;
  stampCardsEnabled?: boolean;
  whatsappNotificationsOptIn?: boolean;
  whatsappNotificationsOptInAtIso?: string;
  whatsappNotificationsOptInSource?: string;
  marketingOptIn?: boolean;
  marketingOptInAtIso?: string;
  marketingOptInSource?: string;
  brandAccentColor?: string;
}

export function isVendorFssaiVerified(
  vendor: Pick<Vendor, 'planTier' | 'verified' | 'orderingConfig' | 'status' | 'isDemo' | 'claimStatus'>
): boolean {
  if (!isVendorVerified(vendor)) return false;
  const fssai = (vendor.orderingConfig?.fssaiNumber || '').replace(/[\s-]+/g, '');
  return /^\d{14}$/.test(fssai);
}

export const STARTING_PRICE_UNIT_OPTIONS = [
  'per plate',
  'per event',
  'per kg',
  'per box',
  'per set',
  'per piece',
  'per day',
  'per function',
  'per hour',
  'per guest',
  'onwards',
] as const;

export function suggestStartingPriceUnitForCategory(
  category: string,
  marketplace: 'food' | 'party' = 'food'
): string {
  const lower = (category || '').toLowerCase();
  if (lower.includes('corporate gifting')) {
    return 'per set';
  }
  if (lower.includes('catering') || lower.includes('live counter') || lower.includes('food stall')) {
    return 'per plate';
  }
  if (lower.includes('snack box') || lower.includes('platter') || lower.includes('hamper') || lower.includes('gifting')) {
    return 'per box';
  }
  if (lower.includes('baker') || lower.includes('cake') || lower.includes('mithai')) {
    return 'per kg';
  }
  if (lower.includes('bar') || lower.includes('mocktail')) {
    return 'per guest';
  }
  if (lower.includes('venue') || lower.includes('farmhouse') || lower.includes('rental')) {
    return 'per day';
  }
  if (marketplace === 'party') {
    return 'per event';
  }
  return 'onwards';
}

export function getVendorStartingPriceUnit(
  vendor: Pick<Vendor, 'category' | 'marketplace' | 'orderingConfig'>
): string {
  const custom = vendor.orderingConfig?.startingPriceUnit?.trim();
  if (custom) return custom;
  return suggestStartingPriceUnitForCategory(vendor.category, vendor.marketplace);
}

export function isValidStartingPriceLabel(raw?: string | null): boolean {
  const clean = String(raw || '').trim();
  if (!clean) return false;
  // Ignore accidental numeric/symbol-only inputs (e.g. "00", "350") typed into the label field
  if (!/[a-zA-Z]/.test(clean)) return false;
  return true;
}

export function getVendorStartingPriceLabel(
  vendor: Pick<Vendor, 'category' | 'marketplace' | 'orderingConfig'>
): string {
  const custom = vendor.orderingConfig?.startingPriceLabel?.trim();
  if (isValidStartingPriceLabel(custom)) return custom!;
  if (vendor.marketplace === 'party') return 'Starting Package';
  const lower = (vendor.category || '').toLowerCase();
  if (lower.includes('catering') || lower.includes('live counter')) return 'Starting Price';
  if (lower.includes('baker') || lower.includes('cake')) return 'Base Price';
  return 'Starting Price';
}

export const DEFAULT_ORDERING_TIME_SLOTS: string[] = [
  '10:00 AM – 1:00 PM',
  '1:00 PM – 4:00 PM',
  '4:00 PM – 7:00 PM',
  '7:00 PM – 10:00 PM',
];

export function getVendorCoveredStatesList(vendor: Vendor): string[] {
  if (vendor.allStatesCoverage) {
    const regions = STATES_BY_COUNTRY[vendor.country] || [];
    return regions.map((r) => r.name);
  }
  const set = new Set<string>();
  if (vendor.state) set.add(vendor.state);
  if (Array.isArray(vendor.serviceStates)) {
    for (const st of vendor.serviceStates) {
      if (st && st.trim()) set.add(st.trim());
    }
  }
  return Array.from(set);
}

export function vendorCoversState(
  vendor: Vendor,
  stateName: string,
  countryFilter?: LaunchCountry
): boolean {
  if (!stateName || stateName === 'All') return true;
  if (countryFilter && countryFilter !== 'All' && vendor.country !== countryFilter) {
    return false;
  }
  if (vendor.state === stateName) return true;
  if (vendor.allStatesCoverage) {
    const countryRegions = STATES_BY_COUNTRY[vendor.country] || [];
    return countryRegions.some((r) => r.name === stateName);
  }
  return Array.isArray(vendor.serviceStates) && vendor.serviceStates.includes(stateName);
}

export function vendorCoversLocationQuery(vendor: Vendor, rawQuery: string): boolean {
  const q = rawQuery.trim().toLowerCase();
  if (!q) return true;
  const baseHay = `${vendor.city} ${vendor.area} ${vendor.state} ${vendor.country} ${vendor.serviceAreas.join(' ')}`.toLowerCase();
  if (baseHay.includes(q)) return true;

  const countryRegions = STATES_BY_COUNTRY[vendor.country] || [];
  if (vendor.allStatesCoverage) {
    if (vendor.country === 'India' && (q.includes('pan india') || q.includes('pan-india') || q.includes('all india'))) {
      return true;
    }
    return countryRegions.some(
      (r) =>
        r.name.toLowerCase().includes(q) ||
        r.cities.some((c) => c.toLowerCase().includes(q) || q.includes(c.toLowerCase()))
    );
  }

  if (Array.isArray(vendor.serviceStates) && vendor.serviceStates.length > 0) {
    const coveredSet = new Set(vendor.serviceStates);
    return countryRegions.some(
      (r) =>
        coveredSet.has(r.name) &&
        (r.name.toLowerCase().includes(q) ||
          r.cities.some((c) => c.toLowerCase().includes(q) || q.includes(c.toLowerCase())))
    );
  }

  return false;
}

/**
 * Checks whether a vendor's explicitly saved delivery coverage (`serviceAreas`,
 * `serviceStates`, or `allStatesCoverage`) includes the given `targetArea`.
 * Never assumes delivery to a neighbourhood or city just because the vendor is in the same state.
 */
export function vendorSavedDeliveryCoversArea(
  vendor: Vendor,
  targetArea?: string | null,
  targetState?: string | null
): boolean {
  const rawTarget = (targetArea || '').trim();
  if (!rawTarget || rawTarget.toLowerCase() === 'all') return false;
  const targetSlug = normalizeLocationSlug(rawTarget);
  if (!targetSlug || targetSlug === 'city-center') return false;

  // 1. Explicit saved delivery areas (`serviceAreas`)
  const savedAreas = Array.isArray(vendor.serviceAreas) ? vendor.serviceAreas : [];
  for (const entry of savedAreas) {
    const rawEntry = String(entry || '').trim();
    if (!rawEntry) continue;
    const candidates = [rawEntry, ...rawEntry.split(/[,/|]+/)];
    for (const candidate of candidates) {
      const tokenSlug = normalizeLocationSlug(candidate);
      if (!tokenSlug || tokenSlug === 'city-center') continue;
      if (
        tokenSlug === targetSlug ||
        (targetSlug.length >= 4 && tokenSlug.startsWith(`${targetSlug}-`)) ||
        (tokenSlug.length >= 4 && targetSlug.startsWith(`${tokenSlug}-`))
      ) {
        return true;
      }
    }
  }

  const countryRegions = STATES_BY_COUNTRY[vendor.country] || [];

  // 2. Explicit pan-country coverage (`allStatesCoverage`)
  if (vendor.allStatesCoverage) {
    if (vendor.country === 'India' && Boolean(HYDERABAD_LOCALITY_COORDS[targetSlug])) {
      return true;
    }
    const matchesRegionOrCity = countryRegions.some(
      (r) =>
        normalizeLocationSlug(r.name) === targetSlug ||
        r.cities.some((c) => normalizeLocationSlug(c) === targetSlug)
    );
    if (matchesRegionOrCity) return true;
    if (targetState && targetState !== 'All') {
      const targetStateSlug = normalizeLocationSlug(targetState);
      if (countryRegions.some((r) => normalizeLocationSlug(r.name) === targetStateSlug)) {
        return true;
      }
    }
  }

  // 3. Explicit multi-state coverage (`serviceStates`)
  const savedStates = Array.isArray(vendor.serviceStates)
    ? vendor.serviceStates.filter((s) => Boolean(s && s.trim()))
    : [];
  if (savedStates.length > 0) {
    const savedStateSlugs = new Set(savedStates.map((s) => normalizeLocationSlug(s)));
    if (savedStateSlugs.has(targetSlug)) return true;
    const matchesSavedStateCity = countryRegions.some(
      (r) =>
        savedStateSlugs.has(normalizeLocationSlug(r.name)) &&
        r.cities.some((c) => normalizeLocationSlug(c) === targetSlug)
    );
    if (matchesSavedStateCity) return true;
  }

  return false;
}

export function getVendorCoverageLabel(
  vendor: Vendor,
  browsingState?: string,
  browsingCity?: string
): string | null {
  const cleanCity = browsingCity?.trim();
  const cleanCitySlug = cleanCity ? normalizeLocationSlug(cleanCity) : '';
  const vendorCitySlug = normalizeLocationSlug(vendor.city || '');
  const vendorAreaSlug = normalizeLocationSlug(vendor.area || '');
  const isDifferentLocation = Boolean(
    cleanCitySlug && cleanCitySlug !== vendorCitySlug && cleanCitySlug !== vendorAreaSlug
  );

  if (vendor.allStatesCoverage) {
    if (isDifferentLocation && cleanCity && vendorSavedDeliveryCoversArea(vendor, cleanCity, browsingState)) {
      return `Delivers to ${cleanCity}`;
    }
    const panLabel = vendor.country === 'India' ? 'Pan-India Delivery' : `All ${vendor.country}`;
    if (
      browsingState &&
      browsingState !== 'All' &&
      browsingState !== vendor.state &&
      vendorSavedDeliveryCoversArea(vendor, browsingState, browsingState)
    ) {
      return `Delivers to ${browsingState}`;
    }
    return panLabel;
  }
  const extraStates = Array.isArray(vendor.serviceStates)
    ? vendor.serviceStates.filter((s) => s && s !== vendor.state)
    : [];
  if (extraStates.length === 0) return null;

  const totalStates = extraStates.length + 1;
  if (
    browsingState &&
    browsingState !== 'All' &&
    browsingState !== vendor.state &&
    extraStates.includes(browsingState)
  ) {
    if (isDifferentLocation && cleanCity && vendorSavedDeliveryCoversArea(vendor, cleanCity, browsingState)) {
      return `Delivers to ${cleanCity}`;
    }
    return `Delivers to ${browsingState}`;
  }
  return `Serves ${totalStates} States`;
}

let cachedKnownLocationsRegex: RegExp | null = null;

function getKnownLocationsTrailingRegex(): RegExp {
  if (cachedKnownLocationsRegex) return cachedKnownLocationsRegex;
  const names = new Set<string>([
    'Bangalore',
    'Bombay',
    'Calcutta',
    'Madras',
    'Delhi NCR',
    'NCR',
    'Gurgaon',
    'Gurugram',
    'Noida',
    'Greater Noida',
    'Faridabad',
    'Ghaziabad',
    'Navi Mumbai',
    'Thane',
    'Secunderabad',
    'India',
    'UAE',
  ]);
  for (const regions of Object.values(STATES_BY_COUNTRY)) {
    for (const r of regions) {
      if (r.name) names.add(r.name);
      for (const c of r.cities) {
        if (c) names.add(c);
      }
    }
  }
  const sorted = Array.from(names)
    .map((n) => n.trim())
    .filter((n) => n.length >= 3)
    .sort((a, b) => b.length - a.length)
    .map((n) => n.replace(/[.*+?^${}()|[\]\\]/g, '\\$&'));
  cachedKnownLocationsRegex = new RegExp(`\\s+in\\s+(?:${sorted.join('|')})\\s*$`, 'i');
  return cachedKnownLocationsRegex;
}

/**
 * Dynamically localizes a product or service title for the user's selected state/city
 * without mutating the stored product name (e.g. "Caricature for kids birthday party"
 * -> "Caricature for kids birthday party in Hyderabad" / "... in Mumbai").
 */
export function localizeProductNameForLocation(
  rawName: string,
  locationLabel?: string | null
): string {
  const base = (rawName || '').trim();
  const loc = (locationLabel || '').trim();
  if (!base || !loc || loc.toLowerCase() === 'all') return base;

  const escapedLoc = loc.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
  const alreadyEndsWithSameLoc = new RegExp(`\\bin\\s+${escapedLoc}\\s*$`, 'i');
  if (alreadyEndsWithSameLoc.test(base)) return base;

  const trailingKnownLocRe = getKnownLocationsTrailingRegex();
  if (trailingKnownLocRe.test(base)) {
    return base.replace(trailingKnownLocRe, ` in ${loc}`);
  }

  const containsLocWord = new RegExp(`\\b${escapedLoc}\\b`, 'i');
  if (containsLocWord.test(base)) return base;

  return `${base} in ${loc}`;
}

export interface LocationSwitcherOption {
  value: string;
  label: string;
  stateName: string;
}

export function getVendorLocationSwitcherOptions(vendor: Vendor): {
  states: LocationSwitcherOption[];
  cities: LocationSwitcherOption[];
  isMultiState: boolean;
} {
  const coveredStates = getVendorCoveredStatesList(vendor);
  const countryRegions = STATES_BY_COUNTRY[vendor.country] || [];
  const isMultiState = Boolean(
    vendor.allStatesCoverage || (Array.isArray(vendor.serviceStates) && vendor.serviceStates.length > 0)
  );

  const states: LocationSwitcherOption[] = [];
  const cities: LocationSwitcherOption[] = [];
  const seenCity = new Set<string>();

  if (vendor.city && !seenCity.has(vendor.city.toLowerCase())) {
    seenCity.add(vendor.city.toLowerCase());
    cities.push({ value: vendor.city, label: vendor.city, stateName: vendor.state });
  }

  for (const stName of coveredStates) {
    states.push({ value: stName, label: stName, stateName: stName });
    const reg = countryRegions.find((r) => r.name === stName);
    if (reg) {
      const limit = isMultiState ? 2 : 6;
      for (const c of reg.cities.slice(0, limit)) {
        if (!c || seenCity.has(c.toLowerCase())) continue;
        seenCity.add(c.toLowerCase());
        cities.push({ value: c, label: c, stateName: stName });
      }
    }
  }

  if (!isMultiState && Array.isArray(vendor.serviceAreas)) {
    for (const areaName of vendor.serviceAreas) {
      const clean = areaName?.trim();
      if (!clean || seenCity.has(clean.toLowerCase())) continue;
      seenCity.add(clean.toLowerCase());
      cities.push({ value: clean, label: clean, stateName: vendor.state });
    }
  }

  return { states, cities, isMultiState };
}

export function getIndiaLocationSwitcherOptions(): {
  states: LocationSwitcherOption[];
  cities: LocationSwitcherOption[];
} {
  const regions = STATES_BY_COUNTRY.India || [];
  const states: LocationSwitcherOption[] = [];
  const cities: LocationSwitcherOption[] = [];
  const seenCity = new Set<string>();

  for (const reg of regions) {
    states.push({ value: reg.name, label: reg.name, stateName: reg.name });
    for (const c of reg.cities.slice(0, 2)) {
      if (!c || seenCity.has(c.toLowerCase())) continue;
      seenCity.add(c.toLowerCase());
      cities.push({ value: c, label: c, stateName: reg.name });
    }
  }
  return { states, cities };
}

export function getVendorAllCategories(
  vendor: Pick<Vendor, 'category' | 'extraCategories'>
): string[] {
  const out: string[] = [];
  const seen = new Set<string>();
  const add = (cat?: string) => {
    const clean = (cat || '').trim();
    if (!clean) return;
    const key = clean.toLowerCase();
    if (seen.has(key)) return;
    seen.add(key);
    out.push(clean);
  };
  add(vendor.category);
  if (Array.isArray(vendor.extraCategories)) {
    for (const c of vendor.extraCategories) add(c);
  }
  return out;
}

export function vendorMatchesCategory(
  vendor: Pick<Vendor, 'category' | 'extraCategories'>,
  selectedCategory: string
): boolean {
  if (!selectedCategory || selectedCategory === 'All') return true;
  const target = selectedCategory.trim().toLowerCase();
  return getVendorAllCategories(vendor).some((c) => c.toLowerCase() === target);
}

export const DEFAULT_COMMISSION_POLICY_TEXT = APPROVED_OFFER_TEXT;

export interface SiteSettings {
  siteTitle: string;
  siteDescription: string;
  siteKeywords: string;
  promoEnabled: boolean;
  promoText: string;
  promoCtaLabel: string;
  snowfallEnabled: boolean;
  requireVendorApproval: boolean;
  razorpayLive: boolean;
  manualUpiId?: string;
  manualUpiMerchantName?: string;
  manualUpiQrUrl?: string;
  businessName?: string;
  contactEmail?: string;
  contactPhone?: string;
  grievanceOfficerName?: string;
  grievanceOfficerAddress?: string;
  googleBusinessProfileUrl?: string;
  googleReviewUrl?: string;
  instagramUrl?: string;
  facebookUrl?: string;
  youtubeUrl?: string;
  linkedinUrl?: string;
  whatsappBusinessUrl?: string;
  googleSiteVerification?: string;
  bingSiteVerification?: string;
  appleDomainVerification?: string;
  commissionPolicyText?: string;
  freeCommissionPercent?: number;
  businessCommissionPercent?: number;
  payoutDelayDays?: number;
  onlineCheckoutCommissionMode?: boolean;
  leadModeMasterEnabled?: boolean;
  leadUnlockMode?: LeadUnlockMode;
  leadRoutingMode?: LeadRoutingMode;
  leadAutoSendMinutes?: number;
  allowDirectOrderingOnLeadMode?: boolean;
  leadReminderTemplate?: string;
  leadDashboardUrl?: string;
  leadRetentionDays?: number;
  stampRetentionMonths?: number;
  updatedBy?: string;
  updatedAt?: string;
}

export function getCommissionPolicyText(siteSettings?: Partial<SiteSettings> | null): string {
  return normalizeOfferPolicyText(siteSettings?.commissionPolicyText);
}

export function isVendorLeadModeActive(
  vendor?: Pick<Vendor, 'orderingConfig'> | null,
  siteSettings?: Partial<SiteSettings> | null
): boolean {
  if (!vendor) return false;
  if (siteSettings && siteSettings.leadModeMasterEnabled === false) return false;
  return vendor.orderingConfig?.leadModeEnabled !== false;
}

export const DEFAULT_SITE_SETTINGS: SiteSettings = {
  siteTitle: 'FindMyBites Hyderabad | Custom Cakes, New Year Cakes, Catering & Decor',
  siteDescription:
    'Order custom cakes, New Year cakes, party catering and decor from local home bakers and vendors in Hyderabad & Secunderabad. Free storefront. No monthly fee. 0% commission on WhatsApp orders. A small commission applies only to orders paid through FindMyBites checkout.',
  siteKeywords:
    'new year cakes hyderabad, custom cakes hyderabad, home bakers hyderabad, party catering hyderabad, party decor hyderabad, christmas cakes hyderabad, eggless cakes kukatpally, cakes kphb, madhapur, gachibowli, kondapur, banjara hills, jubilee hills, miyapur, secunderabad, FindMyBites',
  promoEnabled: true,
  promoText:
    'New Year Cakes in Hyderabad — Browse local home bakers, live menus & INR prices. Ask baker to confirm New Year availability.',
  promoCtaLabel: 'Explore New Year Cakes',
  snowfallEnabled: false,
  requireVendorApproval: false,
  razorpayLive: false,
  manualUpiId: 'findmybites@upi',
  manualUpiMerchantName: 'FindMyBites',
  manualUpiQrUrl: '',
  businessName: 'FindMyBites',
  contactEmail: 'hello@findmybites.com',
  contactPhone: '+91 77998 74374',
  grievanceOfficerName: '',
  grievanceOfficerAddress: '',
  googleBusinessProfileUrl: '',
  googleReviewUrl: '',
  instagramUrl: '',
  facebookUrl: '',
  youtubeUrl: '',
  linkedinUrl: '',
  whatsappBusinessUrl: '',
  googleSiteVerification: '',
  bingSiteVerification: '',
  appleDomainVerification: '',
  commissionPolicyText: DEFAULT_COMMISSION_POLICY_TEXT,
  freeCommissionPercent: 0,
  businessCommissionPercent: 0,
  payoutDelayDays: 0,
  onlineCheckoutCommissionMode: false,
  leadModeMasterEnabled: true,
  leadUnlockMode: 'free_for_all',
  leadRoutingMode: DEFAULT_LEAD_ROUTING_MODE,
  leadAutoSendMinutes: DEFAULT_LEAD_AUTO_SEND_MINUTES,
  allowDirectOrderingOnLeadMode: false,
  leadReminderTemplate: DEFAULT_LEAD_REMINDER_TEMPLATE,
  leadDashboardUrl: DEFAULT_LEAD_DASHBOARD_URL,
  leadRetentionDays: DEFAULT_LEAD_RETENTION_DAYS,
  stampRetentionMonths: 12,
};

export const FOUNDING_WAITLIST_WHATSAPP_MESSAGE =
  'Hi, I want the Founding Business Plan (₹199/mo) on FindMyBites';

export const FOUNDING_CAFE_WAITLIST_WHATSAPP_MESSAGE =
  'Hi, I want the Founding Cafe & Shop Plan (₹249/mo, with Digital Stamp Cards) on FindMyBites';

export function getBusinessWhatsAppDigits(contactPhone?: string): string {
  const raw = (contactPhone || DEFAULT_SITE_SETTINGS.contactPhone || '+91 77998 74374').replace(
    /\D/g,
    ''
  );
  if (raw === '9052681374' || raw === '919052681374') return '917799874374';
  if (raw.length === 10) return `91${raw}`;
  return raw || '917799874374';
}

export function buildFoundingWaitlistWhatsAppUrl(
  contactPhone?: string,
  planTier: 'business' | 'pro' = 'business'
): string {
  const digits = getBusinessWhatsAppDigits(contactPhone);
  const message =
    planTier === 'pro'
      ? FOUNDING_CAFE_WAITLIST_WHATSAPP_MESSAGE
      : FOUNDING_WAITLIST_WHATSAPP_MESSAGE;
  return `https://wa.me/${digits}?text=${encodeURIComponent(message)}`;
}

export interface StoreClaim {
  id: string; // 64-char SHA-256 hex digest of phone + passcode
  vendorId: string;
  vendorSlug: string;
  vendorName: string;
  phoneLast4: string;
  status: 'pending' | 'claimed' | 'revoked';
  createdBy: string;
  claimedBy?: string;
  createdAt: string;
  updatedAt: string;
  expiresAt?: string;
  expiresAtIso?: string;
}

export const PASSCODE_LOCK_DAYS = 30;

export interface AdminTransferRecord {
  vendorId: string;
  vendorName: string;
  vendorSlug: string;
  targetPhone: string;
  passcode: string;
  claimId: string;
  status: 'pending' | 'claimed' | 'revoked';
  createdBy: string;
  createdAt: string;
  updatedAt: string;
  createdAtIso?: string;
  updatedAtIso?: string;
  issuedAtIso?: string;
  lockedUntilIso?: string;
  expiresAt?: string;
  expiresAtIso?: string;
}

export function normalizePhoneDigits(raw: string): string {
  return raw.replace(/\D/g, '').slice(0, 18);
}

export function normalizePasscode(raw: string): string {
  return raw
    .toUpperCase()
    .replace(/[^A-Z0-9-]/g, '')
    .slice(0, 24);
}

export function formatDisplayPasscode(raw: string): string {
  const clean = normalizePasscode(raw);
  const stripped = clean.replace(/^(?:CAKE|FMB)-?/i, '');
  return stripped.length >= 6 ? stripped : clean;
}

export function generateTransferPasscode(): string {
  const letters = 'ABCDEFGHJKLMNPQRSTUVWXYZ';
  const digits = '23456789';
  const bytes = new Uint8Array(16);
  if (typeof crypto !== 'undefined' && typeof crypto.getRandomValues === 'function') {
    crypto.getRandomValues(bytes);
  } else {
    for (let i = 0; i < bytes.length; i += 1) {
      bytes[i] = Math.floor(Math.random() * 256);
    }
  }
  const chars: string[] = [
    letters[bytes[0] % letters.length],
    letters[bytes[1] % letters.length],
    letters[bytes[2] % letters.length],
    letters[bytes[3] % letters.length],
    digits[bytes[4] % digits.length],
    digits[bytes[5] % digits.length],
    digits[bytes[6] % digits.length],
    digits[bytes[7] % digits.length],
  ];
  for (let i = chars.length - 1; i > 0; i -= 1) {
    const j = bytes[8 + i] % (i + 1);
    [chars[i], chars[j]] = [chars[j], chars[i]];
  }
  return chars.join('');
}

export async function computeClaimId(phoneRaw: string, passcodeRaw: string): Promise<string> {
  const phone = normalizePhoneDigits(phoneRaw);
  const passcode = normalizePasscode(passcodeRaw).replace(/-/g, '');
  const material = `fmb-claim-v1:${phone}:${passcode}`;
  const encoded = new TextEncoder().encode(material);
  const digest = await crypto.subtle.digest('SHA-256', encoded);
  return Array.from(new Uint8Array(digest))
    .map((b) => b.toString(16).padStart(2, '0'))
    .join('');
}

export function isChristmasVendor(vendor: Vendor): boolean {
  if (!vendor || vendor.isDemo) return false;
  if (vendor.status === 'paused' || vendor.status === 'pending_review') return false;
  if (vendor.id === 'custom-1796389160572' || vendor.slug === 'govada-foods-hyderabad') return false;
  return vendor.christmasSpecial === true;
}

export function getVendorBioHandle(vendor: Pick<Vendor, 'slug' | 'bioHandle'>): string {
  const raw = (vendor.bioHandle || vendor.slug || 'vendor')
    .toLowerCase()
    .replace(/[^a-z0-9-]+/g, '-')
    .replace(/^-+|-+$/g, '')
    .slice(0, 50);
  return raw.length >= 2 ? raw : vendor.slug;
}

export function sanitizeSafeHttpUrl(raw: string): string | null {
  const trimmed = raw.trim();
  if (!trimmed) return null;
  const candidate = /^https?:\/\//i.test(trimmed) ? trimmed : `https://${trimmed}`;
  try {
    const parsed = new URL(candidate);
    if (parsed.protocol !== 'http:' && parsed.protocol !== 'https:') return null;
    return parsed.toString();
  } catch {
    return null;
  }
}

export interface BookingEnquiry {
  id: string;
  reference: string;
  customerId?: string;
  vendorOwnerId?: string;
  vendorId: string;
  vendorName: string;
  vendorCity: string;
  vendorCategory: string;
  packageName: string;
  estimatedUsd: number;
  eventDate: string;
  guests: number;
  customerName: string;
  customerEmail: string;
  notes: string;
  createdAt: string;
  status:
    | 'New Order'
    | 'Accepted'
    | 'Preparing'
    | 'Out for Delivery'
    | 'Confirmed Enquiry'
    | 'Awaiting Vendor Reply'
    | 'Completed'
    | 'Cancelled';
}

export interface EventRequest {
  id: string;
  customerId: string;
  customerName: string;
  occasion: string;
  categories: string[];
  country: Exclude<LaunchCountry, 'All'>;
  state: string;
  city: string;
  eventDate: string;
  guests: number;
  budgetUsd: number;
  details: string;
  status: 'open' | 'closed';
  createdAt: string;
}

export interface EventQuote {
  id: string;
  requestId: string;
  requestCustomerId: string;
  vendorOwnerId: string;
  vendorId: string;
  vendorName: string;
  vendorSlug: string;
  vendorWhatsapp: string;
  priceUsd: number;
  message: string;
  createdAt: string;
}

export interface CloudVendorMetric {
  vendorId: string;
  views: number;
  whatsappClicks: number;
  shares: number;
}

export interface SaasPlan {
  id: PlanTier;
  name: string;
  audience?: string;
  badge: string;
  priceUsdMonthly: number;
  pricesByCurrency: Record<CurrencyCode, number>;
  yearlyPricesByCurrency: Record<CurrencyCode, number>;
  foundingMonthlyInr?: number;
  foundingVendorLimit?: number;
  freeTrialDays?: number;
  tagline: string;
  billingNote: string;
  yearlyBillingNote: string;
  features: string[];
  plannedFeatures?: string[];
  highlighted?: boolean;
}

export const SAAS_PLANS: SaasPlan[] = [
  {
    id: 'free',
    name: 'Free Plan',
    audience: 'Getting started',
    badge: 'Free Forever',
    priceUsdMonthly: 0,
    pricesByCurrency: { INR: 0, AED: 0, LKR: 0, PKR: 0, BDT: 0, NPR: 0, USD: 0 },
    yearlyPricesByCurrency: { INR: 0, AED: 0, LKR: 0, PKR: 0, BDT: 0, NPR: 0, USD: 0 },
    tagline:
      'Launch your bakery, kitchen, cafe, or event storefront free with a Bio-Link and customer quote leads.',
    billingNote: 'No monthly fee · Free storefront & QR poster',
    yearlyBillingNote: 'No monthly fee · Free storefront & QR poster',
    features: [
      'Listed in local search & Near Me directory',
      'Dedicated storefront page (/v/your-store) & Bio-Link',
      'List per-plate packages, catering offerings & up to 10 products',
      'Quote requests inbox, QR poster & social product sharing',
      'Customer reviews & Google Maps link',
    ],
  },
  {
    id: 'business',
    name: 'Business Plan',
    audience: 'Home Bakers, Freelancers, Caterers & Events',
    badge: 'Waitlist · Founding ₹199/mo',
    priceUsdMonthly: 4,
    pricesByCurrency: { INR: 299, AED: 25, LKR: 1690, PKR: 1599, BDT: 699, NPR: 799, USD: 4 },
    yearlyPricesByCurrency: {
      INR: 2990,
      AED: 250,
      LKR: 16900,
      PKR: 15990,
      BDT: 6990,
      NPR: 7990,
      USD: 40,
    },
    foundingMonthlyInr: 199,
    foundingVendorLimit: 50,
    freeTrialDays: 30,
    tagline:
      'Built for home bakers, caterers, private chefs & event teams who want unlimited menu items, custom menu builders, and upcoming growth tools.',
    billingNote: 'Founding Vendor ₹199/mo (first 50) · Regular ₹299/mo · 30-day free trial',
    yearlyBillingNote: 'Pay for 10 months — 2 months FREE · 30-day free trial',
    highlighted: true,
    features: [
      'Unlimited products & clean printable QR menu',
      'Menu builder: custom plates, snack boxes, meal boxes & cakes',
      'Order board, sold-out toggle, lead time & holiday dates',
      'Dedicated SEO storefront page for your store',
    ],
    plannedFeatures: [
      'Priority ranking & "Featured" placement (Coming soon)',
      'Store views & enquiry analytics dashboard (Coming soon)',
      'AI product descriptions & Instagram caption writer (Coming soon)',
      'Direct online ordering & Razorpay checkout (Coming soon)',
      'Promo codes & daily order limits (Coming soon)',
    ],
  },
  {
    id: 'pro',
    name: 'Cafe & Shop Plan',
    audience: 'Cafes, Restaurants, Bakeries & Walk-In Shops',
    badge: 'Waitlist · Planned Loyalty Tools',
    priceUsdMonthly: 5,
    pricesByCurrency: { INR: 399, AED: 35, LKR: 2290, PKR: 2199, BDT: 949, NPR: 1099, USD: 5 },
    yearlyPricesByCurrency: {
      INR: 3990,
      AED: 350,
      LKR: 22900,
      PKR: 21990,
      BDT: 9490,
      NPR: 10990,
      USD: 50,
    },
    foundingMonthlyInr: 249,
    foundingVendorLimit: 50,
    freeTrialDays: 30,
    tagline:
      'Everything in Business Plan plus planned Digital Stamp Cards & Counter QR Standee tools for walk-in cafes and shops.',
    billingNote: 'Founding Shop ₹249/mo (first 50) · Regular ₹399/mo · 30-day free trial',
    yearlyBillingNote: 'Pay for 10 months — 2 months FREE · Only ₹1,000/yr more than Business',
    highlighted: false,
    features: [
      'Everything included in the Business Plan',
    ],
    plannedFeatures: [
      'Digital Stamp Cards & printable Counter QR Standee (Coming soon)',
      '10-second mobile cashier screen with anti-abuse rules (Coming soon)',
      'No-app browser stamp card links for walk-in customers (Coming soon)',
      'Member search, 1-tap reward redemption & data controls (Coming soon)',
      '7-day billing grace period for counter stamping (Coming soon)',
    ],
  },
];

export function getFreePlan(): SaasPlan {
  return SAAS_PLANS.find((p) => p.id === 'free') ?? SAAS_PLANS[0];
}

export function getBusinessPlan(): SaasPlan {
  return SAAS_PLANS.find((p) => p.id === 'business') ?? SAAS_PLANS[1] ?? SAAS_PLANS[0];
}

export function getCafeShopPlan(): SaasPlan {
  return SAAS_PLANS.find((p) => p.id === 'pro') ?? SAAS_PLANS[SAAS_PLANS.length - 1];
}

export const HERO_FOOD_IMAGE = '/src/assets/images/hero_findmybites_feast_1795190930696.webp';
export const HERO_PARTY_IMAGE = '/src/assets/images/hero-pimpmpyparty.png';

export const IMG_CAKE = '/src/assets/images/vendor_wedding_cake_1795190931172.webp';
export const IMG_CHEF = '/src/assets/images/vendor_private_chef_1795190930016.webp';
export const IMG_CATERING = '/src/assets/images/vendor_gourmet_catering_1795190931142.webp';
export const IMG_DESSERTS = '/src/assets/images/vendor_artisan_desserts_1795190928902.webp';
export const IMG_LIVE_COUNTER = '/src/assets/images/vendor_live_counters_1795195513253.webp';
export const IMG_BAR = '/src/assets/images/vendor_mocktail_bar_1795195514152.webp';
export const IMG_GIFTING = '/src/assets/images/vendor_snackbox_gifting_1795195513732.webp';
export const IMG_DECOR = '/src/assets/images/vendor_event_styling_1795190930150.webp';
export const IMG_DJ = '/src/assets/images/vendor_dj_entertainment_1795190929542.webp';
export const IMG_BALLOON = '/src/assets/images/cat_balloon_birthday_1795198470793.webp';
export const IMG_MITHAI = '/src/assets/images/cat_mithai_chocolates_1795198470485.webp';
export const IMG_VENUE = '/src/assets/images/cat_venue_rentals_1795198470730.webp';
export const IMG_PHOTO = '/src/assets/images/cat_photo_mehendi_1795198470280.webp';

export interface CategoryMeta {
  id: string;
  label: string;
  subtitle: string;
  ecosystem: 'food' | 'party';
  image: string;
  accent: string;
}

export const FOOD_CATEGORIES = [
  'Bakers & Cakes',
  'Home Bakers & Cloud Kitchens',
  'Corporate Gifting',
  'Home Food & Cloud Kitchens',
  'Live Counters & Food Stalls',
  'Catering Services',
  'Private Chefs & Home Dining',
  'Bar, Mocktails & Beverage Carts',
  'Snack Boxes & Party Platters',
  'Dessert Tables & Sweet Stations',
  'Gifting, Hampers & Return Favors',
  'Mithai, Chocolatiers & Dates',
  'Food Trucks & Pop-Up Carts',
  'Healthy, Vegan & Diet Catering',
] as const;

export const PARTY_CATEGORIES = [
  'Wedding & Party Decor',
  'Balloon & Theme Birthday Decor',
  'Event & Wedding Planners',
  'DJs, Sound & Live Bands',
  'Photographers & Videographers',
  'Venues, Farmhouses & Villas',
  'Photo Booths & 360 Spinners',
  'Kids Entertainment & Mascots',
  'Anchors, Emcees & Performers',
  'Makeup, Hair & Mehendi Artists',
  'Event Rentals, Furniture & Tents',
  'Lighting, AV & Cold Fireworks',
] as const;

export const ALL_CATEGORIES = [...FOOD_CATEGORIES, ...PARTY_CATEGORIES] as const;

export const CATEGORY_CARDS: CategoryMeta[] = [
  // FindMyBites (12 Categories)
  {
    id: 'Bakers & Cakes',
    label: 'Bakers & Cakes',
    subtitle: 'Wedding, birthday & eggless cakes',
    ecosystem: 'food',
    image: IMG_CAKE,
    accent: 'from-amber-400 to-orange-500',
  },
  {
    id: 'Home Bakers & Cloud Kitchens',
    label: 'Home Bakers & Cloud Kitchens',
    subtitle: 'Bento cakes, brownies & home bakers',
    ecosystem: 'food',
    image: IMG_DESSERTS,
    accent: 'from-orange-400 to-amber-500',
  },
  {
    id: 'Corporate Gifting',
    label: 'Corporate Gifting',
    subtitle: 'Custom mugs, bottles, diaries, T-shirts, logo combos & employee kits',
    ecosystem: 'food',
    image: IMG_GIFTING,
    accent: 'from-amber-500 to-rose-500',
  },
  {
    id: 'Home Food & Cloud Kitchens',
    label: 'Home Food & Cloud Kitchens',
    subtitle: 'Biryani, home-cooked meals & tiffins',
    ecosystem: 'food',
    image: IMG_CATERING,
    accent: 'from-amber-500 to-orange-600',
  },
  {
    id: 'Live Counters & Food Stalls',
    label: 'Live Counters & Food Stalls',
    subtitle: 'Chaat, tandoor, pizza, hoppers & BBQ',
    ecosystem: 'food',
    image: IMG_LIVE_COUNTER,
    accent: 'from-orange-500 to-red-500',
  },
  {
    id: 'Catering Services',
    label: 'Catering Services',
    subtitle: 'Weddings, house parties & corporate',
    ecosystem: 'food',
    image: IMG_CATERING,
    accent: 'from-amber-500 to-orange-600',
  },
  {
    id: 'Private Chefs & Home Dining',
    label: 'Private Chefs & Home Dining',
    subtitle: 'Tasting menus & villa grill masters',
    ecosystem: 'food',
    image: IMG_CHEF,
    accent: 'from-amber-600 to-rose-600',
  },
  {
    id: 'Bar, Mocktails & Beverage Carts',
    label: 'Bar, Mocktails & Beverage Carts',
    subtitle: 'Mobile bars, chai, coffee & matcha',
    ecosystem: 'food',
    image: IMG_BAR,
    accent: 'from-rose-500 to-amber-500',
  },
  {
    id: 'Snack Boxes & Party Platters',
    label: 'Snack Boxes & Party Platters',
    subtitle: 'Kids boxes, office high-tea & grazing',
    ecosystem: 'food',
    image: IMG_GIFTING,
    accent: 'from-yellow-500 to-orange-500',
  },
  {
    id: 'Dessert Tables & Sweet Stations',
    label: 'Dessert Tables & Sweet Stations',
    subtitle: 'Macaron towers, gelato & waffles',
    ecosystem: 'food',
    image: IMG_DESSERTS,
    accent: 'from-rose-400 to-orange-500',
  },
  {
    id: 'Gifting, Hampers & Return Favors',
    label: 'Gifting, Hampers & Return Favors',
    subtitle: 'Wedding invites, Diwali, Eid & Holud',
    ecosystem: 'food',
    image: IMG_GIFTING,
    accent: 'from-orange-400 to-rose-500',
  },
  {
    id: 'Mithai, Chocolatiers & Dates',
    label: 'Mithai, Chocolatiers & Dates',
    subtitle: 'Artisan sweets, baklava & luxury dates',
    ecosystem: 'food',
    image: IMG_MITHAI,
    accent: 'from-amber-500 to-yellow-600',
  },
  {
    id: 'Food Trucks & Pop-Up Carts',
    label: 'Food Trucks & Pop-Up Carts',
    subtitle: 'Outdoor lawn, beach & festival trucks',
    ecosystem: 'food',
    image: IMG_LIVE_COUNTER,
    accent: 'from-red-500 to-orange-500',
  },
  {
    id: 'Healthy, Vegan & Diet Catering',
    label: 'Healthy, Vegan & Diet Catering',
    subtitle: 'Vegan, Jain, gluten-free & keto menus',
    ecosystem: 'food',
    image: IMG_CHEF,
    accent: 'from-emerald-500 to-amber-500',
  },

  // PimpMyParty (12 Categories)
  {
    id: 'Wedding & Party Decor',
    label: 'Wedding & Party Decor',
    subtitle: 'Mandaps, floral arches & stage styling',
    ecosystem: 'party',
    image: IMG_DECOR,
    accent: 'from-fuchsia-500 to-purple-600',
  },
  {
    id: 'Balloon & Theme Birthday Decor',
    label: 'Balloon & Theme Birthday Decor',
    subtitle: 'Kids themes, neon signs & baby showers',
    ecosystem: 'party',
    image: IMG_BALLOON,
    accent: 'from-pink-500 to-fuchsia-500',
  },
  {
    id: 'Event & Wedding Planners',
    label: 'Event & Wedding Planners',
    subtitle: 'End-to-end wedding & party coordination',
    ecosystem: 'party',
    image: IMG_VENUE,
    accent: 'from-pink-500 to-purple-600',
  },
  {
    id: 'DJs, Sound & Live Bands',
    label: 'DJs, Sound & Live Bands',
    subtitle: 'Sangeet DJs, sufi bands & live dhol',
    ecosystem: 'party',
    image: IMG_DJ,
    accent: 'from-purple-500 to-indigo-600',
  },
  {
    id: 'Photographers & Videographers',
    label: 'Photographers & Videographers',
    subtitle: 'Candid weddings, drones & 48hr reels',
    ecosystem: 'party',
    image: IMG_PHOTO,
    accent: 'from-fuchsia-400 to-rose-500',
  },
  {
    id: 'Venues, Farmhouses & Villas',
    label: 'Venues, Farmhouses & Villas',
    subtitle: 'Banquets, lawns, villas & rooftops',
    ecosystem: 'party',
    image: IMG_VENUE,
    accent: 'from-violet-500 to-fuchsia-600',
  },
  {
    id: 'Photo Booths & 360 Spinners',
    label: 'Photo Booths & 360 Spinners',
    subtitle: '360 video spinners, mirror & polaroid',
    ecosystem: 'party',
    image: IMG_PHOTO,
    accent: 'from-fuchsia-500 to-pink-600',
  },
  {
    id: 'Kids Entertainment & Mascots',
    label: 'Kids Entertainment & Mascots',
    subtitle: 'Magicians, bouncy castles & soft play',
    ecosystem: 'party',
    image: IMG_BALLOON,
    accent: 'from-rose-400 to-purple-500',
  },
  {
    id: 'Anchors, Emcees & Performers',
    label: 'Anchors, Emcees & Performers',
    subtitle: 'Event hosts, dancers & live artists',
    ecosystem: 'party',
    image: IMG_DJ,
    accent: 'from-purple-500 to-pink-500',
  },
  {
    id: 'Makeup, Hair & Mehendi Artists',
    label: 'Makeup, Hair & Mehendi Artists',
    subtitle: 'Bridal makeup, draping & henna stalls',
    ecosystem: 'party',
    image: IMG_PHOTO,
    accent: 'from-pink-600 to-rose-500',
  },
  {
    id: 'Event Rentals, Furniture & Tents',
    label: 'Event Rentals, Furniture & Tents',
    subtitle: 'Lounge seating, marquees & tableware',
    ecosystem: 'party',
    image: IMG_VENUE,
    accent: 'from-indigo-500 to-purple-600',
  },
  {
    id: 'Lighting, AV & Cold Fireworks',
    label: 'Lighting, AV & Cold Fireworks',
    subtitle: 'Fairy canopies, LED floors & cold pyro',
    ecosystem: 'party',
    image: IMG_DECOR,
    accent: 'from-fuchsia-600 to-violet-600',
  },
];

export const LAUNCH_COUNTRIES: LaunchCountry[] = [
  'All',
  'India',
  'Dubai / UAE',
  'Sri Lanka',
  'Pakistan',
  'Bangladesh',
  'Nepal',
];

export const INITIAL_VENDORS: Vendor[] = [
  {
    id: 'saffron-crumb-mumbai',
    slug: 'saffron-crumb-mumbai',
    isDemo: true,
    name: 'Saffron & Crumb Bakehouse',
    marketplace: 'food',
    category: 'Bakers & Cakes',
    city: 'Mumbai',
    area: 'Bandra West',
    state: 'Maharashtra',
    country: 'India',
    lat: 19.0596,
    lng: 72.8295,
    whatsappNumber: '919820112233',
    planTier: 'business',
    monthlyAutoPay: true,
    priceTier: '$$',
    startingPriceUsd: 55,
    rating: 4.96,
    reviewCount: 248,
    responseTime: 'Under 15 mins on WhatsApp',
    verified: true,
    tagline: 'Custom tiered wedding & birthday cakes, 100% eggless sponges, and live dessert tables.',
    christmasSpecial: true,
    christmasOffer: 'Christmas Rich Rum & Eggless Plum Cakes, Belgian Yule Logs & NYE Bento Boxes — Pre-book now!',
    description:
      'Bandra’s award-winning boutique bakery crafting sculptural wedding cakes, kids theme birthday cakes, and Belgian chocolate dessert bars across Mumbai & Navi Mumbai. Every cake is baked to order with 100% eggless & vegan options.',
    serviceAreas: ['Bandra', 'Juhu', 'South Mumbai', 'Powai', 'Thane', 'Navi Mumbai'],
    specialties: ['Wedding Cakes', '100% Eggless', 'Kids Theme Cakes', 'Same-Week Custom Orders'],
    image: IMG_CAKE,
    products: [
      {
        id: 'sc-1',
        name: '3-Tier Botanical Wedding Cake',
        serves: '80–100 guests',
        priceUsd: 260,
        description: 'Belgian truffle, pistachio rose, or lotus biscoff sponge with fresh floral styling and venue setup.',
        image: IMG_CAKE,
        tag: 'Bestseller',
      },
      {
        id: 'sc-2',
        name: 'Custom Theme Birthday Cake (2 kg)',
        serves: '20–25 guests',
        priceUsd: 55,
        description: 'Hand-piped buttercream or fondant character cake with custom name topper.',
        image: IMG_DESSERTS,
        tag: '100% Eggless',
      },
      {
        id: 'sc-3',
        name: 'Luxury Cupcake & Macaron Tower (60 pcs)',
        serves: '35–50 guests',
        priceUsd: 95,
        description: 'Assorted pistachio, raspberry, and dark chocolate patisserie tower for engagement & baby showers.',
        image: IMG_DESSERTS,
      },
    ],
    reviews: [
      {
        id: 'r1',
        author: 'Rohan & Aditi Deshmukh',
        role: 'Sangeet & Reception · 120 Guests',
        date: 'October 2026',
        rating: 5,
        comment:
          'Messaged them directly on WhatsApp from their vendor page—taste, finish, and punctual hotel setup were flawless.',
      },
    ],
  },
  {
    id: 'royal-chaat-live-delhi',
    slug: 'royal-chaat-live-delhi',
    isDemo: true,
    name: 'Royal Chaat & Tandoor Live Counters',
    marketplace: 'food',
    category: 'Live Counters & Food Stalls',
    city: 'Delhi NCR',
    area: 'Gurugram & South Delhi',
    state: 'Delhi NCR',
    country: 'India',
    lat: 28.5355,
    lng: 77.241,
    whatsappNumber: '919811223344',
    planTier: 'business',
    monthlyAutoPay: true,
    priceTier: '$$$',
    startingPriceUsd: 380,
    rating: 4.94,
    reviewCount: 192,
    responseTime: 'Under 20 mins on WhatsApp',
    verified: true,
    tagline: 'Signature copper live chaat, wood-fired pizza, live dimsum, and tandoor counters for weddings & parties.',
    description:
      'Turn any lawn, farmhouse, or terrace party into an interactive food festival. Our uniformed chefs arrive with hammered copper stalls, live lighting, hygienic RO water prep, and unlimited servings for 3–5 hours.',
    serviceAreas: ['South Delhi', 'Gurugram', 'Noida', 'Chhatarpur Farmhouses', 'Faridabad'],
    specialties: ['Live Chaat Bazaar', 'Wood-Fired Pizza', 'Live Kebabs & Tandoor', 'Kulfi & Jalebi Counter'],
    image: IMG_LIVE_COUNTER,
    products: [
      {
        id: 'rc-1',
        name: 'Old Delhi Live Chaat Counter (6 Items)',
        serves: '100 guests',
        priceUsd: 380,
        description: 'Golgappa shots, palak patta chaat, aloo tikki, dahi bhalla, ram ladoo & live kulhad chai.',
        image: IMG_LIVE_COUNTER,
        tag: 'Most Booked',
      },
      {
        id: 'rc-2',
        name: 'Grand 3-Counter Wedding Package',
        serves: '200 guests',
        priceUsd: 1120,
        description: 'Live Chaat Bazaar + Charcoal Tandoor Kebabs + Live Rabri Jalebi station with copper brass setup.',
        image: IMG_CATERING,
        tag: 'Wedding Favorite',
      },
      {
        id: 'rc-3',
        name: 'Artisan Live Pasta & Pizza Stall',
        serves: '80 guests',
        priceUsd: 460,
        description: 'Freshly stretched sourdough pizzas and live tossed pastas ideal for kids birthdays & house parties.',
        image: IMG_CHEF,
      },
    ],
    reviews: [
      {
        id: 'r2',
        author: 'Vikram Malhotra',
        role: 'Mehendi Brunch · 180 Guests',
        date: 'October 2026',
        rating: 5,
        comment:
          'The hammered copper live chaat setup stole the entire afternoon. Guests lined up for seconds and thirds.',
      },
    ],
  },
  {
    id: 'botanical-bar-dubai',
    slug: 'botanical-bar-dubai',
    isDemo: true,
    name: 'Saffron Pour Mobile Bar & Mocktails',
    marketplace: 'food',
    category: 'Bar, Mocktails & Beverage Carts',
    city: 'Dubai',
    area: 'Downtown & Palm Jumeirah',
    state: 'Dubai',
    country: 'Dubai / UAE',
    lat: 25.1972,
    lng: 55.2744,
    whatsappNumber: '971504455667',
    planTier: 'business',
    monthlyAutoPay: true,
    priceTier: '$$$',
    startingPriceUsd: 520,
    rating: 4.95,
    reviewCount: 164,
    responseTime: 'Under 15 mins on WhatsApp',
    verified: true,
    tagline: 'Bespoke zero-proof botanical mocktail bars, smoked cocktail counters, and luxury glassware.',
    christmasSpecial: true,
    christmasOffer: 'NYE Countdown Glow Mocktail Bar & Spiced Winter Mulled Cider Carts for house parties!',
    description:
      'Dubai’s premier mobile bar studio for villa parties, yacht celebrations, corporate launches, and weddings across Dubai & Abu Dhabi. Custom backlit brass bar counters, dry-ice signatures, and certified mixologists.',
    serviceAreas: ['Downtown Dubai', 'Palm Jumeirah', 'Dubai Marina', 'JBR', 'Abu Dhabi', 'Sharjah'],
    specialties: ['100% Zero-Proof Mocktails', 'Backlit Brass Bar', 'Smoked Signatures', 'Yacht & Villa Setup'],
    image: IMG_BAR,
    products: [
      {
        id: 'bp-1',
        name: 'Zero-Proof Botanical Mocktail Bar (4 hrs)',
        serves: '50–75 guests',
        priceUsd: 520,
        description: 'Backlit brass counter, 2 mixologists, crystal glassware, and 5 signature saffron/citrus mocktails.',
        image: IMG_BAR,
        tag: 'Halal Friendly',
      },
      {
        id: 'bp-2',
        name: 'Luxury Villa Full Bar & Molecular Station',
        serves: '100–150 guests',
        priceUsd: 1180,
        description: 'Custom monogrammed ice cubes, smoke bubble infusions, espresso martinis, and 3 bartenders.',
        image: IMG_BAR,
        tag: 'VIP Package',
      },
    ],
    reviews: [
      {
        id: 'r3',
        author: 'Layla Al-Mansoori',
        role: 'Villa Engagement · 90 Guests',
        date: 'October 2026',
        rating: 5,
        comment:
          'Found them using Near Me in Dubai and finalized the custom mocktail menu on WhatsApp in 10 minutes.',
      },
    ],
  },
  {
    id: 'marigold-decor-dubai',
    slug: 'marigold-decor-dubai',
    isDemo: true,
    name: 'Marigold & Silk Event Decor',
    marketplace: 'party',
    category: 'Wedding & Party Decor',
    city: 'Dubai',
    area: 'Jumeirah & Business Bay',
    state: 'Dubai',
    country: 'Dubai / UAE',
    lat: 25.2145,
    lng: 55.2612,
    whatsappNumber: '971559988776',
    planTier: 'business',
    monthlyAutoPay: true,
    priceTier: '$$$',
    startingPriceUsd: 680,
    rating: 4.97,
    reviewCount: 138,
    responseTime: 'Under 30 mins on WhatsApp',
    verified: true,
    tagline: 'Floral wedding mandaps, balloon & neon birthday backdrops, candlelit dinners, and baby showers.',
    description:
      'Full-service event styling studio in Dubai designing dreamy floral arches, luxury birthday setups, intimate beach dinners, and grand wedding stages with complete setup and next-day dismantling.',
    serviceAreas: ['Dubai', 'Abu Dhabi', 'Al Barsha', 'Emirates Hills', 'Palm Jumeirah'],
    specialties: ['Wedding Mandaps', 'Kids & Adult Birthdays', 'Baby Showers', 'Candlelight Tablescapes'],
    image: IMG_DECOR,
    products: [
      {
        id: 'md-1',
        name: 'Luxury Birthday & Milestone Backdrop Setup',
        serves: 'Home / Hotel Hall',
        priceUsd: 680,
        description: 'Custom acrylic arch, organic balloon & fresh flower styling, plinth cake stands, and warm uplighting.',
        image: IMG_DECOR,
        tag: 'Popular',
      },
      {
        id: 'md-2',
        name: 'Courtyard Candlelight Dinner & Floral Runner',
        serves: 'Up to 60 guests',
        priceUsd: 1350,
        description: 'Fresh floral runners, tapered candles, linen drapery, festoon lights, and welcome easel.',
        image: IMG_DECOR,
      },
    ],
    reviews: [
      {
        id: 'r4',
        author: 'Farah Siddiqui',
        role: '1st Birthday Party · 65 Guests',
        date: 'September 2026',
        rating: 5,
        comment: 'Exceeded every expectation and set up two hours ahead of schedule.',
      },
    ],
  },
  {
    id: 'festive-hamper-bengaluru',
    slug: 'festive-hamper-bengaluru',
    isDemo: true,
    name: 'The Festive Box — Snack Boxes & Gifting',
    marketplace: 'food',
    category: 'Snack Boxes & Party Platters',
    city: 'Bengaluru',
    area: 'Indiranagar & Koramangala',
    state: 'Karnataka',
    country: 'India',
    lat: 12.9784,
    lng: 77.6408,
    whatsappNumber: '919900445566',
    planTier: 'pro',
    monthlyAutoPay: true,
    priceTier: '$',
    startingPriceUsd: 95,
    rating: 4.91,
    reviewCount: 215,
    responseTime: 'Under 20 mins on WhatsApp',
    verified: true,
    tagline: 'Freshly packed party snack boxes, kids birthday return boxes, and luxury wedding & Diwali hampers.',
    christmasSpecial: true,
    christmasOffer: 'Secret Santa & Corporate Christmas Hampers — Plum Cake, Gingerbread & Hot Cocoa Bombs!',
    description:
      'Hygienic, delicious individual snack boxes and ribbon-tied festive gifting hampers delivered hot and on time across the city.',
    serviceAreas: ['Indiranagar', 'Koramangala', 'Whitefield', 'HSR Layout', 'JP Nagar', 'Yelahanka'],
    specialties: ['Birthday Snack Boxes', 'Corporate High-Tea Boxes', 'Wedding Return Hampers', 'Custom Ribbon Branding'],
    image: IMG_GIFTING,
    products: [
      {
        id: 'fb-1',
        name: 'Party Gourmet Snack Box (Pack of 25)',
        serves: '25 guests',
        priceUsd: 95,
        description: 'Veg puff, paneer tikka slider, brownie square, spiced nuts, and cold-pressed juice in eco box.',
        image: IMG_GIFTING,
        tag: 'Best Value',
      },
      {
        id: 'fb-2',
        name: 'Royal Wedding Invitation & Gifting Hamper (20 Boxes)',
        serves: '20 hampers',
        priceUsd: 290,
        description: 'Gold-foiled keepsake box with artisanal laddoos, truffle chocolates, roasted almonds & custom card.',
        image: IMG_GIFTING,
        tag: 'Custom Logo',
      },
    ],
    reviews: [
      {
        id: 'r5',
        author: 'Sneha Rao',
        role: 'Office Celebration · 120 Boxes',
        date: 'October 2026',
        rating: 4.9,
        comment: 'Every snack box arrived warm, crisp, and neatly labeled with dietary tags.',
      },
    ],
  },
  {
    id: 'ceylon-feast-colombo',
    slug: 'ceylon-feast-colombo',
    isDemo: true,
    name: 'Ceylon Spice & Hopper Catering',
    marketplace: 'food',
    category: 'Catering Services',
    city: 'Colombo',
    area: 'Cinnamon Gardens (Colombo 07)',
    state: 'Western Province',
    country: 'Sri Lanka',
    lat: 6.9125,
    lng: 79.8636,
    whatsappNumber: '94771234567',
    planTier: 'pro',
    monthlyAutoPay: true,
    priceTier: '$$',
    startingPriceUsd: 310,
    rating: 4.93,
    reviewCount: 118,
    responseTime: 'Under 30 mins on WhatsApp',
    verified: true,
    tagline: 'Authentic Sri Lankan wedding catering, live hopper & kottu action stations, and love cake gifting.',
    description:
      'Bringing the warmth of Colombo hospitality to weddings, homecoming receptions, and garden birthdays. Choose from gourmet buffets, live crispy hopper pans, and traditional Sri Lankan love cake boxes.',
    serviceAreas: ['Colombo 01–15', 'Dehiwala', 'Mount Lavinia', 'Negombo', 'Kandy'],
    specialties: ['Live Hopper Counter', 'Wedding Buffets', 'Sri Lankan Love Cake', 'Seafood Grazing'],
    image: IMG_CATERING,
    products: [
      {
        id: 'cf-1',
        name: 'Live Hopper & Kottu Action Counter',
        serves: '60 guests',
        priceUsd: 310,
        description: 'Plain, egg & honey hoppers cooked live with lunu miris, seeni sambol, and chicken curry.',
        image: IMG_LIVE_COUNTER,
        tag: 'Signature',
      },
      {
        id: 'cf-2',
        name: 'Grand Colombo Wedding Buffet',
        serves: '120 guests',
        priceUsd: 1380,
        description: 'Full 14-item Sri Lankan & continental spread with uniformed servers and porcelain tableware.',
        image: IMG_CATERING,
      },
    ],
    reviews: [
      {
        id: 'r6',
        author: 'Dilshan Perera',
        role: 'Homecoming Dinner · 100 Guests',
        date: 'September 2026',
        rating: 5,
        comment: 'The live hopper station was a massive hit with our overseas relatives.',
      },
    ],
  },
  {
    id: 'lahore-shahi-caterers',
    slug: 'lahore-shahi-caterers',
    isDemo: true,
    name: 'Shahi Dastarkhwan Catering & Live BBQ',
    marketplace: 'food',
    category: 'Live Counters & Food Stalls',
    city: 'Lahore',
    area: 'DHA Phase 5 & Gulberg',
    state: 'Punjab',
    country: 'Pakistan',
    lat: 31.4697,
    lng: 74.4071,
    whatsappNumber: '923001234567',
    planTier: 'pro',
    monthlyAutoPay: true,
    priceTier: '$$',
    startingPriceUsd: 340,
    rating: 4.92,
    reviewCount: 174,
    responseTime: 'Under 25 mins on WhatsApp',
    verified: true,
    tagline: 'Live charcoal seekh kabab, mutton kunnah, live jalebi, and dholki event catering across Lahore & Karachi.',
    description:
      'Specializing in grand Mehndi, Barat, Walima, and home dholki menus with smoky live BBQ grills, traditional Lahori tawa stations, and elegant silver-service buffet setups.',
    serviceAreas: ['DHA Lahore', 'Gulberg', 'Model Town', 'Bahria Town', 'Islamabad (on request)'],
    specialties: ['Live Charcoal BBQ', 'Dholki & Mehndi Catering', 'Live Jalebi & Chai', '100% Zabiha Halal'],
    image: IMG_LIVE_COUNTER,
    products: [
      {
        id: 'ls-1',
        name: 'Dholki Night Live BBQ & Chai Bar',
        serves: '80 guests',
        priceUsd: 340,
        description: 'Live malai boti, reshmi seekh kabab, poori paratha, live doodh patti chai & crispy jalebi.',
        image: IMG_LIVE_COUNTER,
        tag: 'Dholki Hit',
      },
      {
        id: 'ls-2',
        name: 'Royal Walima Full Feast',
        serves: '200 guests',
        priceUsd: 1650,
        description: 'Mutton qorma, Sindhi biryani, live BBQ counter, salad bar, and shahi tukray dessert.',
        image: IMG_CATERING,
      },
    ],
    reviews: [
      {
        id: 'r7',
        author: 'Zainab Tariq',
        role: 'Mehndi Night · 140 Guests',
        date: 'October 2026',
        rating: 5,
        comment: 'Hot jalebis and smoky malai boti straight off the grill—everyone asked for their WhatsApp.',
      },
    ],
  },
  {
    id: 'dhaka-velvet-bakes',
    slug: 'dhaka-velvet-bakes',
    isDemo: true,
    name: 'Velvet Crumb Dhaka & Gift Boxes',
    marketplace: 'food',
    category: 'Gifting, Hampers & Return Favors',
    city: 'Dhaka',
    area: 'Gulshan 2 & Banani',
    state: 'Dhaka Division',
    country: 'Bangladesh',
    lat: 23.7925,
    lng: 90.4078,
    whatsappNumber: '8801711223344',
    planTier: 'pro',
    monthlyAutoPay: true,
    priceTier: '$$',
    startingPriceUsd: 75,
    rating: 4.9,
    reviewCount: 132,
    responseTime: 'Under 20 mins on WhatsApp',
    verified: true,
    tagline: 'Holud wedding gifting hampers, custom celebration cakes, and gourmet snack boxes in Dhaka.',
    christmasSpecial: true,
    christmasOffer: 'Christmas Fruit Cakes, Red Velvet Yule Logs & 2026 New Year Celebration Cupcake Boxes!',
    description:
      'Crafting bespoke Gaye Holud sweet boxes, Eid gifting hampers, and velvet celebration cakes from our Gulshan atelier with express temperature-controlled delivery across Dhaka.',
    serviceAreas: ['Gulshan', 'Banani', 'Dhanmondi', 'Uttara', 'Bashundhara R/A'],
    specialties: ['Gaye Holud Hampers', 'Custom Cakes', 'Corporate Gift Boxes', 'Fresh Mishti & Chocolates'],
    image: IMG_GIFTING,
    products: [
      {
        id: 'dv-1',
        name: 'Gaye Holud Luxury Gifting Box (30 pcs)',
        serves: '30 guests',
        priceUsd: 185,
        description: 'Handcrafted silk-ribbon hampers filled with shondesh, pistachio baklava, and dark chocolate truffles.',
        image: IMG_GIFTING,
        tag: 'Wedding Favorite',
      },
      {
        id: 'dv-2',
        name: 'Signature Floral Buttercream Cake (2 kg)',
        serves: '22–28 guests',
        priceUsd: 75,
        description: 'Belgian chocolate hazelnut or red velvet celebration cake with custom calligraphy plaque.',
        image: IMG_CAKE,
      },
    ],
    reviews: [
      {
        id: 'r8',
        author: 'Tasnim Rahman',
        role: 'Gaye Holud · 150 Hampers',
        date: 'September 2026',
        rating: 4.9,
        comment: 'Stunning ribbon packaging and super fresh sweets delivered straight to our venue in Gulshan.',
      },
    ],
  },
  {
    id: 'himalayan-bloom-kathmandu',
    slug: 'himalayan-bloom-kathmandu',
    isDemo: true,
    name: 'Himalayan Bloom Wedding & Party Decor',
    marketplace: 'party',
    category: 'Wedding & Party Decor',
    city: 'Kathmandu',
    area: 'Jhamsikhel & Lazimpat',
    state: 'Bagmati Province',
    country: 'Nepal',
    lat: 27.6788,
    lng: 85.3111,
    whatsappNumber: '9779801122334',
    planTier: 'pro',
    monthlyAutoPay: true,
    priceTier: '$$',
    startingPriceUsd: 420,
    rating: 4.91,
    reviewCount: 89,
    responseTime: 'Under 30 mins on WhatsApp',
    verified: true,
    tagline: 'Floral wedding mandaps, Bratabandha & Pasni decor, and cozy courtyard fairy-light setups in Kathmandu.',
    description:
      'Transforming Kathmandu and Pokhara venues with fresh marigold & orchid mandaps, charming Pasni and birthday stages, and warm architectural lighting tailored to every budget.',
    serviceAreas: ['Kathmandu', 'Lalitpur / Patan', 'Bhaktapur', 'Pokhara'],
    specialties: ['Wedding Mandaps', 'Pasni & Birthday Decor', 'Fairy Light Canopies', 'Floral Photobooths'],
    image: IMG_DECOR,
    products: [
      {
        id: 'hb-1',
        name: 'Pasni / Birthday Floral Arch & Stage',
        serves: 'Up to 100 guests',
        priceUsd: 420,
        description: 'Fresh seasonal flowers, custom wooden backdrop, cake pedestal, and warm string lighting.',
        image: IMG_DECOR,
        tag: 'Most Popular',
      },
      {
        id: 'hb-2',
        name: 'Complete Heritage Wedding Mandap & Reception',
        serves: '200–400 guests',
        priceUsd: 1490,
        description: 'Four-pillar floral mandap, entry walkway, seating drapes, and illuminated photo corner.',
        image: IMG_DECOR,
      },
    ],
    reviews: [
      {
        id: 'r9',
        author: 'Suman Shrestha',
        role: 'Pasni Celebration · 120 Guests',
        date: 'October 2026',
        rating: 4.9,
        comment: 'Warm, tasteful decor that looked amazing in photos and stayed right on budget.',
      },
    ],
  },
  {
    id: 'pulse-nights-mumbai',
    slug: 'pulse-nights-mumbai',
    isDemo: true,
    name: 'Pulse Nights DJ & Sangeet Sound',
    marketplace: 'party',
    category: 'DJs, Sound & Live Bands',
    city: 'Mumbai',
    area: 'Andheri West & Juhu',
    state: 'Maharashtra',
    country: 'India',
    lat: 19.1197,
    lng: 72.8464,
    whatsappNumber: '919821556677',
    planTier: 'pro',
    monthlyAutoPay: true,
    priceTier: '$$',
    startingPriceUsd: 390,
    rating: 4.89,
    reviewCount: 156,
    responseTime: 'Under 20 mins on WhatsApp',
    verified: true,
    tagline: 'High-energy Bollywood, house & Afro-beats DJ sets, dhol percussionists, and rooftop sound systems.',
    description:
      'From packed Sangeet dancefloors to stylish rooftop birthday sets in Mumbai and Goa. Complete JBL line-array audio, intelligent lighting trusses, and live percussion add-ons.',
    serviceAreas: ['Mumbai', 'Navi Mumbai', 'Lonavala', 'Alibaug', 'Goa'],
    specialties: ['Wedding Sangeet DJ', 'Rooftop House Parties', 'Live Dhol & Sax', 'LED Console & Lighting'],
    image: IMG_DJ,
    products: [
      {
        id: 'pn-1',
        name: 'House Party / Birthday DJ + Sound (4 hrs)',
        serves: 'Up to 100 guests',
        priceUsd: 390,
        description: 'Curated DJ set, sleek booth, dual speakers, wireless mic, and ambient party lighting.',
        image: IMG_DJ,
      },
      {
        id: 'pn-2',
        name: 'Grand Sangeet Night DJ + Live Percussion',
        serves: '150–400 guests',
        priceUsd: 890,
        description: 'Full concert audio, moving-head lights, cold-spark entry, and 2 live dhol percussionists.',
        image: IMG_DJ,
        tag: 'Sangeet Hit',
      },
    ],
    reviews: [
      {
        id: 'r10',
        author: 'Kabir Mehta',
        role: 'Sangeet Night · 250 Guests',
        date: 'October 2026',
        rating: 4.9,
        comment: 'Dancefloor never emptied once until 3 AM!',
      },
    ],
  },
  {
    id: 'karachi-sweet-home-baker',
    slug: 'karachi-sweet-home-baker',
    isDemo: true,
    name: 'Noor’s Home Bakery & Bento Cakes',
    marketplace: 'food',
    category: 'Home Bakers & Cloud Kitchens',
    city: 'Karachi',
    area: 'Clifton & Defence',
    state: 'Sindh',
    country: 'Pakistan',
    lat: 24.8138,
    lng: 67.03,
    whatsappNumber: '923219876543',
    planTier: 'free',
    monthlyAutoPay: false,
    priceTier: '$',
    startingPriceUsd: 35,
    rating: 4.82,
    reviewCount: 41,
    responseTime: 'Under 1 hr on WhatsApp',
    verified: true,
    tagline: 'Fresh home-baked tres leches, Korean bento cakes, and weekend dessert boxes in Clifton.',
    christmasSpecial: true,
    christmasOffer: 'Holiday Brownie Trees, Gingerbread Cookie Tins & Midnight NYE Bento Cakes (Same-week delivery)!',
    description:
      'Small-batch home bakery in Karachi creating delicate lotus tres leches, vintage buttercream birthday cakes, and brownie gift boxes.',
    serviceAreas: ['Clifton', 'DHA Karachi', 'PECHS'],
    specialties: ['Bento Cakes', 'Tres Leches', 'Fudge Brownie Boxes'],
    image: IMG_DESSERTS,
    products: [
      {
        id: 'nb-1',
        name: 'Vintage Lambeth Birthday Cake (1.5 kg)',
        serves: '14–18 guests',
        priceUsd: 35,
        description: 'Soft chocolate fudge or vanilla berry sponge with piped vintage ribbons.',
        image: IMG_CAKE,
      },
      {
        id: 'nb-2',
        name: 'Assorted Brownie & Cupcake Box (12 pcs)',
        serves: '10–12 guests',
        priceUsd: 24,
        description: 'Gooey Belgian brownies and salted caramel cupcakes.',
        image: IMG_DESSERTS,
      },
    ],
    reviews: [
      {
        id: 'r11',
        author: 'Hina Kamran',
        role: 'Birthday Surprise · 15 Guests',
        date: 'September 2026',
        rating: 4.8,
        comment: 'Super moist cake and lovely vintage piping.',
      },
    ],
  },
  {
    id: 'colombo-moments-photo',
    slug: 'colombo-moments-photo',
    isDemo: true,
    name: 'Lanka Frame Event Photography',
    marketplace: 'party',
    category: 'Photographers & Videographers',
    city: 'Colombo',
    area: 'Bambalapitiya & Kollupitiya',
    state: 'Western Province',
    country: 'Sri Lanka',
    lat: 6.8935,
    lng: 79.8555,
    whatsappNumber: '94712233445',
    planTier: 'free',
    monthlyAutoPay: false,
    priceTier: '$$',
    startingPriceUsd: 260,
    rating: 4.84,
    reviewCount: 53,
    responseTime: 'Under 2 hrs on WhatsApp',
    verified: true,
    tagline: 'Candid wedding, Poruwa, birthday, and event photography with 48-hour highlight reels.',
    description:
      'Documentary event photographers capturing natural candid smiles, decor details, and family portraits across Colombo and coastal resorts.',
    serviceAreas: ['Colombo', 'Galle', 'Bentota', 'Negombo'],
    specialties: ['Candid Weddings', 'Birthday Coverage', '48-Hr Highlight Gallery'],
    image: IMG_PHOTO,
    products: [
      {
        id: 'lf-1',
        name: 'Birthday & Private Party Coverage (4 hrs)',
        serves: '150+ edited photos',
        priceUsd: 260,
        description: 'One lead photographer, candid & family portraits, online gallery within 48 hours.',
        image: IMG_PHOTO,
      },
    ],
    reviews: [
      {
        id: 'r12',
        author: 'Nimali Fernando',
        role: '50th Birthday · 80 Guests',
        date: 'August 2026',
        rating: 4.8,
        comment: 'Warm candid shots delivered super quickly.',
      },
    ],
  },
  {
    id: 'pastel-pop-balloons-bengaluru',
    slug: 'pastel-pop-balloons-bengaluru',
    isDemo: true,
    name: 'Pastel Pop Balloon & Birthday Studio',
    marketplace: 'party',
    category: 'Balloon & Theme Birthday Decor',
    city: 'Bengaluru',
    area: 'Whitefield & Indiranagar',
    state: 'Karnataka',
    country: 'India',
    lat: 12.9698,
    lng: 77.7499,
    whatsappNumber: '919845112233',
    planTier: 'pro',
    monthlyAutoPay: true,
    priceTier: '$$',
    startingPriceUsd: 165,
    rating: 4.94,
    reviewCount: 147,
    responseTime: 'Under 15 mins on WhatsApp',
    verified: true,
    tagline: 'Organic balloon garlands, kids theme backdrops, custom neon signs & baby shower setups.',
    christmasSpecial: true,
    christmasOffer: 'Winter Wonderland Balloon Arches, Christmas Tree Styling & Gold/Black 2026 NYE Photo Backdrops!',
    description:
      'Bengaluru’s favorite birthday & baby shower decor studio crafting pastel arches, safari & princess kids themes, cake plinths, and soft-play add-ons with 3-hour setup at homes or clubhouses.',
    serviceAreas: ['Whitefield', 'Indiranagar', 'Koramangala', 'HSR Layout', 'Sarjapur', 'Hebbal'],
    specialties: ['Organic Balloon Arches', '1st Birthday Themes', 'Baby Showers', 'Custom Neon Signs'],
    image: IMG_BALLOON,
    products: [
      {
        id: 'pp-1',
        name: 'Pastel Organic Balloon Arch & Neon Backdrop',
        serves: 'Home / Clubhouse',
        priceUsd: 165,
        description: 'Double-panel arch, luxury pastel balloon garland, 3 cake plinths, and custom name neon.',
        image: IMG_BALLOON,
        tag: 'Bestseller',
      },
      {
        id: 'pp-2',
        name: 'Grand Kids Theme Birthday + Soft Play Zone',
        serves: '30–60 kids & adults',
        priceUsd: 390,
        description: '3D themed backdrop, welcome board, balloon ceiling, kids seating & soft play corner.',
        image: IMG_BALLOON,
      },
    ],
    reviews: [
      {
        id: 'r13',
        author: 'Meera Nair',
        role: '1st Birthday · Whitefield',
        date: 'October 2026',
        rating: 5,
        comment: 'Set up everything cleanly in our apartment clubhouse before noon. Photos looked straight out of Pinterest!',
      },
    ],
  },
  {
    id: 'qasr-dates-mithai-dubai',
    slug: 'qasr-dates-mithai-dubai',
    isDemo: true,
    name: 'Qasr Al-Mithai, Baklava & Stuffed Dates',
    marketplace: 'food',
    category: 'Mithai, Chocolatiers & Dates',
    city: 'Dubai',
    area: 'Al Quoz & Downtown Dubai',
    state: 'Dubai',
    country: 'Dubai / UAE',
    lat: 25.1585,
    lng: 55.231,
    whatsappNumber: '971523344556',
    planTier: 'pro',
    monthlyAutoPay: true,
    priceTier: '$$',
    startingPriceUsd: 110,
    rating: 4.95,
    reviewCount: 129,
    responseTime: 'Under 20 mins on WhatsApp',
    verified: true,
    tagline: '24k gold-leaf stuffed Medjool dates, saffron kaju katli, pistachio baklava & wedding sweet trays.',
    description:
      'Handcrafted luxury sweet boxes, Eid & Diwali hampers, and bridal mithai platters crafted daily in Dubai with zero preservatives and custom monogram ribbons.',
    serviceAreas: ['Dubai', 'Abu Dhabi', 'Sharjah', 'Ajman'],
    specialties: ['Stuffed Medjool Dates', 'Pistachio Baklava', 'Artisanal Mithai', 'Wedding Sweet Trays'],
    image: IMG_MITHAI,
    products: [
      {
        id: 'qm-1',
        name: 'Royal Brass Platter — Dates, Baklava & Bonbons',
        serves: '25–30 guests',
        priceUsd: 110,
        description: '60 assorted gold-leaf pistachio dates, flaky Turkish baklava, and Belgian truffles.',
        image: IMG_MITHAI,
        tag: 'Festive Favorite',
      },
      {
        id: 'qm-2',
        name: 'Luxury Wedding Favor Boxes (50 Boxes)',
        serves: '50 guests',
        priceUsd: 420,
        description: 'Velvet keepsake favor boxes with custom couple monogram and 6 gourmet sweets each.',
        image: IMG_MITHAI,
      },
    ],
    reviews: [
      {
        id: 'r14',
        author: 'Omar Khalid',
        role: 'Engagement Dinner · Dubai',
        date: 'October 2026',
        rating: 5,
        comment: 'The gold-leaf pistachio dates and baklava platters were gone within minutes.',
      },
    ],
  },
  {
    id: 'chhatarpur-villa-lawns-delhi',
    slug: 'chhatarpur-villa-lawns-delhi',
    isDemo: true,
    name: 'Amaltas Courtyard Villa & Event Lawns',
    marketplace: 'party',
    category: 'Venues, Farmhouses & Villas',
    city: 'Delhi NCR',
    area: 'Chhatarpur & Mehrauli',
    state: 'Delhi NCR',
    country: 'India',
    lat: 28.5045,
    lng: 77.1812,
    whatsappNumber: '919810778899',
    planTier: 'business',
    monthlyAutoPay: true,
    priceTier: '$$$$',
    startingPriceUsd: 1450,
    rating: 4.96,
    reviewCount: 112,
    responseTime: 'Under 20 mins on WhatsApp',
    verified: true,
    tagline: 'Private luxury farmhouse lawn with fairy-light canopy, bridal suites & poolside party deck.',
    description:
      'Host intimate 80-guest cocktail nights or grand 500-guest garden weddings at our heritage stone villa in Chhatarpur. Includes warm fairy-light canopy, valet parking, generator backup, and flexible vendor policy.',
    serviceAreas: ['South Delhi', 'Chhatarpur', 'Gurugram', 'Noida', 'Faridabad'],
    specialties: ['Wedding Lawns', 'Poolside Cocktail Parties', 'Fairy Light Canopy', 'Bridal Suites Included'],
    image: IMG_VENUE,
    products: [
      {
        id: 'av-1',
        name: 'Evening Cocktail / Birthday Lawn Hire (Up to 150 pax)',
        serves: 'Up to 150 guests',
        priceUsd: 1450,
        description: '6-hour private access to manicured garden, fairy-light canopy, 2 rooms & valet.',
        image: IMG_VENUE,
        tag: 'Top Venue',
      },
      {
        id: 'av-2',
        name: 'Full-Day Grand Wedding Farmhouse + 6 Suites',
        serves: '250–500 guests',
        priceUsd: 3200,
        description: 'Full estate buyout including indoor hall, poolside lawn, overnight villa suites & power backup.',
        image: IMG_VENUE,
      },
    ],
    reviews: [
      {
        id: 'r15',
        author: 'Ananya Kapoor',
        role: 'Sangeet & Dinner · 220 Guests',
        date: 'October 2026',
        rating: 5,
        comment: 'Magical fairy-light canopy at dusk and super easy WhatsApp walkthrough booking.',
      },
    ],
  },
  {
    id: 'spin360-booths-mumbai',
    slug: 'spin360-booths-mumbai',
    isDemo: true,
    name: 'Flash360 Photo Booths & Mirror Kiosks',
    marketplace: 'party',
    category: 'Photo Booths & 360 Spinners',
    city: 'Mumbai',
    area: 'Lower Parel & Bandra',
    state: 'Maharashtra',
    country: 'India',
    lat: 19.0008,
    lng: 72.8304,
    whatsappNumber: '919820667788',
    planTier: 'pro',
    monthlyAutoPay: true,
    priceTier: '$$',
    startingPriceUsd: 240,
    rating: 4.92,
    reviewCount: 96,
    responseTime: 'Under 15 mins on WhatsApp',
    verified: true,
    tagline: 'Slow-motion 360° video spinners, instant WhatsApp video sharing, glam mirror booths & props.',
    description:
      'Add unforgettable viral energy to weddings, sangeets, corporate mixers, and birthdays across Mumbai & Pune. Guests receive branded slow-motion reels straight on WhatsApp in 15 seconds.',
    serviceAreas: ['South Mumbai', 'Bandra', 'Juhu', 'Powai', 'Navi Mumbai', 'Pune'],
    specialties: ['360 Video Spinner', 'Instant WhatsApp Reels', 'Custom Event Overlay', 'Glam Mirror Prints'],
    image: IMG_PHOTO,
    products: [
      {
        id: 'fb360-1',
        name: '360° Slow-Mo Video Booth (4 hrs Unlimited)',
        serves: 'Unlimited guests',
        priceUsd: 240,
        description: 'LED platform, ring lights, custom wedding/birthday frame, props & instant WhatsApp/QR sharing.',
        image: IMG_PHOTO,
        tag: 'Viral Hit',
      },
      {
        id: 'fb360-2',
        name: 'Magic Mirror Instant Print Booth + Guestbook',
        serves: 'Unlimited 4x6 prints',
        priceUsd: 360,
        description: 'Full-length interactive touchscreen mirror with unlimited glossy prints and physical guestbook.',
        image: IMG_PHOTO,
      },
    ],
    reviews: [
      {
        id: 'r16',
        author: 'Riya Shah',
        role: 'Cocktail Night · 160 Guests',
        date: 'October 2026',
        rating: 4.9,
        comment: 'Every single guest lined up twice for the 360 spinner and shared reels all night!',
      },
    ],
  },
];

export function planRankWeight(plan: PlanTier): number {
  if (plan === 'business') return 3;
  if (plan === 'pro') return 3;
  return 1;
}

export function buildWhatsAppUrl(vendor: Vendor, customText?: string): string {
  const digits = vendor.whatsappNumber.replace(/[^\d]/g, '');
  const text =
    customText ||
    `Hi ${vendor.name}, I found your storefront on FindMyBites × PimpMyParty and would love to enquire about your ${vendor.category} packages in ${vendor.city}.`;
  return `https://wa.me/${digits}?text=${encodeURIComponent(text)}`;
}

export function formatMoney(usdAmount: number, currency: CurrencyCode): string {
  const cfg = CURRENCIES[currency];
  const converted = Math.round(usdAmount * cfg.rate);
  return `${cfg.symbol}${converted.toLocaleString('en-US')}`;
}

export function formatPlanPrice(
  plan: SaasPlan,
  currency: CurrencyCode,
  billingCycle: BillingCycle = 'monthly'
): string {
  const cfg = CURRENCIES[currency];
  const amount =
    billingCycle === 'annual'
      ? plan.yearlyPricesByCurrency[currency]
      : plan.pricesByCurrency[currency];
  return `${cfg.symbol}${amount.toLocaleString('en-US')}`;
}

export function haversineKm(lat1: number, lng1: number, lat2: number, lng2: number): number {
  const toRad = (v: number) => (v * Math.PI) / 180;
  const R = 6371;
  const dLat = toRad(lat2 - lat1);
  const dLng = toRad(lng2 - lng1);
  const a =
    Math.sin(dLat / 2) * Math.sin(dLat / 2) +
    Math.cos(toRad(lat1)) * Math.cos(toRad(lat2)) * Math.sin(dLng / 2) * Math.sin(dLng / 2);
  return R * 2 * Math.atan2(Math.sqrt(a), Math.sqrt(1 - a));
}

export type QuickFilterTag =
  | 'Eggless'
  | 'Pure Veg'
  | 'Halal'
  | 'Same-Day'
  | 'Corporate / Bulk'
  | 'Wedding Ready';

export const QUICK_FILTER_TAGS: QuickFilterTag[] = [
  'Eggless',
  'Pure Veg',
  'Halal',
  'Same-Day',
  'Corporate / Bulk',
  'Wedding Ready',
];

export function getVendorQuickTags(vendor: Vendor): QuickFilterTag[] {
  const hay = `${vendor.name} ${vendor.category} ${vendor.tagline} ${vendor.description} ${vendor.specialties.join(' ')} ${vendor.products.map((p) => `${p.name} ${p.description} ${p.tag ?? ''}`).join(' ')}`.toLowerCase();
  const tags: QuickFilterTag[] = [];

  if (
    hay.includes('eggless') ||
    (vendor.marketplace === 'food' &&
      (vendor.category.includes('Bakers') || vendor.category.includes('Mithai') || vendor.category.includes('Gifting')))
  ) {
    tags.push('Eggless');
  }

  if (
    hay.includes('veg') ||
    hay.includes('jain') ||
    hay.includes('chaat') ||
    hay.includes('mithai') ||
    hay.includes('mocktail') ||
    hay.includes('hamper') ||
    hay.includes('date')
  ) {
    tags.push('Pure Veg');
  }

  if (
    hay.includes('halal') ||
    vendor.country === 'Dubai / UAE' ||
    vendor.country === 'Pakistan' ||
    vendor.country === 'Bangladesh'
  ) {
    tags.push('Halal');
  }

  if (
    hay.includes('same-day') ||
    hay.includes('same day') ||
    hay.includes('express') ||
    vendor.category.includes('Balloon') ||
    vendor.category.includes('Snack') ||
    vendor.category.includes('Home Bakers') ||
    vendor.category.includes('Mithai')
  ) {
    tags.push('Same-Day');
  }

  if (
    hay.includes('corporate') ||
    hay.includes('bulk') ||
    hay.includes('office') ||
    hay.includes('platter') ||
    hay.includes('hamper') ||
    hay.includes('catering') ||
    hay.includes('mocktail')
  ) {
    tags.push('Corporate / Bulk');
  }

  if (
    hay.includes('wedding') ||
    hay.includes('mehendi') ||
    hay.includes('sangeet') ||
    hay.includes('nikah') ||
    hay.includes('valima') ||
    hay.includes('reception') ||
    vendor.marketplace === 'party'
  ) {
    tags.push('Wedding Ready');
  }

  return tags;
}

