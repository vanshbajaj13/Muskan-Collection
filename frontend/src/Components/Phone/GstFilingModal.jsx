import React, { useEffect, useMemo, useState } from "react";
import { usePhone } from "./PhoneContext";
import { Modal, Btn, Spinner, ConfirmModal } from "./PhoneUI";
import {
  GST_RATE,
  DATE_BASES,
  dateOfBasis,
  billAmountOf,
  billedToOf,
} from "./gstUtils";

// ─────────────────────────────────────────────────────────────────────────────
// Monthly GST filing helper.
//
// R1 and R3B are filed once a month, so instead of opening every deal this lets
// you pick a return + month and mark all matching GST deals as Filed in one go
// (or flip a month back to Pending if something was marked by mistake).
//
//   R1  → SALES      matched on BILL date by default (GST deals billed in
//                    that month), valued at the bill amount
//   R3B → PURCHASES  matched on purchase date by default
//
// The "Match on" capsules switch either return to purchase / sold / bill date.
//
// Note: legacy field names are kept — R1 (sales) is stored in r2Filed /
// r2FiledDate and R3B (purchases) in r1Filed / r1FiledDate — so no data had
// to be migrated.
// ─────────────────────────────────────────────────────────────────────────────

const MONTHS = [
  "January", "February", "March", "April", "May", "June",
  "July", "August", "September", "October", "November", "December",
];

const RETURNS = {
  r1: {
    label: "R1",
    fileKey: "r2Filed",
    defaultBasis: "bill",
    amountOf: (d) => billAmountOf(d),
    partyOf: (d) => billedToOf(d),
    valueLabel: "Total billed value (incl. GST)",
    taxableLabel: "Expected R1 value (excl. GST)",
  },
  r3b: {
    label: "R3B",
    fileKey: "r1Filed",
    defaultBasis: "purchase",
    amountOf: (d) => d.buyingPrice,
    partyOf: (d) => d.purchasedFrom,
    valueLabel: "Total purchase value (incl. GST)",
    taxableLabel: "Expected R3B value (excl. GST)",
  },
};

const localISO = (dt) =>
  `${dt.getFullYear()}-${String(dt.getMonth() + 1).padStart(2, "0")}-${String(dt.getDate()).padStart(2, "0")}`;

const Segmented = ({ value, onChange, options }) => (
  <div className="inline-flex rounded-lg border border-slate-200 bg-slate-50 p-0.5">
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
  // Which date decides the month: bill date for R1, purchase date for R3B
  // by default — switchable to any of purchase / sold / bill.
  const [basis, setBasis] = useState(RETURNS[initialReturn].defaultBasis);
  const setReturnType = (rt) => {
    setReturnTypeState(rt);
    setBasis(RETURNS[rt].defaultBasis);
  };
  const [mode, setMode] = useState("filed"); // "filed" | "pending"
  const [year, setYear] = useState(prev.getFullYear());
  const [month, setMonth] = useState(prev.getMonth()); // 0-based
  const [includeOlder, setIncludeOlder] = useState(true);
  const [filedDate, setFiledDate] = useState(localISO(now));
  const [selected, setSelected] = useState(new Set());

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
  const basisCfg = DATE_BASES.find((b) => b.key === basis) || DATE_BASES[0];
  // Date used for this deal. R1 falls back to the purchase date for a billed
  // deal with no sale/bill date (same as before); otherwise no date = skipped.
  const dateOf = (d) =>
    dateOfBasis(d, basis) || (returnType === "r1" ? d.purchaseDate : null);
  const monthStart = new Date(year, month, 1).getTime();
  const monthEnd = new Date(year, month + 1, 1).getTime(); // exclusive

  const candidates = useMemo(() => {
    const c = RETURNS[returnType];
    const tsOf = (d) =>
      dateOfBasis(d, basis) || (returnType === "r1" ? d.purchaseDate : null);
    return deals
      .filter((d) => {
        if (!d.withGST) return false;
        if (returnType === "r1" && !(billAmountOf(d) > 0)) return false;
        const isFiled = !!d[c.fileKey];
        const ts = tsOf(d);
        if (!ts) return false; // no date on the chosen basis (e.g. unsold)
        if (mode === "filed") {
          if (isFiled) return false;
          return ts < monthEnd && (includeOlder || ts >= monthStart);
        }
        // mode === "pending": only filed deals from the chosen month
        if (!isFiled) return false;
        return ts >= monthStart && ts < monthEnd;
      })
      .sort((a, b) => (tsOf(a) || 0) - (tsOf(b) || 0));
  }, [deals, returnType, basis, mode, includeOlder, monthStart, monthEnd]);

  // Whenever the list changes, start with everything ticked
  useEffect(() => {
    setSelected(new Set(candidates.map((d) => d._id)));
  }, [candidates]);

  const toggle = (id) =>
    setSelected((s) => {
      const n = new Set(s);
      n.has(id) ? n.delete(id) : n.add(id);
      return n;
    });

  const allTicked = candidates.length > 0 && selected.size === candidates.length;
  const sumOf = (list) =>
    list.reduce((s, d) => s + (Number(cfg.amountOf(d)) || 0), 0);
  const listedTotal = sumOf(candidates);
  const selectedTotal = sumOf(candidates.filter((d) => selected.has(d._id)));
  // Prices include 18% GST, so the value to report is total × 100 / 118
  const taxableOf = (t) => Math.round((t / (1 + GST_RATE)) * 100) / 100;
  const selectedTaxable = taxableOf(selectedTotal);
  const listedTaxable = taxableOf(listedTotal);
  const monthLabel = `${MONTHS[month]} ${year}`;
  const verb = mode === "filed" ? "Filed" : "Pending";

  const submit = async () => {
    const ids = candidates.filter((d) => selected.has(d._id)).map((d) => d._id);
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

  return (
    <Modal title="GST Filing — R1 / R3B" onClose={onClose}>
      {confirming && (
        <ConfirmModal
          title={`Mark ${selected.size} deal${selected.size !== 1 ? "s" : ""} as ${cfg.label} ${verb}?`}
          body={`${cfg.label} · ${monthLabel}${
            mode === "filed" && includeOlder ? " (and older pending deals)" : ""
          }. ${cfg.valueLabel}: ${formatCurrency(selectedTotal)}. ${cfg.taxableLabel}: ${formatCurrency(selectedTaxable)}. Type CONFIRM to proceed.`}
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
              { key: "r1", label: "R1" },
              { key: "r3b", label: "R3B" },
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
            options={DATE_BASES.map((b) => ({
              key: b.key,
              label:
                b.label +
                (b.key === cfg.defaultBasis ? " (default)" : ""),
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

        {mode === "filed" && (
          <label className="flex items-center gap-2 text-xs text-slate-600 cursor-pointer select-none">
            <input
              type="checkbox"
              className="w-4 h-4 accent-indigo-600"
              checked={includeOlder}
              onChange={(e) => setIncludeOlder(e.target.checked)}
            />
            Also include older deals that are still pending (before{" "}
            {MONTHS[month]})
          </label>
        )}

        <p className="text-xs text-slate-400">
          {cfg.label} ({returnType === "r1" ? "sales" : "purchases"}) is matched on{" "}
          {basisCfg.label.toLowerCase()}
          {basis === "bill" ? " (sale date if no bill date)" : ""}.{" "}
          {returnType === "r1" ? "Amounts are bill amounts. " : ""}
          {mode === "filed"
            ? `Showing pending ${cfg.label} deals up to the end of ${monthLabel}.`
            : `Showing ${cfg.label} deals marked filed in ${monthLabel}.`}
        </p>

        {/* Deal list */}
        <div className="border border-slate-200 rounded-xl overflow-hidden">
          <div className="flex items-center justify-between px-3 py-2 bg-slate-50 border-b border-slate-100">
            <label className="flex items-center gap-2 text-xs font-semibold text-slate-600 cursor-pointer select-none">
              <input
                type="checkbox"
                className="w-4 h-4 accent-indigo-600"
                checked={allTicked}
                disabled={!candidates.length}
                onChange={() =>
                  setSelected(
                    allTicked
                      ? new Set()
                      : new Set(candidates.map((d) => d._id)),
                  )
                }
              />
              Select all
            </label>
            <span className="text-xs text-slate-400">
              {selected.size} of {candidates.length} selected
            </span>
          </div>

          <div className="max-h-64 overflow-y-auto divide-y divide-slate-100">
            {loading ? (
              <div className="flex justify-center py-8">
                <Spinner />
              </div>
            ) : candidates.length === 0 ? (
              <p className="text-sm text-slate-400 text-center py-8">
                {mode === "filed"
                  ? `Nothing pending for ${cfg.label} 🎉`
                  : `No ${cfg.label}-filed deals in ${monthLabel}`}
              </p>
            ) : (
              candidates.map((d) => {
                const ts = dateOf(d) || 0;
                const older = mode === "filed" && ts < monthStart;
                return (
                  <label
                    key={d._id}
                    className="flex items-center gap-3 px-3 py-2.5 cursor-pointer hover:bg-slate-50"
                  >
                    <input
                      type="checkbox"
                      className="w-4 h-4 accent-indigo-600 shrink-0"
                      checked={selected.has(d._id)}
                      onChange={() => toggle(d._id)}
                    />
                    <div className="flex-1 min-w-0">
                      <p className="text-sm font-medium text-slate-800 truncate">
                        {d.product}
                      </p>
                      <p className="text-xs text-slate-400 truncate">
                        {basisCfg.short} {formatDate(ts)}
                        {cfg.partyOf(d) ? ` · ${cfg.partyOf(d)}` : ""}
                        {returnType === "r1" &&
                          d.soldTo &&
                          d.soldTo !== cfg.partyOf(d) &&
                          ` (sold to ${d.soldTo})`}
                        {older && (
                          <span className="ml-2 text-amber-600 font-semibold">
                            older
                          </span>
                        )}
                      </p>
                    </div>
                    <span className="text-xs font-semibold text-slate-600 shrink-0">
                      {formatCurrency(cfg.amountOf(d))}
                    </span>
                  </label>
                );
              })
            )}
          </div>

          {/* Total value + expected taxable value */}
          <div className="px-3 py-2.5 bg-slate-50 border-t border-slate-100 space-y-1.5">
            <div className="flex items-center justify-between">
              <span className="text-xs font-semibold text-slate-600">
                {cfg.valueLabel}
              </span>
              <span className="text-sm font-bold text-slate-800">
                {formatCurrency(selectedTotal)}
                {selectedTotal !== listedTotal && (
                  <span className="ml-1.5 text-xs font-normal text-slate-400">
                    of {formatCurrency(listedTotal)}
                  </span>
                )}
              </span>
            </div>
            <div className="flex items-center justify-between">
              <span className="text-xs font-semibold text-indigo-600">
                {cfg.taxableLabel}
              </span>
              <span className="text-sm font-bold text-indigo-700">
                {formatCurrency(selectedTaxable)}
                {selectedTotal !== listedTotal && (
                  <span className="ml-1.5 text-xs font-normal text-slate-400">
                    of {formatCurrency(listedTaxable)}
                  </span>
                )}
              </span>
            </div>
          </div>
        </div>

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
            disabled={saving || selected.size === 0}
          >
            {saving
              ? "Saving…"
              : `Mark ${selected.size} deal${selected.size !== 1 ? "s" : ""} ${cfg.label} ${verb}`}
          </Btn>
        </div>
      </div>
    </Modal>
  );
};

export default GstFilingModal;