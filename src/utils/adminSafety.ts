/**
 * Shared privacy masking, CSV safety, URL validation, and audit-log formatting
 * utilities for the Admin Panel.
 */

export function maskPhone(raw: string | undefined | null): string {
  const str = String(raw || '').trim();
  if (!str) return '—';
  const digits = str.replace(/\D/g, '');
  if (digits.length <= 4) return '••••';
  return `••••••${digits.slice(-4)}`;
}

export function maskEmail(raw: string | undefined | null): string {
  const str = String(raw || '').trim();
  if (!str) return '—';
  const atIdx = str.indexOf('@');
  if (atIdx <= 0) {
    // Guest orders sometimes store phone numbers in customerEmail
    if (/\d{6,}/.test(str)) {
      return maskPhone(str);
    }
    return str.length <= 3 ? '•••' : `${str.slice(0, 2)}•••`;
  }
  const local = str.slice(0, atIdx);
  const domain = str.slice(atIdx + 1);
  const visibleLocal = local.length <= 2 ? local.slice(0, 1) : local.slice(0, 2);
  return `${visibleLocal}•••@${domain}`;
}

export function maskAddress(raw: string | undefined | null): string {
  const str = String(raw || '').trim();
  if (!str) return '—';
  if (str.length <= 10) return '••••••••';
  return `••••••••${str.slice(-8)}`;
}

export function maskSecretCode(raw: string | undefined | null): string {
  const str = String(raw || '').trim();
  if (!str) return '••••••';
  if (str.length <= 2) return '••••••';
  return `••••${str.slice(-2)}`;
}

/**
 * Neutralize spreadsheet formula injection (=, +, -, @, tab, CR) in exported CSV cells.
 */
export function sanitizeCsvCell(value: unknown): string {
  const str = String(value ?? '');
  const trimmedStart = str.replace(/^[\s]+/, '');
  const safe = /^[=+\-@\t\r]/.test(trimmedStart) ? `'${str}` : str;
  return `"${safe.replace(/"/g, '""')}"`;
}

export function isSafeAdminImageUrl(raw: string): boolean {
  const trimmed = raw.trim();
  if (!trimmed) return true;
  return (
    trimmed.startsWith('data:image/') ||
    trimmed.startsWith('preset:') ||
    trimmed.startsWith('/') ||
    /^https:\/\//i.test(trimmed)
  );
}

const AUDIT_ACTION_LABELS: Record<string, string> = {
  vendor_updated: 'Updated storefront',
  vendor_deleted: 'Deleted storefront',
  concierge_store_created: 'Created concierge store',
  passcode_issued: 'Issued transfer passcode',
  passcode_revoked: 'Revoked transfer passcode',
  booking_status_updated: 'Updated booking status',
  booking_deleted: 'Deleted booking',
  review_deleted: 'Deleted review',
  event_request_updated: 'Updated event request',
  event_request_deleted: 'Deleted event request',
  site_settings_updated: 'Updated Site Controls',
  christmas_dish_saved: 'Saved Christmas dish',
  christmas_dish_deleted: 'Deleted Christmas dish',
  box_bite_product_saved: 'Saved BOX & BITE box',
  box_bite_product_deleted: 'Deleted BOX & BITE box',
  box_bite_item_saved: 'Saved BOX & BITE item',
  box_bite_item_deleted: 'Deleted BOX & BITE item',
  mystery_box_package_saved: 'Saved Mystery Box package',
  mystery_box_package_deleted: 'Deleted Mystery Box package',
  mystery_box_marked_paid: 'Marked Mystery Box PAID',
  mystery_box_order_updated: 'Updated Mystery Box order',
  mystery_box_submission_updated: 'Reviewed vendor submission',
  mystery_box_marketing_saved: 'Saved Mystery Box marketing',
};

export function formatAuditActionLabel(action: string): string {
  return AUDIT_ACTION_LABELS[action] || action.replace(/_/g, ' ');
}

export function formatAuditTimestamp(iso: string): string {
  if (!iso) return '—';
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return iso;
  return d.toLocaleString('en-IN', {
    day: '2-digit',
    month: 'short',
    hour: '2-digit',
    minute: '2-digit',
  });
}
