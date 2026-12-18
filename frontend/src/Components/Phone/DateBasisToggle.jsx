import React from "react";
import { Capsule } from "./PhoneQuickFilters";
import { DATE_BASES } from "./gstUtils";

/**
 * DateBasisToggle — capsule row that picks which date the month strip /
 * date range filters on: Purchase date (default), Sold date or Bill date.
 *
 * Props:
 *   value     "purchase" | "sale" | "bill"
 *   onChange  called with the new key
 */
const DateBasisToggle = ({ value = "purchase", onChange }) => (
  <div className="bg-white border border-slate-200 rounded-xl mb-4 px-4 py-2.5">
    <div className="flex items-center gap-2 overflow-x-auto hide-scrollbar">
      <span className="text-[11px] font-bold uppercase tracking-wide text-slate-400 shrink-0 mr-1">
        Show by
      </span>
      {DATE_BASES.map((b) => (
        <Capsule
          key={b.key}
          active={value === b.key}
          activeColor="indigo"
          onClick={() => onChange(b.key)}
        >
          {b.label}
        </Capsule>
      ))}
    </div>
    {value !== "purchase" && (
      <p className="text-[11px] text-slate-400 mt-1.5">
        {value === "sale"
          ? "Deals are placed in the month they were sold. Unsold deals are hidden while a date range is set."
          : "Deals are placed in the month they were billed (sale date if no bill date). Unbilled deals are hidden while a date range is set."}
      </p>
    )}
  </div>
);

export default DateBasisToggle;
