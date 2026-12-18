import {
  getDealTags,
  purchaseBillState,
  sellingBillState,
} from "./PhoneBadges";
import { billedToOf, billDiffersFromSale } from "./gstUtils";

// ── Billing filters ─────────────────────────────────────────────────────────
//   billedTo     party the bill was raised to (falls back to Sold To)
//   billMismatch "yes" → billing differs from the sale, "no" → same as sale
export const matchesBillingFilters = (d, filters) => {
  if (filters.billedTo && billedToOf(d) !== filters.billedTo) return false;
  if (filters.billMismatch === "yes" && !billDiffersFromSale(d)) return false;
  if (filters.billMismatch === "no" && billDiffersFromSale(d)) return false;
  return true;
};

/**
 * Shared deal-filter logic, so Deals, Dashboard and Payments all filter the
 * same way.
 *
 * Tag filter keys (add TAG_FILTER_DEFAULTS to a screen's filter state):
 *   tags         array of colour keys a deal must have
 *   tagMatch     "all" (deal needs EVERY selected tag) | "any" (at least one)
 *   excludeTags  array of colour keys a deal must NOT have
 *   noTag        "true" → only deals with no tags at all (overrides the rest)
 */
export const TAG_FILTER_DEFAULTS = {
  tags: [],
  tagMatch: "all",
  excludeTags: [],
  noTag: "",
};

// ── Tags ────────────────────────────────────────────────────────────────────
export const matchesTagFilters = (deal, filters) => {
  const dealTags = getDealTags(deal);

  if (filters.noTag) return dealTags.length === 0;

  const exclude = filters.excludeTags || [];
  if (exclude.length > 0 && dealTags.some((t) => exclude.includes(t))) {
    return false;
  }

  const include = filters.tags || [];
  if (include.length > 0) {
    const ok =
      filters.tagMatch === "any"
        ? include.some((t) => dealTags.includes(t))
        : include.every((t) => dealTags.includes(t));
    if (!ok) return false;
  }
  return true;
};

// ── Purchase / selling bill attached ────────────────────────────────────────
export const matchesBillFilters = (deal, filters) => {
  if (filters.purchaseBill && purchaseBillState(deal) !== filters.purchaseBill)
    return false;
  if (filters.sellingBill && sellingBillState(deal) !== filters.sellingBill)
    return false;
  return true;
};

// ── Every deal-level filter (search & date range are handled by each screen) ─
export const matchesDealFilters = (d, filters) => {
  if (
    filters.status &&
    filters.status !== "all" &&
    d.dealStatus !== filters.status
  )
    return false;
  if (filters.product && d.product !== filters.product) return false;
  if (filters.account && d.purchaseAccount !== filters.account) return false;
  if (filters.purchasedFrom && d.purchasedFrom !== filters.purchasedFrom)
    return false;
  if (filters.soldTo && d.soldTo !== filters.soldTo) return false;
  if (filters.creditCard && d.creditCard !== filters.creditCard) return false;
  if (filters.commissionTo && d.commissionTo !== filters.commissionTo)
    return false;
  if (filters.withGST === "true" && !d.withGST) return false;
  if (filters.withGST === "false" && d.withGST) return false;
  if (filters.hasCashback === "yes" && !(d.cashback > 0)) return false;
  if (
    filters.hasCashback === "expected" &&
    !(d.cashbackExpected && !(d.cashback > 0))
  )
    return false;
  if (filters.hasCashback === "no" && (d.cashback > 0 || d.cashbackExpected))
    return false;
  if (filters.hasCommission === "yes" && !(d.commissionAmount > 0))
    return false;
  if (filters.hasCommission === "no" && d.commissionAmount > 0) return false;
  if (filters.r1Status && d.r1Status !== filters.r1Status) return false;
  if (filters.r2Status && d.r2Status !== filters.r2Status) return false;
  if (!matchesBillFilters(d, filters)) return false;
  if (!matchesBillingFilters(d, filters)) return false;
  if (!matchesTagFilters(d, filters)) return false;
  return true;
};

// True when any deal-level filter is set (ignores search, dates and tagMatch,
// which only has meaning alongside a tag selection).
export const hasActiveDealFilters = (filters) =>
  Object.entries(filters).some(([k, v]) => {
    if (k === "search" || k === "dateFrom" || k === "dateTo") return false;
    if (k === "tagMatch") return false;
    if (Array.isArray(v)) return v.length > 0;
    if (k === "status") return !!v && v !== "all";
    return !!v;
  });
