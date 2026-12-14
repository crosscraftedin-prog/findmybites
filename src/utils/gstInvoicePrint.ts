import type { GstTaxInvoice } from '../data/loyalty';
import { escapePrintHtml, printHtmlViaHiddenIframe } from './hiddenPrint';

export function printGstTaxInvoicePdf(invoice: GstTaxInvoice): void {
  const isInterState = invoice.igstInr > 0;
  const issuedDate = new Date(invoice.issuedAtIso).toLocaleDateString('en-IN', {
    day: '2-digit',
    month: 'short',
    year: 'numeric',
  });
  const periodLine =
    invoice.periodStartIso && invoice.periodEndIso
      ? `${new Date(invoice.periodStartIso).toLocaleDateString('en-IN')} to ${new Date(
          invoice.periodEndIso
        ).toLocaleDateString('en-IN')}`
      : 'One-Time / Standard Term';

  const html = `<!doctype html>
<html>
<head>
<meta charset="utf-8" />
<title>GST Tax Invoice ${escapePrintHtml(invoice.invoiceNumber)}</title>
<style>
  @page { size: A4; margin: 14mm; }
  * { box-sizing: border-box; -webkit-print-color-adjust: exact !important; print-color-adjust: exact !important; }
  body { font-family: system-ui, -apple-system, sans-serif; color: #111827; margin: 0; font-size: 12px; line-height: 1.5; }
  .header { display: flex; justify-content: space-between; align-items: flex-start; border-bottom: 2px solid #ef6c22; padding-bottom: 14px; margin-bottom: 18px; }
  .brand { font-size: 20px; font-weight: 800; color: #111827; }
  .brand span { color: #ef6c22; }
  .badge { font-size: 11px; font-weight: 700; color: #ef6c22; text-transform: uppercase; letter-spacing: 0.08em; }
  .grid { display: grid; grid-template-columns: 1fr 1fr; gap: 20px; margin-bottom: 20px; }
  .box { border: 1px solid #e5e7eb; border-radius: 8px; padding: 12px; }
  .box h4 { margin: 0 0 6px; font-size: 11px; text-transform: uppercase; color: #6b7280; }
  table { width: 100%; border-collapse: collapse; margin-top: 8px; }
  th, td { border: 1px solid #e5e7eb; padding: 9px 10px; text-align: left; }
  th { background: #f9fafb; font-size: 11px; font-weight: 700; }
  .num { text-align: right; font-variant-numeric: tabular-nums; }
  .totals { margin-top: 14px; margin-left: auto; width: 300px; }
  .totals td { border: none; padding: 4px 6px; }
  .totals tr.grand td { border-top: 2px solid #111827; font-size: 14px; font-weight: 800; padding-top: 8px; }
  .footer { margin-top: 28px; border-top: 1px solid #e5e7eb; padding-top: 10px; font-size: 11px; color: #6b7280; }
</style>
</head>
<body>
  <div class="header">
    <div>
      <div class="brand">FindMy<span>Bites</span></div>
      <div>${escapePrintHtml(invoice.platformLegalName)}</div>
      <div>GSTIN: <strong>${escapePrintHtml(invoice.platformGstin)}</strong> · State: ${escapePrintHtml(invoice.platformState)}</div>
    </div>
    <div style="text-align:right">
      <div class="badge">Tax Invoice (Original for Recipient)</div>
      <div style="font-size:15px;font-weight:800;margin-top:4px">${escapePrintHtml(invoice.invoiceNumber)}</div>
      <div>Date: ${escapePrintHtml(issuedDate)}</div>
      <div>SAC Code: <strong>${escapePrintHtml(invoice.sacCode)}</strong></div>
    </div>
  </div>

  <div class="grid">
    <div class="box">
      <h4>Billed To</h4>
      <div style="font-weight:700;font-size:13px">${escapePrintHtml(invoice.vendorName)}</div>
      ${invoice.vendorEmail ? `<div>${escapePrintHtml(invoice.vendorEmail)}</div>` : ''}
      <div>Place of Supply: <strong>${escapePrintHtml(invoice.vendorState)}</strong></div>
      <div>Customer GSTIN: ${escapePrintHtml(invoice.vendorGstin || 'Unregistered / B2C')}</div>
    </div>
    <div class="box">
      <h4>Payment &amp; Subscription Details</h4>
      <div>Payment Provider: <strong>${escapePrintHtml(invoice.paymentProvider.toUpperCase())}</strong></div>
      <div>Transaction Ref: <strong>${escapePrintHtml(invoice.paymentRef)}</strong></div>
      <div>Service Period: ${escapePrintHtml(periodLine)}</div>
      <div>Supply Type: ${isInterState ? 'Inter-State (IGST 18%)' : 'Intra-State (CGST 9% + SGST 9%)'}</div>
    </div>
  </div>

  <table>
    <thead>
      <tr>
        <th>Description of Service</th>
        <th>SAC</th>
        <th class="num">Taxable Value (₹)</th>
        <th class="num">GST Rate</th>
        <th class="num">Total (₹)</th>
      </tr>
    </thead>
    <tbody>
      <tr>
        <td>${escapePrintHtml(invoice.itemDescription)}</td>
        <td>${escapePrintHtml(invoice.sacCode)}</td>
        <td class="num">₹${invoice.subtotalInr.toLocaleString('en-IN', { minimumFractionDigits: 2 })}</td>
        <td class="num">18%</td>
        <td class="num">₹${invoice.totalInr.toLocaleString('en-IN', { minimumFractionDigits: 2 })}</td>
      </tr>
    </tbody>
  </table>

  <table class="totals">
    <tr>
      <td>Taxable Subtotal</td>
      <td class="num">₹${invoice.subtotalInr.toLocaleString('en-IN', { minimumFractionDigits: 2 })}</td>
    </tr>
    ${
      isInterState
        ? `<tr><td>IGST @ 18%</td><td class="num">₹${invoice.igstInr.toLocaleString('en-IN', { minimumFractionDigits: 2 })}</td></tr>`
        : `<tr><td>CGST @ 9%</td><td class="num">₹${invoice.cgstInr.toLocaleString('en-IN', { minimumFractionDigits: 2 })}</td></tr>
           <tr><td>SGST @ 9%</td><td class="num">₹${invoice.sgstInr.toLocaleString('en-IN', { minimumFractionDigits: 2 })}</td></tr>`
    }
    <tr class="grand">
      <td>Grand Total Paid</td>
      <td class="num">₹${invoice.totalInr.toLocaleString('en-IN', { minimumFractionDigits: 2 })}</td>
    </tr>
  </table>

  <div class="footer">
    This is a computer-generated GST tax invoice issued under SAC 998314 (SaaS &amp; IT Platform Services) by ${escapePrintHtml(invoice.platformLegalName)}. No physical signature is required.
  </div>
</body>
</html>`;

  printHtmlViaHiddenIframe(html);
}
