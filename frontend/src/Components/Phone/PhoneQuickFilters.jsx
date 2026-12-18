import React, { useState } from "react";
import { usePhone } from "./PhoneContext";
import { TAG_COLORS, TagDot, tagText } from "./PhoneBadges";

/**
 * PhoneQuickFilters — the collapsible capsule filter panel shared by the
 * Deals, Payments and Dashboard tabs, so all three offer the same filters.
 *
 * Props:
 *   filters      current filter values (see TAG_FILTER_DEFAULTS in
 *                phoneFilterUtils for the tag keys)
 *   setFilters   the React state setter for those filters
 */

// ── Capsule filter button ───────────────────────────────────────────────────
export const Capsule = ({
  active,
  onClick,
  children,
  activeColor = "gray",
}) => {
  const activeClasses = {
    indigo: "bg-indigo-600 text-white border-indigo-600 shadow-sm",
    emerald: "bg-emerald-400 text-white border-emerald-400 shadow-sm",
    amber: "bg-amber-300 text-white border-amber-300 shadow-sm",
    slate: "bg-slate-600 text-white border-slate-600 shadow-sm",
    gray: "bg-slate-300 text-white border-slate-300 shadow-sm",
    rose: "bg-rose-500 text-white border-rose-500 shadow-sm",
  };
  return (
    <button
      onClick={onClick}
      className={`px-3 py-1.5 rounded-full text-xs font-semibold border transition-colors whitespace-nowrap
        ${
          active
            ? activeClasses[activeColor]
            : "bg-white text-slate-500 border-slate-200 hover:bg-slate-50"
        }`}
    >
      {children}
    </button>
  );
};

// ── Capsule definitions ─────────────────────────────────────────────────────
const statusCapsules = [
  { key: "all", label: "All Status", color: "slate" },
  { key: "unsold", label: "Unsold", color: "gray" },
  { key: "pending_payment", label: "Payment Pending", color: "amber" },
  { key: "complete", label: "Complete", color: "emerald" },
  { key: "excess_payment", label: "Excess Payment", color: "rose" },
];

const cashbackCapsules = [
  { key: "", label: "All", color: "slate" },
  { key: "yes", label: "Cashback Received", color: "emerald" },
  { key: "expected", label: "Cashback Pending", color: "amber" },
  { key: "no", label: "No Cashback", color: "gray" },
];

const gstCapsules = [
  { key: "", label: "All", color: "slate" },
  { key: "true", label: "With GST", color: "indigo" },
  { key: "false", label: "Without GST", color: "gray" },
];

const r1Capsules = [
  { key: "", label: "All R1", color: "slate" },
  { key: "filed", label: "R1 Filed", color: "emerald" },
  { key: "pending", label: "R1 Pending", color: "indigo" },
  { key: "not_applicable", label: "N/A", color: "gray" },
];

const r2Capsules = [
  { key: "", label: "All R3B", color: "slate" },
  { key: "filed", label: "R3B Filed", color: "emerald" },
  { key: "pending", label: "R3B Pending", color: "indigo" },
  { key: "not_applicable", label: "N/A", color: "gray" },
];

const purchaseBillCapsules = [
  { key: "", label: "All Purchase Bills", color: "slate" },
  { key: "attached", label: "Purchase Bill Attached", color: "emerald" },
  { key: "missing", label: "Purchase Bill Missing", color: "amber" },
];

const sellingBillCapsules = [
  { key: "", label: "All Selling Bills", color: "slate" },
  { key: "attached", label: "Selling Bill Attached", color: "emerald" },
  { key: "missing", label: "Selling Bill Missing", color: "amber" },
  { key: "not_applicable", label: "N/A", color: "gray" },
];

const billingCapsules = [
  { key: "", label: "All Billing", color: "slate" },
  { key: "yes", label: "Billed ≠ Sold", color: "amber" },
  { key: "no", label: "Billed Same as Sold", color: "emerald" },
];

const find = (list, key) => list.find((c) => c.key === key);

const RowLabel = ({ children }) => (
  <span className="text-[11px] font-bold uppercase tracking-wide text-slate-400 shrink-0 w-10">
    {children}
  </span>
);

// One capsule row for a simple single-select filter. Defined at module level
// (not inside the panel) so its horizontal scroll position survives re-renders.
const Row = ({ list, value, field, fallbackKey, setFilters }) => (
  <div className="flex items-center gap-2 overflow-x-auto hide-scrollbar pb-1">
    {list.map((c) => (
      <Capsule
        key={c.key || fallbackKey}
        active={value === c.key}
        activeColor={c.color}
        onClick={() => setFilters((f) => ({ ...f, [field]: c.key }))}
      >
        {c.label}
      </Capsule>
    ))}
  </div>
);

const PhoneQuickFilters = ({ filters, setFilters }) => {
  const { tagLabels } = usePhone();
  const [open, setOpen] = useState(false);

  const include = filters.tags || [];
  const exclude = filters.excludeTags || [];
  const noTag = !!filters.noTag;
  const anyTagFilter = noTag || include.length > 0 || exclude.length > 0;

  // ── tag handlers (a colour can't be both "must have" and "must not have") ─
  const toggleInclude = (key) =>
    setFilters((f) => {
      const cur = f.tags || [];
      return {
        ...f,
        tags: cur.includes(key) ? cur.filter((t) => t !== key) : [...cur, key],
        excludeTags: (f.excludeTags || []).filter((t) => t !== key),
        noTag: "",
      };
    });

  const toggleExclude = (key) =>
    setFilters((f) => {
      const cur = f.excludeTags || [];
      return {
        ...f,
        excludeTags: cur.includes(key)
          ? cur.filter((t) => t !== key)
          : [...cur, key],
        tags: (f.tags || []).filter((t) => t !== key),
        noTag: "",
      };
    });

  const clearTags = () =>
    setFilters((f) => ({ ...f, tags: [], excludeTags: [], noTag: "" }));

  const toggleNoTag = () =>
    setFilters((f) => ({
      ...f,
      noTag: f.noTag ? "" : "true",
      tags: [],
      excludeTags: [],
    }));

  const setTagMatch = (mode) => setFilters((f) => ({ ...f, tagMatch: mode }));

  // Summary capsule for the collapsed header
  const tagSummary = noTag
    ? "No Tag"
    : include.length || exclude.length
      ? [
          include.length ? `Has ${include.length}` : "",
          exclude.length ? `Hide ${exclude.length}` : "",
        ]
          .filter(Boolean)
          .join(" · ")
      : "All Tags";

  return (
    <div className="mb-5">
      {/* Filter header */}
      <button
        onClick={() => setOpen((v) => !v)}
        className="w-full flex items-center justify-between px-4 py-2.5 bg-white border border-slate-200 rounded-xl hover:bg-slate-50 transition-colors"
      >
        <div className="flex items-center gap-2 min-w-0">
          <span className="text-sm font-semibold text-slate-700 shrink-0">
            Filters
          </span>

          {/* Show selected filters when collapsed */}
          {!open && (
            <div className="flex items-center gap-1.5 min-w-0 overflow-x-auto hide-scrollbar">
              <Capsule
                active={true}
                activeColor={
                  find(statusCapsules, filters.status)?.color || "slate"
                }
              >
                {find(statusCapsules, filters.status)?.label || "All Status"}
              </Capsule>

              <Capsule
                active={true}
                activeColor={
                  find(cashbackCapsules, filters.hasCashback)?.color || "slate"
                }
              >
                {find(cashbackCapsules, filters.hasCashback)?.label || "All"}
              </Capsule>

              <Capsule
                active={true}
                activeColor={
                  find(gstCapsules, filters.withGST)?.color || "slate"
                }
              >
                {find(gstCapsules, filters.withGST)?.label || "All"}
              </Capsule>

              <Capsule
                active={true}
                activeColor={
                  find(r1Capsules, filters.r1Status)?.color || "slate"
                }
              >
                {find(r1Capsules, filters.r1Status)?.label || "All R1"}
              </Capsule>

              <Capsule
                active={true}
                activeColor={
                  find(r2Capsules, filters.r2Status)?.color || "slate"
                }
              >
                {find(r2Capsules, filters.r2Status)?.label || "All R3B"}
              </Capsule>

              <Capsule
                active={true}
                activeColor={
                  find(purchaseBillCapsules, filters.purchaseBill)?.color ||
                  "slate"
                }
              >
                {find(purchaseBillCapsules, filters.purchaseBill)?.label ||
                  "All Purchase Bills"}
              </Capsule>

              <Capsule
                active={true}
                activeColor={
                  find(sellingBillCapsules, filters.sellingBill)?.color ||
                  "slate"
                }
              >
                {find(sellingBillCapsules, filters.sellingBill)?.label ||
                  "All Selling Bills"}
              </Capsule>

              {"billMismatch" in filters && (
                <Capsule
                  active={true}
                  activeColor={
                    find(billingCapsules, filters.billMismatch)?.color ||
                    "slate"
                  }
                >
                  {find(billingCapsules, filters.billMismatch)?.label ||
                    "All Billing"}
                </Capsule>
              )}

              <Capsule
                active={true}
                activeColor={anyTagFilter ? "indigo" : "slate"}
              >
                {tagSummary}
              </Capsule>
            </div>
          )}
        </div>

        <span className="text-slate-400 text-xs shrink-0 ml-3">
          {open ? "▲" : "▼"}
        </span>
      </button>

      {/* Expanded filters */}
      <div
        className={`overflow-hidden transition-all duration-300 ease-in-out ${
          open
            ? "max-h-[40rem] opacity-100 translate-y-0 mt-3"
            : "max-h-0 opacity-0 -translate-y-2 mt-0"
        }`}
      >
        <div className="space-y-2">
          <Row
            list={statusCapsules}
            value={filters.status}
            field="status"
            setFilters={setFilters}
          />
          <Row
            list={cashbackCapsules}
            value={filters.hasCashback}
            field="hasCashback"
            setFilters={setFilters}
            fallbackKey="all"
          />
          <Row
            list={gstCapsules}
            value={filters.withGST}
            field="withGST"
            setFilters={setFilters}
            fallbackKey="all-gst"
          />
          <Row
            list={r1Capsules}
            value={filters.r1Status}
            field="r1Status"
            setFilters={setFilters}
            fallbackKey="all-r1"
          />
          {/* R3B (stored as r2Filed) */}
          <Row
            list={r2Capsules}
            value={filters.r2Status}
            field="r2Status"
            setFilters={setFilters}
            fallbackKey="all-r2"
          />
          <Row
            list={purchaseBillCapsules}
            value={filters.purchaseBill}
            field="purchaseBill"
            setFilters={setFilters}
            fallbackKey="all-pbill"
          />
          <Row
            list={sellingBillCapsules}
            value={filters.sellingBill}
            field="sellingBill"
            setFilters={setFilters}
            fallbackKey="all-sbill"
          />
          {"billMismatch" in filters && (
            <Row
              list={billingCapsules}
              value={filters.billMismatch}
              field="billMismatch"
              setFilters={setFilters}
              fallbackKey="all-billing"
            />
          )}

          {/* Tags to include: tap several to combine them */}
          <div className="flex items-center gap-2 overflow-x-auto hide-scrollbar pb-1">
            <RowLabel>Has</RowLabel>
            <Capsule
              active={!anyTagFilter}
              activeColor="slate"
              onClick={clearTags}
            >
              All Tags
            </Capsule>
            {TAG_COLORS.map((c) => {
              const on = include.includes(c.key);
              return (
                <button
                  key={c.key}
                  onClick={() => toggleInclude(c.key)}
                  className={`inline-flex items-center gap-1.5 px-3 py-1.5 rounded-full text-xs font-semibold border transition-colors whitespace-nowrap ${
                    on
                      ? `${c.soft} ring-2 ring-offset-1 ${c.ring}`
                      : "bg-white text-slate-500 border-slate-200 hover:bg-slate-50"
                  }`}
                >
                  <TagDot color={c.key} size="sm" />
                  {tagText(tagLabels, c.key)}
                </button>
              );
            })}
            <Capsule active={noTag} activeColor="gray" onClick={toggleNoTag}>
              No Tag
            </Capsule>
          </div>

          {/* How several selected tags combine (only matters with 2+) */}
          {include.length > 1 && (
            <div className="flex items-center gap-2 overflow-x-auto hide-scrollbar pb-1">
              <RowLabel>Match</RowLabel>
              <Capsule
                active={filters.tagMatch !== "any"}
                activeColor="indigo"
                onClick={() => setTagMatch("all")}
              >
                All selected tags
              </Capsule>
              <Capsule
                active={filters.tagMatch === "any"}
                activeColor="indigo"
                onClick={() => setTagMatch("any")}
              >
                Any selected tag
              </Capsule>
            </div>
          )}

          {/* Tags to exclude: hide deals carrying any of these */}
          <div className="flex items-center gap-2 overflow-x-auto hide-scrollbar pb-1">
            <RowLabel>Hide</RowLabel>
            {TAG_COLORS.map((c) => {
              const on = exclude.includes(c.key);
              return (
                <button
                  key={c.key}
                  onClick={() => toggleExclude(c.key)}
                  className={`inline-flex items-center gap-1.5 px-3 py-1.5 rounded-full text-xs font-semibold border transition-colors whitespace-nowrap ${
                    on
                      ? "bg-rose-50 text-rose-600 border-rose-300 ring-2 ring-offset-1 ring-rose-200"
                      : "bg-white text-slate-500 border-slate-200 hover:bg-slate-50"
                  }`}
                >
                  <TagDot color={c.key} size="sm" />
                  <span className={on ? "line-through" : ""}>
                    {tagText(tagLabels, c.key)}
                  </span>
                </button>
              );
            })}
          </div>
        </div>
      </div>
    </div>
  );
};

export default PhoneQuickFilters;
