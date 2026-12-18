import type { User } from 'firebase/auth';
import { auth } from '../firebase';

export type RazorpayBillingCycle = 'monthly' | 'annual';
export type RazorpayPaidPlanTier = 'business' | 'pro';
export type RazorpayPricingTier = 'regular' | 'founding';

export interface RazorpayConfigResponse {
  configured: boolean;
  mode: 'test' | 'live';
  keyId: string | null;
  currency: string;
  plans: {
    monthlyInr: number;
    foundingMonthlyInr?: number;
    foundingVendorLimit?: number;
    foundingSpotsRemaining?: number;
    annualInr: number;
    proMonthlyInr?: number;
    proFoundingMonthlyInr?: number;
    proAnnualInr?: number;
    freeTrialDays?: number;
  };
}

export interface RazorpaySubscriptionRecord {
  subscriptionId: string;
  planId: string;
  shortUrl?: string;
  vendorId: string;
  vendorName: string;
  ownerUid: string;
  customerName: string;
  customerEmail: string;
  customerPhone: string;
  billingCycle: RazorpayBillingCycle;
  pricingTier?: RazorpayPricingTier;
  amountInr: number;
  freeTrialDays?: number;
  trialEndsAt?: string;
  status: string;
  mode: 'test' | 'live';
  razorpayPaymentId?: string;
  nextChargeAt?: string;
  createdAt: string;
  updatedAt: string;
  lastWebhookEvent?: string;
}

export interface VendorRazorpaySubscriptionResponse {
  configured: boolean;
  mode: 'test' | 'live';
  keyId: string | null;
  vendorPlanTier: string;
  monthlyAutoPay: boolean;
  subscription: RazorpaySubscriptionRecord | null;
}

export interface CreateRazorpaySubscriptionInput {
  vendorId: string;
  planTier?: RazorpayPaidPlanTier;
  billingCycle: RazorpayBillingCycle;
  foundingOffer?: boolean;
  freeTrial?: boolean;
  customerName: string;
  customerEmail: string;
  customerPhone: string;
}

export interface CreateRazorpaySubscriptionResponse {
  subscriptionId: string;
  planId: string;
  shortUrl?: string;
  keyId: string;
  status: string;
  mode: 'test' | 'live';
  amountInr: number;
  billingCycle: RazorpayBillingCycle;
  pricingTier?: RazorpayPricingTier;
  freeTrialDays?: number;
  trialEndsAt?: string;
}

export interface VerifyRazorpaySubscriptionResponse {
  subscription: RazorpaySubscriptionRecord;
  status: string;
  activated: boolean;
  vendorId: string;
  message: string;
}

export interface CancelRazorpaySubscriptionResponse {
  subscription: RazorpaySubscriptionRecord;
  status: string;
  message: string;
}

export interface StorefrontRazorpayEligibility {
  razorpayAvailable: boolean;
  configured: boolean;
  mode: 'test' | 'live';
  keyId: string | null;
}

export interface RazorpayOrderItemInput {
  productId: string;
  variantLabel?: string;
  qty: number;
  kind?: 'catalog' | 'custom-box';
  builderSizeId?: 'petite-4' | 'signature-6' | 'grand-9';
  builderItems?: Array<{ id: string; qty: number }>;
}

export interface CreateRazorpayOrderInput {
  source: 'storefront' | 'box_and_bite';
  vendorId?: string;
  vendorName?: string;
  bookingId?: string;
  orderRef?: string;
  items: RazorpayOrderItemInput[];
  fulfillment?: 'delivery' | 'pickup';
  promoCode?: string;
  applyAdvance?: boolean;
  customerName: string;
  customerEmail?: string;
  customerPhone: string;
  note?: string;
}

export interface CreateRazorpayOrderResponse {
  orderId: string;
  razorpayOrderId: string;
  keyId: string;
  amountPaise: number;
  amountInr: number;
  currency: string;
  status: string;
  mode: 'test' | 'live';
}

export interface VerifyRazorpayOrderResponse {
  paid: boolean;
  status: string;
  orderId: string;
  razorpayOrderId: string;
  razorpayPaymentId?: string;
  amountInr: number;
  source: 'storefront' | 'box_and_bite';
  vendorName?: string;
  orderRef?: string;
  message: string;
}

export interface RazorpayOrderCheckoutResult {
  completed?: boolean;
  cancelled?: boolean;
  error?: string;
  razorpay_payment_id?: string;
  razorpay_order_id?: string;
  razorpay_signature?: string;
}

export interface RazorpaySubscriptionCheckoutResult {
  completed?: boolean;
  cancelled?: boolean;
  error?: string;
  razorpay_payment_id?: string;
  razorpay_subscription_id?: string;
  razorpay_signature?: string;
}

interface RazorpayCheckoutInstance {
  open: () => void;
  on: (event: string, handler: (resp: { error?: { description?: string } }) => void) => void;
}

declare global {
  interface Window {
    Razorpay?: new (options: Record<string, unknown>) => RazorpayCheckoutInstance;
  }
}

const RAZORPAY_SDK_URL = 'https://checkout.razorpay.com/v1/checkout.js';
let sdkLoadPromise: Promise<void> | null = null;

export function loadRazorpaySdk(): Promise<void> {
  if (typeof window === 'undefined') {
    return Promise.reject(new Error('Razorpay checkout requires a browser environment.'));
  }
  if (typeof window.Razorpay === 'function') {
    return Promise.resolve();
  }
  if (sdkLoadPromise) {
    return sdkLoadPromise;
  }
  sdkLoadPromise = new Promise<void>((resolve, reject) => {
    const existing = document.querySelector<HTMLScriptElement>(
      `script[src="${RAZORPAY_SDK_URL}"]`
    );
    if (existing) {
      existing.addEventListener('load', () => resolve(), { once: true });
      existing.addEventListener(
        'error',
        () => {
          sdkLoadPromise = null;
          reject(new Error('Failed to load Razorpay Checkout SDK.'));
        },
        { once: true }
      );
      return;
    }

    const script = document.createElement('script');
    script.src = RAZORPAY_SDK_URL;
    script.async = true;
    script.onload = () => resolve();
    script.onerror = () => {
      sdkLoadPromise = null;
      reject(new Error('Failed to load Razorpay Checkout SDK. Check your internet connection.'));
    };
    document.head.appendChild(script);
  });
  return sdkLoadPromise;
}

async function rzpFetch<T>(
  path: string,
  options: {
    method?: 'GET' | 'POST';
    body?: unknown;
    requireAuth?: boolean;
    authUser?: User | null;
    basePath?: string;
  } = {}
): Promise<T> {
  const headers: Record<string, string> = {};
  if (options.body !== undefined) {
    headers['Content-Type'] = 'application/json';
  }
  if (options.requireAuth) {
    const user = options.authUser ?? auth.currentUser;
    if (!user) {
      throw new Error('Please sign in first to manage subscriptions.');
    }
    const token = await user.getIdToken();
    headers.Authorization = `Bearer ${token}`;
  }

  const base = options.basePath || '/api/db/subscriptions/razorpay';
  const res = await fetch(`${base}${path}`, {
    method: options.method || 'GET',
    headers,
    ...(options.body !== undefined ? { body: JSON.stringify(options.body) } : {}),
  });

  const text = await res.text();
  let parsed: Record<string, unknown> = {};
  if (text) {
    try {
      parsed = JSON.parse(text) as Record<string, unknown>;
    } catch {
      parsed = { error: text };
    }
  }

  if (!res.ok) {
    throw new Error(
      typeof parsed.error === 'string' && parsed.error.trim()
        ? parsed.error
        : `Razorpay request failed (${res.status})`
    );
  }

  return parsed as T;
}

export async function getRazorpayConfig(): Promise<RazorpayConfigResponse> {
  return rzpFetch<RazorpayConfigResponse>('/config');
}

export async function getStorefrontRazorpayEligibility(
  vendorId: string
): Promise<StorefrontRazorpayEligibility> {
  return rzpFetch<StorefrontRazorpayEligibility>(
    `/store-eligibility/${encodeURIComponent(vendorId)}`,
    { basePath: '/api/db/payments/razorpay' }
  );
}

export async function createRazorpayOrder(
  input: CreateRazorpayOrderInput
): Promise<CreateRazorpayOrderResponse> {
  return rzpFetch<CreateRazorpayOrderResponse>('/create-order', {
    method: 'POST',
    body: input,
    basePath: '/api/db/payments/razorpay',
  });
}

export async function verifyRazorpayOrder(payload: {
  orderId?: string;
  razorpayOrderId?: string;
  razorpayPaymentId?: string;
  razorpaySignature?: string;
  orderRef?: string;
}): Promise<VerifyRazorpayOrderResponse> {
  return rzpFetch<VerifyRazorpayOrderResponse>('/verify-order', {
    method: 'POST',
    body: payload,
    basePath: '/api/db/payments/razorpay',
    requireAuth: Boolean(auth.currentUser),
  });
}

export async function getVendorRazorpaySubscription(
  vendorId: string,
  authUser?: User | null
): Promise<VendorRazorpaySubscriptionResponse> {
  return rzpFetch<VendorRazorpaySubscriptionResponse>(
    `/vendor/${encodeURIComponent(vendorId)}`,
    { requireAuth: true, authUser }
  );
}

export async function createRazorpaySubscription(
  input: CreateRazorpaySubscriptionInput,
  authUser?: User | null
): Promise<CreateRazorpaySubscriptionResponse> {
  return rzpFetch<CreateRazorpaySubscriptionResponse>('/create', {
    method: 'POST',
    body: input,
    requireAuth: true,
    authUser,
  });
}

export async function verifyRazorpaySubscription(
  payload: {
    subscriptionId: string;
    razorpayPaymentId?: string;
    razorpaySignature?: string;
  },
  authUser?: User | null
): Promise<VerifyRazorpaySubscriptionResponse> {
  return rzpFetch<VerifyRazorpaySubscriptionResponse>('/verify', {
    method: 'POST',
    body: payload,
    requireAuth: true,
    authUser,
  });
}

export async function cancelRazorpaySubscription(
  subscriptionId: string,
  authUser?: User | null
): Promise<CancelRazorpaySubscriptionResponse> {
  return rzpFetch<CancelRazorpaySubscriptionResponse>('/cancel', {
    method: 'POST',
    body: { subscriptionId },
    requireAuth: true,
    authUser,
  });
}

export async function launchRazorpayOrderCheckout(options: {
  keyId: string;
  razorpayOrderId: string;
  amountPaise: number;
  currency?: string;
  name: string;
  description: string;
  customerName?: string;
  customerEmail?: string;
  customerPhone?: string;
}): Promise<RazorpayOrderCheckoutResult> {
  await loadRazorpaySdk();
  if (typeof window.Razorpay !== 'function') {
    throw new Error('Razorpay Checkout SDK did not initialize properly.');
  }

  return new Promise<RazorpayOrderCheckoutResult>((resolve) => {
    let settled = false;
    const finish = (res: RazorpayOrderCheckoutResult) => {
      if (settled) return;
      settled = true;
      resolve(res);
    };

    const rzp = new window.Razorpay!({
      key: options.keyId,
      amount: options.amountPaise,
      currency: options.currency || 'INR',
      name: options.name || 'FindMyBites',
      description: options.description,
      image: `${window.location.origin}/pwa-192x192.png`,
      order_id: options.razorpayOrderId,
      prefill: {
        name: options.customerName || '',
        email: options.customerEmail || '',
        contact: options.customerPhone || '',
      },
      theme: {
        color: '#FF6B35',
      },
      handler: (response: {
        razorpay_payment_id?: string;
        razorpay_order_id?: string;
        razorpay_signature?: string;
      }) => {
        finish({
          completed: true,
          razorpay_payment_id: response.razorpay_payment_id,
          razorpay_order_id: response.razorpay_order_id,
          razorpay_signature: response.razorpay_signature,
        });
      },
      modal: {
        ondismiss: () => {
          finish({ cancelled: true });
        },
      },
    });

    rzp.on('payment.failed', (resp) => {
      finish({
        error: resp?.error?.description || 'Razorpay payment failed. Please try again.',
      });
    });

    rzp.open();
  });
}

export async function launchRazorpaySubscriptionCheckout(options: {
  keyId: string;
  subscriptionId: string;
  name: string;
  description: string;
  customerName?: string;
  customerEmail?: string;
  customerPhone?: string;
}): Promise<RazorpaySubscriptionCheckoutResult> {
  await loadRazorpaySdk();
  if (typeof window.Razorpay !== 'function') {
    throw new Error('Razorpay Checkout SDK did not initialize properly.');
  }

  return new Promise<RazorpaySubscriptionCheckoutResult>((resolve) => {
    let settled = false;
    const finish = (res: RazorpaySubscriptionCheckoutResult) => {
      if (settled) return;
      settled = true;
      resolve(res);
    };

    const rzp = new window.Razorpay!({
      key: options.keyId,
      subscription_id: options.subscriptionId,
      name: options.name || 'FindMyBites',
      description: options.description,
      image: `${window.location.origin}/pwa-192x192.png`,
      prefill: {
        name: options.customerName || '',
        email: options.customerEmail || '',
        contact: options.customerPhone || '',
      },
      theme: {
        color: '#FF6B35',
      },
      handler: (response: {
        razorpay_payment_id?: string;
        razorpay_subscription_id?: string;
        razorpay_signature?: string;
      }) => {
        finish({
          completed: true,
          razorpay_payment_id: response.razorpay_payment_id,
          razorpay_subscription_id: response.razorpay_subscription_id,
          razorpay_signature: response.razorpay_signature,
        });
      },
      modal: {
        ondismiss: () => {
          finish({ cancelled: true });
        },
      },
    });

    rzp.on('payment.failed', (resp) => {
      finish({
        error: resp?.error?.description || 'Razorpay subscription authorization failed. Please try again.',
      });
    });

    rzp.open();
  });
}
