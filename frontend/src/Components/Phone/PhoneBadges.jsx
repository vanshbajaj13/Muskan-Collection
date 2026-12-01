import React, { useState, useEffect } from "react";
import { usePhone } from "./PhoneContext";
import { Btn, Input } from "./PhoneUI";

/* ══════════════════════════════════════════════════════════════════════════
   Shared small pieces for: payment method colours, deal tags, bill status.
   (Full class strings are written out literally so Tailwind keeps them.)
   ══════════════════════════════════════════════════════════════════════════ */

// ── Payment method ───────────────────────────────────────────────────────────
export const PAYMENT_METHODS = ["Cash", "UPI", "Bank Transfer"];

const METHOD_STYLES = {
  cash: {
    badge: "bg-emerald-100 text-emerald-800 border-emerald-300",
    tint: "bg-emerald-50 border-emerald-200",
  },
  upi: {
    badge: "bg-violet-100 text-violet-800 border-violet-300",
    tint: "bg-violet-50 border-violet-200",
  },
  "bank transfer": {
    badge: "bg-sky-100 text-sky-800 border-sky-300",
    tint: "bg-sky-50 border-sky-200",
  },
};

export const methodStyle = (m) =>
  METHOD_STYLES[(m || "").trim().toLowerCase()] || null;

// Old receipts stored free text ("upi", "cash "…). Map those onto the canonical
// option so the dropdown shows them; anything unrecognised is kept as typed.
export const normalizeMethod = (m) => {
  const t = (m || "").trim();
  if (!t) return "";
  return PAYMENT_METHODS.find((o) => o.toLowerCase() === t.toLowerCase()) || t;
};

// Dropdown options — keeps an unrecognised legacy value selectable.
export const methodOptions = (current) => {
  const c = normalizeMethod(current);
  return c && !PAYMENT_METHODS.includes(c) ? [...PAYMENT_METHODS, c] : PAYMENT_METHODS;
};

export const PaymentMethodBadge = ({ method, className = "" }) => {
  const m = normalizeMethod(method);
  if (!m) return null;
  const s = methodStyle(m);
  return (
    <span
      className={`inline-flex items-center px-2 py-0.5 rounded-full text-xs font-semibold border ${
        s ? s.badge : "bg-slate-100 text-slate-600 border-slate-200"
      } ${className}`}
    >
      {m}
    </span>
  );
};

// ── Payment direction (received / sent) ──────────────────────────────────────
// Received = green (money in), Sent = rose (money out). Old records have no
// direction and are always treated as "received".
export const isSent = (p) => p?.direction === "sent";

export const DIRECTION_STYLES = {
  received: {
    label: "Received",
    badge: "bg-emerald-100 text-emerald-800 border-emerald-300",
    tint: "bg-emerald-50 border-emerald-200",
    accent: "border-l-4 border-l-emerald-400",
    text: "text-emerald-700",
    sign: "",
  },
  sent: {
    label: "Sent",
    badge: "bg-rose-100 text-rose-800 border-rose-300",
    tint: "bg-rose-50 border-rose-200",
    accent: "border-l-4 border-l-rose-500",
    text: "text-rose-600",
    sign: "− ",
  },
};

export const directionStyle = (p) =>
  DIRECTION_STYLES[isSent(p) ? "sent" : "received"];

export const DirectionBadge = ({ payment, className = "" }) => {
  const s = directionStyle(payment);
  return (
    <span
      className={`inline-flex items-center px-2 py-0.5 rounded-full text-xs font-bold border ${s.badge} ${className}`}
    >
      {isSent(payment) ? "↑ Sent" : "↓ Received"}
    </span>
  );
};

// Small neutral chip: account / party / txn no.
export const InfoChip = ({ children, title, className = "" }) =>
  children ? (
    <span
      title={title}
      className={`inline-flex items-center px-2 py-0.5 rounded-full text-xs font-medium border bg-slate-100 text-slate-600 border-slate-200 ${className}`}
    >
      {children}
    </span>
  ) : null;

// ── Bill attached? ───────────────────────────────────────────────────────────
// "attached" | "missing" | "not_applicable"
export const purchaseBillState = (d) =>
  (d.purchaseBillUrl || "").trim() ? "attached" : "missing";

// Selling bill only applies to GST deals.
// A bill link always counts as "attached" — even if the deal has no selling
// details yet (bill raised on paper only, item not actually sold). Without a
// bill, a deal is "missing" only once it has been sold, else not applicable.
export const sellingBillState = (d) => {
  if (!d.withGST) return "not_applicable";
  if ((d.sellingBillUrl || "").trim()) return "attached";
  if (!d.sellingPrice) return "not_applicable";
  return "missing";
};

// ── Deal tag colours ─────────────────────────────────────────────────────────
export const TAG_COLORS = [
  { key: "red", name: "Red", dot: "bg-red-500", soft: "bg-red-50 text-red-700 border-red-200", ring: "ring-red-300" },
  { key: "orange", name: "Orange", dot: "bg-orange-500", soft: "bg-orange-50 text-orange-700 border-orange-200", ring: "ring-orange-300" },
  { key: "yellow", name: "Yellow", dot: "bg-yellow-400", soft: "bg-yellow-50 text-yellow-700 border-yellow-200", ring: "ring-yellow-300" },
  { key: "green", name: "Green", dot: "bg-emerald-200", soft: "bg-emerald-50 text-emerald-500 border-emerald-200", ring: "ring-emerald-300" },
  { key: "blue", name: "Blue", dot: "bg-blue-500", soft: "bg-blue-50 text-blue-700 border-blue-200", ring: "ring-blue-300" },
  { key: "teal", name: "Teal", dot: "bg-teal-500", soft: "bg-teal-50 text-teal-700 border-teal-200", ring: "ring-teal-300" },
  { key: "purple", name: "Purple", dot: "bg-purple-500", soft: "bg-purple-50 text-purple-700 border-purple-200", ring: "ring-purple-300" },
  { key: "pink", name: "Pink", dot: "bg-pink-500", soft: "bg-pink-50 text-pink-700 border-pink-200", ring: "ring-pink-300" },
  { key: "gray", name: "Gray", dot: "bg-slate-400", soft: "bg-slate-100 text-slate-600 border-slate-300", ring: "ring-slate-300" },
];

const tagMeta = (key) => TAG_COLORS.find((c) => c.key === key) || null;

// Every tag on a deal, as an array of colour keys. Deals now hold `tags`;
// older deals only have the single legacy `tagColor`, so fall back to that.
export const getDealTags = (deal) => {
  if (!deal) return [];
  if (Array.isArray(deal.tags) && deal.tags.length > 0) return deal.tags;
  return deal.tagColor ? [deal.tagColor] : [];
};

// The user's own text for a colour. No fallback to the colour name — if a
// colour has no meaning yet it is shown as "Unnamed tag" until one is set.
export const tagText = (labels, key) => (labels && labels[key]) || "Unnamed tag";

const DOT_SIZES = { sm: "w-2.5 h-2.5", md: "w-4 h-4", lg: "w-6 h-6" };

export const TagDot = ({ color, size = "sm" }) => {
  const c = tagMeta(color);
  if (!c) return null;
  return (
    <span
      className={`inline-block rounded-full shrink-0 ${c.dot} ${DOT_SIZES[size]}`}
    />
  );
};

// Dot + capsule showing what the colour means. Reads meanings from context, so
// changing a meaning in Options updates every deal immediately.
export const TagBadge = ({ color, className = "" }) => {
  const { tagLabels } = usePhone();
  const c = tagMeta(color);
  if (!c) return null;
  return (
    <span className={`inline-flex items-center gap-1.5 shrink-0 ${className}`}>
      <TagDot color={color} size="sm" />
      <span
        className={`text-xs font-semibold px-2 py-0.5 rounded-full border ${c.soft}`}
      >
        {tagText(tagLabels, color)}
      </span>
    </span>
  );
};

// All of a deal's tags, side by side.
export const TagBadges = ({ tags = [], className = "" }) => {
  if (!tags.length) return null;
  return (
    <div className={`flex flex-wrap items-center gap-x-3 gap-y-1 ${className}`}>
      {tags.map((t) => (
        <TagBadge key={t} color={t} />
      ))}
    </div>
  );
};

// Pills (dot + your own text) to add / remove tags on a deal. A deal can hold
// several: tapping a pill toggles it. `value` is the array of selected colour
// keys; `onToggle(key)` fires per tap and `onClear()` for "Clear all".
export const TagPicker = ({
  value = [],
  onToggle,
  onClear,
  disabled = false,
}) => {
  const { tagLabels } = usePhone();
  return (
    <div>
      <div className="flex flex-wrap items-center gap-2">
        {TAG_COLORS.map((c) => {
          const selected = value.includes(c.key);
          return (
            <button
              key={c.key}
              type="button"
              disabled={disabled}
              onClick={() => onToggle(c.key)}
              className={`inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full border text-xs font-semibold transition disabled:opacity-40 ${
                selected
                  ? `${c.soft} ring-2 ring-offset-1 ${c.ring}`
                  : "bg-white text-slate-500 border-slate-200 hover:bg-slate-50"
              }`}
            >
              <TagDot color={c.key} size="sm" />
              {tagText(tagLabels, c.key)}
            </button>
          );
        })}
        {value.length > 0 && (
          <button
            type="button"
            disabled={disabled}
            onClick={onClear}
            className="text-xs font-medium text-slate-400 hover:text-rose-500 underline disabled:opacity-40 ml-1"
          >
            {value.length > 1 ? "Clear all tags" : "Remove tag"}
          </button>
        )}
      </div>
      <p className="text-xs text-slate-400 mt-1.5">
        {value.length > 0
          ? "Tap more colours to add tags. Removing a tag asks for confirmation."
          : "No tags (optional). Set what each colour means in Options → Deal Tags."}
      </p>
    </div>
  );
};

// One editable row: colour dot + meaning input + save.
const TagLabelRow = ({ color }) => {
  const { tagLabels, saveTagLabel } = usePhone();
  const saved = (tagLabels && tagLabels[color.key]) || "";
  const [draft, setDraft] = useState(saved);
  const [saving, setSaving] = useState(false);
  // eslint-disable-next-line
  const [msg, setMsg] = useState("");
  useEffect(() => {
    setDraft(saved);
  }, [saved]);

  const dirty = draft.trim() !== saved;

  const save = async () => {
    if (!dirty) return;
    setSaving(true);
    setMsg("");
    try {
      await saveTagLabel(color.key, draft.trim());
      setMsg("Saved ✓");
    } catch (err) {
      setMsg(err.message || "Failed to save");
    } finally {
      setSaving(false);
      setTimeout(() => setMsg(""), 2500);
    }
  };

  return (
    <div className="flex items-center gap-3 px-5 py-3">
      <TagDot color={color.key} size="lg" />
      <div className="flex-1 min-w-0">
        <Input
          placeholder={`Meaning of ${color.name.toLowerCase()} (e.g. Waiting for bill)`}
          value={draft}
          maxLength={40}
          onChange={(e) => setDraft(e.target.value)}
          onKeyDown={(e) => {
            if (e.key === "Enter") {
              e.preventDefault();
              save();
            }
          }}
        />
      </div>
      <Btn
        variant="primary"
        className="text-xs py-1.5 px-3"
        onClick={save}
        disabled={saving || !dirty}
      >
        {saving ? "Saving…" : "Save"}
      </Btn>
      {/* <span className="text-xs text-slate-400 w-16 shrink-0">{msg}</span> */}
    </div>
  );
};

// Section shown on the Options tab.
export const TagMeaningsManager = () => (
  <div>
    <div className="mb-3">
      <h3 className="text-base font-bold text-slate-800">Deal Tags</h3>
      <p className="text-xs text-slate-400 mt-0.5">
        Give each colour a meaning. Changes show on every tagged deal straight
        away. Colours with no meaning show as “Unnamed tag”.
      </p>
    </div>
    <div className="bg-white rounded-xl border border-slate-200 divide-y divide-slate-100">
      {TAG_COLORS.map((c) => (
        <TagLabelRow key={c.key} color={c} />
      ))}
    </div>
  </div>
);