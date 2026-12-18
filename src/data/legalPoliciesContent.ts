import {
  DEFAULT_LEAD_RETENTION_DAYS,
  LEAD_POLICY_EFFECTIVE_DATE,
  LEAD_POLICY_VERSION,
} from './leads.ts';
import { getBusinessPlan, getCafeShopPlan } from './vendors.ts';

export const PRIVACY_LEADS_SECTION_ID = 'privacy-quote-requests';
export const PRIVACY_STAMPS_SECTION_ID = 'privacy-stamp-cards';
export const TERMS_VENDOR_LEADS_SECTION_ID = 'terms-vendor-leads';
export const TERMS_STAMP_CARDS_SECTION_ID = 'terms-stamp-cards';

export const STAMP_POLICY_VERSION = '2026-12-15';
export const STAMP_POLICY_EFFECTIVE_DATE = '15 December 2026';

export type LegalPolicyTab = 'about' | 'contact' | 'terms' | 'privacy' | 'refund' | 'shipping';

export const LEGAL_ENTITY_INFO = {
  legalName: 'JOSHUASUSHEEL KUMAR GOWADA',
  brandName: 'FindMyBites',
  sisterBrandName: 'PimpMyParty',
  email: 'hello@findmybites.com',
  supportEmail: 'hello@findmybites.com',
  phoneDisplay: '+91 90526 81374',
  phoneDigits: '919052681374',
  location: 'Hyderabad, Telangana, India',
  website: 'https://www.findmybites.com',
  lastUpdated: 'December 2026',
} as const;

export interface LegalContentParams {
  businessName?: string;
  contactEmail?: string;
  contactPhone?: string;
  grievanceOfficerName?: string;
  grievanceOfficerAddress?: string;
  leadRetentionDays?: number;
  stampRetentionMonths?: number;
}

export interface LegalParagraph {
  lead?: string;
  text: string;
}

export interface LegalSection {
  id?: string;
  heading: string;
  meta?: {
    effectiveDate: string;
    policyVersion: string;
  };
  highlight?: 'neutral' | 'brand';
  paragraphs?: LegalParagraph[];
  bullets?: LegalParagraph[];
}

export interface LegalTabDocument {
  intro: string;
  sections: LegalSection[];
}

export function resolveLegalParams(params: LegalContentParams) {
  const brandName = (params.businessName || '').trim() || LEGAL_ENTITY_INFO.brandName;
  const email = (params.contactEmail || '').trim() || LEGAL_ENTITY_INFO.email;
  const phoneDisplay = (params.contactPhone || '').trim() || LEGAL_ENTITY_INFO.phoneDisplay;
  const phoneDigits = phoneDisplay.replace(/\D/g, '') || LEGAL_ENTITY_INFO.phoneDigits;
  const telHref = `tel:+${phoneDigits.startsWith('91') || phoneDigits.length > 10 ? phoneDigits : `91${phoneDigits}`}`;
  const grievanceName = (params.grievanceOfficerName || '').trim();
  const grievanceAddress = (params.grievanceOfficerAddress || '').trim();
  const leadRetentionDays =
    typeof params.leadRetentionDays === 'number' &&
    Number.isFinite(params.leadRetentionDays) &&
    params.leadRetentionDays > 0
      ? Math.round(params.leadRetentionDays)
      : DEFAULT_LEAD_RETENTION_DAYS;
  const stampRetentionMonths =
    typeof params.stampRetentionMonths === 'number' &&
    Number.isFinite(params.stampRetentionMonths) &&
    params.stampRetentionMonths > 0
      ? Math.round(params.stampRetentionMonths)
      : 12;

  return {
    brandName,
    email,
    phoneDisplay,
    phoneDigits,
    telHref,
    grievanceName,
    grievanceAddress,
    hasGrievanceOfficer: Boolean(grievanceName || grievanceAddress),
    leadRetentionDays,
    stampRetentionMonths,
  };
}

export function buildLegalTabDocument(
  tab: LegalPolicyTab,
  params: LegalContentParams
): LegalTabDocument {
  const ctx = resolveLegalParams(params);
  const businessPlan = getBusinessPlan();
  const cafeShopPlan = getCafeShopPlan();

  const bizMonthly = businessPlan.pricesByCurrency.INR;
  const bizFounding = businessPlan.foundingMonthlyInr ?? 199;
  const bizYearly = businessPlan.yearlyPricesByCurrency.INR.toLocaleString('en-IN');
  const cafeMonthly = cafeShopPlan.pricesByCurrency.INR;
  const cafeFounding = cafeShopPlan.foundingMonthlyInr ?? 249;
  const cafeYearly = cafeShopPlan.yearlyPricesByCurrency.INR.toLocaleString('en-IN');
  const foundingLimit = businessPlan.foundingVendorLimit ?? 50;
  const trialDays = businessPlan.freeTrialDays ?? 30;

  if (tab === 'about') {
    return {
      intro: `${ctx.brandName} (together with ${LEGAL_ENTITY_INFO.sisterBrandName} and curated gifting label BOX & BITE) is a local discovery and storefront platform based in ${LEGAL_ENTITY_INFO.location}.`,
      sections: [
        {
          heading: `Who runs ${ctx.brandName}`,
          paragraphs: [
            {
              text: `${ctx.brandName} and ${LEGAL_ENTITY_INFO.sisterBrandName} are owned and operated by ${LEGAL_ENTITY_INFO.legalName} from ${LEGAL_ENTITY_INFO.location}.`,
            },
          ],
        },
        {
          heading: 'What we do',
          paragraphs: [
            {
              text: `We help customers discover and request quotes from independent home bakers, custom cake makers, cafes, bakeries, caterers, live food counters, decorators, and party vendors. For local businesses, ${ctx.brandName} provides a free one-page online storefront, shareable bio-link, printable QR menu poster, and quote inbox, plus optional paid plans (Business Plan and Cafe & Shop Plan with Digital Stamp Cards).`,
            },
          ],
        },
        {
          heading: 'Where we operate',
          paragraphs: [
            {
              text: 'We are based in Hyderabad, Telangana and are launching across Hyderabad and Secunderabad first, with more Indian cities coming soon.',
            },
          ],
        },
        {
          heading: 'Need help or want to partner with us?',
          paragraphs: [
            {
              text: `Email ${ctx.email} or reach us on phone / WhatsApp at ${ctx.phoneDisplay}.`,
            },
          ],
        },
      ],
    };
  }

  if (tab === 'contact') {
    const sections: LegalSection[] = [
      {
        heading: 'Business & Support Details',
        bullets: [
          {
            lead: 'Registered Merchant / Legal Name',
            text: `${LEGAL_ENTITY_INFO.legalName} (Brands: ${ctx.brandName} & ${LEGAL_ENTITY_INFO.sisterBrandName})`,
          },
          {
            lead: 'Operating Location',
            text: `${LEGAL_ENTITY_INFO.location} · Support Hours: Mon – Sun, 9:00 AM – 9:00 PM IST`,
          },
          {
            lead: 'Phone / WhatsApp Support',
            text: ctx.phoneDisplay,
          },
          {
            lead: 'Official Email Support',
            text: ctx.email,
          },
        ],
      },
    ];
    if (ctx.hasGrievanceOfficer) {
      sections.push({
        heading: 'Grievance Officer',
        paragraphs: [
          {
            text: [ctx.grievanceName, ctx.grievanceAddress].filter(Boolean).join(' — '),
          },
        ],
      });
    }
    return {
      intro: `We are here to help with custom bakery enquiries, curated dessert & gifting boxes, catering inquiries, vendor storefronts, digital stamp cards, and support in Hyderabad.`,
      sections,
    };
  }

  if (tab === 'terms') {
    const complaintParagraphs: LegalParagraph[] = [
      {
        text: `If you have a complaint, dispute, or support issue, contact ${LEGAL_ENTITY_INFO.legalName} by email at ${ctx.email} or by phone / WhatsApp at ${ctx.phoneDisplay}.`,
      },
    ];
    if (ctx.hasGrievanceOfficer) {
      complaintParagraphs.push({
        lead: 'Grievance Officer',
        text: [ctx.grievanceName, ctx.grievanceAddress].filter(Boolean).join(' — '),
      });
    }
    complaintParagraphs.push({
      text: 'These Terms are governed by the laws of India, with courts in Hyderabad, Telangana having jurisdiction.',
    });

    return {
      intro: `Welcome to ${ctx.brandName} and ${LEGAL_ENTITY_INFO.sisterBrandName} (${LEGAL_ENTITY_INFO.website}), owned and operated by ${LEGAL_ENTITY_INFO.legalName} in ${LEGAL_ENTITY_INFO.location}. By browsing the platform, requesting quotes, joining a shop's stamp card, ordering curated boxes, or listing a vendor storefront, you agree to these Terms & Conditions.`,
      sections: [
        {
          heading: '1. Services Provided & Marketplace Role',
          paragraphs: [
            {
              text: `${ctx.brandName} and ${LEGAL_ENTITY_INFO.sisterBrandName} provide (a) online storefront listings, quote-request tools, Business Plan storefront features, and Cafe & Shop Plan Digital Stamp Cards for independent local home bakers, cafes, bakeries, caterers, and event vendors, and (b) curated corporate gifting hampers offered under ${ctx.brandName}'s BOX & BITE label.`,
            },
            {
              lead: 'Independent vendors and marketplace role',
              text: `${ctx.brandName} connects customers with independent vendors. Each vendor operates their own business and is solely responsible for their products, food preparation, ingredients, licensing, pricing, stamp card rewards, services, and delivery. ${ctx.brandName} does not bake, cook, decorate, or deliver independent vendor orders.`,
            },
          ],
        },
        {
          heading: '2. Pricing & Payments',
          paragraphs: [
            {
              text: `All prices are listed in Indian Rupees (INR) unless otherwise displayed. When online plan payments are switched off, current bookings, corporate gifting orders, and vendor plan requests are confirmed directly over WhatsApp or UPI. When online payments are live, online payments and vendor subscriptions are processed through Razorpay (UPI, Cards, NetBanking), and ${ctx.brandName} does not store your raw card or UPI PIN details.`,
            },
          ],
        },
        {
          heading: '3. Vendor Storefront Plans & Online Checkout Commission',
          paragraphs: [
            {
              lead: 'Three vendor plans',
              text: `${ctx.brandName} offers: (a) Free Plan at ₹0 forever (one-page storefront, bio-link, printable QR menu poster, up to 10 products, and quote inbox); (b) Business Plan for home bakers, caterers, private chefs, and event teams at ₹${bizMonthly}/month (Founding price: ₹${bizFounding}/month) or ₹${bizYearly}/year (2 months free), with a ${trialDays}-day free trial on a store's first paid subscription; and (c) Cafe & Shop Plan for cafes, restaurants, bakeries, and walk-in shops at ₹${cafeMonthly}/month (Founding price: ₹${cafeFounding}/month) or ₹${cafeYearly}/year (2 months free), with a ${trialDays}-day free trial on a store's first paid subscription, including everything in Business Plan plus Digital Stamp Cards & a printable Counter QR Standee.`,
            },
            {
              lead: 'Shared 50-store Founding offer',
              text: `The Founding monthly prices (₹${bizFounding}/month for Business Plan and ₹${cafeFounding}/month for Cafe & Shop Plan) are limited to the first ${foundingLimit} paid stores in total, shared across both Business and Cafe & Shop plans. The Founding price stays in effect only for as long as that subscription remains active; if the subscription is cancelled or lapses, regular pricing applies on re-signup. Unpaid Founding slot reservations expire automatically after 30 minutes.`,
            },
            {
              lead: 'Online checkout commission',
              text: `If online checkout launches on ${ctx.brandName}, a commission at the rate shown in the Vendor Dashboard will apply to orders paid through ${ctx.brandName}. We will give vendors at least 15 days' advance notice before any commission rate change takes effect.`,
            },
          ],
        },
        {
          heading: '4. Food Allergens & Custom Orders',
          paragraphs: [
            {
              text: 'Bakery, catering, cafe, and dessert items are freshly prepared in kitchens that may handle nuts, dairy, gluten, soy, and egg products. Customers must confirm dietary preferences (such as 100% eggless or nut-free) directly with the vendor before placing an order.',
            },
          ],
        },
        {
          heading: '5. Minimum Age, Reviews & User Content',
          paragraphs: [
            {
              lead: 'Minimum age',
              text: `You must be at least 18 years old to create an account, list a vendor storefront, place an order, submit a quote request, or join a shop's stamp card on ${ctx.brandName}.`,
            },
            {
              lead: 'Reviews and user content',
              text: 'Any reviews, photos, listings, or messages you submit must be genuine, respectful, and accurate. We may remove content or suspend accounts that break these rules or appear abusive, spammy, misleading, or unlawful.',
            },
          ],
        },
        {
          id: TERMS_VENDOR_LEADS_SECTION_ID,
          heading: '6. Vendor responsibilities for leads',
          paragraphs: [
            {
              text: `Once ${ctx.brandName} has passed a customer's quote request ("lead") to a vendor, the vendor must reply within a reasonable time and accept or decline the request promptly. Vendors must keep customer details confidential and use them only to respond to that specific request. Vendors must not misuse leads, share customer contact details with anyone else, add customers to marketing or broadcast lists without permission, or submit false spam reports.`,
            },
            {
              text: `For customers: ${ctx.brandName} reviews each quote request and passes it to one or more suitable vendors (at most three in total). A vendor sees your phone number only after accepting. Each independent vendor is responsible for the quotes, food, products, delivery, and services they provide, as stated elsewhere in these Terms.`,
            },
          ],
        },
        {
          id: TERMS_STAMP_CARDS_SECTION_ID,
          heading: '7. Stamp cards',
          paragraphs: [
            {
              lead: 'Shop responsibility for rewards',
              text: `Each independent shop creates and runs its own stamp card and is solely responsible for honouring and fulfilling its stated rewards. ${ctx.brandName} provides the stamp card software tool only and does not guarantee any shop's rewards.`,
            },
            {
              lead: 'Rule changes, pauses & ending a card',
              text: 'A shop may edit its card name, reward description, cooldown, daily limit, or stamps required (a shop cannot lower the stamps required below any existing customer’s current stamp count), or pause or end its stamp card.',
            },
            {
              lead: 'When a shop’s plan pauses',
              text: 'If a shop’s Cafe & Shop Plan subscription is overdue, stamping continues during a 7-day grace window measured from the end of the shop’s billing or trial period. After that 7-day window, adding new stamps and new customer sign-ups pause until the plan is renewed, while existing customers can still open their saved personal card link to view their saved stamps and ask the shop to redeem earned rewards or delete their record.',
            },
            {
              lead: 'Minimum age',
              text: 'You must be at least 18 years old to join a shop’s stamp card.',
            },
          ],
        },
        {
          heading: '8. Contact for Complaints & Governing Law',
          paragraphs: complaintParagraphs,
        },
      ],
    };
  }

  if (tab === 'privacy') {
    const complaintParagraphs: LegalParagraph[] = [
      {
        text: `If you have a privacy question or complaint, email ${ctx.email} or contact us on phone / WhatsApp at ${ctx.phoneDisplay}.`,
      },
    ];
    if (ctx.hasGrievanceOfficer) {
      complaintParagraphs.push({
        lead: 'Grievance Officer',
        text: [ctx.grievanceName, ctx.grievanceAddress].filter(Boolean).join(' — '),
      });
    }

    return {
      intro: `${LEGAL_ENTITY_INFO.legalName} ("${ctx.brandName}" and "${LEGAL_ENTITY_INFO.sisterBrandName}") respects your privacy. We collect only the personal details needed to run storefronts, pass on quote requests and orders, run digital stamp cards, and provide support, and we handle that information carefully.`,
      sections: [
        {
          heading: '1. Information We Collect',
          paragraphs: [
            {
              text: 'We collect information you provide directly when creating an account, listing a storefront, requesting a quote, joining a shop’s stamp card, or placing an order: name, email address, phone/WhatsApp number, delivery address or locality, and order or event details.',
            },
          ],
        },
        {
          heading: '2. How We Use Information',
          paragraphs: [
            {
              text: 'Your information is used to pass enquiries to vendors, coordinate orders and delivery slots, operate vendor storefronts, plan requests, and stamp cards, and provide support. Order and booking confirmations are shared directly over WhatsApp (and by email once enabled).',
            },
          ],
        },
        {
          heading: '3. Payment Details',
          paragraphs: [
            {
              text: 'When online payments and subscriptions are active, payments are processed through Razorpay. We only store non-sensitive payment references (such as a subscription ID, order ID, or payment reference) for verification, billing status, and refund handling, never your raw card or UPI PIN details.',
            },
          ],
        },
        {
          heading: '4. Cookies and Local Storage',
          paragraphs: [
            {
              text: `We use browser cookies and local storage to keep you signed in, remember saved items and preferences, save your personal stamp card link in your browser so you can reopen it quickly, and cache app data so ${ctx.brandName} loads faster. You can clear cookies and site data in your browser settings at any time, though doing so may sign you out or remove saved card shortcuts.`,
            },
          ],
        },
        {
          heading: '5. Data Sharing & Deletion',
          paragraphs: [
            {
              text: `We do not sell your personal data. For direct orders, information is shared with the vendor you order from and delivery partners when needed for fulfilment. For quote requests, ${ctx.brandName} reviews each request and passes it to one or more suitable vendors (at most three in total), as explained in Section 6 below. We also use service providers that host and secure the platform. To request data deletion or corrections, email ${ctx.email}.`,
            },
          ],
        },
        {
          id: PRIVACY_LEADS_SECTION_ID,
          heading: '6. Quote requests (leads)',
          highlight: 'neutral',
          meta: {
            effectiveDate: LEAD_POLICY_EFFECTIVE_DATE,
            policyVersion: LEAD_POLICY_VERSION,
          },
          paragraphs: [
            {
              lead: 'Who we are',
              text: `${ctx.brandName} is operated by ${LEGAL_ENTITY_INFO.legalName} in ${LEGAL_ENTITY_INFO.location}.`,
            },
            {
              lead: 'What we collect',
              text: 'When you tap Get quote, we collect your name, phone number, what you need, the date you need it, your locality or city, any optional budget and notes you choose to add, and the time you agreed to this policy (along with the policy version).',
            },
            {
              lead: 'Why we collect it',
              text: `We use these details to review your request and pass it to one or more suitable vendors so they can reply to you, to improve ${ctx.brandName}, and to prevent spam and abuse.`,
            },
            {
              lead: 'Who sees your details',
              text: `${ctx.brandName} reviews each request and passes it to one or more suitable vendors (at most three in total); a vendor sees your phone number only after accepting; ${ctx.brandName} admins can see lead details to review and match requests, and each time an admin views full contact details that access is logged.`,
            },
            {
              lead: 'Service providers',
              text: "We store and process this information with service providers that host and secure our service (for example, database and login providers). Our team may also receive limited, non-sensitive alerts (such as a reference number, item, date, and locality) through messaging or email services we use. If a vendor replies through WhatsApp or a phone call, that service's own terms apply.",
            },
            {
              lead: 'How long we keep it',
              text: `We keep personal details in quote requests for ${ctx.leadRetentionDays} days, then remove them. You can ask us to delete your details earlier at any time by contacting us.`,
            },
            {
              lead: 'What deletion means',
              text: `If you ask us to delete your details, we remove them from ${ctx.brandName}, but a vendor who already accepted your request may still hold your number. Vendors must delete it when you ask, and you can ask us to pass the request on.`,
            },
            {
              lead: 'Your choices',
              text: 'You can ask us to correct your details or withdraw your consent, and we will respond as soon as reasonably possible.',
            },
            {
              lead: "Vendors' own duties",
              text: 'Vendors must use your details only to respond to that request. They must not share your details with others, add you to marketing lists without your consent, or contact you through other channels for unrelated offers.',
            },
            {
              lead: 'Spam and safety',
              text: 'We may use phone number checks, duplicate-request checks, and rate limits to prevent abuse and keep the platform safe.',
            },
            {
              lead: 'Contact us about your data',
              text: `For questions, corrections, withdrawing consent, or asking us to delete your lead details earlier, email ${ctx.email} or contact us on ${ctx.phoneDisplay}.`,
            },
          ],
        },
        {
          id: PRIVACY_STAMPS_SECTION_ID,
          heading: '7. Stamp cards',
          highlight: 'brand',
          meta: {
            effectiveDate: STAMP_POLICY_EFFECTIVE_DATE,
            policyVersion: STAMP_POLICY_VERSION,
          },
          paragraphs: [
            {
              lead: 'What we collect & how it is hashed',
              text: 'When you join a shop’s stamp card, we collect your optional name, your 10-digit Indian mobile number, your stamp and reward history, and the time you agreed to join (together with this policy version). Your mobile number, your personal card link token, and abuse-protection / rate-limit records (including IP-based rate-limit checks) are stored as one-way cryptographic hashes. Only the hash and the last 4 digits of your mobile number are stored in the stamp card table — plain mobile numbers are not stored there.',
            },
            {
              lead: 'Saved in your browser',
              text: 'After you join, your personal card link (/c/...) is saved in your browser’s local storage on that device so you can reopen your card quickly without installing an app or signing in. Clearing site data in your browser removes that saved shortcut, and the shop cashier can generate a fresh link for you if needed.',
            },
            {
              lead: 'Why we collect it',
              text: 'We use this information only to count your visits, display your stamp progress on your personal card link, let the shop redeem your reward at the counter, prevent duplicate or abusive requests, and provide support.',
            },
            {
              lead: 'Who sees it',
              text: `The shop whose stamp card you joined can see your optional name, the last 4 digits of your number, your stamp count, and your last visit date. ${ctx.brandName} admins may also view or manage a shop’s stamp card and member list (never full phone numbers) to provide support and troubleshoot issues. Other shops and other customers cannot see your stamp card details.`,
            },
            {
              lead: 'If a shop closes, is paused, or stops paying',
              text: `If a shop’s Cafe & Shop subscription pauses after its 7-day grace window, new stamps and new sign-ups pause, while you can still open your saved personal card link to see your saved stamps and ask the shop to redeem earned rewards or delete your record. If a shop closes or is deactivated, existing stamp records remain stored until deleted on request by you or the shop, or automatically deleted after ${ctx.stampRetentionMonths} ${ctx.stampRetentionMonths === 1 ? 'month' : 'months'} of inactivity.`,
            },
            {
              lead: 'How long we keep it & deletion on request',
              text: `If your stamp card has no activity for ${ctx.stampRetentionMonths} ${ctx.stampRetentionMonths === 1 ? 'month' : 'months'}, your membership and stamp history are automatically deleted. You can also ask the shop at any time to delete your stamp card data from their dashboard, or email ${ctx.email} to request removal.`,
            },
            {
              lead: 'No marketing messages',
              text: 'Joining a stamp card does not subscribe you to promotional SMS, WhatsApp, or marketing messages.',
            },
          ],
        },
        {
          heading: '8. Contact for Complaints',
          paragraphs: complaintParagraphs,
        },
      ],
    };
  }

  if (tab === 'refund') {
    return {
      intro: `At ${ctx.brandName} (operated by ${LEGAL_ENTITY_INFO.legalName}), we aim to keep cancellations and refunds clear and fair for freshly prepared food orders and vendor plans (Business Plan and Cafe & Shop Plan).`,
      sections: [
        {
          heading: '1. Curated Boxes & Direct Vendor Orders',
          bullets: [
            {
              lead: 'Independent Vendor Orders',
              text: "Orders confirmed directly with an independent vendor over WhatsApp or UPI follow that vendor's own cancellation and refund terms.",
            },
            {
              lead: `${ctx.brandName} Curated Boxes (BOX & BITE)`,
              text: 'Orders cancelled at least 24 hours before the scheduled delivery date (or 4 hours before the preparation slot for standard curated boxes) are eligible for a full refund.',
            },
            {
              lead: 'Perishable / Custom Orders',
              text: 'Once baking, custom decoration, or catering preparation has started, cancellations are not eligible for a refund.',
            },
            {
              lead: 'Damaged or Wrong Item',
              text: `If a curated box arrives damaged in transit or differs from your confirmed order, share a photo on WhatsApp (${ctx.phoneDisplay}) or email (${ctx.email}) within 4 hours of delivery for a full refund or free replacement.`,
            },
          ],
        },
        {
          heading: '2. Vendor Business Plan & Cafe & Shop Plan Subscriptions',
          paragraphs: [
            {
              lead: `${trialDays}-day free trial`,
              text: `A store's first paid monthly or annual subscription on the Business Plan (₹${bizMonthly}/mo · Founding ₹${bizFounding}/mo · ₹${bizYearly}/yr) or Cafe & Shop Plan (₹${cafeMonthly}/mo · Founding ₹${cafeFounding}/mo · ₹${cafeYearly}/yr) includes a ${trialDays}-day free trial. ₹0 is charged on day 1; a UPI AutoPay or card mandate is authorised through Razorpay so renewal happens automatically after day ${trialDays} unless cancelled first.`,
            },
            {
              lead: 'Cancelling during the 30-day free trial',
              text: 'You can cancel anytime from your Vendor Dashboard. Cancelling stops recurring auto-pay on Razorpay immediately. If you cancel during the 30-day free trial before any paid cycle is charged, your store returns to the Free Plan right away, no trial charge is collected, and any reserved Founding slot is released.',
            },
            {
              lead: 'Cancelling after a paid monthly or annual cycle',
              text: 'If you cancel after a paid monthly or annual cycle has already been charged, recurring auto-pay stops right away while your Business Plan or Cafe & Shop Plan features remain active until the end of the already-paid billing period, after which your store returns to the Free Plan.',
            },
            {
              lead: 'Annual plans & refunds',
              text: `Annual plans (Business ₹${bizYearly}/year and Cafe & Shop ₹${cafeYearly}/year) bill for a full year at a time after any applicable free trial. There are no partial or pro-rata refunds for unused days on monthly or annual periods already billed. Duplicate or accidental charges reported within 7 days are refunded in full.`,
            },
            {
              lead: 'When online billing is off',
              text: 'When automated online plan payments are switched off, plan requests and renewals are handled manually via WhatsApp or UPI according to the terms confirmed at that time.',
            },
          ],
        },
        {
          heading: '3. Refund Processing Timeline',
          paragraphs: [
            {
              text: 'Approved refunds for direct UPI payments are initiated within 2 business days. Approved online Razorpay refunds are initiated within 2 business days and typically credited to the original payment method within 5–7 business days.',
            },
          ],
        },
      ],
    };
  }

  // shipping
  return {
    intro: `This Shipping & Delivery Policy applies to curated boxes and digital storefront services offered through ${ctx.brandName} (operated by ${LEGAL_ENTITY_INFO.legalName}).`,
    sections: [
      {
        heading: '1. Independent Vendor Orders & Curated Boxes',
        paragraphs: [
          {
            text: `Independent vendors manage their own delivery areas, pickup slots, and delivery fees directly with customers. ${ctx.brandName} curated BOX & BITE hampers are made to order and delivered across Hyderabad on the delivery date and slot confirmed on WhatsApp (standard advance notice is 24 hours).`,
          },
        ],
      },
      {
        heading: '2. BOX & BITE Corporate Gifting Hampers',
        paragraphs: [
          {
            text: 'Sample hampers ship within 2–4 business days via tracked courier partners (Hyderabad metro deliveries typically arrive within 24–48 hours). Bulk corporate orders are dispatched according to the schedule confirmed directly with our team.',
          },
        ],
      },
      {
        heading: '3. Digital Vendor Storefront Plans (Business Plan & Cafe & Shop Plan)',
        paragraphs: [
          {
            text: `${ctx.brandName} Free Plan, Business Plan, and Cafe & Shop Plan (including Digital Stamp Cards) are digital software services with no physical shipping required. When online billing is live, paid plan features activate automatically after Razorpay confirmation; when online billing is off, admin-granted plans activate immediately upon confirmation.`,
          },
        ],
      },
      {
        heading: '4. Delivery Support',
        paragraphs: [
          {
            text: `For delivery tracking or rescheduling, reach us at ${ctx.phoneDisplay} or ${ctx.email}.`,
          },
        ],
      },
    ],
  };
}

function escapeLegalHtml(text: string): string {
  return text
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

function renderLegalTextHtml(text: string, email: string): string {
  const escapedText = escapeLegalHtml(text);
  const escapedEmail = escapeLegalHtml(email);
  if (!escapedEmail || !escapedText.includes(escapedEmail)) {
    return escapedText;
  }
  return escapedText
    .split(escapedEmail)
    .join(`<a href="mailto:${escapedEmail}">${escapedEmail}</a>`);
}

export function renderLegalTabToHtml(
  tab: LegalPolicyTab,
  params: LegalContentParams
): string {
  const ctx = resolveLegalParams(params);
  const doc = buildLegalTabDocument(tab, params);
  const parts: string[] = [`<p>${renderLegalTextHtml(doc.intro, ctx.email)}</p>`];

  for (const section of doc.sections) {
    const idAttr = section.id ? ` id="${escapeLegalHtml(section.id)}"` : '';
    const inner: string[] = [`<h2>${escapeLegalHtml(section.heading)}</h2>`];
    if (section.meta) {
      inner.push(
        `<p><strong>Effective date:</strong> ${escapeLegalHtml(section.meta.effectiveDate)} · <strong>Policy version:</strong> <code>${escapeLegalHtml(section.meta.policyVersion)}</code></p>`
      );
    }
    if (section.paragraphs) {
      for (const p of section.paragraphs) {
        if (p.lead) {
          inner.push(
            `<p><strong>${escapeLegalHtml(p.lead)}:</strong> ${renderLegalTextHtml(p.text, ctx.email)}</p>`
          );
        } else {
          inner.push(`<p>${renderLegalTextHtml(p.text, ctx.email)}</p>`);
        }
      }
    }
    if (section.bullets && section.bullets.length > 0) {
      const items = section.bullets
        .map((b) =>
          b.lead
            ? `<li><strong>${escapeLegalHtml(b.lead)}:</strong> ${renderLegalTextHtml(b.text, ctx.email)}</li>`
            : `<li>${renderLegalTextHtml(b.text, ctx.email)}</li>`
        )
        .join('');
      inner.push(`<ul>${items}</ul>`);
    }
    parts.push(`<section${idAttr}>${inner.join('')}</section>`);
  }

  return parts.join('\n');
}
