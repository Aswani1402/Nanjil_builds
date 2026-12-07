"use client";

import React, { useEffect, useState } from "react";
import { useParams } from "next/navigation";
import Link from "next/link";
import { fetchApi } from "@/lib/api";

interface LineQuoteInput {
  rfq_line_item_id: string;
  requirement_line_item_id: string;
  material_name: string;
  brand: string;
  subcategory_name: string;
  quantity: number;
  unit: string;
  requirement_kind?: string;
  duration_text?: string | null;
  capacity_or_workers?: string | null;
  spec_notes?: string | null;
  unit_price_inr: number;
  tax_rate_bps: number;
  remarks: string;
  prefill_source_quote?: string | null;
}

export default function PublicVendorQuoteFormPage() {
  const params = useParams();
  const formId = params.id as string;

  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [formInfo, setFormInfo] = useState<any>(null);
  const [inviteToken, setInviteToken] = useState<string>("");
  const [invitedVendor, setInvitedVendor] = useState<any>(null);
  const [canSubmit, setCanSubmit] = useState<boolean>(false);
  const [submissionMode, setSubmissionMode] = useState<"signed_link" | "authenticated_vendor" | "eligible_vendor" | "read_only">("read_only");

  // Rate inputs
  const [lineItems, setLineItems] = useState<LineQuoteInput[]>([]);
  const [deliveryINR, setDeliveryINR] = useState<number>(0);
  const [deliveryTimeline, setDeliveryTimeline] = useState<string>("Within 48 hours");
  const [paymentTerms, setPaymentTerms] = useState<string>("Immediate on delivery");
  const [validUntil, setValidUntil] = useState<string>("");
  const [notes, setNotes] = useState<string>("");

  const [submitting, setSubmitting] = useState(false);
  const [submitError, setSubmitError] = useState<string | null>(null);
  const [submittedQuote, setSubmittedQuote] = useState<any>(null);

  useEffect(() => {
    async function loadForm() {
      setLoading(true);
      setError(null);
      try {
        const searchParams =
          typeof window !== "undefined" ? new URLSearchParams(window.location.search) : null;
        const t = searchParams?.get("t") || "";
        setInviteToken(t);

        const authToken =
          typeof window !== "undefined" ? localStorage.getItem("nb_token") || "" : "";
        const headers: Record<string, string> = authToken
          ? { Authorization: `Bearer ${authToken}` }
          : {};

        const endpoint = t
          ? `/procurement/public-form/${encodeURIComponent(formId)}?t=${encodeURIComponent(t)}`
          : `/procurement/public-form/${encodeURIComponent(formId)}`;
        const res: any = await fetchApi(endpoint, { headers });
        setFormInfo(res);
        setCanSubmit(Boolean(res.can_submit));
        setSubmissionMode(res.submission_mode || "read_only");

        // Pre-populate line items with vendor's saved/previous rates if invited
        const items: LineQuoteInput[] = (res.line_items || []).map((it: any) => ({
          rfq_line_item_id: it.rfq_line_item_id,
          requirement_line_item_id: it.requirement_line_item_id,
          material_name: it.material_name,
          brand: "",
          subcategory_name: it.subcategory_name || "General",
          requirement_kind: it.requirement_kind || "material",
          duration_text: it.duration_text || null,
          capacity_or_workers: it.capacity_or_workers || null,
          quantity: Number(it.quantity) || 1,
          unit: it.unit || "Unit",
          spec_notes: it.spec_notes || null,
          unit_price_inr: it.prefill_unit_price_inr ? Number(it.prefill_unit_price_inr) : 0,
          tax_rate_bps: it.prefill_tax_rate_bps ? Number(it.prefill_tax_rate_bps) : 1800,
          remarks: "",
          prefill_source_quote: it.prefill_source_quote || null,
        }));
        setLineItems(items);

        if (res.last_payment_terms) {
          setPaymentTerms(res.last_payment_terms);
        }
        if (typeof res.last_delivery_inr === "number" && res.last_delivery_inr > 0) {
          setDeliveryINR(res.last_delivery_inr);
        }

        // Default validity +15 days
        const d = new Date();
        d.setDate(d.getDate() + 15);
        setValidUntil(d.toISOString().split("T")[0]);

        if (res.invited_vendor && res.invited_vendor.id) {
          setInvitedVendor(res.invited_vendor);
        } else {
          setInvitedVendor(null);
        }
      } catch (err: any) {
        setError(err.message || "Could not load vendor quotation form.");
      } finally {
        setLoading(false);
      }
    }
    loadForm();
  }, [formId]);

  const subtotalPaise = lineItems.reduce(
    (sum, it) => sum + Math.round((Number(it.unit_price_inr) || 0) * 100) * it.quantity,
    0
  );
  const taxPaise = lineItems.reduce((sum, it) => {
    const lineSub = Math.round((Number(it.unit_price_inr) || 0) * 100) * it.quantity;
    return sum + Math.floor((lineSub * it.tax_rate_bps) / 10000);
  }, 0);
  const deliveryPaise = Math.round((Number(deliveryINR) || 0) * 100);
  const grandTotalPaise = subtotalPaise + taxPaise + deliveryPaise;

  const formatInr = (paise: number) =>
    `₹${(paise / 100).toLocaleString("en-IN", { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setSubmitError(null);

    if (!canSubmit || !invitedVendor?.id) {
      setSubmitError("A valid supplier-specific signed link or vendor sign-in is required to submit a quotation.");
      return;
    }
    if (lineItems.some((it) => !it.unit_price_inr || it.unit_price_inr <= 0)) {
      setSubmitError("Please enter a valid unit rate (₹) greater than 0 for every material item.");
      return;
    }

    setSubmitting(true);
    try {
      const itemNotes = lineItems
        .filter((it) => it.remarks.trim())
        .map((it) => `${it.material_name}: ${it.remarks.trim()}`)
        .join("; ");
      const combinedNotes = [notes.trim(), itemNotes].filter(Boolean).join(" | ");

      const payload: any = {
        rfq_id: formInfo.rfq_id,
        valid_until: validUntil || null,
        payment_terms: paymentTerms.trim() || "30 days net",
        delivery_timeline: deliveryTimeline.trim() || null,
        delivery_paise: deliveryPaise,
        notes: combinedNotes || null,
        items: lineItems.map((it) => ({
          requirement_line_item_id: it.requirement_line_item_id,
          material_name: it.material_name,
          brand: it.brand.trim() || null,
          quantity: it.quantity,
          unit: it.unit,
          unit_price_paise: Math.round((Number(it.unit_price_inr) || 0) * 100),
          tax_rate_bps: it.tax_rate_bps,
          tax_source: "vendor_declared",
          tax_notes: `GST ${it.tax_rate_bps / 100}%`,
        })),
      };

      if (inviteToken) {
        payload.invite_token = inviteToken;
        payload.vendor_id = invitedVendor.id;
      }

      const authToken =
        typeof window !== "undefined" ? localStorage.getItem("nb_token") || "" : "";
      const headers: Record<string, string> = authToken
        ? { Authorization: `Bearer ${authToken}` }
        : {};

      const res: any = await fetchApi("/procurement/quotes", {
        method: "POST",
        headers,
        body: JSON.stringify(payload),
      });
      setSubmittedQuote(res);
    } catch (err: any) {
      setSubmitError(err.message || "Failed to submit quotation.");
    } finally {
      setSubmitting(false);
    }
  };

  if (loading) {
    return (
      <div className="max-w-4xl mx-auto px-4 py-20 text-center font-black uppercase text-xs">
        Loading Vendor Quotation Form...
      </div>
    );
  }

  if (error || !formInfo) {
    return (
      <div className="max-w-xl mx-auto px-4 py-16">
        <div className="bg-white border-4 border-[#2C2624] p-8 shadow-[8px_8px_0px_#2C2624] text-center space-y-4">
          <h1 className="text-xl font-black uppercase text-[#2C2624]">Quotation Form Not Found</h1>
          <p className="text-xs font-bold text-[#2C2624]">{error || "Invalid or expired RFQ link."}</p>
          <Link
            href="/"
            className="inline-block px-5 py-2.5 bg-[#B94D24] text-white font-black text-xs uppercase border-2 border-[#2C2624]"
          >
            Go to NanjilBuilds Home
          </Link>
        </div>
      </div>
    );
  }

  if (submittedQuote) {
    return (
      <div className="max-w-2xl mx-auto px-4 py-14">
        <div className="bg-white border-4 border-[#2C2624] p-8 shadow-[10px_10px_0px_#2C2624] space-y-6">
          <div className="inline-block bg-[#FFE1C3] text-[#2C2624] font-black uppercase text-xs px-3 py-1 border-2 border-[#2C2624]">
            ✓ QUOTATION SUBMITTED SUCCESSFULLY
          </div>
          <h1 className="text-2xl sm:text-3xl font-black uppercase text-[#2C2624]">
            Thank You! Your Quote Is Recorded
          </h1>
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4 text-xs">
            <div className="p-3 border-2 border-[#2C2624] bg-[#FEF7EC]">
              <span className="font-bold text-[#2C2624] uppercase block">Quotation Reference</span>
              <span className="font-mono font-black text-base text-[#2C2624]">
                {submittedQuote.quote_number}
              </span>
            </div>
            <div className="p-3 border-2 border-[#2C2624] bg-[#FEF7EC]">
              <span className="font-bold text-[#2C2624] uppercase block">Total Quoted Landed Value</span>
              <span className="font-mono font-black text-base text-[#B94D24]">
                {submittedQuote.total_inr}
              </span>
            </div>
          </div>
          <p className="text-xs font-bold text-[#2C2624]">
            Your quotation for <strong>{formInfo.title}</strong> ({formInfo.rfq_number}) is now visible to the builder in Purchase Management for comparison and Purchase Order issuance.
          </p>
          <div className="pt-2 flex flex-wrap gap-3">
            <button
              type="button"
              onClick={() => setSubmittedQuote(null)}
              className="px-4 py-2 bg-white text-[#2C2624] font-black uppercase text-xs border-2 border-[#2C2624] hover:bg-[#FEF7EC]"
            >
              Submit Another Rate / Revise
            </button>
            <Link
              href="/purchase-management"
              className="px-4 py-2 bg-[#2C2624] text-white font-black uppercase text-xs border-2 border-[#2C2624]"
            >
              View in Purchase Management
            </Link>
          </div>
        </div>
      </div>
    );
  }

  return (
    <div className="max-w-4xl mx-auto px-4 sm:px-6 py-10 space-y-6">
      <div className="bg-white border-4 border-[#2C2624] shadow-[10px_10px_0px_#2C2624] p-6 sm:p-8 space-y-6">
        {/* Form Header */}
        <div className="border-b-3 border-[#2C2624] pb-4 flex flex-col sm:flex-row justify-between sm:items-start gap-3">
          <div>
            <div className="flex flex-wrap items-center gap-2">
              <span className="bg-[#B94D24] text-white font-black uppercase text-[10px] px-2 py-0.5 border border-[#2C2624]">
                VENDOR QUOTATION FORM
              </span>
              <span className="bg-[#2C2624] text-white font-mono font-black text-[10px] px-2 py-0.5">
                {formInfo.rfq_number}
              </span>
              <span className="bg-white text-[#2C2624] font-mono font-black text-[10px] px-2 py-0.5 border border-[#2C2624]">
                {formInfo.requirement_code}
              </span>
            </div>
            <h1 className="text-2xl sm:text-3xl font-black uppercase tracking-tight text-[#2C2624] mt-2">
              {formInfo.title}
            </h1>
            <p className="text-xs font-bold text-[#2C2624] mt-1">
              Requested by: {formInfo.builder_org_name}
              {formInfo.project_name ? ` • Project: ${formInfo.project_name}` : ""}
              {formInfo.project_code ? ` (${formInfo.project_code})` : ""}
            </p>
          </div>
        </div>

        {/* Delivery Metadata */}
        <div className="grid grid-cols-1 sm:grid-cols-2 gap-4 text-xs">
          <div className="p-3 border-2 border-[#2C2624] bg-[#FEF7EC]">
            <span className="font-black uppercase text-[#2C2624] block">Site Delivery Address</span>
            <span className="font-bold text-[#2C2624] mt-1 block">📍 {formInfo.delivery_address}</span>
          </div>
          <div className="p-3 border-2 border-[#2C2624] bg-[#FEF7EC]">
            <span className="font-black uppercase text-[#2C2624] block">Required Schedule / Instructions</span>
            <span className="font-bold text-[#2C2624] mt-1 block">
              Deadline: {formInfo.submission_deadline ? String(formInfo.submission_deadline).split("T")[0] : "Open"}
            </span>
            <span className="text-[11px] text-[#2C2624] block mt-0.5">{formInfo.instructions}</span>
          </div>
        </div>

        {formInfo.token_warning && (
          <div className="p-3 bg-[#FFE1C3] border-2 border-[#2C2624] text-xs font-bold text-[#7D301A]">
            ⚠️ {formInfo.token_warning}
          </div>
        )}

        {submitError && (
          <div className="p-3 bg-[#B94D24] border-3 border-[#2C2624] text-xs font-black uppercase text-[#7D301A]">
            ⚠️ {submitError}
          </div>
        )}

        <form onSubmit={handleSubmit} className="space-y-6">
          {/* 1. Vendor Details */}
          <div className="border-3 border-[#2C2624] p-4 bg-white space-y-4">
            <div className="flex flex-wrap justify-between items-center gap-2 border-b-2 border-[#2C2624] pb-2">
              <span className="text-xs font-black uppercase tracking-wider">1. Supplier / Vendor Identity</span>
              {canSubmit && invitedVendor ? (
                <span className="bg-[#FFE1C3] text-[#2C2624] font-black text-[10px] uppercase px-2.5 py-1 border-2 border-[#2C2624]">
                  {submissionMode === "signed_link"
                    ? "🔒 VERIFIED INVITED SUPPLIER LINK"
                    : "✓ AUTHENTICATED VENDOR ACCOUNT"}
                </span>
              ) : (
                <span className="bg-[#FFE1C3] text-[#2C2624] font-black text-[10px] uppercase px-2.5 py-1 border-2 border-[#2C2624]">
                  READ-ONLY PREVIEW
                </span>
              )}
            </div>

            {canSubmit && invitedVendor ? (
              <div className="p-3 bg-[#FFE1C3] border-2 border-[#2C2624] flex flex-col sm:flex-row sm:items-center justify-between gap-2 text-xs">
                <div>
                  <div className="font-black uppercase text-[#2C2624] text-sm">
                    {invitedVendor.name} {invitedVendor.is_verified ? "✓" : ""}
                  </div>
                  <div className="font-bold text-[#2C2624] mt-0.5">
                    Contact: {invitedVendor.contact_person || invitedVendor.name} &bull; Phone: {invitedVendor.phone} &bull; Town: {invitedVendor.town}
                  </div>
                </div>
                <span className="font-mono text-[10px] font-black bg-white border border-[#2C2624] px-2 py-1">
                  ID: {invitedVendor.id}
                </span>
              </div>
            ) : (
              <div className="p-4 bg-[#FFE1C3] border-2 border-[#2C2624] space-y-2 text-xs">
                <p className="font-black uppercase text-[#2C2624]">
                  Submission Locked — Read-Only View
                </p>
                <p className="font-bold text-[#2C2624]">
                  {formInfo.token_warning ||
                    "Quotation submission requires an open RFQ, an active supplier invitation, and either your supplier-specific signed link or a verified vendor login."}
                </p>
                <div className="pt-1">
                  <Link
                    href="/login"
                    className="inline-block px-4 py-1.5 bg-[#2C2624] text-white font-black uppercase text-[10px] border-2 border-[#2C2624]"
                  >
                    Vendor Sign In →
                  </Link>
                </div>
              </div>
            )}
          </div>

          {/* 2. Material Line Items Rate Entry */}
          <div className="border-3 border-[#2C2624] p-4 bg-white space-y-4">
            <div className="border-b-2 border-[#2C2624] pb-2 flex justify-between items-center">
              <span className="text-xs font-black uppercase tracking-wider">
                2. Enter Unit Rates &amp; GST ({lineItems.length} Material Items)
              </span>
            </div>

            <div className="space-y-4">
              {lineItems.map((item, idx) => {
                const lineSubPaise = Math.round((Number(item.unit_price_inr) || 0) * 100) * item.quantity;
                const lineTaxPaise = Math.floor((lineSubPaise * item.tax_rate_bps) / 10000);
                const lineTotalPaise = lineSubPaise + lineTaxPaise;

                return (
                  <div
                    key={item.requirement_line_item_id || idx}
                    className="border-2 border-[#2C2624] p-4 bg-white shadow-[2px_2px_0px_#2C2624] space-y-3"
                  >
                    <div className="flex flex-wrap justify-between items-start gap-2">
                      <div>
                        <span className="bg-[#2C2624] text-white text-[10px] font-black uppercase px-2 py-0.5">
                          ITEM #{idx + 1}
                        </span>
                        <h3 className="text-sm font-black uppercase text-[#2C2624] mt-1">{item.material_name}</h3>
                        <p className="text-[11px] font-bold text-[#2C2624]">
                          {item.requirement_kind && item.requirement_kind !== "material"
                            ? `Kind: ${item.requirement_kind.toUpperCase()} • `
                            : ""}
                          Category: {item.subcategory_name}
                          {item.capacity_or_workers ? ` • Capacity/Workers: ${item.capacity_or_workers}` : ""}
                          {item.duration_text ? ` • Duration: ${item.duration_text}` : ""}
                          {item.spec_notes ? ` • Spec: ${item.spec_notes}` : ""}
                        </p>
                        {item.prefill_source_quote && (
                          <span className="inline-block mt-1 text-[10px] font-black uppercase bg-[#FFE1C3] text-[#2C2624] px-2 py-0.5 border border-[#2C2624]">
                            ↻ Pre-filled from {item.prefill_source_quote} (editable)
                          </span>
                        )}
                      </div>
                      <div className="bg-[#B94D24] text-white font-mono font-black text-xs px-3 py-1 border-2 border-[#2C2624]">
                        REQ QTY: {item.quantity} {item.unit}
                      </div>
                    </div>

                    <div className="grid grid-cols-1 sm:grid-cols-4 gap-3 pt-2 border-t border-[#2C2624]">
                      <div>
                        <label className="block text-[10px] font-black uppercase mb-1">
                          Unit Rate (₹ per {item.unit}) *
                        </label>
                        <input
                          type="number"
                          min="0"
                          step="0.01"
                          required
                          value={item.unit_price_inr || ""}
                          onChange={(e) => {
                            const updated = [...lineItems];
                            updated[idx].unit_price_inr = parseFloat(e.target.value) || 0;
                            setLineItems(updated);
                          }}
                          placeholder="e.g. 385"
                          className="w-full bg-white border-2 border-[#2C2624] p-2 font-mono font-bold text-xs text-[#2C2624]"
                        />
                      </div>

                      <div>
                        <label className="block text-[10px] font-black uppercase mb-1">GST Rate</label>
                        <select
                          value={item.tax_rate_bps}
                          onChange={(e) => {
                            const updated = [...lineItems];
                            updated[idx].tax_rate_bps = parseInt(e.target.value, 10);
                            setLineItems(updated);
                          }}
                          className="w-full bg-white border-2 border-[#2C2624] p-2 font-bold text-xs text-[#2C2624]"
                        >
                          <option value={0}>0% GST</option>
                          <option value={500}>5% GST</option>
                          <option value={1200}>12% GST</option>
                          <option value={1800}>18% GST</option>
                          <option value={2800}>28% GST</option>
                        </select>
                      </div>

                      <div>
                        <label className="block text-[10px] font-black uppercase mb-1">Brand / Make</label>
                        <input
                          type="text"
                          value={item.brand}
                          onChange={(e) => {
                            const updated = [...lineItems];
                            updated[idx].brand = e.target.value;
                            setLineItems(updated);
                          }}
                          placeholder="e.g. UltraTech / Dalmia / Tata"
                          className="w-full bg-white border-2 border-[#2C2624] p-2 font-bold text-xs text-[#2C2624]"
                        />
                      </div>

                      <div>
                        <label className="block text-[10px] font-black uppercase mb-1">Line Remarks</label>
                        <input
                          type="text"
                          value={item.remarks}
                          onChange={(e) => {
                            const updated = [...lineItems];
                            updated[idx].remarks = e.target.value;
                            setLineItems(updated);
                          }}
                          placeholder="Optional batch/spec note"
                          className="w-full bg-white border-2 border-[#2C2624] p-2 font-bold text-xs text-[#2C2624]"
                        />
                      </div>

                      <div className="bg-[#FEF7EC] border-2 border-[#2C2624] p-2 flex flex-col justify-center">
                        <span className="text-[10px] font-black uppercase text-[#2C2624]">Line Total (incl. GST)</span>
                        <span className="font-mono font-black text-sm text-[#2C2624]">
                          {formatInr(lineTotalPaise)}
                        </span>
                      </div>
                    </div>
                  </div>
                );
              })}
            </div>
          </div>

          {/* 3. Delivery & Commercial Terms */}
          <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
            <div>
              <label className="block text-xs font-black uppercase mb-1">Transport / Delivery Charges (₹)</label>
              <input
                type="number"
                min="0"
                step="1"
                value={deliveryINR}
                onChange={(e) => setDeliveryINR(parseFloat(e.target.value) || 0)}
                className="w-full bg-white border-3 border-[#2C2624] p-2.5 font-mono font-bold text-xs text-[#2C2624]"
              />
            </div>

            <div>
              <label className="block text-xs font-black uppercase mb-1">Payment Terms</label>
              <input
                type="text"
                value={paymentTerms}
                onChange={(e) => setPaymentTerms(e.target.value)}
                className="w-full bg-white border-3 border-[#2C2624] p-2.5 font-bold text-xs text-[#2C2624]"
              />
            </div>

            <div>
              <label className="block text-xs font-black uppercase mb-1">Quote Valid Until</label>
              <input
                type="date"
                value={validUntil}
                onChange={(e) => setValidUntil(e.target.value)}
                className="w-full bg-white border-3 border-[#2C2624] p-2 font-bold text-xs text-[#2C2624]"
              />
            </div>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            <div>
              <label className="block text-xs font-black uppercase mb-1">
                Delivery Timeline / Lead Time *
              </label>
              <input
                type="text"
                value={deliveryTimeline}
                onChange={(e) => setDeliveryTimeline(e.target.value)}
                placeholder="e.g. Within 48 hours of PO"
                className="w-full bg-white border-3 border-[#2C2624] p-2.5 font-bold text-xs text-[#2C2624]"
              />
            </div>

            <div>
              <label className="block text-xs font-black uppercase mb-1">
                Additional Commercial Notes
              </label>
              <input
                type="text"
                value={notes}
                onChange={(e) => setNotes(e.target.value)}
                placeholder="e.g. Unloading included; validity conditions"
                className="w-full bg-white border-3 border-[#2C2624] p-2.5 font-bold text-xs text-[#2C2624]"
              />
            </div>
          </div>

          {/* Summary Total Box */}
          <div className="p-4 bg-[#2C2624] text-white border-3 border-[#2C2624] flex flex-col sm:flex-row justify-between items-start sm:items-center gap-4">
            <div className="text-xs space-y-0.5">
              <div>Subtotal: {formatInr(subtotalPaise)} &bull; GST: {formatInr(taxPaise)} &bull; Delivery: {formatInr(deliveryPaise)}</div>
              <div className="text-lg font-black text-[#B94D24] font-mono">
                Grand Total Landed Quote: {formatInr(grandTotalPaise)}
              </div>
            </div>
            <button
              type="submit"
              disabled={submitting || !canSubmit}
              className="px-6 py-3 bg-[#B94D24] text-white font-black uppercase text-xs border-2 border-white shadow-[3px_3px_0px_#fff] hover:translate-x-[1px] hover:translate-y-[1px] transition disabled:opacity-50"
            >
              {!canSubmit
                ? "Read-Only Preview (Link Required)"
                : submitting
                ? "Submitting Quote..."
                : "Submit Official Quotation →"}
            </button>
          </div>
        </form>
      </div>
    </div>
  );
}
