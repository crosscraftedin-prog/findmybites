import { ChangeEvent, useEffect, useMemo, useState } from 'react';
import {
  AlertTriangle,
  ArrowRight,
  Camera,
  Check,
  CheckCircle2,
  Clock,
  Edit3,
  ExternalLink,
  FileText,
  IndianRupee,
  Loader2,
  MapPin,
  Navigation,
  Plus,
  Search,
  Sparkles,
  Tag,
  Trash2,
  Truck,
  UserRound,
  X,
  XCircle,
} from 'lucide-react';
import {
  CURRENCIES,
  ProductFoodType,
  Vendor,
  VendorProduct,
  usdToLocal,
} from '../data/vendors';
import {
  VendorCompletenessItem,
  computeVendorCompleteness,
  filterPublicVendorProducts,
  getConfirmedAdvanceNoticeHours,
  getSpecificServiceAreas,
  hasExactVendorCoordinates,
  isBoilerplateDescription,
} from '../utils/vendorCatalogRules';
import { normalizeLocationDisplay } from '../utils/locationNormalization';
import { formatUtmBadgeLabel } from '../utils/utmAttribution';
import {
  compressImageFile,
  extractGoogleMapsUrl,
  resolveCoordsFromMapsLink,
} from '../utils/imageUpload';
import { generateStoreBioWithAi, updateVendorInCloud } from '../services/firestoreService';

type CompletenessKey = VendorCompletenessItem['key'];
type QuickFixFieldKey = CompletenessKey | 'ownerProfile';

interface AdminDataCompletenessTabProps {
  vendors: Vendor[];
  onEditVendor: (vendor: Vendor) => void;
  onPreviewVendor: (vendor: Vendor) => void;
  onToast?: (message: string) => void;
}

const QUICK_HYDERABAD_LOCALITIES = [
  'Banjara Hills',
  'Jubilee Hills',
  'Gachibowli',
  'Kondapur',
  'Madhapur',
  'Hitech City',
  'Kukatpally',
  'Miyapur',
  'Begumpet',
  'Secunderabad',
  'Ameerpet',
  'Manikonda',
  'Kompally',
  'Sainikpuri',
  'Attapur',
  'Tarnaka',
  'Uppal',
  'LB Nagar',
];

function inrToUsdExact(inr: number): number {
  const safe = Math.max(0, inr);
  if (safe === 0) return 0;
  const rate = CURRENCIES.INR.rate || 84;
  return Number((safe / rate).toFixed(4));
}

function parseCoordsFromInput(raw: string): { lat: number; lng: number } | null {
  const text = raw.trim();
  if (!text) return null;

  // 1) Google Maps @lat,lng pattern (e.g. /@17.4399,78.4983,17z)
  const atMatch = text.match(/@(-?\d{1,2}\.\d+)\s*,\s*(-?\d{1,3}\.\d+)/);
  if (atMatch) {
    const lat = Number(atMatch[1]);
    const lng = Number(atMatch[2]);
    if (isValidLatLng(lat, lng)) return { lat, lng };
  }

  // 2) Google Maps !3dLAT!4dLNG pattern
  const dataMatch = text.match(/!3d(-?\d{1,2}\.\d+)!4d(-?\d{1,3}\.\d+)/);
  if (dataMatch) {
    const lat = Number(dataMatch[1]);
    const lng = Number(dataMatch[2]);
    if (isValidLatLng(lat, lng)) return { lat, lng };
  }

  // 3) Query param q=lat,lng or ll=lat,lng or query=lat,lng
  const queryMatch = text.match(/(?:[?&](?:q|ll|query)=)(-?\d{1,2}\.\d+)\s*,\s*(-?\d{1,3}\.\d+)/i);
  if (queryMatch) {
    const lat = Number(queryMatch[1]);
    const lng = Number(queryMatch[2]);
    if (isValidLatLng(lat, lng)) return { lat, lng };
  }

  // 4) Plain "lat, lng"
  const plainMatch = text.match(/^\s*(-?\d{1,2}\.\d+)\s*[, ]\s*(-?\d{1,3}\.\d+)\s*$/);
  if (plainMatch) {
    const lat = Number(plainMatch[1]);
    const lng = Number(plainMatch[2]);
    if (isValidLatLng(lat, lng)) return { lat, lng };
  }

  return null;
}

function isValidLatLng(lat: number, lng: number): boolean {
  return (
    Number.isFinite(lat) &&
    Number.isFinite(lng) &&
    lat >= -90 &&
    lat <= 90 &&
    lng >= -180 &&
    lng <= 180 &&
    !(Math.abs(lat) < 0.001 && Math.abs(lng) < 0.001)
  );
}

function getCompletedSummary(vendor: Vendor, key: CompletenessKey): string | null {
  const oc = vendor.orderingConfig;
  switch (key) {
    case 'serviceAreas': {
      const areas = getSpecificServiceAreas(vendor);
      if (areas.length === 0) return null;
      return areas.length <= 2 ? areas.join(', ') : `${areas.slice(0, 2).join(', ')} +${areas.length - 2}`;
    }
    case 'coordinates': {
      if (!hasExactVendorCoordinates(vendor)) return null;
      return `${Number(vendor.lat).toFixed(4)}, ${Number(vendor.lng).toFixed(4)}`;
    }
    case 'leadTime': {
      const confirmedHours = getConfirmedAdvanceNoticeHours(oc);
      if (confirmedHours !== null) {
        return `${confirmedHours}h advance notice`;
      }
      return null;
    }
    case 'deliveryFee': {
      if (typeof oc?.deliveryFeeUsd === 'number' && Number.isFinite(oc.deliveryFeeUsd) && oc.deliveryFeeUsd >= 0) {
        const feeInr = usdToLocal(oc.deliveryFeeUsd, 'INR');
        return feeInr === 0 ? 'Free delivery (₹0)' : `₹${feeInr.toLocaleString('en-IN')}`;
      }
      return null;
    }
    case 'minOrder': {
      if (typeof oc?.minOrderUsd === 'number' && Number.isFinite(oc.minOrderUsd) && oc.minOrderUsd >= 0) {
        const minInr = usdToLocal(oc.minOrderUsd, 'INR');
        return minInr === 0 ? 'No minimum (₹0)' : `₹${minInr.toLocaleString('en-IN')} min`;
      }
      if (typeof vendor.customBuilderMinQty === 'number' && vendor.customBuilderMinQty > 0) {
        return `Min ${vendor.customBuilderMinQty} pcs`;
      }
      return 'Confirmed on menu';
    }
    case 'dietaryTags': {
      const tagged = (vendor.products || []).filter(
        (p) => p.foodType === 'veg' || p.foodType === 'non-veg' || (p.dietaryTags?.length ?? 0) > 0
      ).length;
      return tagged > 0 ? `${tagged}/${vendor.products.length} items tagged` : null;
    }
    case 'description': {
      const clean = (vendor.description || '').trim();
      return clean ? `${clean.length} chars saved` : null;
    }
  }
}

interface InlineQuickFixProps {
  vendor: Vendor;
  fieldKey: QuickFixFieldKey;
  nextMissingKey: CompletenessKey | null;
  onClose: () => void;
  onJumpToField: (nextKey: QuickFixFieldKey) => void;
  onOpenFullEditor: () => void;
  onSaved: (message: string, jumpToNext?: boolean) => void;
}

function InlineQuickFixPanel({
  vendor,
  fieldKey,
  nextMissingKey,
  onClose,
  onJumpToField,
  onOpenFullEditor,
  onSaved,
}: InlineQuickFixProps) {
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);

  // 1) Service Areas state
  const [areas, setAreas] = useState<string[]>(() => getSpecificServiceAreas(vendor));
  const [areaInput, setAreaInput] = useState('');

  // 2) Coordinates state
  const [mapsLink, setMapsLink] = useState(vendor.googleMapsUrl || '');
  const [latInput, setLatInput] = useState(
    hasExactVendorCoordinates(vendor) ? String(vendor.lat) : ''
  );
  const [lngInput, setLngInput] = useState(
    hasExactVendorCoordinates(vendor) ? String(vendor.lng) : ''
  );

  // 3) Lead time state
  const [leadHours, setLeadHours] = useState(() => {
    const confirmed = getConfirmedAdvanceNoticeHours(vendor.orderingConfig);
    return confirmed !== null ? String(confirmed) : '';
  });

  // 4) Delivery fee state
  const [deliveryFeeInr, setDeliveryFeeInr] = useState(() => {
    const raw = vendor.orderingConfig?.deliveryFeeUsd;
    if (typeof raw === 'number' && Number.isFinite(raw) && raw >= 0) {
      return String(usdToLocal(raw, 'INR'));
    }
    return '';
  });
  const [freeAboveInr, setFreeAboveInr] = useState(() => {
    const raw = vendor.orderingConfig?.freeDeliveryAboveUsd;
    if (typeof raw === 'number' && Number.isFinite(raw) && raw > 0) {
      return String(usdToLocal(raw, 'INR'));
    }
    return '';
  });

  // 5) Min order state
  const [minOrderInr, setMinOrderInr] = useState(() => {
    const raw = vendor.orderingConfig?.minOrderUsd;
    if (typeof raw === 'number' && Number.isFinite(raw) && raw >= 0) {
      return String(usdToLocal(raw, 'INR'));
    }
    return '';
  });

  // 6) Dietary tags state (cloned product array)
  const [draftProducts, setDraftProducts] = useState<VendorProduct[]>(() =>
    (vendor.products || []).map((p) => ({
      ...p,
      dietaryTags: Array.isArray(p.dietaryTags) ? [...p.dietaryTags] : [],
    }))
  );

  // 7) Description state
  const [bioDraft, setBioDraft] = useState(() =>
    isBoilerplateDescription(vendor.description) ? '' : (vendor.description || '').trim()
  );
  const [aiWritingBio, setAiWritingBio] = useState(false);

  // 8) Baker / Owner Name & Photo state
  const [ownerNameDraft, setOwnerNameDraft] = useState(vendor.ownerName || '');
  const [ownerPhotoDraft, setOwnerPhotoDraft] = useState(vendor.ownerPhoto || '');
  const [uploadingPhoto, setUploadingPhoto] = useState(false);

  // Reset form values whenever vendor or fieldKey switches
  useEffect(() => {
    setError(null);
    setAreas(getSpecificServiceAreas(vendor));
    setAreaInput('');
    setMapsLink(vendor.googleMapsUrl || '');
    setLatInput(hasExactVendorCoordinates(vendor) ? String(vendor.lat) : '');
    setLngInput(hasExactVendorCoordinates(vendor) ? String(vendor.lng) : '');
    const confirmedLeadHours = getConfirmedAdvanceNoticeHours(vendor.orderingConfig);
    setLeadHours(confirmedLeadHours !== null ? String(confirmedLeadHours) : '');
    const feeRaw = vendor.orderingConfig?.deliveryFeeUsd;
    setDeliveryFeeInr(
      typeof feeRaw === 'number' && Number.isFinite(feeRaw) && feeRaw >= 0
        ? String(usdToLocal(feeRaw, 'INR'))
        : ''
    );
    const freeRaw = vendor.orderingConfig?.freeDeliveryAboveUsd;
    setFreeAboveInr(
      typeof freeRaw === 'number' && Number.isFinite(freeRaw) && freeRaw > 0
        ? String(usdToLocal(freeRaw, 'INR'))
        : ''
    );
    const minRaw = vendor.orderingConfig?.minOrderUsd;
    setMinOrderInr(
      typeof minRaw === 'number' && Number.isFinite(minRaw) && minRaw >= 0
        ? String(usdToLocal(minRaw, 'INR'))
        : ''
    );
    setDraftProducts(
      (vendor.products || []).map((p) => ({
        ...p,
        dietaryTags: Array.isArray(p.dietaryTags) ? [...p.dietaryTags] : [],
      }))
    );
    setBioDraft(isBoilerplateDescription(vendor.description) ? '' : (vendor.description || '').trim());
    setOwnerNameDraft(vendor.ownerName || '');
    setOwnerPhotoDraft(vendor.ownerPhoto || '');
  }, [vendor.id, fieldKey]);

  const handleOwnerPhotoUpload = async (e: ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;
    setUploadingPhoto(true);
    setError(null);
    try {
      const dataUrl = await compressImageFile(file, {
        maxWidth: 320,
        maxHeight: 320,
        quality: 0.82,
        maxChars: 75000,
      });
      setOwnerPhotoDraft(dataUrl);
    } catch {
      setError('Could not process photo. Please choose a JPG, PNG, or WebP image.');
    } finally {
      setUploadingPhoto(false);
    }
  };

  const addAreasFromText = (rawText: string) => {
    const parts = rawText
      .split(/[,;\n]+/)
      .map((s) => normalizeLocationDisplay(s))
      .filter(Boolean);
    if (parts.length === 0) return;
    setAreas((prev) => {
      const existingLower = new Set(prev.map((a) => a.toLowerCase()));
      const merged = [...prev];
      for (const part of parts) {
        if (!existingLower.has(part.toLowerCase())) {
          existingLower.add(part.toLowerCase());
          merged.push(part);
        }
      }
      return merged;
    });
    setAreaInput('');
    setError(null);
  };

  const toggleQuickLocality = (loc: string) => {
    setAreas((prev) => {
      const exists = prev.some((a) => a.toLowerCase() === loc.toLowerCase());
      if (exists) {
        return prev.filter((a) => a.toLowerCase() !== loc.toLowerCase());
      }
      return [...prev, loc];
    });
    setError(null);
  };

  const handleMapsPasteOrChange = (val: string) => {
    setMapsLink(val);
    setError(null);
    const parsed = parseCoordsFromInput(val);
    if (parsed) {
      setLatInput(String(Number(parsed.lat.toFixed(6))));
      setLngInput(String(Number(parsed.lng.toFixed(6))));
    }
  };

  const setProductFoodType = (productId: string, foodType: ProductFoodType | undefined) => {
    setDraftProducts((prev) =>
      prev.map((p) => (p.id === productId ? { ...p, foodType } : p))
    );
    setError(null);
  };

  const toggleProductDietaryTag = (productId: string, tag: string) => {
    setDraftProducts((prev) =>
      prev.map((p) => {
        if (p.id !== productId) return p;
        const current = Array.isArray(p.dietaryTags) ? p.dietaryTags : [];
        const has = current.some((t) => t.toLowerCase() === tag.toLowerCase());
        return {
          ...p,
          dietaryTags: has
            ? current.filter((t) => t.toLowerCase() !== tag.toLowerCase())
            : [...current, tag],
        };
      })
    );
    setError(null);
  };

  const applyAllFoodType = (foodType: ProductFoodType) => {
    setDraftProducts((prev) => prev.map((p) => ({ ...p, foodType })));
    setError(null);
  };

  const applyAllEggless = () => {
    setDraftProducts((prev) =>
      prev.map((p) => {
        const current = Array.isArray(p.dietaryTags) ? p.dietaryTags : [];
        const has = current.some((t) => t.toLowerCase() === 'eggless');
        return {
          ...p,
          foodType: p.foodType || 'veg',
          dietaryTags: has ? current : [...current, 'Eggless'],
        };
      })
    );
    setError(null);
  };

  const handleSave = async (jumpToNext = false) => {
    setError(null);
    setSaving(true);
    try {
      const baseOrdering = {
        ...(vendor.orderingConfig || {}),
        enabled: vendor.orderingConfig?.enabled ?? true,
      };

      if (fieldKey === 'serviceAreas') {
        const combined = [...areas];
        if (areaInput.trim()) {
          for (const part of areaInput.split(/[,;\n]+/)) {
            const clean = normalizeLocationDisplay(part);
            if (clean && !combined.some((a) => a.toLowerCase() === clean.toLowerCase())) {
              combined.push(clean);
            }
          }
        }
        const validSpecific = getSpecificServiceAreas({ ...vendor, serviceAreas: combined });
        if (validSpecific.length === 0) {
          setError(
            'Add at least one specific locality (e.g. Banjara Hills, Kondapur, Kukatpally) — generic city/state names like Hyderabad or Telangana do not count.'
          );
          setSaving(false);
          return;
        }
        await updateVendorInCloud(vendor.id, { serviceAreas: validSpecific });
        onSaved(
          `Saved ${validSpecific.length} delivery ${validSpecific.length === 1 ? 'locality' : 'localities'} for ${vendor.name}.`,
          jumpToNext
        );
      } else if (fieldKey === 'coordinates') {
        const parsedFromLink =
          parseCoordsFromInput(mapsLink) || (await resolveCoordsFromMapsLink(mapsLink));
        const lat = latInput.trim() ? Number(latInput.trim()) : parsedFromLink?.lat ?? NaN;
        const lng = lngInput.trim() ? Number(lngInput.trim()) : parsedFromLink?.lng ?? NaN;
        if (!isValidLatLng(lat, lng)) {
          setError(
            'Enter valid Latitude & Longitude, or paste a Google Maps link (short or full URL).'
          );
          setSaving(false);
          return;
        }
        if (!hasExactVendorCoordinates({ ...vendor, lat, lng })) {
          setError(
            'Those coordinates match the generic city center fallback. Please paste the vendor’s exact kitchen/shop coordinates.'
          );
          setSaving(false);
          return;
        }
        const trimmedUrl = extractGoogleMapsUrl(mapsLink) || mapsLink.trim();
        const isHttpUrl = /^https?:\/\//i.test(trimmedUrl);
        await updateVendorInCloud(vendor.id, {
          lat: Number(lat.toFixed(6)),
          lng: Number(lng.toFixed(6)),
          ...(isHttpUrl ? { googleMapsUrl: trimmedUrl } : {}),
        });
        onSaved(`Saved exact map pin for ${vendor.name}.`, jumpToNext);
      } else if (fieldKey === 'leadTime') {
        const hrs = Math.round(Number(leadHours));
        if (!Number.isFinite(hrs) || hrs <= 0 || hrs > 168) {
          setError('Enter advance notice hours between 1 and 168 (e.g. 4, 12, 24, or 48).');
          setSaving(false);
          return;
        }
        await updateVendorInCloud(vendor.id, {
          orderingConfig: {
            ...baseOrdering,
            minAdvanceHours: hrs,
            minAdvanceHoursConfirmed: true,
          },
        });
        onSaved(`Saved ${hrs}h advance notice for ${vendor.name}.`, jumpToNext);
      } else if (fieldKey === 'deliveryFee') {
        if (deliveryFeeInr.trim() === '') {
          setError('Enter the confirmed delivery fee in ₹ INR (enter 0 for free delivery).');
          setSaving(false);
          return;
        }
        const feeVal = Number(deliveryFeeInr);
        if (!Number.isFinite(feeVal) || feeVal < 0 || feeVal > 50000) {
          setError('Enter a valid non-negative delivery fee in ₹ INR.');
          setSaving(false);
          return;
        }
        const freeVal = freeAboveInr.trim() ? Number(freeAboveInr) : null;
        if (freeVal !== null && (!Number.isFinite(freeVal) || freeVal < 0)) {
          setError('Enter a valid "Free delivery above" amount or leave it blank.');
          setSaving(false);
          return;
        }
        const nextOrdering = {
          ...baseOrdering,
          deliveryEnabled: true,
          deliveryFeeUsd: inrToUsdExact(feeVal),
          ...(freeVal && freeVal > 0 ? { freeDeliveryAboveUsd: inrToUsdExact(freeVal) } : {}),
        };
        if (!freeVal || freeVal <= 0) {
          delete nextOrdering.freeDeliveryAboveUsd;
        }
        await updateVendorInCloud(vendor.id, { orderingConfig: nextOrdering });
        onSaved(
          feeVal === 0
            ? `Confirmed free delivery (₹0) for ${vendor.name}.`
            : `Confirmed ₹${feeVal.toLocaleString('en-IN')} delivery fee for ${vendor.name}.`,
          jumpToNext
        );
      } else if (fieldKey === 'minOrder') {
        if (minOrderInr.trim() === '') {
          setError('Enter the confirmed minimum order in ₹ INR (enter 0 if there is no minimum).');
          setSaving(false);
          return;
        }
        const minVal = Number(minOrderInr);
        if (!Number.isFinite(minVal) || minVal < 0 || minVal > 200000) {
          setError('Enter a valid non-negative minimum order amount in ₹ INR.');
          setSaving(false);
          return;
        }
        await updateVendorInCloud(vendor.id, {
          orderingConfig: {
            ...baseOrdering,
            minOrderUsd: inrToUsdExact(minVal),
          },
        });
        onSaved(
          minVal === 0
            ? `Confirmed no minimum order (₹0) for ${vendor.name}.`
            : `Confirmed ₹${minVal.toLocaleString('en-IN')} minimum order for ${vendor.name}.`,
          jumpToNext
        );
      } else if (fieldKey === 'dietaryTags') {
        const hasAnyTagged = draftProducts.some(
          (p) =>
            p.foodType === 'veg' ||
            p.foodType === 'non-veg' ||
            (Array.isArray(p.dietaryTags) && p.dietaryTags.length > 0)
        );
        if (!hasAnyTagged) {
          setError('Mark at least one menu item as Veg, Non-Veg, or Eggless before saving.');
          setSaving(false);
          return;
        }
        await updateVendorInCloud(vendor.id, { products: draftProducts });
        onSaved(`Saved Veg / Non-Veg & Eggless labels for ${vendor.name}.`, jumpToNext);
      } else if (fieldKey === 'description') {
        const cleaned = bioDraft.trim();
        if (isBoilerplateDescription(cleaned)) {
          setError(
            'Write at least 25 characters describing this vendor’s real story, specialties, or kitchen (avoid generic templates).'
          );
          setSaving(false);
          return;
        }
        await updateVendorInCloud(vendor.id, { description: cleaned });
        onSaved(`Saved unique business description for ${vendor.name}.`, jumpToNext);
      } else if (fieldKey === 'ownerProfile') {
        const cleanName = ownerNameDraft.trim().slice(0, 80);
        const cleanPhoto = ownerPhotoDraft.trim();
        await updateVendorInCloud(vendor.id, {
          ownerName: cleanName,
          ownerPhoto: cleanPhoto,
        });
        onSaved(
          cleanName || cleanPhoto
            ? `Saved baker/owner profile for ${vendor.name}.`
            : `Cleared baker/owner profile for ${vendor.name}.`,
          jumpToNext
        );
      }
    } catch (err) {
      setError(
        err instanceof Error && err.message
          ? err.message
          : 'Could not save right now. Please try again.'
      );
    } finally {
      setSaving(false);
    }
  };

  const titleMeta: Record<QuickFixFieldKey, { title: string; subtitle: string; Icon: typeof Truck }> = {
    serviceAreas: {
      title: 'Fix Delivery Localities',
      subtitle: 'Tap or type the exact Hyderabad areas this store delivers to.',
      Icon: MapPin,
    },
    coordinates: {
      title: 'Fix Exact Location Pin',
      subtitle: 'Paste a Google Maps URL (auto-fills lat/lng) or enter exact coordinates.',
      Icon: Navigation,
    },
    leadTime: {
      title: 'Fix Advance Notice / Lead Time',
      subtitle: 'Set how many hours in advance customers need to order.',
      Icon: Clock,
    },
    deliveryFee: {
      title: 'Fix Delivery Fee',
      subtitle: 'Enter the confirmed delivery fee in ₹ INR — tap ₹0 if delivery is free.',
      Icon: Truck,
    },
    minOrder: {
      title: 'Fix Minimum Order',
      subtitle: 'Enter the confirmed minimum order in ₹ INR — tap ₹0 if there is no minimum.',
      Icon: IndianRupee,
    },
    dietaryTags: {
      title: 'Fix Veg / Non-Veg & Eggless Labels',
      subtitle: 'Confirm dietary labels for this vendor’s menu items right here.',
      Icon: Tag,
    },
    description: {
      title: 'Fix Unique Business Description',
      subtitle: 'Write the vendor’s real story, signature items, and kitchen style.',
      Icon: FileText,
    },
    ownerProfile: {
      title: 'Baker / Owner Name & Photo',
      subtitle: 'Optional trust builder — shown on vendor cards, storefront hero, sidebar, and bio link.',
      Icon: UserRound,
    },
  };

  const { title, subtitle, Icon } = titleMeta[fieldKey];
  const bioIsReady = !isBoilerplateDescription(bioDraft);

  return (
    <div className="mt-3 rounded-2xl border-2 border-brand/40 bg-brand-soft/25 p-4 shadow-sm">
      <div className="flex items-start justify-between gap-3">
        <div className="flex items-start gap-2.5 min-w-0">
          <div className="flex size-8 shrink-0 items-center justify-center rounded-xl bg-brand text-brand-foreground">
            <Icon className="size-4" aria-hidden="true" />
          </div>
          <div className="min-w-0">
            <h5 className="text-sm font-extrabold text-foreground">
              {title} · <span className="text-brand">{vendor.name}</span>
            </h5>
            <p className="text-xs text-muted-foreground">{subtitle}</p>
          </div>
        </div>
        <button
          type="button"
          onClick={onClose}
          className="inline-flex size-7 shrink-0 cursor-pointer items-center justify-center rounded-lg border border-border bg-background text-muted-foreground hover:text-foreground"
          aria-label="Close quick fix panel"
        >
          <X className="size-4" aria-hidden="true" />
        </button>
      </div>

      {/* Field-specific Quick-Fix Controls */}
      <div className="mt-4">
        {fieldKey === 'deliveryFee' && (
          <div className="space-y-3">
            <div className="flex flex-wrap gap-1.5">
              {[
                { label: 'Free Delivery (₹0)', val: '0' },
                { label: '₹50', val: '50' },
                { label: '₹100', val: '100' },
                { label: '₹150', val: '150' },
                { label: '₹200', val: '200' },
              ].map((preset) => (
                <button
                  key={preset.val}
                  type="button"
                  onClick={() => {
                    setDeliveryFeeInr(preset.val);
                    setError(null);
                  }}
                  className={`cursor-pointer rounded-lg border px-2.5 py-1.5 text-xs font-bold transition-colors ${
                    deliveryFeeInr === preset.val
                      ? 'border-brand bg-brand text-brand-foreground'
                      : 'border-border bg-background text-foreground hover:border-brand/60'
                  }`}
                >
                  {preset.label}
                </button>
              ))}
            </div>
            <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
              <label className="block">
                <span className="mb-1 block text-xs font-bold text-foreground">
                  Delivery Fee (₹ INR) *
                </span>
                <input
                  type="number"
                  min={0}
                  step={1}
                  value={deliveryFeeInr}
                  onChange={(e) => {
                    setDeliveryFeeInr(e.target.value);
                    setError(null);
                  }}
                  placeholder="e.g. 0 or 100"
                  className="w-full rounded-xl border border-border bg-background px-3 py-2 text-sm font-semibold text-foreground focus:border-brand focus:outline-none"
                />
              </label>
              <label className="block">
                <span className="mb-1 block text-xs font-semibold text-muted-foreground">
                  Free delivery above (₹ INR, optional)
                </span>
                <input
                  type="number"
                  min={0}
                  step={50}
                  value={freeAboveInr}
                  onChange={(e) => setFreeAboveInr(e.target.value)}
                  placeholder="e.g. 1500 (leave blank if none)"
                  className="w-full rounded-xl border border-border bg-background px-3 py-2 text-sm font-medium text-foreground focus:border-brand focus:outline-none"
                />
              </label>
            </div>
          </div>
        )}

        {fieldKey === 'minOrder' && (
          <div className="space-y-3">
            <div className="flex flex-wrap gap-1.5">
              {[
                { label: 'No Minimum (₹0)', val: '0' },
                { label: '₹300', val: '300' },
                { label: '₹500', val: '500' },
                { label: '₹1,000', val: '1000' },
                { label: '₹2,000', val: '2000' },
              ].map((preset) => (
                <button
                  key={preset.val}
                  type="button"
                  onClick={() => {
                    setMinOrderInr(preset.val);
                    setError(null);
                  }}
                  className={`cursor-pointer rounded-lg border px-2.5 py-1.5 text-xs font-bold transition-colors ${
                    minOrderInr === preset.val
                      ? 'border-brand bg-brand text-brand-foreground'
                      : 'border-border bg-background text-foreground hover:border-brand/60'
                  }`}
                >
                  {preset.label}
                </button>
              ))}
            </div>
            <label className="block max-w-xs">
              <span className="mb-1 block text-xs font-bold text-foreground">
                Minimum Order Amount (₹ INR) *
              </span>
              <input
                type="number"
                min={0}
                step={1}
                value={minOrderInr}
                onChange={(e) => {
                  setMinOrderInr(e.target.value);
                  setError(null);
                }}
                placeholder="e.g. 0 or 500"
                className="w-full rounded-xl border border-border bg-background px-3 py-2 text-sm font-semibold text-foreground focus:border-brand focus:outline-none"
              />
            </label>
          </div>
        )}

        {fieldKey === 'leadTime' && (
          <div className="space-y-3">
            <div className="flex flex-wrap gap-1.5">
              {[
                { label: '2 hrs', val: '2' },
                { label: '4 hrs', val: '4' },
                { label: '6 hrs', val: '6' },
                { label: '12 hrs', val: '12' },
                { label: '24 hrs (1 day)', val: '24' },
                { label: '48 hrs (2 days)', val: '48' },
                { label: '72 hrs (3 days)', val: '72' },
              ].map((preset) => (
                <button
                  key={preset.val}
                  type="button"
                  onClick={() => {
                    setLeadHours(preset.val);
                    setError(null);
                  }}
                  className={`cursor-pointer rounded-lg border px-2.5 py-1.5 text-xs font-bold transition-colors ${
                    leadHours === preset.val
                      ? 'border-brand bg-brand text-brand-foreground'
                      : 'border-border bg-background text-foreground hover:border-brand/60'
                  }`}
                >
                  {preset.label}
                </button>
              ))}
            </div>
            <label className="block max-w-xs">
              <span className="mb-1 block text-xs font-bold text-foreground">
                Minimum Advance Notice (Hours) *
              </span>
              <input
                type="number"
                min={1}
                max={168}
                step={1}
                value={leadHours}
                onChange={(e) => {
                  setLeadHours(e.target.value);
                  setError(null);
                }}
                placeholder="e.g. 24"
                className="w-full rounded-xl border border-border bg-background px-3 py-2 text-sm font-semibold text-foreground focus:border-brand focus:outline-none"
              />
            </label>
          </div>
        )}

        {fieldKey === 'serviceAreas' && (
          <div className="space-y-3">
            <div className="flex gap-2">
              <input
                type="text"
                value={areaInput}
                onChange={(e) => setAreaInput(e.target.value)}
                onKeyDown={(e) => {
                  if (e.key === 'Enter') {
                    e.preventDefault();
                    addAreasFromText(areaInput);
                  }
                }}
                placeholder="Type localities separated by commas (e.g. Sainikpuri, Alwal, Yapral)..."
                className="flex-1 rounded-xl border border-border bg-background px-3 py-2 text-xs font-medium text-foreground focus:border-brand focus:outline-none"
              />
              <button
                type="button"
                onClick={() => addAreasFromText(areaInput)}
                className="inline-flex cursor-pointer items-center gap-1 rounded-xl border border-border bg-background px-3 py-2 text-xs font-bold text-foreground hover:border-brand hover:text-brand"
              >
                <Plus className="size-3.5" aria-hidden="true" />
                Add
              </button>
            </div>

            {areas.length > 0 && (
              <div className="flex flex-wrap gap-1.5">
                {areas.map((loc) => (
                  <span
                    key={loc}
                    className="inline-flex items-center gap-1 rounded-lg bg-brand/15 px-2.5 py-1 text-xs font-bold text-brand"
                  >
                    {loc}
                    <button
                      type="button"
                      onClick={() => toggleQuickLocality(loc)}
                      className="cursor-pointer rounded hover:bg-brand/20"
                      aria-label={`Remove ${loc}`}
                    >
                      <X className="size-3" aria-hidden="true" />
                    </button>
                  </span>
                ))}
              </div>
            )}

            <div>
              <p className="mb-1.5 text-[11px] font-semibold text-muted-foreground">
                Quick-tap Hyderabad localities:
              </p>
              <div className="flex flex-wrap gap-1.5">
                {QUICK_HYDERABAD_LOCALITIES.map((loc) => {
                  const selected = areas.some((a) => a.toLowerCase() === loc.toLowerCase());
                  return (
                    <button
                      key={loc}
                      type="button"
                      onClick={() => toggleQuickLocality(loc)}
                      className={`cursor-pointer rounded-lg border px-2 py-1 text-[11px] font-semibold transition-colors ${
                        selected
                          ? 'border-brand bg-brand text-brand-foreground'
                          : 'border-border bg-background text-foreground hover:border-brand/60'
                      }`}
                    >
                      {selected ? '✓ ' : '+ '}
                      {loc}
                    </button>
                  );
                })}
              </div>
            </div>
          </div>
        )}

        {fieldKey === 'coordinates' && (
          <div className="space-y-3">
            <label className="block">
              <span className="mb-1 block text-xs font-bold text-foreground">
                Paste Google Maps link or &ldquo;lat, lng&rdquo;
              </span>
              <input
                type="text"
                value={mapsLink}
                onChange={(e) => handleMapsPasteOrChange(e.target.value)}
                placeholder="https://www.google.com/maps/place/.../@17.4399,78.4983,17z  OR  17.4399, 78.4983"
                className="w-full rounded-xl border border-border bg-background px-3 py-2 text-xs font-medium text-foreground focus:border-brand focus:outline-none"
              />
            </label>
            <div className="grid grid-cols-2 gap-3 max-w-md">
              <label className="block">
                <span className="mb-1 block text-xs font-bold text-foreground">Latitude *</span>
                <input
                  type="text"
                  inputMode="decimal"
                  value={latInput}
                  onChange={(e) => {
                    setLatInput(e.target.value);
                    setError(null);
                  }}
                  placeholder="e.g. 17.4399"
                  className="w-full rounded-xl border border-border bg-background px-3 py-2 font-mono text-xs font-semibold text-foreground focus:border-brand focus:outline-none"
                />
              </label>
              <label className="block">
                <span className="mb-1 block text-xs font-bold text-foreground">Longitude *</span>
                <input
                  type="text"
                  inputMode="decimal"
                  value={lngInput}
                  onChange={(e) => {
                    setLngInput(e.target.value);
                    setError(null);
                  }}
                  placeholder="e.g. 78.4983"
                  className="w-full rounded-xl border border-border bg-background px-3 py-2 font-mono text-xs font-semibold text-foreground focus:border-brand focus:outline-none"
                />
              </label>
            </div>
          </div>
        )}

        {fieldKey === 'dietaryTags' && (
          <div className="space-y-3">
            {draftProducts.length === 0 ? (
              <div className="rounded-xl border border-dashed border-border bg-background p-4 text-center">
                <p className="text-xs font-semibold text-foreground">
                  This storefront has no menu items yet.
                </p>
                <p className="mt-0.5 text-[11px] text-muted-foreground">
                  Add at least one product first so you can tag Veg / Non-Veg or Eggless.
                </p>
                <button
                  type="button"
                  onClick={onOpenFullEditor}
                  className="mt-3 inline-flex cursor-pointer items-center gap-1.5 rounded-xl bg-brand px-3.5 py-2 text-xs font-bold text-brand-foreground hover:bg-brand-hover"
                >
                  <Edit3 className="size-3.5" aria-hidden="true" />
                  Open Full Editor to Add Products
                </button>
              </div>
            ) : (
              <>
                <div className="flex flex-wrap items-center gap-2">
                  <span className="text-[11px] font-bold text-muted-foreground">
                    Quick apply (only if confirmed by vendor):
                  </span>
                  <button
                    type="button"
                    onClick={() => applyAllFoodType('veg')}
                    className="cursor-pointer rounded-lg border border-emerald-500/40 bg-emerald-500/10 px-2.5 py-1 text-[11px] font-bold text-emerald-800 hover:bg-emerald-500/20 dark:text-emerald-300"
                  >
                    Mark all Veg
                  </button>
                  <button
                    type="button"
                    onClick={applyAllEggless}
                    className="cursor-pointer rounded-lg border border-emerald-500/40 bg-emerald-500/10 px-2.5 py-1 text-[11px] font-bold text-emerald-800 hover:bg-emerald-500/20 dark:text-emerald-300"
                  >
                    Mark all Veg + Eggless
                  </button>
                  <button
                    type="button"
                    onClick={() => applyAllFoodType('non-veg')}
                    className="cursor-pointer rounded-lg border border-rose-500/40 bg-rose-500/10 px-2.5 py-1 text-[11px] font-bold text-rose-800 hover:bg-rose-500/20 dark:text-rose-300"
                  >
                    Mark all Non-Veg
                  </button>
                </div>

                <div className="max-h-56 space-y-1.5 overflow-y-auto pr-1">
                  {draftProducts.map((prod) => {
                    const tagsLower = (prod.dietaryTags || []).map((t) => t.toLowerCase());
                    const isEggless = tagsLower.includes('eggless');
                    const isSugarFree = tagsLower.includes('sugar-free');
                    return (
                      <div
                        key={prod.id}
                        className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-border bg-background px-3 py-2"
                      >
                        <span className="min-w-0 truncate text-xs font-bold text-foreground">
                          {prod.name}
                        </span>
                        <div className="flex flex-wrap items-center gap-1.5 shrink-0">
                          <button
                            type="button"
                            onClick={() =>
                              setProductFoodType(prod.id, prod.foodType === 'veg' ? undefined : 'veg')
                            }
                            className={`cursor-pointer rounded-md border px-2 py-1 text-[11px] font-bold ${
                              prod.foodType === 'veg'
                                ? 'border-emerald-600 bg-emerald-600 text-white'
                                : 'border-border bg-muted/40 text-muted-foreground hover:text-foreground'
                            }`}
                          >
                            Veg
                          </button>
                          <button
                            type="button"
                            onClick={() =>
                              setProductFoodType(
                                prod.id,
                                prod.foodType === 'non-veg' ? undefined : 'non-veg'
                              )
                            }
                            className={`cursor-pointer rounded-md border px-2 py-1 text-[11px] font-bold ${
                              prod.foodType === 'non-veg'
                                ? 'border-rose-600 bg-rose-600 text-white'
                                : 'border-border bg-muted/40 text-muted-foreground hover:text-foreground'
                            }`}
                          >
                            Non-Veg
                          </button>
                          <button
                            type="button"
                            onClick={() => toggleProductDietaryTag(prod.id, 'Eggless')}
                            className={`cursor-pointer rounded-md border px-2 py-1 text-[11px] font-bold ${
                              isEggless
                                ? 'border-brand bg-brand text-brand-foreground'
                                : 'border-border bg-muted/40 text-muted-foreground hover:text-foreground'
                            }`}
                          >
                            Eggless
                          </button>
                          <button
                            type="button"
                            onClick={() => toggleProductDietaryTag(prod.id, 'Sugar-Free')}
                            className={`cursor-pointer rounded-md border px-2 py-1 text-[11px] font-bold ${
                              isSugarFree
                                ? 'border-brand bg-brand text-brand-foreground'
                                : 'border-border bg-muted/40 text-muted-foreground hover:text-foreground'
                            }`}
                          >
                            Sugar-Free
                          </button>
                        </div>
                      </div>
                    );
                  })}
                </div>
              </>
            )}
          </div>
        )}

        {fieldKey === 'description' && (
          <div className="space-y-2">
            {isBoilerplateDescription(vendor.description) && vendor.description?.trim() && (
              <p className="rounded-lg bg-amber-500/10 px-2.5 py-1.5 text-[11px] text-amber-800 dark:text-amber-300">
                Current text is flagged as templated: &ldquo;{vendor.description.trim()}&rdquo;
              </p>
            )}
            <div className="flex flex-wrap items-center justify-between gap-2">
              <span className="text-[11px] font-semibold text-muted-foreground">
                Draft from {vendor.name}&rsquo;s real menu &amp; area, or edit below:
              </span>
              <button
                type="button"
                disabled={aiWritingBio}
                onClick={async () => {
                  setAiWritingBio(true);
                  setError(null);
                  try {
                    const visible = filterPublicVendorProducts(vendor.products);
                    const source = visible.length > 0 ? visible : vendor.products || [];
                    const menuItems = source.map((p) => p.name).filter(Boolean).slice(0, 12);
                    const dietaryTags = Array.from(
                      new Set(
                        source.flatMap((p) => (Array.isArray(p.dietaryTags) ? p.dietaryTags : []))
                      )
                    ).slice(0, 8);
                    const deliveryParts: string[] = [];
                    if (vendor.orderingConfig?.deliveryEnabled !== false)
                      deliveryParts.push('local delivery');
                    if (vendor.orderingConfig?.pickupEnabled !== false)
                      deliveryParts.push('self-pickup');
                    const result = await generateStoreBioWithAi({
                      vendorName: vendor.name,
                      category: vendor.category,
                      extraCategories: vendor.extraCategories,
                      area: vendor.area,
                      city: vendor.city,
                      serviceAreas: getSpecificServiceAreas(vendor),
                      menuItems,
                      dietaryTags,
                      deliverySummary:
                        deliveryParts.length > 0 ? deliveryParts.join(' & ') : undefined,
                      existingNotes:
                        bioDraft.trim() && !isBoilerplateDescription(bioDraft)
                          ? bioDraft.trim()
                          : undefined,
                    });
                    if (result.description) {
                      setBioDraft(result.description);
                    }
                  } catch (err) {
                    setError(
                      err instanceof Error
                        ? err.message
                        : 'AI Bio Writer could not draft copy right now.'
                    );
                  } finally {
                    setAiWritingBio(false);
                  }
                }}
                className="inline-flex cursor-pointer items-center gap-1.5 rounded-lg border border-brand bg-brand/10 px-2.5 py-1 text-[11px] font-bold text-brand transition-colors hover:bg-brand hover:text-brand-foreground disabled:opacity-50"
              >
                {aiWritingBio ? (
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
              rows={3}
              value={bioDraft}
              onChange={(e) => {
                setBioDraft(e.target.value);
                setError(null);
              }}
              placeholder={`Describe ${vendor.name}'s real specialties, baking style, or event services (at least 25 characters)...`}
              className="w-full rounded-xl border border-border bg-background px-3 py-2 text-xs font-medium text-foreground focus:border-brand focus:outline-none"
            />
            <div className="flex items-center justify-between text-[11px]">
              <span
                className={
                  bioIsReady
                    ? 'font-semibold text-emerald-700 dark:text-emerald-400'
                    : 'font-medium text-muted-foreground'
                }
              >
                {bioIsReady
                  ? '✓ Looks unique and ready to save'
                  : 'Write at least 25 characters about this specific vendor'}
              </span>
              <span className="font-mono text-muted-foreground">{bioDraft.trim().length} chars</span>
            </div>
          </div>
        )}

        {fieldKey === 'ownerProfile' && (
          <div className="flex flex-col gap-4 sm:flex-row sm:items-center">
            <div className="flex items-center gap-3 shrink-0">
              {ownerPhotoDraft ? (
                <img
                  src={ownerPhotoDraft}
                  alt={ownerNameDraft || `${vendor.name} owner`}
                  className="size-16 rounded-full border-2 border-brand/40 object-cover shadow-xs"
                />
              ) : (
                <div className="flex size-16 items-center justify-center rounded-full border border-dashed border-border bg-background text-muted-foreground">
                  <UserRound className="size-7" aria-hidden="true" />
                </div>
              )}
              <div className="flex flex-col gap-1.5">
                <label className="inline-flex cursor-pointer items-center gap-1.5 rounded-xl border border-border bg-background px-3 py-1.5 text-xs font-bold text-foreground hover:border-brand hover:text-brand">
                  {uploadingPhoto ? (
                    <Loader2 className="size-3.5 animate-spin" aria-hidden="true" />
                  ) : (
                    <Camera className="size-3.5" aria-hidden="true" />
                  )}
                  {ownerPhotoDraft ? 'Change Photo' : 'Upload Photo'}
                  <input
                    type="file"
                    accept="image/*"
                    onChange={(e) => void handleOwnerPhotoUpload(e)}
                    className="hidden"
                  />
                </label>
                {ownerPhotoDraft && (
                  <button
                    type="button"
                    onClick={() => setOwnerPhotoDraft('')}
                    className="inline-flex cursor-pointer items-center gap-1 text-[11px] font-semibold text-rose-600 hover:underline dark:text-rose-400"
                  >
                    <Trash2 className="size-3" aria-hidden="true" />
                    Remove photo
                  </button>
                )}
              </div>
            </div>

            <label className="block flex-1 min-w-0">
              <span className="mb-1 block text-xs font-bold text-foreground">
                {vendor.marketplace === 'party' ? 'Owner / Founder Name' : 'Baker / Owner Name'}
              </span>
              <input
                type="text"
                maxLength={80}
                value={ownerNameDraft}
                onChange={(e) => {
                  setOwnerNameDraft(e.target.value);
                  setError(null);
                }}
                placeholder={
                  vendor.marketplace === 'party'
                    ? 'e.g. Rahul Verma (Founder)'
                    : 'e.g. Priya Sharma (Home Baker)'
                }
                className="w-full rounded-xl border border-border bg-background px-3 py-2 text-sm font-medium text-foreground focus:border-brand focus:outline-none"
              />
              <span className="mt-1 block text-[11px] text-muted-foreground">
                Leave blank if the baker prefers to stay private.
              </span>
            </label>
          </div>
        )}
      </div>

      {error && (
        <p className="mt-3 rounded-xl border border-rose-500/30 bg-rose-500/10 px-3 py-2 text-xs font-semibold text-rose-700 dark:text-rose-300">
          {error}
        </p>
      )}

      {/* Action Row */}
      <div className="mt-4 flex flex-wrap items-center justify-between gap-2 border-t border-border/70 pt-3">
        <button
          type="button"
          onClick={onOpenFullEditor}
          className="inline-flex cursor-pointer items-center gap-1 text-xs font-semibold text-muted-foreground hover:text-brand"
        >
          <Edit3 className="size-3.5" aria-hidden="true" />
          Open full storefront editor
        </button>

        <div className="flex flex-wrap items-center gap-2">
          <button
            type="button"
            onClick={onClose}
            disabled={saving}
            className="cursor-pointer rounded-xl border border-border bg-background px-3 py-2 text-xs font-semibold text-foreground hover:bg-muted disabled:opacity-50"
          >
            Cancel
          </button>

          {!(fieldKey === 'dietaryTags' && draftProducts.length === 0) && (
            <>
              <button
                type="button"
                onClick={() => handleSave(false)}
                disabled={saving}
                className="inline-flex cursor-pointer items-center gap-1.5 rounded-xl bg-brand px-4 py-2 text-xs font-bold text-brand-foreground hover:bg-brand-hover disabled:opacity-60"
              >
                {saving ? (
                  <Loader2 className="size-3.5 animate-spin" aria-hidden="true" />
                ) : (
                  <Check className="size-3.5" aria-hidden="true" />
                )}
                Save Fix
              </button>

              {nextMissingKey && (
                <button
                  type="button"
                  onClick={() => handleSave(true)}
                  disabled={saving}
                  className="inline-flex cursor-pointer items-center gap-1.5 rounded-xl bg-foreground px-3.5 py-2 text-xs font-bold text-background hover:opacity-90 disabled:opacity-60"
                  title="Save this fix and jump directly to the next missing item on this store"
                >
                  Save &amp; Next Missing
                  <ArrowRight className="size-3.5" aria-hidden="true" />
                </button>
              )}
            </>
          )}

          {fieldKey === 'dietaryTags' && draftProducts.length === 0 && nextMissingKey && (
            <button
              type="button"
              onClick={() => onJumpToField(nextMissingKey)}
              className="inline-flex cursor-pointer items-center gap-1.5 rounded-xl bg-foreground px-3.5 py-2 text-xs font-bold text-background hover:opacity-90"
            >
              Skip to Next Missing
              <ArrowRight className="size-3.5" aria-hidden="true" />
            </button>
          )}
        </div>
      </div>
    </div>
  );
}

export function AdminDataCompletenessTab({
  vendors,
  onEditVendor,
  onPreviewVendor,
  onToast,
}: AdminDataCompletenessTabProps) {
  const [query, setQuery] = useState('');
  const [filterMode, setFilterMode] = useState<'all' | 'incomplete' | 'complete'>('all');
  const [missingFieldFilter, setMissingFieldFilter] = useState<CompletenessKey | 'all'>('all');
  const [activeFix, setActiveFix] = useState<{
    vendorId: string;
    fieldKey: QuickFixFieldKey;
  } | null>(null);

  const rows = useMemo(() => {
    const activeNonDemo = vendors.filter(
      (v) => !v.isDemo && v.status !== 'paused' && v.status !== 'pending_review'
    );
    return activeNonDemo
      .map((vendor) => ({
        vendor,
        report: computeVendorCompleteness(vendor),
        hasBoilerplate: isBoilerplateDescription(vendor.description),
      }))
      .sort((a, b) => a.report.percent - b.report.percent || a.vendor.name.localeCompare(b.vendor.name));
  }, [vendors]);

  const filtered = useMemo(() => {
    const q = query.trim().toLowerCase();
    return rows.filter(({ vendor, report }) => {
      if (filterMode === 'incomplete' && report.missing.length === 0) return false;
      if (filterMode === 'complete' && report.missing.length > 0) return false;
      if (
        missingFieldFilter !== 'all' &&
        !report.missing.some((m) => m.key === missingFieldFilter)
      ) {
        return false;
      }
      if (!q) return true;
      const utmLabel = (formatUtmBadgeLabel(vendor.utmAttribution) || '').toLowerCase();
      return (
        vendor.name.toLowerCase().includes(q) ||
        vendor.city.toLowerCase().includes(q) ||
        vendor.area.toLowerCase().includes(q) ||
        vendor.category.toLowerCase().includes(q) ||
        utmLabel.includes(q) ||
        report.missing.some((m) => m.label.toLowerCase().includes(q))
      );
    });
  }, [rows, query, filterMode, missingFieldFilter]);

  const summary = useMemo(() => {
    const total = rows.length;
    const fullyComplete = rows.filter((r) => r.report.missing.length === 0).length;
    const avgPercent =
      total > 0 ? Math.round(rows.reduce((sum, r) => sum + r.report.percent, 0) / total) : 0;
    const missingCounts: Record<CompletenessKey, number> = {
      serviceAreas: rows.filter((r) => r.report.missing.some((m) => m.key === 'serviceAreas')).length,
      coordinates: rows.filter((r) => r.report.missing.some((m) => m.key === 'coordinates')).length,
      leadTime: rows.filter((r) => r.report.missing.some((m) => m.key === 'leadTime')).length,
      deliveryFee: rows.filter((r) => r.report.missing.some((m) => m.key === 'deliveryFee')).length,
      minOrder: rows.filter((r) => r.report.missing.some((m) => m.key === 'minOrder')).length,
      dietaryTags: rows.filter((r) => r.report.missing.some((m) => m.key === 'dietaryTags')).length,
      description: rows.filter((r) => r.report.missing.some((m) => m.key === 'description')).length,
    };
    return { total, fullyComplete, avgPercent, missingCounts };
  }, [rows]);

  const openQuickFix = (vendorId: string, fieldKey: QuickFixFieldKey) => {
    setActiveFix((prev) =>
      prev && prev.vendorId === vendorId && prev.fieldKey === fieldKey
        ? null
        : { vendorId, fieldKey }
    );
  };

  return (
    <div className="space-y-5">
      <div className="rounded-2xl border border-border bg-card p-4 sm:p-5">
        <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
          <div>
            <h3 className="text-base font-extrabold text-foreground">
              Vendor Data Completeness Checklist
            </h3>
            <p className="mt-0.5 text-xs text-muted-foreground">
              Click any yellow box on a store to fix that exact item right away. Confirm real
              details with each vendor before saving.
            </p>
          </div>
          <div className="flex items-center gap-3 shrink-0">
            <div className="rounded-xl border border-border bg-muted/40 px-3 py-2 text-center">
              <p className="font-mono text-lg font-extrabold text-foreground tabular-nums">
                {summary.fullyComplete}/{summary.total}
              </p>
              <p className="text-[10px] font-semibold uppercase tracking-wide text-muted-foreground">
                100% Complete
              </p>
            </div>
            <div className="rounded-xl border border-brand-border bg-brand-soft px-3 py-2 text-center">
              <p className="font-mono text-lg font-extrabold text-brand tabular-nums">
                {summary.avgPercent}%
              </p>
              <p className="text-[10px] font-semibold uppercase tracking-wide text-brand">
                Avg Score
              </p>
            </div>
          </div>
        </div>

        {/* Clickable Missing Field Filter Counters */}
        <div className="mt-4 grid grid-cols-2 gap-2 sm:grid-cols-4 lg:grid-cols-7">
          {(
            [
              { key: 'serviceAreas', label: 'Delivery Areas', count: summary.missingCounts.serviceAreas },
              { key: 'coordinates', label: 'Exact Map Pin', count: summary.missingCounts.coordinates },
              { key: 'leadTime', label: 'Lead Time', count: summary.missingCounts.leadTime },
              { key: 'deliveryFee', label: 'Delivery Fee', count: summary.missingCounts.deliveryFee },
              { key: 'minOrder', label: 'Min Order', count: summary.missingCounts.minOrder },
              { key: 'dietaryTags', label: 'Veg / Eggless', count: summary.missingCounts.dietaryTags },
              { key: 'description', label: 'Unique Bio', count: summary.missingCounts.description },
            ] as const
          ).map((item) => {
            const isSelected = missingFieldFilter === item.key;
            return (
              <button
                key={item.key}
                type="button"
                onClick={() =>
                  setMissingFieldFilter((prev) => (prev === item.key ? 'all' : item.key))
                }
                className={`cursor-pointer rounded-xl border px-2.5 py-2 text-center transition-all ${
                  isSelected
                    ? 'border-brand bg-brand text-brand-foreground shadow-xs ring-2 ring-brand/25'
                    : item.count > 0
                      ? 'border-amber-500/35 bg-amber-500/10 hover:border-brand/60'
                      : 'border-emerald-500/35 bg-emerald-500/10 hover:border-emerald-500/60'
                }`}
                title={`Filter stores missing ${item.label}`}
              >
                <p
                  className={`font-mono text-sm font-extrabold tabular-nums ${
                    isSelected ? 'text-brand-foreground' : 'text-foreground'
                  }`}
                >
                  {item.count}
                </p>
                <p
                  className={`text-[10px] font-semibold ${
                    isSelected ? 'text-brand-foreground/90' : 'text-muted-foreground'
                  }`}
                >
                  missing {item.label}
                </p>
              </button>
            );
          })}
        </div>
        {missingFieldFilter !== 'all' && (
          <div className="mt-2.5 flex items-center justify-between rounded-xl bg-brand-soft/40 px-3 py-1.5 text-xs">
            <span className="font-semibold text-foreground">
              Showing stores missing this field ({filtered.length})
            </span>
            <button
              type="button"
              onClick={() => setMissingFieldFilter('all')}
              className="cursor-pointer font-bold text-brand hover:underline"
            >
              Show all fields
            </button>
          </div>
        )}
      </div>

      {/* Filter & Search Bar */}
      <div className="flex flex-col gap-2.5 sm:flex-row sm:items-center sm:justify-between">
        <div className="relative flex-1 max-w-md">
          <Search
            className="pointer-events-none absolute left-3 top-1/2 size-4 -translate-y-1/2 text-muted-foreground"
            aria-hidden="true"
          />
          <input
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            placeholder="Search vendor name, area, category, or missing field…"
            className="w-full rounded-xl border border-border bg-background py-2 pl-9 pr-3 text-xs font-medium text-foreground focus:border-brand focus:outline-none"
          />
        </div>
        <div className="flex items-center gap-1.5 rounded-xl border border-border bg-muted/50 p-1">
          {(
            [
              { id: 'all', label: `All (${rows.length})` },
              {
                id: 'incomplete',
                label: `Needs Data (${rows.filter((r) => r.report.missing.length > 0).length})`,
              },
              { id: 'complete', label: `Complete (${summary.fullyComplete})` },
            ] as const
          ).map((opt) => (
            <button
              key={opt.id}
              type="button"
              onClick={() => setFilterMode(opt.id)}
              className={`cursor-pointer rounded-lg px-3 py-1.5 text-xs font-bold transition-colors ${
                filterMode === opt.id
                  ? 'bg-background text-foreground shadow-xs'
                  : 'text-muted-foreground hover:text-foreground'
              }`}
            >
              {opt.label}
            </button>
          ))}
        </div>
      </div>

      {/* Vendor Checklist Cards */}
      {filtered.length === 0 ? (
        <div className="rounded-2xl border border-dashed border-border bg-card p-8 text-center text-xs text-muted-foreground">
          No active vendors match the current filter.
        </div>
      ) : (
        <div className="space-y-3">
          {filtered.map(({ vendor, report, hasBoilerplate }) => {
            const areaDisplay = normalizeLocationDisplay(vendor.area || '');
            const cityDisplay = normalizeLocationDisplay(vendor.city || 'Hyderabad');
            const isComplete = report.missing.length === 0;
            const isVendorFixing = activeFix?.vendorId === vendor.id;
            const currentFixKey = isVendorFixing ? activeFix.fieldKey : null;
            const firstMissingKey = report.missing[0]?.key ?? null;

            const nextMissingKey = currentFixKey
              ? report.missing.find((m) => m.key !== currentFixKey)?.key ?? null
              : null;

            return (
              <div
                key={vendor.id}
                className="rounded-2xl border border-border bg-card p-4 shadow-xs"
              >
                <div className="flex flex-col gap-3 sm:flex-row sm:items-start sm:justify-between">
                  <div className="min-w-0">
                    <div className="flex flex-wrap items-center gap-2">
                      <h4 className="text-sm font-extrabold text-foreground">{vendor.name}</h4>
                      <span className="rounded-md bg-muted px-2 py-0.5 text-[11px] font-semibold text-muted-foreground">
                        {vendor.category}
                      </span>
                      <span
                        className={`rounded-md px-2 py-0.5 font-mono text-[11px] font-extrabold tabular-nums ${
                          isComplete
                            ? 'bg-emerald-500/15 text-emerald-700 dark:text-emerald-300'
                            : report.percent >= 50
                              ? 'bg-amber-500/15 text-amber-800 dark:text-amber-300'
                              : 'bg-rose-500/15 text-rose-700 dark:text-rose-300'
                        }`}
                      >
                        {report.score}/{report.total} ({report.percent}%)
                      </span>
                      {hasBoilerplate && (
                        <span className="inline-flex items-center gap-1 rounded-md bg-rose-500/10 px-2 py-0.5 text-[10px] font-bold text-rose-700 dark:text-rose-300">
                          <AlertTriangle className="size-3" aria-hidden="true" />
                          Templated / Missing Bio
                        </span>
                      )}
                      {formatUtmBadgeLabel(vendor.utmAttribution) && (
                        <span className="rounded-md bg-sky-500/15 px-2 py-0.5 font-mono text-[10px] font-bold text-sky-800 dark:text-sky-300">
                          Source: {formatUtmBadgeLabel(vendor.utmAttribution)}
                        </span>
                      )}
                    </div>
                    <p className="mt-1 text-xs text-muted-foreground">
                      {areaDisplay && areaDisplay.toLowerCase() !== cityDisplay.toLowerCase()
                        ? `${areaDisplay}, ${cityDisplay}`
                        : cityDisplay}{' '}
                      · {vendor.products.length}{' '}
                      {vendor.products.length === 1 ? 'product' : 'products'} ·{' '}
                      <span className="font-mono">/v/{vendor.slug}</span>
                    </p>
                  </div>

                  <div className="flex shrink-0 flex-wrap items-center gap-2">
                    {firstMissingKey && (
                      <button
                        type="button"
                        onClick={() => openQuickFix(vendor.id, firstMissingKey)}
                        className="inline-flex cursor-pointer items-center gap-1.5 rounded-xl bg-brand px-3.5 py-2 text-xs font-bold text-brand-foreground hover:bg-brand-hover"
                      >
                        <Sparkles className="size-3.5" aria-hidden="true" />
                        Quick Fix ({report.missing.length} left)
                      </button>
                    )}
                    <button
                      type="button"
                      onClick={() => onEditVendor(vendor)}
                      className="inline-flex cursor-pointer items-center gap-1.5 rounded-xl border border-border bg-background px-3 py-2 text-xs font-semibold text-foreground hover:border-brand hover:text-brand"
                    >
                      <Edit3 className="size-3.5" aria-hidden="true" />
                      Full Editor
                    </button>
                    <button
                      type="button"
                      onClick={() => onPreviewVendor(vendor)}
                      className="inline-flex cursor-pointer items-center gap-1 rounded-xl border border-border bg-background px-3 py-2 text-xs font-semibold text-foreground hover:border-brand hover:text-brand"
                    >
                      <ExternalLink className="size-3.5" aria-hidden="true" />
                      View
                    </button>
                  </div>
                </div>

                {/* Clickable Per-field Checklist Grid */}
                <div className="mt-3 grid grid-cols-1 gap-2 border-t border-border pt-3 sm:grid-cols-2 lg:grid-cols-4">
                  {report.checks.map((check) => {
                    const isActive = currentFixKey === check.key;
                    const completedSummary = check.complete
                      ? getCompletedSummary(vendor, check.key)
                      : null;

                    return (
                      <button
                        key={check.key}
                        type="button"
                        onClick={() => openQuickFix(vendor.id, check.key)}
                        title={
                          check.complete
                            ? `Click to edit ${check.label}`
                            : `Click to fix ${check.label}`
                        }
                        className={`group flex cursor-pointer items-start gap-2 rounded-xl border px-3 py-2.5 text-left text-xs transition-all ${
                          isActive
                            ? 'border-brand bg-brand/10 ring-2 ring-brand/30 text-foreground'
                            : check.complete
                              ? 'border-emerald-500/25 bg-emerald-500/5 text-foreground hover:border-emerald-500/50 hover:bg-emerald-500/10'
                              : 'border-amber-500/40 bg-amber-500/10 text-foreground hover:border-brand hover:bg-brand-soft/40 hover:shadow-xs'
                        }`}
                      >
                        {check.complete ? (
                          <CheckCircle2
                            className="mt-0.5 size-3.5 shrink-0 text-emerald-600 dark:text-emerald-400"
                            aria-hidden="true"
                          />
                        ) : (
                          <XCircle
                            className="mt-0.5 size-3.5 shrink-0 text-amber-600 dark:text-amber-400"
                            aria-hidden="true"
                          />
                        )}
                        <div className="min-w-0 flex-1">
                          <p className="font-bold leading-snug">{check.label}</p>
                          {check.complete ? (
                            <p className="mt-0.5 truncate text-[11px] font-medium text-emerald-700/80 dark:text-emerald-300/80">
                              {completedSummary || 'Confirmed'} ·{' '}
                              <span className="underline decoration-dotted">Edit</span>
                            </p>
                          ) : (
                            <>
                              <p className="mt-0.5 text-[11px] leading-snug text-muted-foreground">
                                {check.hint}
                              </p>
                              <p className="mt-1.5 inline-flex items-center gap-1 text-[11px] font-extrabold text-brand group-hover:translate-x-0.5 transition-transform">
                                {isActive ? 'Editing below…' : 'Click to fix'}
                                <ArrowRight className="size-3" aria-hidden="true" />
                              </p>
                            </>
                          )}
                        </div>
                      </button>
                    );
                  })}

                  {/* Optional Baker / Owner Name & Photo Quick-Fix Tile */}
                  {(() => {
                    const hasOwnerInfo = Boolean(vendor.ownerName?.trim() || vendor.ownerPhoto);
                    const isActive = currentFixKey === 'ownerProfile';
                    return (
                      <button
                        type="button"
                        onClick={() => openQuickFix(vendor.id, 'ownerProfile')}
                        title="Click to add or edit Baker / Owner Name & Photo"
                        className={`group flex cursor-pointer items-start gap-2 rounded-xl border px-3 py-2.5 text-left text-xs transition-all ${
                          isActive
                            ? 'border-brand bg-brand/10 ring-2 ring-brand/30 text-foreground'
                            : hasOwnerInfo
                              ? 'border-emerald-500/25 bg-emerald-500/5 text-foreground hover:border-emerald-500/50 hover:bg-emerald-500/10'
                              : 'border-dashed border-border bg-muted/35 text-foreground hover:border-brand hover:bg-brand-soft/30'
                        }`}
                      >
                        {vendor.ownerPhoto ? (
                          <img
                            src={vendor.ownerPhoto}
                            alt={vendor.ownerName || vendor.name}
                            className="mt-0.5 size-5 shrink-0 rounded-full object-cover ring-1 ring-emerald-500/40"
                          />
                        ) : hasOwnerInfo ? (
                          <CheckCircle2
                            className="mt-0.5 size-3.5 shrink-0 text-emerald-600 dark:text-emerald-400"
                            aria-hidden="true"
                          />
                        ) : (
                          <UserRound
                            className="mt-0.5 size-3.5 shrink-0 text-muted-foreground"
                            aria-hidden="true"
                          />
                        )}
                        <div className="min-w-0 flex-1">
                          <p className="font-bold leading-snug">
                            {vendor.marketplace === 'party' ? 'Owner Name & Photo' : 'Baker / Owner Photo'}
                          </p>
                          {hasOwnerInfo ? (
                            <p className="mt-0.5 truncate text-[11px] font-medium text-emerald-700/80 dark:text-emerald-300/80">
                              {vendor.ownerName?.trim() || 'Photo added'} ·{' '}
                              <span className="underline decoration-dotted">Edit</span>
                            </p>
                          ) : (
                            <>
                              <p className="mt-0.5 text-[11px] leading-snug text-muted-foreground">
                                Optional trust badge shown on cards &amp; storefront.
                              </p>
                              <p className="mt-1.5 inline-flex items-center gap-1 text-[11px] font-extrabold text-brand group-hover:translate-x-0.5 transition-transform">
                                {isActive ? 'Editing below…' : 'Add baker info'}
                                <ArrowRight className="size-3" aria-hidden="true" />
                              </p>
                            </>
                          )}
                        </div>
                      </button>
                    );
                  })()}
                </div>

                {/* Inline Focused Quick-Fix Drawer */}
                {currentFixKey && (
                  <InlineQuickFixPanel
                    vendor={vendor}
                    fieldKey={currentFixKey}
                    nextMissingKey={nextMissingKey}
                    onClose={() => setActiveFix(null)}
                    onJumpToField={(nextKey) =>
                      setActiveFix({ vendorId: vendor.id, fieldKey: nextKey })
                    }
                    onOpenFullEditor={() => onEditVendor(vendor)}
                    onSaved={(msg, jumpToNext) => {
                      onToast?.(msg);
                      if (jumpToNext && nextMissingKey) {
                        setActiveFix({ vendorId: vendor.id, fieldKey: nextMissingKey });
                      } else {
                        setActiveFix(null);
                      }
                    }}
                  />
                )}
              </div>
            );
          })}
        </div>
      )}
    </div>
  );
}
