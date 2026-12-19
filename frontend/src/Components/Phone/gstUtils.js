// ─────────────────────────────────────────────────────────────────────────────
// GST maths for Phone deals — single source of truth used by the dashboard,
// the deal form's suggestion and the deal cards.
//
//   Actual GST paid = deal.gstCharge  (the amount saved on the deal)
//   Ideal GST       = see GST_METHOD below, applied to the REAL margin
//                     (real selling price − buying price)
//   Difference      = Ideal − Actual   (> 0 means less GST than ideal)
//
// GST_METHOD:
//   "itc"    → margin × 18/118   (DEFAULT)
//              Regular GST on NEW goods bought with a GST invoice and sold
//              with a GST invoice. Both prices include 18% GST, and you claim
//              the purchase GST as ITC, so:
//                 output  = SP × 18/118
//                 ITC     = PP × 18/118
//                 net GST = (SP − PP) × 18/118
//   "margin" → margin × 18%
//              Rule 32(5) margin scheme. Only for SECOND-HAND goods where NO
//              ITC was claimed on the purchase.
//
// Only sold GST deals take part: GST only arises once the phone is sold.
// Ideal is floored at 0 (a deal sold at a loss has no GST to pay).
// ─────────────────────────────────────────────────────────────────────────────

export const GST_RATE = 0.18;
export const GST_METHOD = "itc"; // "itc" | "margin"

// GST on a margin (sell − buy), rounded to the rupee, never negative.
export const gstOnMargin = (margin) => {
  const m = Math.max(0, Number(margin) || 0);
  const factor = GST_METHOD === "margin" ? GST_RATE : GST_RATE / (1 + GST_RATE);
  return Math.round(m * factor);
};

// Short label for the active method, for UI text.
export const GST_METHOD_LABEL =
  GST_METHOD === "margin" ? "18% of margin" : "18/118 of margin";

// ── Billing (GST invoice) values ────────────────────────────────────────────
// A deal can be SOLD to one person but BILLED to another, on another date and
// for another amount. Empty billing fields mean "same as the sale", so always
// read billing through these helpers. GST is calculated on the BILL.
export const billedToOf = (d) =>
  ((d && d.billedTo) || "").trim() || (d && d.soldTo) || "";

export const billAmountOf = (d) => {
  if (!d) return null;
  if (d.billAmount !== null && d.billAmount !== undefined && d.billAmount !== "")
    return Number(d.billAmount);
  return d.sellingPrice !== null && d.sellingPrice !== undefined
    ? Number(d.sellingPrice)
    : null;
};

export const billDateOf = (d) => (d && (d.billDate || d.saleDate)) || null;

// True when any billing value differs from the sale value
export const billDiffersFromSale = (d) =>
  !!d &&
  (billedToOf(d) !== (d.soldTo || "") ||
    (billAmountOf(d) ?? null) !== (d.sellingPrice ?? null) ||
    (billDateOf(d) || null) !== (d.saleDate || null));

// ── Date basis (which date the month / range filters use) ───────────────────
export const DATE_BASES = [
  { key: "purchase", label: "Purchase Date", short: "Bought" },
  { key: "sale", label: "Sold Date", short: "Sold" },
  { key: "bill", label: "Bill Date", short: "Billed" },
];

export const dateOfBasis = (d, basis) => {
  if (!d) return null;
  if (basis === "sale") return d.saleDate || null;
  if (basis === "bill") return billDateOf(d);
  return d.purchaseDate || null;
};

// ── Which deals are in which return ─────────────────────────────────────────
// A deal is a GST SALE (goes in R1 / 3B outward) when it was bought with GST,
// OR it has a selling bill attached (e.g. bought without GST, sold on a
// GST invoice). A GST PURCHASE (input credit) needs the deal bought with GST.
export const hasSellingBill = (d) => !!d && !!(d.sellingBillUrl || "").trim();
export const isGstSale = (d) => !!d && (!!d.withGST || hasSellingBill(d));

export const isSoldGstDeal = (d) =>
  isGstSale(d) && Number(billAmountOf(d)) > 0;

// Input-credit month: the invoice date (= purchase date) or, when the phone
// arrived later, the Item Received Date — credit can only be taken once the
// goods are received.
export const creditDateOf = (d) => {
  if (!d) return null;
  const p = Number(d.purchaseDate) || 0;
  const r = Number(d.itemReceivedDate) || 0;
  return Math.max(p, r) || null;
};

// Sold-looking deals that can't be placed in R1 correctly:
//   "no_price" → has a buyer / sale date / payments but no selling price
//   "no_date"  → has a selling price but neither a sale date nor a bill date
export const saleDataIssue = (d) => {
  if (!d) return null;
  const amount = Number(billAmountOf(d)) || 0;
  const looksSold =
    !!(d.soldTo || "").trim() ||
    !!d.saleDate ||
    (d.payments || []).some((p) => Number(p.amount) > 0);
  if (amount <= 0 && looksSold) return "no_price";
  if (amount > 0 && !billDateOf(d)) return "no_date";
  return null;
};

export const SALE_ISSUE_LABEL = {
  no_price: "Sold but no selling price",
  no_date: "No sale / bill date",
};

// Taxable margin (can be negative if billed at a loss) — uses the BILL
// amount. Bought without GST there is no input credit, so the whole bill
// is the margin for GST purposes.
export const realMargin = (d) => {
  if (!isSoldGstDeal(d)) return 0;
  const bill = Number(billAmountOf(d));
  return d.withGST ? bill - (Number(d.buyingPrice) || 0) : bill;
};

export const idealGst = (d) =>
  isSoldGstDeal(d) ? gstOnMargin(realMargin(d)) : 0;

export const actualGst = (d) =>
  isSoldGstDeal(d) ? Number(d.gstCharge) || 0 : 0;

// ── GST-inclusive amount split ──────────────────────────────────────────────
const r2 = (n) => Math.round(n * 100) / 100;
export const splitInclusive = (total) => {
  const t = Number(total) || 0;
  const taxable = r2(t / (1 + GST_RATE));
  return { total: r2(t), taxable, tax: r2(t - taxable) };
};

// ── GSTR-3B for one month ───────────────────────────────────────────────────
//   Outward (3.1a): GST sales billed in the month (bill date, falls back to
//                   sale date), valued at the bill amount
//   Input credit (4A): GST purchases whose credit month (see creditDateOf)
//                   is this month
//   Net payable   = output tax − input credit (negative → credit carried
//                   forward). Opening credit balance from earlier months is
//                   NOT known to the website, so it is not included.
export const summarize3B = (
  deals = [],
  monthStart,
  monthEnd,
  itcDateOf = creditDateOf,
) => {
  const inMonth = (ts) => !!ts && ts >= monthStart && ts < monthEnd;
  const sales = deals.filter((d) => isSoldGstDeal(d) && inMonth(billDateOf(d)));
  const purchases = deals.filter((d) => d.withGST && inMonth(itcDateOf(d)));
  const out = splitInclusive(
    sales.reduce((s, d) => s + (Number(billAmountOf(d)) || 0), 0),
  );
  const itc = splitInclusive(
    purchases.reduce((s, d) => s + (Number(d.buyingPrice) || 0), 0),
  );
  return {
    sales,
    purchases,
    outward: out,
    itc,
    net: r2(out.tax - itc.tax),
  };
};

// ── Running input-credit ledger (carry-forward) ─────────────────────────────
// Unused input credit is not lost: it stays in the electronic credit ledger
// and is set off against output GST in later months. Starting from the first
// month that has any GST deal, each month:
//   available = opening credit + this month's input credit
//   if output GST ≤ available → pay ₹0 cash, closing = available − output
//   else                      → pay (output − available) in cash, closing = 0
// Cash paid is never turned back into credit.
//
// `openingOverride` (optional, ₹) replaces the computed opening balance of the
// selected month — use it when the CA's ledger shows a different figure.
const monthStartOf = (ts) => {
  const d = new Date(ts);
  return new Date(d.getFullYear(), d.getMonth(), 1).getTime();
};
const nextMonth = (ms) => {
  const d = new Date(ms);
  return new Date(d.getFullYear(), d.getMonth() + 1, 1).getTime();
};

const settleMonth = (opening, outputTax, itcTax) => {
  const available = r2(opening + itcTax);
  const creditUsed = r2(Math.min(available, outputTax));
  return {
    opening: r2(opening),
    outputTax,
    itcTax,
    available,
    creditUsed,
    cashPayable: r2(outputTax - creditUsed),
    closing: r2(available - creditUsed),
  };
};

export const build3BLedger = (
  deals = [],
  monthStart,
  itcDateOf = creditDateOf,
  openingOverride = null,
) => {
  // earliest month with any GST sale or GST purchase
  let first = null;
  deals.forEach((d) => {
    const ts = [
      isSoldGstDeal(d) ? billDateOf(d) : null,
      d.withGST ? itcDateOf(d) : null,
    ].filter(Boolean);
    ts.forEach((t) => {
      if (first === null || t < first) first = t;
    });
  });

  // Walk month by month up to (not including) the selected month
  const history = [];
  let opening = 0;
  if (first !== null) {
    for (let m = monthStartOf(first); m < monthStart; m = nextMonth(m)) {
      const s = summarize3B(deals, m, nextMonth(m), itcDateOf);
      const row = settleMonth(opening, s.outward.tax, s.itc.tax);
      history.push({ monthStart: m, ...row });
      opening = row.closing;
    }
  }

  const computedOpening = r2(opening);
  const useOverride =
    openingOverride !== null &&
    openingOverride !== "" &&
    !Number.isNaN(Number(openingOverride));
  const current = summarize3B(deals, monthStart, nextMonth(monthStart), itcDateOf);
  const settled = settleMonth(
    useOverride ? Math.max(0, Number(openingOverride)) : computedOpening,
    current.outward.tax,
    current.itc.tax,
  );

  return {
    ...current,
    computedOpening,
    openingOverridden: useOverride,
    ...settled,
    history,
  };
};

export const summarizeGst = (deals = []) => {
  const gstDeals = deals.filter((d) => isGstSale(d));
  const purchaseDeals = deals.filter((d) => d.withGST);
  const sold = gstDeals.filter(isSoldGstDeal);

  const rows = sold
    .map((d) => {
      const margin = realMargin(d);
      const ideal = idealGst(d);
      const actual = actualGst(d);
      return {
        id: d._id,
        product: d.product,
        soldTo: d.soldTo,
        billedTo: billedToOf(d),
        buyingPrice: Number(d.buyingPrice) || 0,
        sellingPrice: Number(d.sellingPrice) || 0,
        billAmount: Number(billAmountOf(d)) || 0,
        margin,
        ideal,
        actual,
        gap: ideal - actual,
      };
    })
    .sort((a, b) => b.gap - a.gap);

  const sum = (key) => rows.reduce((s, r) => s + r[key], 0);
  const taxableMargin = rows.reduce((s, r) => s + Math.max(0, r.margin), 0);
  const actualPaid = sum("actual");
  const ideal = sum("ideal");

  return {
    gstDealCount: gstDeals.length,
    soldCount: sold.length,
    taxableMargin,
    actualPaid,
    ideal,
    gap: ideal - actualPaid,
    effectiveRate:
      taxableMargin > 0 ? (actualPaid / taxableMargin) * 100 : null,
    // sold GST deals where nothing was recorded as GST paid (worth a look)
    noGstRecordedCount: rows.filter((r) => r.actual === 0 && r.ideal > 0)
      .length,
    // filing status
    r1Pending: sold.filter((d) => !d.r2Filed).length,
    r1Filed: sold.filter((d) => d.r2Filed).length,
    r3bPending: purchaseDeals.filter((d) => !d.r1Filed).length,
    r3bFiled: purchaseDeals.filter((d) => d.r1Filed).length,
    // sold-looking deals missing a selling price or a sale/bill date
    saleIssueCount: gstDeals.filter((d) => !d.r2Filed && saleDataIssue(d))
      .length,
    rows,
  };
};
