import React, { useState } from "react";
import { usePhone } from "./PhoneContext";
import {
  StatusBadge,
  ProfitChip,
  Btn,
  Input,
  Field,
  Select,
  ConfirmModal,
  Toast,
} from "./PhoneUI";
import {
  idealGst,
  GST_METHOD_LABEL,
  isSoldGstDeal,
  billedToOf,
  billAmountOf,
  billDateOf,
  billDiffersFromSale,
  isGstSale,
  saleDataIssue,
  SALE_ISSUE_LABEL,
} from "./gstUtils";
import {
  PAYMENT_METHODS,
  methodStyle,
  PaymentMethodBadge,
  DirectionBadge,
  InfoChip,
  isSent,
  directionStyle,
  TagBadges,
  TagPicker,
  getDealTags,
  tagText,
  purchaseBillState,
  sellingBillState,
} from "./PhoneBadges";

const DealCard = ({ deal, onEdit, onDelete, onRefresh, onDealUpdated }) => {
  const {
    formatCurrency,
    formatDate,
    addPayment,
    removePayment,
    updateDeal,
    tsFromDate,
    tagLabels,
    opts,
  } = usePhone();
  const [expanded, setExpanded] = useState(false);
  const [showPaymentForm, setShowPaymentForm] = useState(false);
  const [paymentForm, setPaymentForm] = useState({
    amount: "",
    date: "",
    note: "",
    method: "",
    account: "",
    transactionNo: "",
  });
  const [savingTag, setSavingTag] = useState(false);
  const [pendingTag, setPendingTag] = useState(null); // { remove: colour | null (= all) } awaiting typed CONFIRM
  const [savingPayment, setSavingPayment] = useState(false);
  const [removingPayment, setRemovingPayment] = useState(null);
  const [confirmDelete, setConfirmDelete] = useState(false);
  const [confirmDeletePayment, setConfirmDeletePayment] = useState(null); // stores paymentId
  const [deleting, setDeleting] = useState(false);
  const [cardToast, setCardToast] = useState(null);
  const [togglingFiling, setTogglingFiling] = useState(null); // "r1" | "r3b" | null

  const showCardToast = (message, type = "error") => {
    setCardToast({ message, type });
    setTimeout(() => setCardToast(null), 3500);
  };

  // Manually flip a GST return between Filed / Pending for this deal.
  // R1 (sales) is stored in the legacy r2Filed / r2FiledDate fields,
  // R3B (purchases) in the legacy r1Filed / r1FiledDate fields.
  const toggleFiling = async (type, filed) => {
    const key = type === "r1" ? "r2" : "r1";
    const label = type === "r1" ? "R1" : "R3B";
    setTogglingFiling(type);
    try {
      await updateDeal(deal._id, {
        [`${key}Filed`]: filed,
        [`${key}FiledDate`]: filed ? Date.now() : null,
      });
      showCardToast(`${label} marked ${filed ? "filed" : "pending"}`, "success");
      onRefresh();
    } catch (err) {
      showCardToast(err.message || `Failed to update ${label} status.`);
    } finally {
      setTogglingFiling(null);
    }
  };

  // A deal can carry several colour tags (older deals may still hold one in the
  // legacy `tagColor` field — getDealTags reads both).
  const dealTags = getDealTags(deal);

  // Save the deal's full tag list. The card stays open: when the parent
  // supplies onDealUpdated we patch the deal in place instead of refetching.
  // `tagColor: ""` retires the legacy field so a removed tag can't come back.
  const applyTags = async (nextTags) => {
    setSavingTag(true);
    try {
      const updated = await updateDeal(deal._id, {
        tags: nextTags,
        tagColor: "",
      });
      if (onDealUpdated && updated) onDealUpdated(updated);
      else onRefresh();
    } catch (err) {
      showCardToast(err.message || "Failed to update tag.");
    } finally {
      setSavingTag(false);
      setPendingTag(null);
    }
  };

  // Adding a tag saves straight away. Removing one (or clearing them all)
  // needs a typed CONFIRM so a stray tap can't wipe a tag.
  const handleTagToggle = (color) => {
    if (dealTags.includes(color)) {
      setPendingTag({ remove: color });
    } else {
      applyTags([...dealTags, color]);
    }
  };

  const handleTagsClear = () => setPendingTag({ remove: null });

  const purchaseBill = purchaseBillState(deal);
  const sellingBill = sellingBillState(deal);

  const totalPaid = (deal.payments || []).reduce((s, p) => s + p.amount, 0);
  const pending = deal.sellingPrice
    ? Math.max(0, deal.sellingPrice - totalPaid)
    : 0;
  const excess = deal.sellingPrice
    ? Math.max(0, totalPaid - deal.sellingPrice)
    : 0;

  const handleAddPayment = async (e) => {
    e.preventDefault();
    if (!paymentForm.amount || !paymentForm.date) return;
    setSavingPayment(true);
    try {
      await addPayment(deal._id, {
        amount: parseFloat(paymentForm.amount),
        date: tsFromDate(paymentForm.date),
        note: paymentForm.note,
        method: paymentForm.method,
        account: paymentForm.account,
        transactionNo: paymentForm.transactionNo,
      });
      setPaymentForm({ amount: "", date: "", note: "", method: "", account: "", transactionNo: "" });
      setShowPaymentForm(false);
      showCardToast("Payment added", "success");
      onRefresh();
    } catch (err) {
      showCardToast(err.message || "Failed to add payment. Please try again.");
    } finally {
      setSavingPayment(false);
    }
  };

  const handleRemovePayment = async (paymentId) => {
    setRemovingPayment(paymentId);
    try {
      await removePayment(deal._id, paymentId);
      showCardToast("Payment removed", "success");
      onRefresh();
    } catch (err) {
      showCardToast(
        err.message || "Failed to remove payment. Please try again.",
      );
    } finally {
      setRemovingPayment(null);
      setConfirmDeletePayment(null);
    }
  };

  const handleDelete = async () => {
    setDeleting(true);
    try {
      await onDelete(deal._id);
    } catch (err) {
      showCardToast(err.message || "Failed to delete deal. Please try again.");
    } finally {
      setDeleting(false);
      setConfirmDelete(false);
    }
  };

  return (
    <>
      {cardToast && (
        <div className="fixed top-4 right-4 z-[60]">
          <Toast
            message={cardToast.message}
            type={cardToast.type}
            onClose={() => setCardToast(null)}
          />
        </div>
      )}

      {confirmDelete && (
        <ConfirmModal
          title="Delete this deal?"
          body={`${deal.product} — ${formatCurrency(deal.buyingPrice)} will be permanently removed.`}
          confirmTextRequired={true}
          onConfirm={handleDelete}
          onCancel={() => setConfirmDelete(false)}
          loading={deleting}
        />
      )}

      {pendingTag && (
        <ConfirmModal
          title={pendingTag.remove ? "Remove this tag?" : "Clear all tags?"}
          body={
            pendingTag.remove
              ? `The tag “${tagText(tagLabels, pendingTag.remove)}” will be removed from ${deal.product}. Type CONFIRM to continue.`
              : `All ${dealTags.length} tags will be removed from ${deal.product}. Type CONFIRM to continue.`
          }
          confirmTextRequired={true}
          onConfirm={() =>
            applyTags(
              pendingTag.remove
                ? dealTags.filter((t) => t !== pendingTag.remove)
                : [],
            )
          }
          onCancel={() => setPendingTag(null)}
          loading={savingTag}
        />
      )}

      {confirmDeletePayment && (
        <ConfirmModal
          title="Remove this payment?"
          body="This action cannot be undone."
          confirmTextRequired={true}
          onConfirm={() => handleRemovePayment(confirmDeletePayment)}
          onCancel={() => setConfirmDeletePayment(null)}
          loading={removingPayment === confirmDeletePayment}
        />
      )}

      <div
        className={`bg-white rounded-xl border transition-all duration-200
        ${deal.dealStatus === "unsold" ? "border-slate-200" : ""}
        ${deal.dealStatus === "pending_payment" ? "border-amber-200" : ""}
        ${deal.dealStatus === "complete" ? "border-emerald-200" : ""}
        ${deal.dealStatus === "excess_payment" ? "border-rose-200" : ""}
        hover:shadow-md`}
      >
        {/* ── Compact header row ──────────────────────────────────── */}
        <div
          className="flex items-center gap-3 px-4 py-3 cursor-pointer overflow-auto"
          onClick={() => setExpanded(!expanded)}
        >
          {/* Date */}
          {/* <div className="text-xs text-slate-400 w-20 shrink-0 font-mono">
            {formatDate(deal.purchaseDate)}
          </div> */}

          {/* Product */}
          <div className="flex-1 min-w-0">
            <p className="font-semibold text-slate-800 text-sm ">
              {deal.product}
              {(deal.quantity || 1) > 1 && (
                <span className="ml-1.5 text-xs font-semibold text-indigo-600 bg-indigo-50 border border-indigo-200 px-1.5 py-0.5 rounded">
                  ×{deal.quantity}
                </span>
              )}
            </p>
            <p className="text-xs text-slate-400 ">
              {deal.purchaseAccount} · {deal.purchasedFrom}
            </p>
            <TagBadges tags={dealTags} className="mt-1" />
          </div>

          {/* Status + pending */}
          <div className="flex flex-col items-end gap-1">
            <StatusBadge status={deal.dealStatus} />
            {pending > 0 && (
              <span className="text-xs text-amber-600 font-medium">
                Pending {formatCurrency(pending)}
              </span>
            )}
            {excess > 0 && (
              <span className="text-xs text-rose-600 font-medium">
                Excess {formatCurrency(excess)}
              </span>
            )}
            {saleDataIssue(deal) && (
              <span className="text-xs text-rose-600 font-medium bg-rose-50 border border-rose-200 px-1.5 py-0.5 rounded">
                {SALE_ISSUE_LABEL[saleDataIssue(deal)]}
              </span>
            )}
            {deal.cashbackStatus === "pending" && (
              <span className="text-xs text-violet-600 font-medium bg-violet-50 border border-violet-200 px-1.5 py-0.5 rounded">
                Cashback pending
              </span>
            )}
            {deal.cashbackStatus === "received" && (
              <span className="ml-1 text-xs font-semibold text-emerald-600 bg-emerald-50 border border-emerald-200 px-2 py-0.5 rounded">
                Cashback ✓
              </span>
            )}
            {deal.r1Status === "pending" && (
              <span className="text-xs text-indigo-600 font-medium bg-indigo-50 border border-indigo-200 px-1.5 py-0.5 rounded">
                R1 pending
              </span>
            )}
            {deal.r1Status === "filed" && (
              <span className="text-xs font-semibold text-emerald-600 bg-emerald-50 border border-emerald-200 px-2 py-0.5 rounded">
                R1 ✓
              </span>
            )}
            {deal.r2Status === "pending" && (
              <span className="text-xs text-indigo-600 font-medium bg-indigo-50 border border-indigo-200 px-1.5 py-0.5 rounded">
                R3B pending
              </span>
            )}
            {deal.r2Status === "filed" && (
              <span className="text-xs font-semibold text-emerald-600 bg-emerald-50 border border-emerald-200 px-2 py-0.5 rounded">
                R3B ✓
              </span>
            )}
            {purchaseBill === "attached" ? (
              <span className="text-xs font-semibold text-emerald-600 bg-emerald-50 border border-emerald-200 px-2 py-0.5 rounded">
                Purchase bill ✓
              </span>
            ) : (
              <span className="text-xs text-slate-500 font-medium bg-slate-50 border border-slate-200 px-1.5 py-0.5 rounded">
                Purchase bill missing
              </span>
            )}
            {sellingBill === "attached" && (
              <span className="text-xs font-semibold text-emerald-600 bg-emerald-50 border border-emerald-200 px-2 py-0.5 rounded">
                Selling bill ✓
              </span>
            )}
            {sellingBill === "missing" && (
              <span className="text-xs text-slate-500 font-medium bg-slate-50 border border-slate-200 px-1.5 py-0.5 rounded">
                Selling bill missing
              </span>
            )}
          </div>

          {/* Financials */}
          <div className="text-right shrink-0 hidden sm:block">
            <p className="text-xs text-slate-400">Buy / Sell</p>
            <p className="text-sm font-medium text-slate-700">
              {formatCurrency(deal.buyingPrice)} →{" "}
              {deal.sellingPrice ? (
                formatCurrency(deal.sellingPrice)
              ) : (
                <span className="text-slate-300">—</span>
              )}
            </p>
          </div>

          {/* Net profit */}
          <div className="text-right shrink-0 w-24">
            <p className="text-xs text-slate-400 hidden sm:block">Net</p>
            <div className="text-sm font-medium text-slate-700 sm:hidden">
              {deal.sellingPrice ? (
                formatCurrency(deal.sellingPrice)
              ) : (
                <span className="text-slate-300">—</span>
              )}
              <p>
                {" - "}
                {formatCurrency(deal.buyingPrice)}
              </p>
              {deal.charges !== 0 && (
                <p className="text-rose-300">
                  {" - "}
                  {formatCurrency(deal.charges)}
                </p>
              )}
              {deal.cashback !== 0 && (
                <p className="text-emerald-300">
                  {" + "}
                  {formatCurrency(deal.cashback)}
                </p>
              )}
            </div>
            <ProfitChip value={deal.netProfit} />
          </div>

          {/* Chevron */}
          <span
            className={`text-slate-400 text-xs transition-transform ${expanded ? "rotate-180" : ""}`}
          >
            ▼
          </span>
        </div>

        {/* ── Expanded details ────────────────────────────────────── */}
        {expanded && (
          <div className="border-t border-slate-100 px-4 pt-4 pb-4">
            {/* ── Two-column layout: deal info + profit breakdown ── */}
            <div className="flex flex-col md:flex-row gap-4 mb-4">
              {/* Left: deal meta info */}
              <div className="flex-1 grid grid-cols-2 gap-x-6 gap-y-3 text-sm">
                <Row
                  label="Purchase Date"
                  value={formatDate(deal.purchaseDate)}
                />
                <Row
                  label="Item Received"
                  value={formatDate(deal.itemReceivedDate)}
                />
                {(deal.quantity || 1) > 1 && (
                  <Row
                    label="Quantity"
                    value={`${deal.quantity} × ${formatCurrency(
                      Math.round((deal.buyingPrice / deal.quantity) * 100) / 100,
                    )}`}
                  />
                )}
                <Row label="Credit Card" value={deal.creditCard || "—"} />
                <Row label="With GST" value={deal.withGST ? "Yes" : "No"} />
                <Row label="IMEI Number" value={deal.imeiNumber || "—"} />
                <Row
                  label="Purchase Bill"
                  value={
                    deal.purchaseBillUrl ? (
                      <a
                        href={deal.purchaseBillUrl}
                        target="_blank"
                        rel="noreferrer"
                        className="text-indigo-500 hover:underline"
                      >
                        View Bill
                      </a>
                    ) : (
                      "—"
                    )
                  }
                />
                {deal.withGST && (
                  <Row
                    label="R3B Filed"
                    value={
                      <span className="flex flex-wrap items-center gap-x-2">
                        {deal.r1Filed ? (
                          <span className="text-emerald-600 font-semibold">
                            Yes
                            {deal.r1FiledDate
                              ? ` · ${formatDate(deal.r1FiledDate)}`
                              : ""}
                          </span>
                        ) : (
                          <span className="text-indigo-500 font-semibold">
                            Pending
                          </span>
                        )}
                        <button
                          type="button"
                          onClick={() => toggleFiling("r3b", !deal.r1Filed)}
                          disabled={togglingFiling === "r3b"}
                          className="text-xs font-medium text-slate-400 hover:text-indigo-600 underline disabled:opacity-40"
                        >
                          {deal.r1Filed ? "Mark pending" : "Mark filed"}
                        </button>
                      </span>
                    }
                  />
                )}
                <Row label="Sold To" value={deal.soldTo || "—"} />
                <Row label="Sale Date" value={formatDate(deal.saleDate)} />
                {(billAmountOf(deal) || billedToOf(deal) || billDateOf(deal)) && (
                  <>
                    <Row
                      label="Billed To"
                      value={
                        <span>
                          {billedToOf(deal) || "—"}
                          {billDiffersFromSale(deal) && (
                            <span className="ml-1.5 text-[10px] font-semibold text-amber-700 bg-amber-50 border border-amber-200 px-1.5 py-0.5 rounded">
                              differs from sale
                            </span>
                          )}
                        </span>
                      }
                    />
                    <Row label="Bill Date" value={formatDate(billDateOf(deal))} />
                    <Row
                      label="Bill Amount"
                      value={
                        billAmountOf(deal) !== null
                          ? formatCurrency(billAmountOf(deal))
                          : "—"
                      }
                    />
                  </>
                )}
                {(deal.withGST || (deal.sellingBillUrl || "").trim()) && (
                  <Row
                    label="Selling Bill"
                    value={
                      deal.sellingBillUrl ? (
                        <a
                          href={deal.sellingBillUrl}
                          target="_blank"
                          rel="noreferrer"
                          className="text-indigo-500 hover:underline"
                        >
                          View Bill
                        </a>
                      ) : (
                        "—"
                      )
                    }
                  />
                )}
                {isSoldGstDeal(deal) && (
                  <Row
                    label="R1 Filed"
                    value={
                      <span className="flex flex-wrap items-center gap-x-2">
                        {deal.r2Filed ? (
                          <span className="text-emerald-600 font-semibold">
                            Yes
                            {deal.r2FiledDate
                              ? ` · ${formatDate(deal.r2FiledDate)}`
                              : ""}
                          </span>
                        ) : (
                          <span className="text-indigo-500 font-semibold">
                            Pending
                          </span>
                        )}
                        <button
                          type="button"
                          onClick={() => toggleFiling("r1", !deal.r2Filed)}
                          disabled={togglingFiling === "r1"}
                          className="text-xs font-medium text-slate-400 hover:text-indigo-600 underline disabled:opacity-40"
                        >
                          {deal.r2Filed ? "Mark pending" : "Mark filed"}
                        </button>
                      </span>
                    }
                  />
                )}
                <Row
                  label="Cashback"
                  value={
                    deal.cashbackStatus === "not_expected" ? (
                      "—"
                    ) : deal.cashbackStatus === "pending" ? (
                      <span className="text-xs font-semibold text-violet-600 bg-violet-50 border border-violet-200 px-2 py-0.5 rounded">
                        Pending
                      </span>
                    ) : (
                      <span>
                        {formatCurrency(deal.cashback)}
                        {deal.cashbackDate && (
                          <span className="text-slate-400 ml-1 text-xs">
                            on {formatDate(deal.cashbackDate)}
                          </span>
                        )}
                      </span>
                    )
                  }
                />
                <Row
                  label="Total Received"
                  value={
                    <span
                      className={
                        totalPaid > 0 ? "text-emerald-600 font-semibold" : ""
                      }
                    >
                      {formatCurrency(totalPaid)}
                    </span>
                  }
                />
                {pending > 0 && (
                  <Row
                    label="Still Pending"
                    value={
                      <span className="text-amber-600 font-semibold">
                        {formatCurrency(pending)}
                      </span>
                    }
                  />
                )}
                {excess > 0 && (
                  <Row
                    label="Excess Received"
                    value={
                      <span className="text-rose-600 font-semibold">
                        {formatCurrency(excess)}
                      </span>
                    }
                  />
                )}
              </div>

              {/* Right: profit breakdown card */}
              {deal.sellingPrice ? (
                <div className="md:w-60 shrink-0">
                  <div className="bg-slate-50 border border-slate-200 rounded-xl p-4 text-sm">
                    <p className="text-xs font-bold uppercase tracking-widest text-slate-400 mb-3">
                      Profit Breakdown
                    </p>

                    {/* Selling price */}
                    <div className="flex justify-between items-center py-1.5">
                      <span className="text-slate-600">Selling Price</span>
                      <span className="font-semibold text-slate-800">
                        {formatCurrency(deal.sellingPrice)}
                      </span>
                    </div>

                    {/* Buying price */}
                    <div className="flex justify-between items-center py-1.5">
                      <span className="text-slate-500">− Buying Price</span>
                      <span className="font-medium text-rose-500">
                        − {formatCurrency(deal.buyingPrice)}
                      </span>
                    </div>

                    {/* Charges (only if present) */}
                    {deal.charges > 0 && (
                      <div className="flex justify-between items-center py-1.5">
                        <span className="text-slate-500 truncate mr-2">
                          − Charges
                          {deal.chargesDescription && (
                            <span className="text-slate-400 text-xs ml-1">
                              ({deal.chargesDescription})
                            </span>
                          )}
                        </span>
                        <span className="font-medium text-rose-400 shrink-0">
                          − {formatCurrency(deal.charges)}
                        </span>
                      </div>
                    )}

                    {/* Cashback (only if received) */}
                    {deal.cashback > 0 && (
                      <div className="flex justify-between items-center py-1.5">
                        <span className="text-slate-500">+ Cashback</span>
                        <span className="font-medium text-emerald-500">
                          + {formatCurrency(deal.cashback)}
                        </span>
                      </div>
                    )}

                    {/* Divider + Gross Profit */}
                    <div className="border-t border-slate-200 mt-1 pt-2 flex justify-between items-center">
                      <span className="text-slate-700 font-semibold text-xs uppercase tracking-wide">
                        Gross Profit
                      </span>
                      <ProfitChip value={deal.grossProfit} />
                    </div>

                    {/* GST charge (only for GST deals with a charge set) */}
                    {isGstSale(deal) && deal.gstCharge > 0 && (
                      <div className="flex justify-between items-center py-1.5 mt-0.5">
                        <span className="text-slate-500">− GST paid</span>
                        <span className="font-medium text-rose-400">
                          − {formatCurrency(deal.gstCharge)}
                        </span>
                      </div>
                    )}

                    {/* How the GST actually paid compares with a straight 18% */}
                    {isSoldGstDeal(deal) &&
                      idealGst(deal) !== (deal.gstCharge || 0) && (
                        <p className="text-xs text-slate-400 text-right -mt-0.5 pb-1">
                          Ideal GST ({GST_METHOD_LABEL}) would be{" "}
                          {formatCurrency(idealGst(deal))}
                        </p>
                      )}

                    {/* Commission (only if present) */}
                    {deal.commissionAmount > 0 && (
                      <div className="flex justify-between items-center py-1.5 mt-0.5">
                        <span className="text-slate-500 truncate mr-2">
                          − Commission
                          {deal.commissionTo && (
                            <span className="text-slate-400 text-xs ml-1">
                              ({deal.commissionTo})
                            </span>
                          )}
                        </span>
                        <span className="font-medium text-rose-400 shrink-0">
                          − {formatCurrency(deal.commissionAmount)}
                        </span>
                      </div>
                    )}

                    {/* Net Profit — only show separately if commission or GST exists */}
                    {(deal.commissionAmount > 0 ||
                      (isGstSale(deal) && deal.gstCharge > 0)) && (
                      <div className="border-t border-slate-200 mt-1 pt-2 flex justify-between items-center">
                        <span className="text-slate-700 font-bold text-xs uppercase tracking-wide">
                          Net Profit
                        </span>
                        <ProfitChip value={deal.netProfit} />
                      </div>
                    )}
                  </div>
                </div>
              ) : (
                /* Unsold — show a minimal cost summary */
                <div className="md:w-60 shrink-0">
                  <div className="bg-slate-50 border border-dashed border-slate-200 rounded-xl p-4 text-sm">
                    <p className="text-xs font-bold uppercase tracking-widest text-slate-400 mb-3">
                      Cost Summary
                    </p>
                    <div className="flex justify-between items-center py-1.5">
                      <span className="text-slate-600">Buying Price</span>
                      <span className="font-semibold text-slate-800">
                        {formatCurrency(deal.buyingPrice)}
                      </span>
                    </div>
                    {deal.charges > 0 && (
                      <div className="flex justify-between items-center py-1.5">
                        <span className="text-slate-500">+ Charges</span>
                        <span className="font-medium text-rose-400">
                          + {formatCurrency(deal.charges)}
                        </span>
                      </div>
                    )}
                    {deal.cashback > 0 && (
                      <div className="flex justify-between items-center py-1.5">
                        <span className="text-slate-500">− Cashback</span>
                        <span className="font-medium text-emerald-500">
                          − {formatCurrency(deal.cashback)}
                        </span>
                      </div>
                    )}
                    <div className="border-t border-slate-200 mt-1 pt-2 flex justify-between items-center">
                      <span className="text-slate-700 font-semibold text-xs uppercase tracking-wide">
                        Effective Cost
                      </span>
                      <span className="font-bold text-slate-800">
                        {formatCurrency(
                          (deal.buyingPrice || 0) +
                            (deal.charges || 0) -
                            (deal.cashback || 0),
                        )}
                      </span>
                    </div>
                    <p className="text-xs text-slate-400 mt-3 text-center italic">
                      Not sold yet
                    </p>
                  </div>
                </div>
              )}
            </div>

            {/* Notes */}
            {deal.notes && (
              <div className="bg-slate-50 rounded-lg p-3 mb-4 text-sm text-slate-600">
                <span className="font-semibold text-slate-500 text-xs uppercase tracking-wide mr-2">
                  Notes
                </span>
                {deal.notes}
              </div>
            )}

            {/* Tag */}
            <div className="mb-4">
              <p className="text-xs font-bold uppercase tracking-widest text-slate-500 mb-2">
                Tags
              </p>
              <TagPicker
                value={dealTags}
                onToggle={handleTagToggle}
                onClear={handleTagsClear}
                disabled={savingTag}
              />
            </div>

            {/* Payments section */}
            <div className="mb-4">
              <div className="flex items-center justify-between mb-2">
                <p className="text-xs font-bold uppercase tracking-widest text-slate-500">
                  Payments
                </p>
                <Btn
                  variant="ghost"
                  className="text-xs py-1 px-2 h-auto"
                  onClick={() => setShowPaymentForm(!showPaymentForm)}
                >
                  + Add Payment
                </Btn>
              </div>

              {/* Add payment form */}
              {showPaymentForm && (
                <form
                  onSubmit={handleAddPayment}
                  className="bg-indigo-50 border border-indigo-100 rounded-lg p-3 mb-3"
                >
                  <div className="grid grid-cols-2 sm:grid-cols-4 gap-2 mb-2">
                    <Field label="Amount (₹)">
                      <Input
                        type="number"
                        min="0"
                        placeholder="e.g. 40000"
                        value={paymentForm.amount}
                        onChange={(e) =>
                          setPaymentForm((f) => ({
                            ...f,
                            amount: e.target.value,
                          }))
                        }
                        onWheel={(e) => e.target.blur()}
                        required
                      />
                    </Field>
                    <Field label="Date">
                      <Input
                        type="date"
                        value={paymentForm.date}
                        onChange={(e) =>
                          setPaymentForm((f) => ({
                            ...f,
                            date: e.target.value,
                          }))
                        }
                        required
                      />
                    </Field>
                    <Field label="Method (optional)">
                      <Select
                        options={PAYMENT_METHODS}
                        placeholder="Select method"
                        value={paymentForm.method}
                        onChange={(e) =>
                          setPaymentForm((f) => ({
                            ...f,
                            method: e.target.value,
                          }))
                        }
                      />
                    </Field>
                    <Field label="Received in (optional)">
                      <Select
                        options={opts("paymentAccount")}
                        placeholder="Select account"
                        value={paymentForm.account}
                        onChange={(e) =>
                          setPaymentForm((f) => ({
                            ...f,
                            account: e.target.value,
                          }))
                        }
                      />
                    </Field>
                    <Field label="Transaction No. (optional)">
                      <Input
                        placeholder="UTR / ref no."
                        value={paymentForm.transactionNo}
                        onChange={(e) =>
                          setPaymentForm((f) => ({
                            ...f,
                            transactionNo: e.target.value,
                          }))
                        }
                      />
                    </Field>
                    <Field label="Note (optional)">
                      <Input
                        placeholder="e.g. part payment"
                        value={paymentForm.note}
                        onChange={(e) =>
                          setPaymentForm((f) => ({
                            ...f,
                            note: e.target.value,
                          }))
                        }
                      />
                    </Field>
                  </div>
                  <div className="flex gap-2">
                    <Btn
                      type="button"
                      variant="secondary"
                      className="text-xs py-1"
                      onClick={() => setShowPaymentForm(false)}
                    >
                      Cancel
                    </Btn>
                    <Btn
                      type="submit"
                      variant="primary"
                      className="text-xs py-1"
                      disabled={savingPayment}
                    >
                      {savingPayment ? "Saving…" : "Save Payment"}
                    </Btn>
                  </div>
                </form>
              )}

              {/* Payments list */}
              {(deal.payments || []).length === 0 ? (
                <p className="text-sm text-slate-400 italic">
                  No payments recorded yet.
                </p>
              ) : (
                <div className="space-y-1">
                  {deal.payments.map((p) => (
                    <div
                      key={p._id}
                      className={`flex items-center gap-x-3 gap-y-1 flex-wrap text-sm px-3 py-2 rounded-lg border ${directionStyle(p).accent} ${
                        isSent(p)
                          ? directionStyle(p).tint
                          : methodStyle(p.method)
                            ? methodStyle(p.method).tint
                            : "bg-emerald-50 border-emerald-100"
                      }`}
                    >
                      <span className={`font-semibold ${directionStyle(p).text}`}>
                        {isSent(p)
                          ? `− ${formatCurrency(Math.abs(p.amount))}`
                          : formatCurrency(p.amount)}
                      </span>
                      {isSent(p) && <DirectionBadge payment={p} />}
                      <span className="text-slate-400 text-xs">
                        {formatDate(p.date)}
                      </span>
                      <PaymentMethodBadge method={p.method} />
                      <InfoChip title={isSent(p) ? "Sent from" : "Received in"}>{p.account}</InfoChip>
                      <InfoChip title={isSent(p) ? "Sent to" : "Sent by"}>{p.party}</InfoChip>
                      <InfoChip title="Transaction no.">{p.transactionNo ? `Txn ${p.transactionNo}` : ""}</InfoChip>
                      {p.receiptId && (
                        <span
                          className="text-xs font-medium text-violet-600 bg-violet-50 border border-violet-200 px-1.5 py-0.5 rounded"
                          title="Part of a split payment — see Payments tab for full breakdown"
                        >
                          Split payment
                        </span>
                      )}
                      {p.note && (
                        <span className="text-slate-500 text-xs truncate">
                          {p.note}
                        </span>
                      )}
                      <button
                        className="ml-auto text-slate-300 hover:text-rose-400 transition-colors"
                        onClick={() => setConfirmDeletePayment(p._id)}
                        disabled={removingPayment === p._id}
                        title="Remove payment"
                      >
                        {removingPayment === p._id ? "…" : "✕"}
                      </button>
                    </div>
                  ))}
                </div>
              )}
            </div>

            {/* Action buttons */}
            <div className="flex gap-2 pt-2 border-t border-slate-100">
              <Btn
                variant="secondary"
                className="text-xs py-1.5"
                onClick={() => onEdit(deal)}
              >
                ✎ Edit
              </Btn>
              <Btn
                variant="ghost"
                className="text-xs py-1.5 border border-slate-200 text-red-400 hover:text-white hover:bg-red-400"
                onClick={() => setConfirmDelete(true)}
              >
                Delete
              </Btn>
            </div>
          </div>
        )}
      </div>
    </>
  );
};

const Row = ({ label, value }) => (
  <div>
    <p className="text-xs text-slate-400 uppercase tracking-wide">{label}</p>
    <p className="font-medium text-slate-700">{value}</p>
  </div>
);

export default DealCard;