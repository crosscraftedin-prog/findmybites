import type { User } from 'firebase/auth';
import { auth } from '../firebase';

export type CashfreeBillingCycle = 'monthly' | 'annual';

export interface CashfreeConfigResponse {
  configured: boolean;
  mode: 'sandbox' | 'production';
  currency: string;
  plans: {
    monthlyInr: number;
    annualInr: number;
  };
}

export interface CashfreeSubscriptionRecord {
  subscriptionId: string;
  cfSubscriptionId?: string;
  subsSessionId?: string;
  authLink?: string;
  vendorId: string;
  vendorName: string;
  ownerUid: string;
  customerName: string;
  customerEmail: string;
  customerPhone: string;
  billingCycle: CashfreeBillingCycle;
  amountInr: number;
  status: string;
  mode: 'sandbox' | 'production';
  nextScheduleDate?: string;
  createdAt: string;
  updatedAt: string;
  lastWebhookEvent?: string;
}

export interface VendorCashfreeSubscriptionResponse {
  configured: boolean;
  mode: 'sandbox' | 'production';
  vendorPlanTier: string;
  monthlyAutoPay: boolean;
  subscription: CashfreeSubscriptionRecord | null;
}

export interface CreateCashfreeSubscriptionInput {
  vendorId: string;
  billingCycle: CashfreeBillingCycle;
  customerName: string;
  customerEmail: string;
  customerPhone: string;
}

export interface CreateCashfreeSubscriptionResponse {
  subscriptionId: string;
  cfSubscriptionId?: string;
  subsSessionId: string;
  authLink?: string;
  status: string;
  mode: 'sandbox' | 'production';
  amountInr: number;
  billingCycle: CashfreeBillingCycle;
}

export interface VerifyCashfreeSubscriptionResponse {
  subscription: CashfreeSubscriptionRecord;
  status: string;
  activated: boolean;
  vendorId: string;
  message: string;
}

export interface CancelCashfreeSubscriptionResponse {
  subscription: CashfreeSubscriptionRecord;
  status: string;
  message: string;
}

interface CashfreeSdkInstance {
  subscriptionsCheckout: (options: {
    subsSessionId: string;
    redirectTarget?: '_self' | '_blank';
  }) => Promise<{ error?: { message?: string }; redirect?: boolean }>;
  checkout: (options: {
    paymentSessionId: string;
    redirectTarget?: '_modal' | '_self' | '_blank';
  }) => Promise<{
    error?: { message?: string };
    redirect?: boolean;
    paymentDetails?: { paymentMessage?: string };
  }>;
}

export interface StorefrontCashfreeEligibility {
  cashfreeAvailable: boolean;
  configured: boolean;
  mode: 'sandbox' | 'production';
}

export interface CreateCashfreePgOrderInput {
  source: 'storefront' | 'box_and_bite';
  vendorId?: string;
  vendorName?: string;
  bookingId?: string;
  orderRef?: string;
  amountInr: number;
  customerName: string;
  customerEmail?: string;
  customerPhone: string;
  note?: string;
}

export interface CreateCashfreePgOrderResponse {
  orderId: string;
  cfOrderId?: string;
  paymentSessionId: string;
  status: string;
  mode: 'sandbox' | 'production';
  amountInr: number;
}

export interface VerifyCashfreePgOrderResponse {
  paid: boolean;
  status: string;
  orderId: string;
  cfOrderId?: string;
  amountInr: number;
  source: 'storefront' | 'box_and_bite';
  vendorName?: string;
  orderRef?: string;
  message: string;
}

declare global {
  interface Window {
    Cashfree?: (config: { mode: 'sandbox' | 'production' }) => CashfreeSdkInstance;
  }
}

const CASHFREE_SDK_URL = 'https://sdk.cashfree.com/js/v3/cashfree.js';
let sdkLoadPromise: Promise<void> | null = null;

function loadCashfreeSdk(): Promise<void> {
  if (typeof window === 'undefined') {
    return Promise.reject(new Error('Cashfree checkout requires a browser environment.'));
  }
  if (typeof window.Cashfree === 'function') {
    return Promise.resolve();
  }
  if (sdkLoadPromise) {
    return sdkLoadPromise;
  }
  sdkLoadPromise = new Promise<void>((resolve, reject) => {
    const existing = document.querySelector<HTMLScriptElement>(
      `script[src="${CASHFREE_SDK_URL}"]`
    );
    if (existing) {
      existing.addEventListener('load', () => resolve(), { once: true });
      existing.addEventListener(
        'error',
        () => {
          sdkLoadPromise = null;
          reject(new Error('Failed to load Cashfree Checkout SDK.'));
        },
        { once: true }
      );
      return;
    }

    const script = document.createElement('script');
    script.src = CASHFREE_SDK_URL;
    script.async = true;
    script.onload = () => resolve();
    script.onerror = () => {
      sdkLoadPromise = null;
      reject(new Error('Failed to load Cashfree Checkout SDK. Check your internet connection.'));
    };
    document.head.appendChild(script);
  });
  return sdkLoadPromise;
}

async function cfFetch<T>(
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

  const base = options.basePath || '/api/db/subscriptions/cashfree';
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
        : `Cashfree request failed (${res.status})`
    );
  }

  return parsed as T;
}

export async function getCashfreeConfig(): Promise<CashfreeConfigResponse> {
  return cfFetch<CashfreeConfigResponse>('/config');
}

export async function getStorefrontCashfreeEligibility(
  vendorId: string
): Promise<StorefrontCashfreeEligibility> {
  return cfFetch<StorefrontCashfreeEligibility>(
    `/store-eligibility/${encodeURIComponent(vendorId)}`,
    { basePath: '/api/db/payments/cashfree' }
  );
}

export async function createCashfreePgOrder(
  input: CreateCashfreePgOrderInput
): Promise<CreateCashfreePgOrderResponse> {
  return cfFetch<CreateCashfreePgOrderResponse>('/create-order', {
    method: 'POST',
    body: input,
    basePath: '/api/db/payments/cashfree',
  });
}

export async function verifyCashfreePgOrder(
  orderId: string
): Promise<VerifyCashfreePgOrderResponse> {
  return cfFetch<VerifyCashfreePgOrderResponse>('/verify-order', {
    method: 'POST',
    body: { orderId },
    basePath: '/api/db/payments/cashfree',
  });
}

export async function getVendorCashfreeSubscription(
  vendorId: string,
  authUser?: User | null
): Promise<VendorCashfreeSubscriptionResponse> {
  return cfFetch<VendorCashfreeSubscriptionResponse>(
    `/vendor/${encodeURIComponent(vendorId)}`,
    { requireAuth: true, authUser }
  );
}

export async function createCashfreeSubscription(
  input: CreateCashfreeSubscriptionInput,
  authUser?: User | null
): Promise<CreateCashfreeSubscriptionResponse> {
  return cfFetch<CreateCashfreeSubscriptionResponse>('/create', {
    method: 'POST',
    body: input,
    requireAuth: true,
    authUser,
  });
}

export async function verifyCashfreeSubscription(
  subscriptionId: string,
  authUser?: User | null
): Promise<VerifyCashfreeSubscriptionResponse> {
  return cfFetch<VerifyCashfreeSubscriptionResponse>('/verify', {
    method: 'POST',
    body: { subscriptionId },
    requireAuth: true,
    authUser,
  });
}

export async function cancelCashfreeSubscription(
  subscriptionId: string,
  authUser?: User | null
): Promise<CancelCashfreeSubscriptionResponse> {
  return cfFetch<CancelCashfreeSubscriptionResponse>('/cancel', {
    method: 'POST',
    body: { subscriptionId },
    requireAuth: true,
    authUser,
  });
}

export async function launchCashfreeSubscriptionCheckout(
  subsSessionId: string,
  mode: 'sandbox' | 'production'
): Promise<{ error?: string; redirected?: boolean }> {
  await loadCashfreeSdk();
  if (typeof window.Cashfree !== 'function') {
    throw new Error('Cashfree JS SDK did not initialize properly.');
  }
  const cashfree = window.Cashfree({ mode });
  let inIframe = false;
  try {
    inIframe = window.self !== window.top;
  } catch {
    inIframe = true;
  }
  const result = await cashfree.subscriptionsCheckout({
    subsSessionId,
    redirectTarget: inIframe ? '_blank' : '_self',
  });
  if (result?.error) {
    return { error: result.error.message || 'Cashfree checkout could not be opened.' };
  }
  return { redirected: Boolean(result?.redirect) };
}

export async function launchCashfreeOrderCheckout(
  paymentSessionId: string,
  mode: 'sandbox' | 'production'
): Promise<{ error?: string; redirected?: boolean; completed?: boolean; paymentMessage?: string }> {
  await loadCashfreeSdk();
  if (typeof window.Cashfree !== 'function') {
    throw new Error('Cashfree JS SDK did not initialize properly.');
  }
  const cashfree = window.Cashfree({ mode });
  const result = await cashfree.checkout({
    paymentSessionId,
    redirectTarget: '_modal',
  });
  if (result?.error) {
    return { error: result.error.message || 'Cashfree payment was cancelled or failed.' };
  }
  if (result?.redirect) {
    return { redirected: true };
  }
  return {
    completed: true,
    paymentMessage: result?.paymentDetails?.paymentMessage,
  };
}
