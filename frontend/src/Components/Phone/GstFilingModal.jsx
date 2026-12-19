import React, { useEffect, useMemo, useState } from "react";
import { usePhone } from "./PhoneContext";
import { Modal, Btn, Spinner, ConfirmModal } from "./PhoneUI";
import {
  DATE_BASES,
  dateOfBasis,
  billAmountOf,
  billedToOf,
  creditDateOf,
  isGstSale,
  isSoldGstDeal,
  saleDataIssue,
  SALE_ISSUE_LABEL,
  splitInclusive,
  build3BLedger,
} from "./gstUtils";

// ─────────────────────────────────────────────────────────────────────────────
// Monthly GST filing helper.
//
// Pick a return + month, see what should be reported, and mark the matching
// deals as Filed in one go (or flip a month back to Pending).
//
//   R1  → SALES. GST sales (bought with GST, or sold on a GST bill) billed in
//         that month, valued at the bill amount. Default date: Bill Date.
//   R3B → the monthly SUMMARY return:
//           outward sales + tax (same sales as R1, by bill date)
//           − input credit on GST purchases (by credit date)
//           − credit carried forward from earlier months (running ledger)
//           = GST payable in cash (or credit carried forward to next month).
//         The deals marked "R3B filed" are the purchases whose credit was
//         claimed. Default date: Credit Date = purchase/invoice date, or the
//         Item Received Date when the phone arrived later.
//
// Deals from earlier months that are still pending are listed separately and
// are NOT counted unless "Include older pending deals" is ticked.
//
// Legacy field names: R1 is stored in r2Filed / r2FiledDate, R3B in
// r1Filed / r1FiledDate.
// ─────────────────────────────────────────────────────────────────────────────

const MONTHS = [
  "January", "February", "March", "April", "May", "June",
  "July", "August", "September", "October", "November", "December",
];

const CREDIT_BASIS = { key: "credit", label: "Credit Date", short: "Credit" };

const RETURNS = {
  r1: {
    label: "R1",
    fileKey: "r2Filed",
    defaultBasis: "bill",
    bases: DATE_BASES,
    eligible: (d) => isSoldGstDeal(d),
    amountOf: (d) => billAmountOf(d),
    partyOf: (d) => billedToOf(d),
    valueLabel: "Billed value (incl. GST)",
  },
  r3b: {
    label: "R3B",
    fileKey: "r1Filed",
    defaultBasis: "credit",
    bases: [CREDIT_BASIS, ...DATE_BASES],
    eligible: (d) => !!d.withGST,
    amountOf: (d) => d.buyingPrice,
    partyOf: (d) => d.purchasedFrom,
    valueLabel: "Purchase value (incl. GST)",
  },
};

const localISO = (dt) =>
  `${dt.getFullYear()}-${String(dt.getMonth() + 1).padStart(2, "0")}-${String(dt.getDate()).padStart(2, "0")}`;

const Segmented = ({ value, onChange, options }) => (
  <div className="inline-flex flex-wrap rounded-lg border border-slate-200 bg-slate-50 p-0.5">
    {options.map((o) => (
      <button
        key={o.key}
        type="button"
        onClick={() => onChange(o.key)}
        className={`px-3 py-1.5 rounded-md text-xs font-semibold transition-colors ${
          value === o.key
            ? "bg-white text-indigo-700 shadow-sm"
            : "text-slate-500 hover:text-slate-700"
        }`}
      >
        {o.label}
      </button>
    ))}
  </div>
);

const selectCls =
  "border border-slate-200 rounded-lg px-3 py-2 text-sm text-slate-800 bg-white focus:outline-none focus:ring-2 focus:ring-indigo-400 focus:border-transparent";

// One label / value line in a totals box
const Line = ({ label, value, strong, tone = "slate", sub }) => (
  <div className="flex items-center justify-between gap-3">
    <span
      className={`text-xs ${strong ? "font-bold" : "font-semibold"} ${
        tone === "indigo"
          ? "text-indigo-600"
          : tone === "emerald"
            ? "text-emerald-700"
            : tone === "rose"
              ? "text-rose-600"
              : "text-slate-600"
      }`}
    >
      {label}
      {sub && <span className="ml-1 font-normal text-slate-400">{sub}</span>}
    </span>
    <span
      className={`text-sm ${strong ? "font-extrabold" : "font-bold"} text-slate-800 shrink-0`}
    >
      {value}
    </span>
  </div>
);

const GstFilingModal = ({ onClose, onDone, initialReturn = "r1" }) => {
  const { getDeals, setGstFiling, formatCurrency, formatDate, tsFromDate } =
    usePhone();

  const now = new Date();
  // Returns for a month are normally filed in the following month,
  // so default to last month.
  const prev = new Date(now.getFullYear(), now.getMonth() - 1, 1);

  const [deals, setDeals] = useState([]);
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState(null);
  const [confirming, setConfirming] = useState(false); // typed-CONFIRM step

  const [returnType, setReturnTypeState] = useState(initialReturn);
  const [basis, setBasis] = useState(RETURNS[initialReturn].defaultBasis);
  const setReturnType = (rt) => {
    setReturnTypeState(rt);
    setBasis(RETURNS[rt].defaultBasis);
  };
  const [mode, setMode] = useState("filed"); // "filed" | "pending"
  const [year, setYear] = useState(prev.getFullYear());
  const [month, setMonth] = useState(prev.getMonth()); // 0-based
  const [includeOlder, setIncludeOlder] = useState(false);
  const [showOlder, setShowOlder] = useState(false);
  const [showIssues, setShowIssues] = useState(false);
  const [filedDate, setFiledDate] = useState(localISO(now));
  const [selected, setSelected] = useState(new Set());
  // Optional: opening credit as per the CA's ledger (overrides the computed one)
  const [openingOverride, setOpeningOverride] = useState("");
  const [showLedger, setShowLedger] = useState(false);

  useEffect(() => {
    let alive = true;
    (async () => {
      try {
        const data = await getDeals({});
        if (alive) setDeals(data?.deals || []);
      } catch (e) {
        if (alive) setError(e.message || "Failed to load deals");
      } finally {
        if (alive) setLoading(false);
      }
    })();
    return () => {
      alive = false;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const cfg = RETURNS[returnType];
  const basisCfg = cfg.bases.find((b) => b.key === basis) || cfg.bases[0];
  const monthStart = new Date(year, month, 1).getTime();
  const monthEnd = new Date(year, month + 1, 1).getTime(); // exclusive
  const monthLabel = `${MONTHS[month]} ${year}`;
  const verb = mode === "filed" ? "Filed" : "Pending";

  // ── Deal lists ────────────────────────────────────────────────────────────
  const { monthDeals, olderDeals, issues, summary3B } = useMemo(() => {
    const c = RETURNS[returnType];
    const tsOf = (d) =>
      basis === "credit" ? creditDateOf(d) : dateOfBasis(d, basis);
    const byDate = (a, b) => (tsOf(a) || 0) - (tsOf(b) || 0);

    const monthList = [];
    const olderList = [];
    deals.forEach((d) => {
      if (!c.eligible(d)) return;
      const ts = tsOf(d);
      if (!ts) return; // no date on the chosen basis — see "issues"
      const isFiled = !!d[c.fileKey];
      const inMonth = ts >= monthStart && ts < monthEnd;
      if (mode === "filed") {
        if (isFiled) return;
        if (inMonth) monthList.push(d);
        else if (ts < monthStart) olderList.push(d);
      } else if (isFiled && inMonth) {
        monthList.push(d);
      }
    });

    // Sold-looking GST deals that can't be placed in R1 (missing price/date)
    const issueList =
      returnType === "r1"
        ? deals.filter(
            (d) => (isGstSale(d) && !d.r2Filed && saleDataIssue(d)),
          )
        : [];

    return {
      monthDeals: monthList.sort(byDate),
      olderDeals: olderList.sort(byDate),
      issues: issueList,
      summary3B:
        returnType === "r3b"
          ? build3BLedger(deals, monthStart, tsOf, openingOverride)
          : null,
    };
  }, [deals, returnType, basis, mode, monthStart, monthEnd, openingOverride]);

  // Deals that can be marked: this month, plus older ones only when included
  const markable = useMemo(
    () => (includeOlder ? [...olderDeals, ...monthDeals] : monthDeals),
    [includeOlder, olderDeals, monthDeals],
  );

  // Whenever the list changes, start with every markable deal ticked
  useEffect(() => {
    setSelected(new Set(markable.map((d) => d._id)));
  }, [markable]);

  const toggle = (id) =>
    setSelected((s) => {
      const n = new Set(s);
      n.has(id) ? n.delete(id) : n.add(id);
      return n;
    });

  const allTicked = markable.length > 0 && markable.every((d) => selected.has(d._id));
  const sumOf = (list) =>
    list.reduce((s, d) => s + (Number(cfg.amountOf(d)) || 0), 0);
  const chosen = markable.filter((d) => selected.has(d._id));
  const chosenSplit = splitInclusive(sumOf(chosen));
  const monthSplit = splitInclusive(sumOf(monthDeals));
  const olderSplit = splitInclusive(sumOf(olderDeals));

  const submit = async () => {
    const ids = chosen.map((d) => d._id);
    if (!ids.length) return;
    setSaving(true);
    setError(null);
    try {
      const res = await setGstFiling({
        returnType,
        filed: mode === "filed",
        dealIds: ids,
        filedDate: mode === "filed" ? tsFromDate(filedDate) : undefined,
      });
      const n = res?.updated ?? ids.length;
      onDone?.(`${n} deal${n !== 1 ? "s" : ""} marked ${cfg.label} ${verb}`);
      onClose();
    } catch (e) {
      setError(e.message || "Failed to update GST filing");
      setConfirming(false);
    } finally {
      setSaving(false);
    }
  };

  const years = Array.from({ length: 5 }, (_, i) => now.getFullYear() - 3 + i);
  const tsOfRow = (d) =>
    basis === "credit" ? creditDateOf(d) : dateOfBasis(d, basis);

  // ── One deal row (checkbox optional) ──────────────────────────────────────
  const DealRow = ({ d, selectable, older }) => {
    const ts = tsOfRow(d);
    const received =
      returnType === "r3b" &&
      d.itemReceivedDate &&
      d.itemReceivedDate > (d.purchaseDate || 0);
    return (
      <label
        className={`flex items-center gap-3 px-3 py-2.5 ${
          selectable ? "cursor-pointer hover:bg-slate-50" : "opacity-60"
        }`}
      >
        <input
          type="checkbox"
          className="w-4 h-4 accent-indigo-600 shrink-0"
          checked={selectable && selected.has(d._id)}
          disabled={!selectable}
          onChange={() => toggle(d._id)}
        />
        <div className="flex-1 min-w-0">
          <p className="text-sm font-medium text-slate-800 truncate">
            {d.product}
            {returnType === "r1" && !d.withGST && (
              <span className="ml-1.5 text-[10px] font-semibold text-violet-700 bg-violet-50 border border-violet-200 px-1.5 py-0.5 rounded">
                bought without GST
              </span>
            )}
          </p>
          <p className="text-xs text-slate-400 truncate">
            {basisCfg.short} {formatDate(ts)}
            {received && ` (received ${formatDate(d.itemReceivedDate)})`}
            {cfg.partyOf(d) ? ` · ${cfg.partyOf(d)}` : ""}
            {returnType === "r1" &&
              d.soldTo &&
              d.soldTo !== cfg.partyOf(d) &&
              ` (sold to ${d.soldTo})`}
            {older && (
              <span className="ml-2 text-amber-600 font-semibold">older</span>
            )}
          </p>
        </div>
        <span className="text-xs font-semibold text-slate-600 shrink-0">
          {formatCurrency(cfg.amountOf(d))}
        </span>
      </label>
    );
  };

  return (
    <Modal title="GST Filing — R1 / R3B" onClose={onClose}>
      {confirming && (
        <ConfirmModal
          title={`Mark ${chosen.length} deal${chosen.length !== 1 ? "s" : ""} as ${cfg.label} ${verb}?`}
          body={`${cfg.label} · ${monthLabel}${
            includeOlder && olderDeals.length ? " (incl. older pending deals)" : ""
          }. ${cfg.valueLabel}: ${formatCurrency(chosenSplit.total)}. Taxable value: ${formatCurrency(chosenSplit.taxable)}. GST: ${formatCurrency(chosenSplit.tax)}. Type CONFIRM to proceed.`}
          confirmTextRequired={true}
          onConfirm={submit}
          onCancel={() => setConfirming(false)}
          loading={saving}
        />
      )}
      <div className="space-y-4">
        {/* Return + action */}
        <div className="flex flex-wrap items-center gap-3">
          <Segmented
            value={returnType}
            onChange={setReturnType}
            options={[
              { key: "r1", label: "R1 · Sales" },
              { key: "r3b", label: "R3B · Summary" },
            ]}
          />
          <Segmented
            value={mode}
            onChange={setMode}
            options={[
              { key: "filed", label: "Mark as Filed" },
              { key: "pending", label: "Mark as Pending" },
            ]}
          />
        </div>

        {/* Which date decides the month */}
        <div className="flex flex-wrap items-center gap-2">
          <span className="text-xs text-slate-400 font-medium">Match on</span>
          <Segmented
            value={basis}
            onChange={setBasis}
            options={cfg.bases.map((b) => ({
              key: b.key,
              label: b.label + (b.key === cfg.defaultBasis ? " (default)" : ""),
            }))}
          />
        </div>

        {/* Month */}
        <div className="flex flex-wrap items-end gap-3">
          <div>
            <p className="text-xs text-slate-400 font-medium mb-1">Month</p>
            <select
              className={selectCls}
              value={month}
              onChange={(e) => setMonth(Number(e.target.value))}
            >
              {MONTHS.map((m, i) => (
                <option key={m} value={i}>
                  {m}
                </option>
              ))}
            </select>
          </div>
          <div>
            <p className="text-xs text-slate-400 font-medium mb-1">Year</p>
            <select
              className={selectCls}
              value={year}
              onChange={(e) => setYear(Number(e.target.value))}
            >
              {years.map((y) => (
                <option key={y} value={y}>
                  {y}
                </option>
              ))}
            </select>
          </div>
          {mode === "filed" && (
            <div>
              <p className="text-xs text-slate-400 font-medium mb-1">
                Filing date
              </p>
              <input
                type="date"
                className={selectCls}
                value={filedDate}
                onChange={(e) => setFiledDate(e.target.value)}
              />
            </div>
          )}
        </div>

        <p className="text-xs text-slate-400">
          {returnType === "r1"
            ? "R1 lists GST sales (bought with GST, or sold on a GST bill) at their bill amount. "
            : "R3B deals are the GST purchases whose input credit is claimed. "}
          Matched on {basisCfg.label.toLowerCase()}
          {basis === "bill" ? " (sale date if no bill date)" : ""}
          {basis === "credit"
            ? " — the purchase date, or the item received date if it arrived later"
            : ""}
          .{" "}
          {mode === "filed"
            ? `Showing pending ${cfg.label} deals for ${monthLabel}.`
            : `Showing filed ${cfg.label} deals dated in ${monthLabel} (by ${basisCfg.label.toLowerCase()}).`}
        </p>

        {/* ── R3B: the actual 3B summary for the month ─────────────────── */}
        {summary3B && !loading && (
          <div className="border border-indigo-100 bg-indigo-50/50 rounded-xl px-3 py-3 space-y-2">
            <p className="text-xs font-bold uppercase tracking-widest text-indigo-500">
              GSTR-3B · {monthLabel}
            </p>
            <div className="space-y-1.5">
              <Line
                label="3.1(a) Outward taxable value"
                sub={`${summary3B.sales.length} sale${summary3B.sales.length !== 1 ? "s" : ""}, by bill date`}
                value={formatCurrency(summary3B.outward.taxable)}
              />
              <Line
                label="Output GST on sales"
                value={formatCurrency(summary3B.outward.tax)}
              />
              <Line
                label="4(A) Input tax credit"
                sub={`${summary3B.purchases.length} purchase${summary3B.purchases.length !== 1 ? "s" : ""} · taxable ${formatCurrency(summary3B.itc.taxable)}`}
                value={`− ${formatCurrency(summary3B.itc.tax)}`}
              />
              <Line
                label="Net for this month"
                sub="output − this month's credit"
                value={formatCurrency(summary3B.net)}
              />
              <Line
                tone="emerald"
                label="Credit brought forward"
                sub={
                  summary3B.openingOverridden
                    ? `as per CA (computed ${formatCurrency(summary3B.computedOpening)})`
                    : "unused credit from earlier months"
                }
                value={formatCurrency(summary3B.opening)}
              />
              <Line
                label="Credit used this month"
                sub={`of ${formatCurrency(summary3B.available)} available`}
                value={`− ${formatCurrency(summary3B.creditUsed)}`}
              />
              <div className="border-t border-indigo-100 pt-1.5 space-y-1.5">
                <Line
                  strong
                  tone={summary3B.cashPayable > 0 ? "rose" : "emerald"}
                  label="GST payable in cash"
                  value={formatCurrency(summary3B.cashPayable)}
                />
                <Line
                  strong
                  tone="emerald"
                  label="Credit carried forward to next month"
                  value={formatCurrency(summary3B.closing)}
                />
              </div>
            </div>

            {/* Opening balance override */}
            <div className="flex flex-wrap items-center gap-2 pt-1">
              <span className="text-[11px] text-slate-500 font-medium">
                Opening credit as per CA (optional)
              </span>
              <input
                type="number"
                min="0"
                placeholder={String(summary3B.computedOpening)}
                value={openingOverride}
                onChange={(e) => setOpeningOverride(e.target.value)}
                onWheel={(e) => e.target.blur()}
                className="w-32 border border-slate-200 rounded-lg px-2 py-1 text-xs bg-white focus:outline-none focus:ring-2 focus:ring-indigo-400"
              />
              {openingOverride !== "" && (
                <button
                  type="button"
                  onClick={() => setOpeningOverride("")}
                  className="text-[11px] text-indigo-500 hover:text-indigo-700 font-medium"
                >
                  Use computed
                </button>
              )}
            </div>

            {/* Month-by-month ledger */}
            {summary3B.history.length > 0 && (
              <div>
                <button
                  type="button"
                  onClick={() => setShowLedger((v) => !v)}
                  className="text-[11px] font-semibold text-indigo-600 hover:text-indigo-800"
                >
                  {showLedger ? "Hide" : "Show"} credit ledger ({summary3B.history.length} earlier month
                  {summary3B.history.length !== 1 ? "s" : ""}) {showLedger ? "▲" : "▼"}
                </button>
                {showLedger && (
                  <div className="mt-1.5 overflow-x-auto rounded-lg border border-indigo-100 bg-white">
                    <table className="w-full text-[11px]">
                      <thead className="bg-slate-50 text-slate-400 uppercase tracking-wide">
                        <tr>
                          <th className="text-left font-medium px-2 py-1.5">Month</th>
                          <th className="text-right font-medium px-2 py-1.5">Opening</th>
                          <th className="text-right font-medium px-2 py-1.5">Output</th>
                          <th className="text-right font-medium px-2 py-1.5">Credit</th>
                          <th className="text-right font-medium px-2 py-1.5">Cash</th>
                          <th className="text-right font-medium px-2 py-1.5">Closing</th>
                        </tr>
                      </thead>
                      <tbody className="divide-y divide-slate-100">
                        {summary3B.history.map((h) => {
                          const dt = new Date(h.monthStart);
                          return (
                            <tr key={h.monthStart}>
                              <td className="px-2 py-1.5 text-slate-600 whitespace-nowrap">
                                {MONTHS[dt.getMonth()].slice(0, 3)} {dt.getFullYear()}
                              </td>
                              <td className="px-2 py-1.5 text-right text-slate-600">{formatCurrency(h.opening)}</td>
                              <td className="px-2 py-1.5 text-right text-slate-600">{formatCurrency(h.outputTax)}</td>
                              <td className="px-2 py-1.5 text-right text-slate-600">{formatCurrency(h.itcTax)}</td>
                              <td className={`px-2 py-1.5 text-right font-semibold ${h.cashPayable > 0 ? "text-rose-500" : "text-slate-400"}`}>
                                {formatCurrency(h.cashPayable)}
                              </td>
                              <td className="px-2 py-1.5 text-right font-semibold text-emerald-700">{formatCurrency(h.closing)}</td>
                            </tr>
                          );
                        })}
                      </tbody>
                    </table>
                  </div>
                )}
              </div>
            )}
            <p className="text-[11px] text-slate-400">
              All prices are treated as including 18% GST. Credit brought
              forward is worked out from your deals since the first GST month
              on record — if the CA's ledger shows a different balance (credit
              from before you used this site, non-phone purchases, interest /
              late fee etc.), enter it above. The CGST / SGST / IGST split
              isn't tracked here, so it's treated as one credit pool.
            </p>
          </div>
        )}

        {/* ── Deal list for marking ─────────────────────────────────────── */}
        <div className="border border-slate-200 rounded-xl overflow-hidden">
          <div className="flex items-center justify-between px-3 py-2 bg-slate-50 border-b border-slate-100">
            <label className="flex items-center gap-2 text-xs font-semibold text-slate-600 cursor-pointer select-none">
              <input
                type="checkbox"
                className="w-4 h-4 accent-indigo-600"
                checked={allTicked}
                disabled={!markable.length}
                onChange={() =>
                  setSelected(
                    allTicked ? new Set() : new Set(markable.map((d) => d._id)),
                  )
                }
              />
              {monthLabel}
            </label>
            <span className="text-xs text-slate-400">
              {chosen.length} of {markable.length} selected
            </span>
          </div>

          <div className="max-h-64 overflow-y-auto divide-y divide-slate-100">
            {loading ? (
              <div className="flex justify-center py-8">
                <Spinner />
              </div>
            ) : monthDeals.length === 0 ? (
              <p className="text-sm text-slate-400 text-center py-6">
                {mode === "filed"
                  ? `Nothing pending for ${cfg.label} in ${monthLabel}`
                  : `No ${cfg.label}-filed deals in ${monthLabel}`}
              </p>
            ) : (
              monthDeals.map((d) => <DealRow key={d._id} d={d} selectable />)
            )}
          </div>

          {/* This month's totals */}
          <div className="px-3 py-2.5 bg-slate-50 border-t border-slate-100 space-y-1.5">
            <Line
              label={`${cfg.valueLabel} — ${MONTHS[month]}`}
              value={formatCurrency(monthSplit.total)}
            />
            <Line
              tone="indigo"
              label="Taxable value (excl. GST)"
              value={formatCurrency(monthSplit.taxable)}
            />
            <Line
              tone="indigo"
              label={returnType === "r1" ? "GST on sales" : "Input credit (GST)"}
              value={formatCurrency(monthSplit.tax)}
            />
          </div>
        </div>

        {/* ── Older pending deals (separate, not counted by default) ───── */}
        {mode === "filed" && olderDeals.length > 0 && (
          <div className="border border-amber-200 rounded-xl overflow-hidden">
            <button
              type="button"
              onClick={() => setShowOlder((v) => !v)}
              className="w-full flex items-center justify-between px-3 py-2 bg-amber-50 hover:bg-amber-100/60 transition-colors"
            >
              <span className="text-xs font-semibold text-amber-800">
                Older pending {cfg.label} deals before {MONTHS[month]} (
                {olderDeals.length}) · {formatCurrency(olderSplit.total)}
              </span>
              <span className="text-amber-500 text-xs">
                {showOlder ? "▲" : "▼"}
              </span>
            </button>
            <div className="px-3 py-2 border-t border-amber-100 space-y-1">
              <label className="flex items-center gap-2 text-xs text-slate-600 cursor-pointer select-none">
                <input
                  type="checkbox"
                  className="w-4 h-4 accent-indigo-600"
                  checked={includeOlder}
                  onChange={(e) => setIncludeOlder(e.target.checked)}
                />
                Include these in this filing
              </label>
              <p className="text-[11px] text-slate-400">
                Usually these were already filed by your CA in their own month
                and just never marked here — open the earlier month and mark
                them there instead.
              </p>
            </div>
            {showOlder && (
              <div className="max-h-48 overflow-y-auto divide-y divide-amber-100 border-t border-amber-100">
                {olderDeals.map((d) => (
                  <DealRow key={d._id} d={d} selectable={includeOlder} older />
                ))}
              </div>
            )}
          </div>
        )}

        {/* ── R1: sold deals that can't be placed (missing price / date) ── */}
        {returnType === "r1" && issues.length > 0 && (
          <div className="border border-rose-200 rounded-xl overflow-hidden">
            <button
              type="button"
              onClick={() => setShowIssues((v) => !v)}
              className="w-full flex items-center justify-between px-3 py-2 bg-rose-50 hover:bg-rose-100/60 transition-colors"
            >
              <span className="text-xs font-semibold text-rose-700">
                ⚠ {issues.length} sold deal{issues.length !== 1 ? "s" : ""} not
                counted in R1 — missing selling price or sale date
              </span>
              <span className="text-rose-400 text-xs">
                {showIssues ? "▲" : "▼"}
              </span>
            </button>
            {showIssues && (
              <div className="max-h-48 overflow-y-auto divide-y divide-rose-100 border-t border-rose-100">
                {issues.map((d) => (
                  <div
                    key={d._id}
                    className="flex items-center gap-3 px-3 py-2"
                  >
                    <div className="flex-1 min-w-0">
                      <p className="text-sm font-medium text-slate-800 truncate">
                        {d.product}
                      </p>
                      <p className="text-xs text-slate-400 truncate">
                        Bought {formatDate(d.purchaseDate)}
                        {d.soldTo ? ` · ${d.soldTo}` : ""}
                      </p>
                    </div>
                    <span className="text-[11px] font-semibold text-rose-600 shrink-0">
                      {SALE_ISSUE_LABEL[saleDataIssue(d)]}
                    </span>
                  </div>
                ))}
              </div>
            )}
            <p className="px-3 py-2 text-[11px] text-slate-400 border-t border-rose-100">
              Edit these deals to add the selling price / sale date so they
              land in the right month.
            </p>
          </div>
        )}

        {/* Selected totals */}
        {chosen.length !== monthDeals.length || includeOlder ? (
          <div className="px-3 py-2 rounded-lg bg-slate-50 border border-slate-200 space-y-1">
            <Line
              label="Selected to mark"
              sub={`${chosen.length} deal${chosen.length !== 1 ? "s" : ""}`}
              value={formatCurrency(chosenSplit.total)}
            />
            <Line
              tone="indigo"
              label="Taxable / GST"
              value={`${formatCurrency(chosenSplit.taxable)} / ${formatCurrency(chosenSplit.tax)}`}
            />
          </div>
        ) : null}

        {error && <p className="text-sm text-rose-500">{error}</p>}

        <div className="flex justify-end gap-2 pt-1">
          <Btn variant="secondary" onClick={onClose} disabled={saving}>
            Cancel
          </Btn>
          <Btn
            variant={mode === "filed" ? "success" : "primary"}
            onClick={() => {
              setError(null);
              setConfirming(true);
            }}
            disabled={saving || chosen.length === 0}
          >
            {saving
              ? "Saving…"
              : `Mark ${chosen.length} deal${chosen.length !== 1 ? "s" : ""} ${cfg.label} ${verb}`}
          </Btn>
        </div>
      </div>
    </Modal>
  );
};

export default GstFilingModal;
