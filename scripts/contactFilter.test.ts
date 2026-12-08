/**
 * Run with: npx tsx scripts/contactFilter.test.ts
 * Verifies both api/_lib/contactFilter.ts and src/utils/contactFilter.ts
 * on 28 real-world legitimate vendor texts (must ALLOW) and contact bypasses (must BLOCK).
 */
import {
  findPhoneOrContactMatch as serverFind,
  formatVendorContactBlockMessage as serverFormat,
} from '../api/_lib/contactFilter.ts';
import {
  findPhoneOrContactMatch as clientFind,
  formatVendorContactBlockMessage as clientFormat,
} from '../src/utils/contactFilter.ts';

interface TestCase {
  label: string;
  text: string;
  shouldBlock: boolean;
}

const CASES: TestCase[] = [
  // --- LEGITIMATE VENDOR DESCRIPTIONS (MUST ALLOW) ---
  {
    label: 'Prices with rupee symbol & commas',
    text: 'Belgian Truffle Cake: ₹650 (500g), ₹1,250 (1kg), ₹2,400 (2kg). Custom themes ₹3,500-₹5,000.',
    shouldBlock: false,
  },
  {
    label: 'Prices with Rs. and ranges',
    text: 'Party snack boxes starting at Rs. 150 - Rs. 450 per box. Bulk catering Rs 15,000 to Rs 1,25,000.',
    shouldBlock: false,
  },
  {
    label: 'Weights & liquid volumes',
    text: 'Available in 250g, 500g, 1kg, 1.5kg, 2kg jars plus 250ml, 500ml and 1l cold coffee bottles.',
    shouldBlock: false,
  },
  {
    label: 'Serving sizes & ranges (pcs, pax, guests)',
    text: 'Cupcake box of 6 pcs / 12 pcs / 24 pcs. Serves 10-12 guests or 50-100 pax for weddings.',
    shouldBlock: false,
  },
  {
    label: 'Plain ranges without units',
    text: 'Small serves 6-8, Medium 10-12, Large 15-20, Jumbo 25-30.',
    shouldBlock: false,
  },
  {
    label: 'Percentages & dietary claims',
    text: '100% eggless, 0% maida, 55% Belgian dark chocolate. 10-15% discount on 50% advance booking.',
    shouldBlock: false,
  },
  {
    label: 'Calendar dates (DD-MM-YYYY, DD/MM/YYYY, YYYY-MM-DD)',
    text: 'Christmas pre-orders open from 01-12-2026 to 24/12/2026. NYE delivery slots on 2026-12-31.',
    shouldBlock: false,
  },
  {
    label: 'Combined dense bakery description',
    text: '500g ₹799 / 1kg ₹1,499 / 2kg ₹2,899. Serves 8-10 or 12-15 guests. 100% veg. 24-48 hrs notice.',
    shouldBlock: false,
  },
  {
    label: 'Number words in normal sentences',
    text: 'Choose from one, two, or three tiers with four fillings and five toppers for eight to ten guests.',
    shouldBlock: false,
  },
  {
    label: 'Timings & FSSAI 14-digit license number',
    text: 'Open 10:00 AM - 09:30 PM daily. FSSAI Reg: 13624012000123. Min 10 boxes.',
    shouldBlock: false,
  },
  {
    label: 'Plain price list without rupee sign',
    text: 'Half kg 550 / 1 kg 1050 / 2 kg 1999. Add photo print 250 extra.',
    shouldBlock: false,
  },
  {
    label: 'Event decorator package sizes & heights',
    text: 'Balloon arch 8x10 ft, 200-300 balloons, 12-18 inch chrome balloons, setup in 2-3 hours.',
    shouldBlock: false,
  },

  // --- PHONE NUMBERS & CONTACT LINKS (MUST BLOCK) ---
  {
    label: '10-digit Indian mobile (plain)',
    text: 'Call 9876543210 for urgent same-day birthday cakes.',
    shouldBlock: true,
  },
  {
    label: 'Indian mobile with +91 and spaces',
    text: 'Message us on +91 98765 43210 to customize your cake.',
    shouldBlock: true,
  },
  {
    label: 'Indian mobile with 91 and dashes',
    text: 'Direct orders: 91-98765-43210.',
    shouldBlock: true,
  },
  {
    label: 'Indian mobile with leading 0 and space',
    text: 'Dial 098765 43210 for express delivery in Banjara Hills.',
    shouldBlock: true,
  },
  {
    label: 'Indian mobile with dashes (4-3-3)',
    text: 'Ping 8885-123-456 for party menu.',
    shouldBlock: true,
  },
  {
    label: 'Indian mobile starting with 6 or 7 with spaces',
    text: 'Reach our chef at 63012 34567 anytime.',
    shouldBlock: true,
  },
  {
    label: 'Indian mobile mixed with legitimate price & weight',
    text: '1kg Truffle Cake ₹1,200 (serves 10-12) — call 98490 12345.',
    shouldBlock: true,
  },
  {
    label: 'Indian landline (Hyderabad 040 + dash)',
    text: 'Call our Jubilee Hills bakery at 040-23456789.',
    shouldBlock: true,
  },
  {
    label: 'Indian landline (parens + spaces)',
    text: 'Bulk catering desk: (040) 2345 6789.',
    shouldBlock: true,
  },
  {
    label: 'Indian landline (3-digit STD 0891 + 7 digits)',
    text: 'Visakhapatnam kitchen: 0891-2551234.',
    shouldBlock: true,
  },
  {
    label: 'Indian landline (4-digit STD 01234 + 6 digits)',
    text: 'Store desk 01234-567890.',
    shouldBlock: true,
  },
  {
    label: 'Spelled-out mobile number in words',
    text: 'Call nine eight seven six five four three two one zero for orders.',
    shouldBlock: true,
  },
  {
    label: 'Spelled-out mobile with double/oh',
    text: 'Contact nine eight four nine double zero one two three four.',
    shouldBlock: true,
  },
  {
    label: 'Mixed words + digits mobile',
    text: 'Reach us on nine eight 765 43210.',
    shouldBlock: true,
  },
  {
    label: 'wa.me link',
    text: 'Order fast at https://wa.me/919876543210',
    shouldBlock: true,
  },
  {
    label: 'api.whatsapp.com link',
    text: 'Chat here: api.whatsapp.com/send?phone=919876543210',
    shouldBlock: true,
  },
  {
    label: 'whatsapp.com/send link',
    text: 'Direct link: https://whatsapp.com/send?phone=9876543210',
    shouldBlock: true,
  },
  {
    label: 'tel: link',
    text: 'Tap tel:+919876543210 to speak with us.',
    shouldBlock: true,
  },
];

let failed = 0;
for (let idx = 0; idx < CASES.length; idx++) {
  const c = CASES[idx];
  const sMatch = serverFind(c.text);
  const cMatch = clientFind(c.text);
  const sBlocked = sMatch !== null;
  const cBlocked = cMatch !== null;
  const ok = sBlocked === c.shouldBlock && cBlocked === c.shouldBlock && sMatch === cMatch;
  if (!ok) {
    failed += 1;
    console.error(
      `FAIL [${idx + 1}] ${c.label}\n  expected block=${c.shouldBlock}, server=${JSON.stringify(sMatch)}, client=${JSON.stringify(cMatch)}`
    );
  } else {
    const status = c.shouldBlock
      ? `BLOCKED (quote: ${JSON.stringify(sMatch)})`
      : 'ALLOWED';
    console.log(`PASS [${idx + 1}] ${c.label} -> ${status}`);
  }
}

// Sanity check error message quoting
const sampleErr = serverFormat('98765 43210', 'Description');
const clientErr = clientFormat('98765 43210', 'Description');
if (sampleErr !== clientErr || !sampleErr.includes('"98765 43210"')) {
  failed += 1;
  console.error('FAIL error message formatting mismatch:', { sampleErr, clientErr });
} else {
  console.log(`\nSample blocked message: ${sampleErr}`);
}

console.log(`\nSummary: ${CASES.length - failed}/${CASES.length} passed (${failed} failed).`);
if (failed > 0) {
  process.exit(1);
}
