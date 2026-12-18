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

export const isSoldGstDeal = (d) =>
  !!d && !!d.withGST && Number(billAmountOf(d)) > 0;

// Real margin on the deal (can be negative if billed at a loss) — uses the
// BILL amount, since that is what the GST return is filed on.
export const realMargin = (d) =>
  isSoldGstDeal(d) ? Number(billAmountOf(d)) - (Number(d.buyingPrice) || 0) : 0;

export const idealGst = (d) =>
  isSoldGstDeal(d) ? gstOnMargin(realMargin(d)) : 0;

export const actualGst = (d) =>
  isSoldGstDeal(d) ? Number(d.gstCharge) || 0 : 0;

export const summarizeGst = (deals = []) => {
  const gstDeals = deals.filter((d) => d.withGST);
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
    r3bPending: gstDeals.filter((d) => !d.r1Filed).length,
    r3bFiled: gstDeals.filter((d) => d.r1Filed).length,
    rows,
  };
};
