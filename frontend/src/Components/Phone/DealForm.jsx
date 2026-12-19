import React, { useState, useEffect, useRef } from "react";
import { usePhone } from "./PhoneContext";
import { Field, Input, Textarea, Btn, ConfirmModal, ComboBox } from "./PhoneUI";
import { gstOnMargin, GST_METHOD_LABEL } from "./gstUtils";

const round2 = (n) => Math.round(n * 100) / 100;

const EMPTY = {
  purchaseDate: "",
  product: "",
  purchasedFrom: "",
  purchaseAccount: "",
  quantity: 1,
  buyingPrice: "", // per-unit in the form; saved as total (unit x quantity)
  creditCard: "",
  cashback: "",
  cashbackDate: "",
  cashbackExpected: false,
  charges: "",
  chargesDescription: "",
  withGST: false,
  itemReceivedDate: "",
  imeiNumber: "",
  purchaseBillUrl: "",
  gstCharge: "",
  r1Filed: false,
  r1FiledDate: "",
  commissionAmount: "",
  commissionTo: "",
  soldTo: "",
  sellingPrice: "",
  saleDate: "",
  sellingBillUrl: "",
  r2Filed: false,
  r2FiledDate: "",
  // Billing (GST invoice) — mirrors the sale values until changed
  billedTo: "",
  billAmount: "", // per-unit in the form; saved as total (unit x quantity)
  billDate: "",
  notes: "",
};

// Which billing fields still follow the sale fields automatically
const ALL_LINKED = { to: true, amount: true, date: true };

const DealForm = ({ initial, onSave, onCancel, loading }) => {
  const { opts, tsFromDate, dateFromTs, addDropdown } = usePhone();
  const [form, setForm] = useState(EMPTY);
  const [showSaleFields, setShowSaleFields] = useState(false);
  const [pendingPayload, setPendingPayload] = useState(null);
  const initializedRef = useRef(false);
  // Tracks whether the GST charge box currently holds the auto-suggested
  // (18% of gross profit) value, or a value the user typed themselves.
  // Starts true (auto) for new deals; for an existing deal with a stored
  // gstCharge we treat it as user-chosen so we don't silently overwrite it.
  const [gstManuallyEdited, setGstManuallyEdited] = useState(false);
  // Billing defaults to the sale (Billed To = Sold To, Bill Date = Sale Date,
  // Bill Amount = Selling Price). A field stops following the sale as soon
  // as it is edited by hand, until "Same as sale" is pressed.
  const [billLink, setBillLinkState] = useState(ALL_LINKED);
  // Mirror of billLink that is updated immediately, so the sync effect below
  // never acts on a stale value (e.g. on the first render of an edit, when the
  // saved deal is loaded in the same pass — it used to overwrite a saved bill
  // date / billed-to / bill amount with the sale values).
  const billLinkRef = useRef(ALL_LINKED);
  const setBillLink = (next) => {
    const v = typeof next === "function" ? next(billLinkRef.current) : next;
    billLinkRef.current = v;
    setBillLinkState(v);
  };

  useEffect(() => {
    if (initial && !initializedRef.current) {
      initializedRef.current = true;
      // buyingPrice / sellingPrice are stored as TOTALS; the form edits per-unit prices.
      const q = Math.max(1, Number(initial.quantity) || 1);
      const unit = (v) =>
        v === null || v === undefined || v === ""
          ? ""
          : Math.round((Number(v) / q) * 10000) / 10000;
      setForm({
        ...EMPTY,
        ...initial,
        purchaseDate: dateFromTs(initial.purchaseDate),
        cashbackDate: dateFromTs(initial.cashbackDate),
        saleDate: dateFromTs(initial.saleDate),
        itemReceivedDate: dateFromTs(initial.itemReceivedDate),
        r1FiledDate: dateFromTs(initial.r1FiledDate),
        r2FiledDate: dateFromTs(initial.r2FiledDate),
        quantity: q,
        buyingPrice: unit(initial.buyingPrice),
        cashback: initial.cashback || "",
        cashbackExpected: initial.cashbackExpected || false,
        charges: initial.charges || "",
        imeiNumber: initial.imeiNumber || "",
        purchaseBillUrl: initial.purchaseBillUrl || "",
        sellingBillUrl: initial.sellingBillUrl || "",
        gstCharge: initial.gstCharge || "",
        r1Filed: initial.r1Filed || false,
        r2Filed: initial.r2Filed || false,
        commissionAmount: initial.commissionAmount || "",
        sellingPrice: unit(initial.sellingPrice),
        billedTo: initial.billedTo || "",
        billAmount: unit(initial.billAmount),
        billDate: dateFromTs(initial.billDate),
      });
      // A billing field that is empty or equal to the sale value keeps
      // following the sale; anything different was set on purpose.
      const hasBillAmt =
        initial.billAmount !== null &&
        initial.billAmount !== undefined &&
        initial.billAmount !== "";
      setBillLink({
        to: !initial.billedTo || initial.billedTo === (initial.soldTo || ""),
        amount:
          !hasBillAmt ||
          Number(initial.billAmount) === Number(initial.sellingPrice),
        date: !initial.billDate || initial.billDate === initial.saleDate,
      });
      setShowSaleFields(
        !!(
          initial.soldTo ||
          initial.sellingPrice ||
          initial.saleDate ||
          initial.billedTo ||
          initial.billDate ||
          hasBillAmt ||
          (initial.sellingBillUrl || "").trim()
        ),
      );
      // Existing deal already has a saved GST charge — treat it as
      // user-chosen so the auto-calc effect doesn't stomp on it.
      setGstManuallyEdited(!!(initial.gstCharge && initial.gstCharge > 0));
    }
  }, [initial, dateFromTs]);

  const set = (k, v) => setForm((f) => ({ ...f, [k]: v }));

  // Keep linked billing fields in step with the sale fields
  useEffect(() => {
    setForm((f) => {
      const next = { ...f };
      const link = billLinkRef.current;
      if (link.to) next.billedTo = f.soldTo;
      if (link.amount) next.billAmount = f.sellingPrice;
      if (link.date) next.billDate = f.saleDate;
      return next.billedTo === f.billedTo &&
        next.billAmount === f.billAmount &&
        next.billDate === f.billDate
        ? f
        : next;
    });
  }, [form.soldTo, form.sellingPrice, form.saleDate, billLink]);

  // Editing a billing field by hand unlinks just that field
  const setBill = (field, linkKey, value) => {
    setBillLink((l) => (l[linkKey] ? { ...l, [linkKey]: false } : l));
    set(field, value);
  };
  const billAllLinked = billLink.to && billLink.amount && billLink.date;

  // Quantity-aware totals (prices in the form are per unit)
  const qty = Math.max(1, parseInt(form.quantity, 10) || 1);
  const buyUnit = parseFloat(form.buyingPrice) || 0;
  const buyTotal = round2(buyUnit * qty);
  const sellUnit = form.sellingPrice !== "" ? parseFloat(form.sellingPrice) : NaN;
  const sellTotal = Number.isNaN(sellUnit) ? null : round2(sellUnit * qty);
  const billUnit =
    form.billAmount !== "" && form.billAmount !== null && form.billAmount !== undefined
      ? parseFloat(form.billAmount)
      : NaN;
  const billTotal = Number.isNaN(billUnit) ? null : round2(billUnit * qty);
  // GST sale = bought with GST, or sold on a GST bill (selling bill attached).
  // Such a deal goes in R1 and carries a GST charge.
  const gstSale = !!form.withGST || !!(form.sellingBillUrl || "").trim();

  const handleSubmit = (e) => {
    e.preventDefault();
    const payload = {
      ...form,
      purchaseDate: tsFromDate(form.purchaseDate),
      cashbackDate: form.cashbackDate ? tsFromDate(form.cashbackDate) : null,
      saleDate: form.saleDate ? tsFromDate(form.saleDate) : null,
      itemReceivedDate: form.itemReceivedDate
        ? tsFromDate(form.itemReceivedDate)
        : null,
      r1FiledDate: form.r1FiledDate ? tsFromDate(form.r1FiledDate) : null,
      r2FiledDate: form.r2FiledDate ? tsFromDate(form.r2FiledDate) : null,
      quantity: qty,
      buyingPrice: buyTotal,
      cashback: parseFloat(form.cashback) || 0,
      cashbackExpected: form.cashbackExpected,
      charges: parseFloat(form.charges) || 0,
      imeiNumber: form.imeiNumber || "",
      purchaseBillUrl: form.purchaseBillUrl || "",
      sellingBillUrl: (form.sellingBillUrl || "").trim(),
      gstCharge: gstSale ? parseFloat(form.gstCharge) || 0 : 0,
      r1Filed: form.withGST ? form.r1Filed : false,
      r2Filed: gstSale ? form.r2Filed : false,
      commissionAmount: parseFloat(form.commissionAmount) || 0,
      sellingPrice: sellTotal,
      billedTo: (form.billedTo || "").trim(),
      billAmount: billTotal,
      billDate: form.billDate ? tsFromDate(form.billDate) : null,
    };
    if (initial) {
      setPendingPayload(payload);
    } else {
      onSave(payload);
    }
  };

  const effectiveCost =
    buyTotal - (parseFloat(form.cashback) || 0) + (parseFloat(form.charges) || 0);

  const grossProfit =
    sellTotal !== null && sellTotal > 0 ? sellTotal - effectiveCost : null;

  // GST is filed on the BILL, so the suggestion uses the bill amount
  // (which equals the selling price unless billing was changed).
  const gstBase = billTotal !== null ? billTotal : sellTotal;
  // Bought without GST → no input credit, so GST is on the whole bill.
  const suggestedGstCharge =
    gstSale && gstBase > 0
      ? form.withGST
        ? buyTotal > 0
          ? gstOnMargin(gstBase - buyTotal)
          : 0
        : gstOnMargin(gstBase)
      : 0;

  // Keep the GST charge box in sync with the suggested GST (see gstUtils) as the
  // person edits the deal — but only while they haven't typed a value
  // in themselves. Once they touch the box, it's theirs until they hit
  // "Reset to 18%".
  useEffect(() => {
    if (!gstSale) return;
    if (gstManuallyEdited) return;
    set("gstCharge", suggestedGstCharge || "");
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [gstSale, suggestedGstCharge, gstManuallyEdited]);

  const netProfit =
    grossProfit !== null
      ? grossProfit -
        (parseFloat(form.commissionAmount) || 0) -
        (gstSale ? parseFloat(form.gstCharge) || 0 : 0)
      : null;

  return (
    <>
      {pendingPayload && (
        <ConfirmModal
          title="Save changes to this deal?"
          body={`Update ${form.product || "this deal"}? Type CONFIRM to proceed.`}
          confirmTextRequired={true}
          onConfirm={() => {
            onSave(pendingPayload);
            setPendingPayload(null);
          }}
          onCancel={() => setPendingPayload(null)}
          loading={loading}
        />
      )}

      <form onSubmit={handleSubmit} className="space-y-6">
        {/* ── Purchase Details ─────────────────────────────────────── */}
        <section>
          <h3 className="text-xs font-bold uppercase tracking-widest text-indigo-500 mb-3 pb-1 border-b border-slate-100">
            Purchase Details
          </h3>
          <div className="grid grid-cols-2 gap-3">
            <Field label="Purchase Date" required>
              <Input
                type="date"
                value={form.purchaseDate}
                onChange={(e) => set("purchaseDate", e.target.value)}
                required
              />
            </Field>

            <Field label="Product" required>
              <ComboBox
                value={form.product}
                onChange={(v) => set("product", v)}
                options={opts("product")}
                onAddNew={async (v) => {
                  set("product", v);
                  await addDropdown("product", v);
                }}
                placeholder="Type or select…"
              />
            </Field>

            <Field label="Purchased From" required>
              <ComboBox
                value={form.purchasedFrom}
                onChange={(v) => set("purchasedFrom", v)}
                options={opts("purchasedFrom")}
                onAddNew={async (v) => {
                  set("purchasedFrom", v);
                  await addDropdown("purchasedFrom", v);
                }}
                placeholder="Type or select…"
              />
            </Field>

            <Field label="Account" required hint="Whose account was used">
              <ComboBox
                value={form.purchaseAccount}
                onChange={(v) => set("purchaseAccount", v)}
                options={opts("account")}
                onAddNew={async (v) => {
                  set("purchaseAccount", v);
                  await addDropdown("account", v);
                }}
                placeholder="Type or select…"
              />
            </Field>

            <Field label="Quantity" hint="Units bought on this bill">
              <Input
                type="number"
                min="1"
                step="1"
                placeholder="1"
                value={form.quantity}
                onChange={(e) => set("quantity", e.target.value)}
                onWheel={(e) => e.target.blur()}
              />
            </Field>

            <Field
              label={qty > 1 ? "Buying Price per unit (₹)" : "Buying Price (₹)"}
              required
              hint={
                qty > 1
                  ? `Total for ${qty}: ₹${buyTotal.toLocaleString("en-IN")}`
                  : undefined
              }
            >
              <Input
                type="number"
                min="0"
                placeholder="e.g. 72000"
                value={form.buyingPrice}
                onChange={(e) => set("buyingPrice", e.target.value)}
                onWheel={(e) => e.target.blur()}
                required
              />
            </Field>

            <Field label="Credit Card Used">
              <ComboBox
                value={form.creditCard}
                onChange={(v) => set("creditCard", v)}
                options={opts("card")}
                onAddNew={async (v) => {
                  set("creditCard", v);
                  await addDropdown("card", v);
                }}
                placeholder="Type or select…"
              />
            </Field>

            <Field
              label="Item Received Date"
              hint="When the item physically arrived"
            >
              <Input
                type="date"
                value={form.itemReceivedDate}
                onChange={(e) => set("itemReceivedDate", e.target.value)}
              />
            </Field>

            <Field
              label="IMEI Number"
              hint={qty > 1 ? "Separate multiple IMEIs with commas" : undefined}
            >
              <Input
                placeholder="e.g. 356789104567890"
                value={form.imeiNumber}
                onChange={(e) => set("imeiNumber", e.target.value)}
              />
            </Field>

            <Field
              label="Purchase Bill URL"
              hint="Drive link to the purchase bill"
            >
              <Input
                type="url"
                placeholder="https://drive.google.com/…"
                value={form.purchaseBillUrl}
                onChange={(e) => set("purchaseBillUrl", e.target.value)}
              />
            </Field>
          </div>

          <label className="flex items-center gap-2 mt-3 cursor-pointer select-none">
            <input
              type="checkbox"
              checked={form.withGST}
              onChange={(e) => set("withGST", e.target.checked)}
              className="w-4 h-4 accent-indigo-600"
            />
            <span className="text-sm text-slate-600">Purchased with GST</span>
          </label>

          {form.withGST && (
            <div className="mt-3 flex items-center justify-between bg-indigo-50 border border-indigo-100 rounded-lg px-4 py-3">
              <div>
                <p className="text-sm font-semibold text-indigo-800">
                  R3B Filed?
                </p>
                <p className="text-xs text-indigo-500 mt-0.5">
                  GST return on the purchase side.
                </p>
              </div>
              <div className="flex items-center gap-3 ml-4 shrink-0">
                {form.r1Filed && (
                  <Input
                    type="date"
                    value={form.r1FiledDate}
                    onChange={(e) => set("r1FiledDate", e.target.value)}
                    className="w-36"
                  />
                )}
                <label className="flex items-center gap-2 cursor-pointer select-none">
                  <div
                    onClick={() => set("r1Filed", !form.r1Filed)}
                    className={`w-11 h-6 rounded-full relative transition-colors duration-200 cursor-pointer ${
                      form.r1Filed ? "bg-indigo-500" : "bg-slate-300"
                    }`}
                  >
                    <div
                      className={`absolute top-0.5 w-5 h-5 bg-white rounded-full shadow transition-transform duration-200 ${
                        form.r1Filed ? "translate-x-5" : "translate-x-0.5"
                      }`}
                    />
                  </div>
                </label>
              </div>
            </div>
          )}
        </section>

        {/* ── Cashback ─────────────────────────────────────────────── */}
        <section>
          <h3 className="text-xs font-bold uppercase tracking-widest text-indigo-500 mb-3 pb-1 border-b border-slate-100">
            Cashback
          </h3>
          <div className="mb-4 flex items-center justify-between bg-amber-50 border border-amber-100 rounded-lg px-4 py-3">
            <div>
              <p className="text-sm font-semibold text-amber-800">
                Cashback Expected?
              </p>
              <p className="text-xs text-amber-600 mt-0.5">
                Enable if you expect cashback on this purchase.
              </p>
            </div>
            <label className="flex items-center gap-2 cursor-pointer select-none ml-4 shrink-0">
              <div
                onClick={() => set("cashbackExpected", !form.cashbackExpected)}
                className={`w-11 h-6 rounded-full relative transition-colors duration-200 cursor-pointer ${
                  form.cashbackExpected ? "bg-amber-500" : "bg-slate-300"
                }`}
              >
                <div
                  className={`absolute top-0.5 w-5 h-5 bg-white rounded-full shadow transition-transform duration-200 ${
                    form.cashbackExpected ? "translate-x-5" : "translate-x-0.5"
                  }`}
                />
              </div>
              <span
                className={`text-sm font-semibold ${form.cashbackExpected ? "text-amber-700" : "text-slate-500"}`}
              >
                {form.cashbackExpected ? "Enabled" : "Disabled"}
              </span>
            </label>
          </div>
          {form.cashbackExpected && (
            <div className="grid grid-cols-2 gap-3">
              <Field label="Cashback Amount (₹)">
                <Input
                  type="number"
                  min="0"
                  placeholder="0"
                  value={form.cashback}
                  onChange={(e) => set("cashback", e.target.value)}
                  onWheel={(e) => e.target.blur()}
                />
              </Field>
              <Field label="Cashback Received Date">
                <Input
                  type="date"
                  value={form.cashbackDate}
                  onChange={(e) => set("cashbackDate", e.target.value)}
                />
              </Field>
            </div>
          )}
        </section>

        {/* ── Charges & Commission ──────────────────────────────────── */}
        <section>
          <h3 className="text-xs font-bold uppercase tracking-widest text-indigo-500 mb-3 pb-1 border-b border-slate-100">
            Charges & Commission
          </h3>
          <div className="grid grid-cols-2 gap-3">
            <Field label="Charges (₹)" hint="EMI fees, platform charges, etc.">
              <Input
                type="number"
                min="0"
                placeholder="0"
                value={form.charges}
                onChange={(e) => set("charges", e.target.value)}
                onWheel={(e) => e.target.blur()}
              />
            </Field>
            <Field label="Charges Description">
              <Input
                placeholder="e.g. EMI charges to Gagan"
                value={form.chargesDescription}
                onChange={(e) => set("chargesDescription", e.target.value)}
              />
            </Field>
            <Field label="Commission Amount (₹)">
              <Input
                type="number"
                min="0"
                placeholder="0"
                value={form.commissionAmount}
                onChange={(e) => set("commissionAmount", e.target.value)}
                onWheel={(e) => e.target.blur()}
              />
            </Field>
            <Field label="Commission To">
              <ComboBox
                value={form.commissionTo}
                onChange={(v) => set("commissionTo", v)}
                options={opts("commissionTo")}
                onAddNew={async (v) => {
                  set("commissionTo", v);
                  await addDropdown("commissionTo", v);
                }}
                placeholder="Type or select…"
              />
            </Field>
          </div>
        </section>

        {/* ── GST Charge (GST purchase, or sold on a GST bill) ─────────── */}
        {gstSale && (
          <section>
            <h3 className="text-xs font-bold uppercase tracking-widest text-indigo-500 mb-3 pb-1 border-b border-slate-100">
              GST
            </h3>
            <div className="grid grid-cols-2 gap-3 items-center">
              <Field
                label="GST Charge (₹)"
                hint={
                  grossProfit !== null
                    ? form.withGST
                      ? `${GST_METHOD_LABEL} (bill amount − buying) ≈ ₹${suggestedGstCharge.toLocaleString("en-IN")}`
                      : `Bought without GST (no input credit): 18/118 of bill amount ≈ ₹${suggestedGstCharge.toLocaleString("en-IN")}`
                    : `${GST_METHOD_LABEL}, once sold`
                }
              >
                <Input
                  type="number"
                  min="0"
                  placeholder="0"
                  value={form.gstCharge}
                  onChange={(e) => {
                    setGstManuallyEdited(true);
                    set("gstCharge", e.target.value);
                  }}
                  onWheel={(e) => e.target.blur()}
                />
              </Field>
              <Btn
                type="button"
                variant="secondary"
                className="text-xs h-fit"
                onClick={() => {
                  setGstManuallyEdited(false);
                  set("gstCharge", suggestedGstCharge || "");
                }}
              >
                Reset to suggested
              </Btn>
            </div>
          </section>
        )}

        {/* ── Sale Details (collapsible) ────────────────────────────── */}
        <section>
          <button
            type="button"
            onClick={() => setShowSaleFields(!showSaleFields)}
            className="flex items-center gap-2 text-xs font-bold uppercase tracking-widest text-indigo-500 mb-2"
          >
            <span className="pb-0.5">Sale Details</span>
            <span className="text-indigo-400 text-base">
              {showSaleFields ? "▲" : "▼"}
            </span>
            <span className="ml-1 text-slate-400 font-normal normal-case tracking-normal text-xs">
              (optional — fill when sold)
            </span>
          </button>
          <div className="border-b border-slate-100 mb-3" />

          {showSaleFields && (
            <div className="grid grid-cols-2 gap-3">
              <Field label="Sold To">
                <ComboBox
                  value={form.soldTo}
                  onChange={(v) => set("soldTo", v)}
                  options={opts("soldTo")}
                  onAddNew={async (v) => {
                    set("soldTo", v);
                    await addDropdown("soldTo", v);
                  }}
                  placeholder="Type or select…"
                />
              </Field>
              <Field label="Sale Date">
                <Input
                  type="date"
                  value={form.saleDate}
                  onChange={(e) => set("saleDate", e.target.value)}
                />
              </Field>
              <Field
                label={qty > 1 ? "Selling Price per unit (₹)" : "Selling Price (₹)"}
                hint={
                  qty > 1 && sellTotal !== null
                    ? `Total for ${qty}: ₹${sellTotal.toLocaleString("en-IN")}`
                    : "Leave blank if payments cover it"
                }
              >
                <Input
                  type="number"
                  min="0"
                  placeholder="e.g. 78000"
                  value={form.sellingPrice}
                  onChange={(e) => set("sellingPrice", e.target.value)}
                  onWheel={(e) => e.target.blur()}
                />
              </Field>

              <Field
                label="Selling Bill URL"
                hint={
                  form.withGST
                    ? "Drive link to the selling bill"
                    : "Attach if sold on a GST bill — the deal then counts in R1"
                }
              >
                <Input
                  type="url"
                  placeholder="https://drive.google.com/…"
                  value={form.sellingBillUrl}
                  onChange={(e) => set("sellingBillUrl", e.target.value)}
                />
              </Field>
            </div>
          )}

          {showSaleFields && gstSale && (
            <div className="mt-3 flex items-center justify-between bg-indigo-50 border border-indigo-100 rounded-lg px-4 py-3">
              <div>
                <p className="text-sm font-semibold text-indigo-800">
                  R1 Filed?
                </p>
                <p className="text-xs text-indigo-500 mt-0.5">
                  GST return on the selling side.
                </p>
              </div>
              <div className="flex items-center gap-3 ml-4 shrink-0">
                {form.r2Filed && (
                  <Input
                    type="date"
                    value={form.r2FiledDate}
                    onChange={(e) => set("r2FiledDate", e.target.value)}
                    className="w-36"
                  />
                )}
                <label className="flex items-center gap-2 cursor-pointer select-none">
                  <div
                    onClick={() => set("r2Filed", !form.r2Filed)}
                    className={`w-11 h-6 rounded-full relative transition-colors duration-200 cursor-pointer ${
                      form.r2Filed ? "bg-indigo-500" : "bg-slate-300"
                    }`}
                  >
                    <div
                      className={`absolute top-0.5 w-5 h-5 bg-white rounded-full shadow transition-transform duration-200 ${
                        form.r2Filed ? "translate-x-5" : "translate-x-0.5"
                      }`}
                    />
                  </div>
                </label>
              </div>
            </div>
          )}

          {/* ── Billing (GST invoice) ───────────────────────────────── */}
          {showSaleFields && (
            <div className="mt-4 rounded-lg border border-slate-200 bg-slate-50/60 px-4 py-3">
              <div className="flex items-center justify-between mb-3">
                <div>
                  <p className="text-xs font-bold uppercase tracking-widest text-indigo-500">
                    Billing
                  </p>
                  <p className="text-xs text-slate-400 mt-0.5">
                    {billAllLinked
                      ? "Same as sale — change any field if the bill went to someone else, on another date or amount."
                      : "Billing differs from the sale. GST uses the bill."}
                  </p>
                </div>
                {!billAllLinked && (
                  <Btn
                    type="button"
                    variant="secondary"
                    className="text-xs h-fit shrink-0 ml-3"
                    onClick={() => setBillLink(ALL_LINKED)}
                  >
                    Same as sale
                  </Btn>
                )}
              </div>
              <div className="grid grid-cols-2 gap-3">
                <Field
                  label="Billed To"
                  hint={billLink.to ? "Same as Sold To" : "Custom"}
                >
                  <ComboBox
                    value={form.billedTo}
                    onChange={(v) => setBill("billedTo", "to", v)}
                    options={opts("soldTo")}
                    onAddNew={async (v) => {
                      setBill("billedTo", "to", v);
                      await addDropdown("soldTo", v);
                    }}
                    placeholder="Type or select…"
                  />
                </Field>
                <Field
                  label="Bill Date"
                  hint={billLink.date ? "Same as Sale Date" : "Custom"}
                >
                  <Input
                    type="date"
                    value={form.billDate}
                    onChange={(e) => setBill("billDate", "date", e.target.value)}
                  />
                </Field>
                <Field
                  label={qty > 1 ? "Bill Amount per unit (₹)" : "Bill Amount (₹)"}
                  hint={
                    qty > 1 && billTotal !== null
                      ? `Total for ${qty}: ₹${billTotal.toLocaleString("en-IN")}${billLink.amount ? " · same as selling" : ""}`
                      : billLink.amount
                        ? "Same as Selling Price"
                        : "Custom"
                  }
                >
                  <Input
                    type="number"
                    min="0"
                    placeholder="e.g. 78000"
                    value={form.billAmount}
                    onChange={(e) => setBill("billAmount", "amount", e.target.value)}
                    onWheel={(e) => e.target.blur()}
                  />
                </Field>
              </div>
            </div>
          )}
        </section>

        {/* ── Notes ────────────────────────────────────────────────── */}
        <section>
          <Field label="Notes">
            <Textarea
              placeholder="Any additional notes…"
              value={form.notes}
              onChange={(e) => set("notes", e.target.value)}
            />
          </Field>
        </section>

        {/* ── Live Profit Breakdown ─────────────────────────────────────── */}
        {(form.buyingPrice || form.sellingPrice) && (
          <div className="w-full shrink-0">
            <div className="bg-slate-50 border border-slate-200 rounded-xl p-4 text-sm">
              <p className="text-xs font-bold uppercase tracking-widest text-slate-400 mb-3">
                Profit Breakdown
              </p>

              {/* Selling price */}
              <div className="flex justify-between items-center py-1.5">
                <span className="text-slate-600">Selling Price</span>
                <span className="font-semibold text-slate-800">
                  ₹{(sellTotal || 0).toLocaleString("en-IN")}
                </span>
              </div>

              {/* Buying price */}
              <div className="flex justify-between items-center py-1.5">
                <span className="text-slate-500">
                  − Buying Price
                  {qty > 1 && (
                    <span className="text-slate-400 text-xs ml-1">
                      ({qty} × ₹{buyUnit.toLocaleString("en-IN")})
                    </span>
                  )}
                </span>
                <span className="font-medium text-rose-500">
                  − ₹{buyTotal.toLocaleString("en-IN")}
                </span>
              </div>

              {/* Charges */}
              {(parseFloat(form.charges) || 0) > 0 && (
                <div className="flex justify-between items-center py-1.5">
                  <span className="text-slate-500 truncate mr-2">
                    − Charges
                    {form.chargesDescription && (
                      <span className="text-slate-400 text-xs ml-1">
                        ({form.chargesDescription})
                      </span>
                    )}
                  </span>

                  <span className="font-medium text-rose-400 shrink-0">
                    − ₹{(parseFloat(form.charges) || 0).toLocaleString("en-IN")}
                  </span>
                </div>
              )}

              {/* Cashback */}
              {(parseFloat(form.cashback) || 0) > 0 && (
                <div className="flex justify-between items-center py-1.5">
                  <span className="text-slate-500">+ Cashback</span>
                  <span className="font-medium text-emerald-500">
                    + ₹
                    {(parseFloat(form.cashback) || 0).toLocaleString("en-IN")}
                  </span>
                </div>
              )}

              {/* Gross Profit */}
              {grossProfit !== null && (
                <div className="border-t border-slate-200 mt-1 pt-2 flex justify-between items-center">
                  <span className="text-slate-700 font-semibold text-xs uppercase tracking-wide">
                    Gross Profit
                  </span>

                  <span
                    className={`font-semibold ${
                      grossProfit >= 0 ? "text-emerald-600" : "text-rose-500"
                    }`}
                  >
                    {grossProfit >= 0 ? "+" : "−"} ₹
                    {Math.abs(grossProfit).toLocaleString("en-IN")}
                  </span>
                </div>
              )}

              {/* GST */}
              {gstSale && (parseFloat(form.gstCharge) || 0) > 0 && (
                <div className="flex justify-between items-center py-1.5 mt-0.5">
                  <span className="text-slate-500">− GST</span>
                  <span className="font-medium text-rose-400">
                    − ₹
                    {(parseFloat(form.gstCharge) || 0).toLocaleString("en-IN")}
                  </span>
                </div>
              )}

              {/* Commission */}
              {(parseFloat(form.commissionAmount) || 0) > 0 && (
                <div className="flex justify-between items-center py-1.5">
                  <span className="text-slate-500">− Commission</span>
                  <span className="font-medium text-rose-400">
                    − ₹
                    {(parseFloat(form.commissionAmount) || 0).toLocaleString(
                      "en-IN",
                    )}
                  </span>
                </div>
              )}

              {/* Net Profit */}
              {netProfit !== null && (
                <div className="border-t border-slate-200 mt-1 pt-2 flex justify-between items-center">
                  <span className="text-slate-700 font-semibold text-xs uppercase tracking-wide">
                    Net Profit
                  </span>

                  <span
                    className={`font-bold ${
                      netProfit >= 0 ? "text-emerald-600" : "text-rose-600"
                    }`}
                  >
                    {netProfit >= 0 ? "+" : "−"} ₹
                    {Math.abs(netProfit).toLocaleString("en-IN")}
                  </span>
                </div>
              )}

              {/* Formula */}
              {netProfit !== null && (
                <div className="mt-3 pt-2 border-t border-slate-200">
                  <p className="text-[10px] leading-relaxed text-slate-400">
                    Selling Price − Buying Price − Commission
                    {gstSale ? " − GST" : ""}
                    {" = "}
                    <span className="font-semibold text-slate-500">
                      Net Profit
                    </span>
                  </p>
                </div>
              )}
            </div>
          </div>
        )}

        {/* ── Actions ──────────────────────────────────────────────── */}
        <div className="flex gap-3 pt-2">
          <Btn
            variant="secondary"
            type="button"
            onClick={onCancel}
            className="flex-1"
          >
            Cancel
          </Btn>
          <Btn
            variant="primary"
            type="submit"
            disabled={loading}
            className="flex-1"
          >
            {loading ? "Saving…" : initial ? "Update Deal" : "Add Deal"}
          </Btn>
        </div>
      </form>
    </>
  );
};

export default DealForm;