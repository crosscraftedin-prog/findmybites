import assert from 'node:assert/strict';
import {
  buildBrandThemeCssVars,
  normalizeHexColor,
} from '../src/utils/brandColorExtractor';
import {
  buildCustomerSummaryRows,
  buildCustomersCsv,
  buildOrdersCsv,
  computeVendorSalesSummary,
  escapeCsvCell,
  normalizeOrderEventDate,
} from '../src/utils/vendorExport';
import type { BookingEnquiry } from '../src/data/vendors';

let passed = 0;

function test(name: string, fn: () => void) {
  try {
    fn();
    passed += 1;
    console.log(`✓ ${name}`);
  } catch (err) {
    console.error(`✗ ${name}`);
    throw err;
  }
}

const sampleOrders: BookingEnquiry[] = [
  {
    id: 'o1',
    reference: 'FMB-1001',
    vendorId: 'v1',
    vendorName: 'Sweet Oven',
    vendorCity: 'Hyderabad',
    vendorCategory: 'Bakers & Cakes',
    packageName: '1kg Chocolate Truffle Cake',
    estimatedUsd: 15, // ₹1,260
    eventDate: '2026-12-22',
    guests: 12,
    customerName: 'Priya Sharma',
    customerEmail: 'priya@example.com',
    notes: 'Happy Birthday Aarav, Eggless',
    createdAt: '2026-12-20T10:00:00Z',
    status: 'New Order',
  },
  {
    id: 'o2',
    reference: 'FMB-1002',
    vendorId: 'v1',
    vendorName: 'Sweet Oven',
    vendorCity: 'Hyderabad',
    vendorCategory: 'Bakers & Cakes',
    packageName: 'Assorted Brownie Box (12 pcs)',
    estimatedUsd: 10, // ₹840
    eventDate: '2026-12-21',
    guests: 8,
    customerName: 'Priya Sharma',
    customerEmail: 'priya@example.com',
    notes: 'Deliver by 4pm',
    createdAt: '2026-12-19T08:00:00Z',
    status: 'Completed',
  },
  {
    id: 'o3',
    reference: 'FMB-1003',
    vendorId: 'v1',
    vendorName: 'Sweet Oven',
    vendorCity: 'Hyderabad',
    vendorCategory: 'Bakers & Cakes',
    packageName: 'Custom Tier Cake',
    estimatedUsd: 40, // ₹3,360
    eventDate: '2026-12-25',
    guests: 50,
    customerName: '=CMD("bad")',
    customerEmail: 'rahul@example.com',
    notes: 'Pink floral, "extra buttercream"',
    createdAt: '2026-12-21T09:00:00Z',
    status: 'Cancelled',
  },
];

test('normalizeHexColor validates 3-digit and 6-digit hex codes and rejects invalid inputs', () => {
  assert.equal(normalizeHexColor('#EF6C22'), '#ef6c22');
  assert.equal(normalizeHexColor('  #abc  '), '#aabbcc');
  assert.equal(normalizeHexColor('not-a-color'), null);
  assert.equal(normalizeHexColor(''), null);
  assert.equal(normalizeHexColor(undefined), null);
});

test('buildBrandThemeCssVars generates accessible contrast tokens for dark and bright colors', () => {
  const darkVars = buildBrandThemeCssVars('#6b3e26');
  assert.ok(darkVars);
  assert.equal(darkVars['--brand'], '#6b3e26');
  assert.equal(darkVars['--brand-foreground'], '#fcfcfc');
  assert.ok(darkVars['--brand-soft']?.startsWith('#'));

  const brightVars = buildBrandThemeCssVars('#facc15');
  assert.ok(brightVars);
  assert.equal(brightVars['--brand-foreground'], '#111111');

  assert.equal(buildBrandThemeCssVars('invalid'), undefined);
});

test('escapeCsvCell handles commas, quotes, newlines, and spreadsheet formula injection', () => {
  assert.equal(escapeCsvCell('Simple'), 'Simple');
  assert.equal(escapeCsvCell('Cake, 1kg'), '"Cake, 1kg"');
  assert.equal(escapeCsvCell('Say "Hi"'), '"Say ""Hi"""');
  assert.equal(escapeCsvCell('=SUM(A1:A2)'), "'=SUM(A1:A2)");
  assert.equal(escapeCsvCell('+919999999999'), "'+919999999999");
  assert.equal(escapeCsvCell('@evil'), "'@evil");
});

test('computeVendorSalesSummary excludes cancelled orders from revenue and counts due today accurately', () => {
  const summary = computeVendorSalesSummary(sampleOrders, 'INR', '2026-12-22');
  assert.equal(summary.totalOrders, 3);
  assert.equal(summary.activeOrders, 1);
  assert.equal(summary.completedOrders, 1);
  assert.equal(summary.cancelledOrders, 1);
  assert.equal(summary.dueTodayCount, 1);
  assert.equal(summary.totalRevenueLocal, 2100); // 1260 + 840 (cancelled excluded)
  assert.equal(summary.completedRevenueLocal, 840);
  assert.equal(summary.uniqueCustomerCount, 2);
});

test('buildCustomerSummaryRows deduplicates repeat customers and sums non-cancelled spend', () => {
  const rows = buildCustomerSummaryRows(sampleOrders, 'INR');
  assert.equal(rows.length, 2);
  assert.equal(rows[0].customerContact, 'priya@example.com');
  assert.equal(rows[0].orderCount, 2);
  assert.equal(rows[0].totalSpentLocal, 2100);
  assert.equal(rows[0].lastOrderDate, '2026-12-22');
  assert.equal(rows[1].totalSpentLocal, 0);
});

test('buildOrdersCsv and buildCustomersCsv generate valid escaped CSV output', () => {
  const ordersCsv = buildOrdersCsv(sampleOrders, 'INR');
  const orderLines = ordersCsv.split('\r\n');
  assert.equal(orderLines.length, 4); // header + 3 rows
  assert.ok(orderLines[0].includes('Estimated Total (INR)'));
  assert.ok(orderLines[3].includes(`"'=CMD(""bad"")"`));

  const customersCsv = buildCustomersCsv(sampleOrders, 'INR');
  const custLines = customersCsv.split('\r\n');
  assert.equal(custLines.length, 3); // header + 2 unique customers
  assert.ok(custLines[1].includes('Priya Sharma,priya@example.com,2,2100,2026-12-22'));
});

test('normalizeOrderEventDate handles ISO strings cleanly', () => {
  assert.equal(normalizeOrderEventDate('2026-12-22'), '2026-12-22');
  assert.equal(normalizeOrderEventDate('2026-12-22T15:30:00Z'), '2026-12-22');
  assert.equal(normalizeOrderEventDate(''), '');
});

console.log(`\nAll ${passed} baker operations tests passed.`);
