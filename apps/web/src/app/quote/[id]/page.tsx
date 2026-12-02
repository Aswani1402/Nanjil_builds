"use client";

import React, { useEffect, useState } from "react";
import { useParams } from "next/navigation";
import Link from "next/link";
import { fetchApi } from "@/lib/api";

interface LineQuoteInput {
  rfq_line_item_id: string;
  requirement_line_item_id: string;
  material_name: string;
  subcategory_name: string;
  quantity: number;
  unit: string;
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

  // Vendor selection / details
  const [vendorMode, setVendorMode] = useState<"directory" | "custom">("directory");
  const [selectedVendorId, setSelectedVendorId] = useState<string>("");
  const [vendorName, setVendorName] = useState<string>("");
  const [vendorContact, setVendorContact] = useState<string>("");
  const [vendorPhone, setVendorPhone] = useState<string>("");
  const [vendorTown, setVendorTown] = useState<string>("Nagercoil");

  // Rate inputs
  const [lineItems, setLineItems] = useState<LineQuoteInput[]>([]);
  const [deliveryINR, setDeliveryINR] = useState<number>(0);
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

        const endpoint = t
          ? `/procurement/public-form/${encodeURIComponent(formId)}?t=${encodeURIComponent(t)}`
          : `/procurement/public-form/${encodeURIComponent(formId)}`;
        const res: any = await fetchApi(endpoint);
        setFormInfo(res);

        // Pre-populate line items with vendor's saved/previous rates if invited
        const items: LineQuoteInput[] = (res.line_items || []).map((it: any) => ({
          rfq_line_item_id: it.rfq_line_item_id,
          requirement_line_item_id: it.requirement_line_item_id,
          material_name: it.material_name,
          subcategory_name: it.subcategory_name || "General",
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
          setSelectedVendorId(res.invited_vendor.id);
          setVendorMode("directory");
        } else {
          setInvitedVendor(null);
          if (typeof window !== "undefined") {
            try {
              const u = JSON.parse(localStorage.getItem("nb_user") || "null");
              if (u && (u.org_type === "vendor" || u.role === "vendor_admin")) {
                setVendorName(u.org_name || u.full_name || "");
                setVendorContact(u.full_name || "");
              }
            } catch {
              // ignore
            }
          }
          if (Array.isArray(res.vendors) && res.vendors.length > 0) {
            setSelectedVendorId(res.vendors[0].id);
          } else {
            setVendorMode("custom");
          }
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

    if (vendorMode === "custom" && !vendorName.trim()) {
      setSubmitError("Please enter your Vendor / Shop Business Name.");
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
        delivery_paise: deliveryPaise,
        notes: combinedNotes || null,
        items: lineItems.map((it) => ({
          requirement_line_item_id: it.requirement_line_item_id,
          material_name: it.material_name,
          quantity: it.quantity,
          unit: it.unit,
          unit_price_paise: Math.round((Number(it.unit_price_inr) || 0) * 100),
          tax_rate_bps: it.tax_rate_bps,
          tax_source: "vendor_declared",
          tax_notes: `GST ${it.tax_rate_bps / 100}%`,
        })),
      };

      if (invitedVendor?.id && inviteToken) {
        payload.vendor_id = invitedVendor.id;
        payload.invite_token = inviteToken;
      } else if (vendorMode === "directory" && selectedVendorId) {
        payload.vendor_id = selectedVendorId;
      } else {
        payload.vendor_id = "custom";
        payload.vendor_name = vendorName.trim();
        payload.vendor_contact_person = vendorContact.trim() || vendorName.trim();
        payload.vendor_phone = vendorPhone.trim() || "0000000000";
        payload.vendor_town = vendorTown.trim() || "Nagercoil";
      }

      const res: any = await fetchApi("/procurement/quotes", {
        method: "POST",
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
        <div className="bg-white border-4 border-black p-8 shadow-[8px_8px_0px_#000] text-center space-y-4">
          <h1 className="text-xl font-black uppercase text-black">Quotation Form Not Found</h1>
          <p className="text-xs font-bold text-slate-600">{error || "Invalid or expired RFQ link."}</p>
          <Link
            href="/"
            className="inline-block px-5 py-2.5 bg-[#FF5500] text-black font-black text-xs uppercase border-2 border-black"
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
        <div className="bg-white border-4 border-black p-8 shadow-[10px_10px_0px_#000] space-y-6">
          <div className="inline-block bg-[#00E676] text-black font-black uppercase text-xs px-3 py-1 border-2 border-black">
            ✓ QUOTATION SUBMITTED SUCCESSFULLY
          </div>
          <h1 className="text-2xl sm:text-3xl font-black uppercase text-black">
            Thank You! Your Quote Is Recorded
          </h1>
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4 text-xs">
            <div className="p-3 border-2 border-black bg-slate-50">
              <span className="font-bold text-slate-500 uppercase block">Quotation Reference</span>
              <span className="font-mono font-black text-base text-black">
                {submittedQuote.quote_number}
              </span>
            </div>
            <div className="p-3 border-2 border-black bg-slate-50">
              <span className="font-bold text-slate-500 uppercase block">Total Quoted Landed Value</span>
              <span className="font-mono font-black text-base text-[#FF5500]">
                {submittedQuote.total_inr}
              </span>
            </div>
          </div>
          <p className="text-xs font-bold text-slate-600">
            Your quotation for <strong>{formInfo.title}</strong> ({formInfo.rfq_number}) is now visible to the builder in Purchase Management for comparison and Purchase Order issuance.
          </p>
          <div className="pt-2 flex flex-wrap gap-3">
            <button
              type="button"
              onClick={() => setSubmittedQuote(null)}
              className="px-4 py-2 bg-white text-black font-black uppercase text-xs border-2 border-black hover:bg-slate-100"
            >
              Submit Another Rate / Revise
            </button>
            <Link
              href="/purchase-management"
              className="px-4 py-2 bg-black text-white font-black uppercase text-xs border-2 border-black"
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
      <div className="bg-white border-4 border-black shadow-[10px_10px_0px_#000] p-6 sm:p-8 space-y-6">
        {/* Form Header */}
        <div className="border-b-3 border-black pb-4 flex flex-col sm:flex-row justify-between sm:items-start gap-3">
          <div>
            <div className="flex flex-wrap items-center gap-2">
              <span className="bg-[#FF5500] text-black font-black uppercase text-[10px] px-2 py-0.5 border border-black">
                VENDOR QUOTATION FORM
              </span>
              <span className="bg-black text-white font-mono font-black text-[10px] px-2 py-0.5">
                {formInfo.rfq_number}
              </span>
              <span className="bg-white text-black font-mono font-black text-[10px] px-2 py-0.5 border border-black">
                {formInfo.requirement_code}
              </span>
            </div>
            <h1 className="text-2xl sm:text-3xl font-black uppercase tracking-tight text-black mt-2">
              {formInfo.title}
            </h1>
            <p className="text-xs font-bold text-slate-600 mt-1">
              Requested by: {formInfo.builder_org_name}
              {formInfo.project_name ? ` • Project: ${formInfo.project_name}` : ""}
              {formInfo.project_code ? ` (${formInfo.project_code})` : ""}
            </p>
          </div>
        </div>

        {/* Delivery Metadata */}
        <div className="grid grid-cols-1 sm:grid-cols-2 gap-4 text-xs">
          <div className="p-3 border-2 border-black bg-slate-50">
            <span className="font-black uppercase text-slate-500 block">Site Delivery Address</span>
            <span className="font-bold text-black mt-1 block">📍 {formInfo.delivery_address}</span>
          </div>
          <div className="p-3 border-2 border-black bg-slate-50">
            <span className="font-black uppercase text-slate-500 block">Required Schedule / Instructions</span>
            <span className="font-bold text-black mt-1 block">
              Deadline: {formInfo.submission_deadline ? String(formInfo.submission_deadline).split("T")[0] : "Open"}
            </span>
            <span className="text-[11px] text-slate-600 block mt-0.5">{formInfo.instructions}</span>
          </div>
        </div>

        {formInfo.token_warning && (
          <div className="p-3 bg-amber-50 border-2 border-black text-xs font-bold text-amber-900">
            ⚠️ {formInfo.token_warning}
          </div>
        )}

        {submitError && (
          <div className="p-3 bg-rose-50 border-3 border-black text-xs font-black uppercase text-rose-800">
            ⚠️ {submitError}
          </div>
        )}

        <form onSubmit={handleSubmit} className="space-y-6">
          {/* 1. Vendor Details */}
          <div className="border-3 border-black p-4 bg-white space-y-4">
            <div className="flex flex-wrap justify-between items-center gap-2 border-b-2 border-black pb-2">
              <span className="text-xs font-black uppercase tracking-wider">1. Supplier / Vendor Details</span>
              {invitedVendor ? (
                <span className="bg-[#00E676] text-black font-black text-[10px] uppercase px-2.5 py-1 border-2 border-black">
                  🔒 VERIFIED INVITED SUPPLIER LINK
                </span>
              ) : (
                <div className="flex border-2 border-black text-[11px] font-black uppercase">
                  <button
                    type="button"
                    onClick={() => setVendorMode("directory")}
                    className={`px-3 py-1 ${vendorMode === "directory" ? "bg-black text-white" : "bg-white text-black"}`}
                  >
                    Select Registered Vendor
                  </button>
                  <button
                    type="button"
                    onClick={() => setVendorMode("custom")}
                    className={`px-3 py-1 border-l-2 border-black ${
                      vendorMode === "custom" ? "bg-black text-white" : "bg-white text-black"
                    }`}
                  >
                    Enter Business Details
                  </button>
                </div>
              )}
            </div>

            {invitedVendor ? (
              <div className="p-3 bg-[#ECFDF5] border-2 border-black flex flex-col sm:flex-row sm:items-center justify-between gap-2 text-xs">
                <div>
                  <div className="font-black uppercase text-black text-sm">
                    {invitedVendor.name} {invitedVendor.is_verified ? "✓" : ""}
                  </div>
                  <div className="font-bold text-slate-700 mt-0.5">
                    Contact: {invitedVendor.contact_person || invitedVendor.name} &bull; Phone: {invitedVendor.phone} &bull; Town: {invitedVendor.town}
                  </div>
                </div>
                <span className="font-mono text-[10px] font-black bg-white border border-black px-2 py-1">
                  ID: {invitedVendor.id}
                </span>
              </div>
            ) : vendorMode === "directory" ? (
              <div>
                <label className="block text-[10px] font-black uppercase mb-1">
                  Select Your Supplier Account *
                </label>
                <select
                  value={selectedVendorId}
                  onChange={(e) => setSelectedVendorId(e.target.value)}
                  className="w-full bg-white border-2 border-black p-2.5 text-xs font-bold text-black"
                >
                  {(formInfo.vendors || []).map((v: any) => (
                    <option key={v.id} value={v.id}>
                      {v.name} — {v.town} {v.is_verified ? "(Verified)" : ""}
                    </option>
                  ))}
                </select>
              </div>
            ) : (
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div>
                  <label className="block text-[10px] font-black uppercase mb-1">
                    Business / Store Name *
                  </label>
                  <input
                    type="text"
                    value={vendorName}
                    onChange={(e) => setVendorName(e.target.value)}
                    placeholder="e.g. Kumari Steels & Hardware"
                    className="w-full bg-white border-2 border-black p-2 text-xs font-bold text-black"
                  />
                </div>
                <div>
                  <label className="block text-[10px] font-black uppercase mb-1">Contact Person</label>
                  <input
                    type="text"
                    value={vendorContact}
                    onChange={(e) => setVendorContact(e.target.value)}
                    placeholder="e.g. R. Kumar"
                    className="w-full bg-white border-2 border-black p-2 text-xs font-bold text-black"
                  />
                </div>
                <div>
                  <label className="block text-[10px] font-black uppercase mb-1">Mobile / WhatsApp Number</label>
                  <input
                    type="tel"
                    value={vendorPhone}
                    onChange={(e) => setVendorPhone(e.target.value)}
                    placeholder="98421XXXXX"
                    className="w-full bg-white border-2 border-black p-2 text-xs font-bold text-black"
                  />
                </div>
                <div>
                  <label className="block text-[10px] font-black uppercase mb-1">Town / Locality</label>
                  <input
                    type="text"
                    value={vendorTown}
                    onChange={(e) => setVendorTown(e.target.value)}
                    placeholder="Nagercoil"
                    className="w-full bg-white border-2 border-black p-2 text-xs font-bold text-black"
                  />
                </div>
              </div>
            )}
          </div>

          {/* 2. Material Line Items Rate Entry */}
          <div className="border-3 border-black p-4 bg-white space-y-4">
            <div className="border-b-2 border-black pb-2 flex justify-between items-center">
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
                    className="border-2 border-black p-4 bg-white shadow-[2px_2px_0px_#000] space-y-3"
                  >
                    <div className="flex flex-wrap justify-between items-start gap-2">
                      <div>
                        <span className="bg-black text-white text-[10px] font-black uppercase px-2 py-0.5">
                          ITEM #{idx + 1}
                        </span>
                        <h3 className="text-sm font-black uppercase text-black mt-1">{item.material_name}</h3>
                        <p className="text-[11px] font-bold text-slate-600">
                          Category: {item.subcategory_name}
                          {item.spec_notes ? ` • Spec: ${item.spec_notes}` : ""}
                        </p>
                        {item.prefill_source_quote && (
                          <span className="inline-block mt-1 text-[10px] font-black uppercase bg-[#00E5FF] text-black px-2 py-0.5 border border-black">
                            ↻ Pre-filled from {item.prefill_source_quote} (editable)
                          </span>
                        )}
                      </div>
                      <div className="bg-[#FF5500] text-black font-mono font-black text-xs px-3 py-1 border-2 border-black">
                        REQ QTY: {item.quantity} {item.unit}
                      </div>
                    </div>

                    <div className="grid grid-cols-1 sm:grid-cols-4 gap-3 pt-2 border-t border-slate-200">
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
                          className="w-full bg-white border-2 border-black p-2 font-mono font-bold text-xs text-black"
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
                          className="w-full bg-white border-2 border-black p-2 font-bold text-xs text-black"
                        >
                          <option value={0}>0% GST</option>
                          <option value={500}>5% GST</option>
                          <option value={1200}>12% GST</option>
                          <option value={1800}>18% GST</option>
                          <option value={2800}>28% GST</option>
                        </select>
                      </div>

                      <div>
                        <label className="block text-[10px] font-black uppercase mb-1">Brand / Remarks</label>
                        <input
                          type="text"
                          value={item.remarks}
                          onChange={(e) => {
                            const updated = [...lineItems];
                            updated[idx].remarks = e.target.value;
                            setLineItems(updated);
                          }}
                          placeholder="e.g. UltraTech / Dalmia"
                          className="w-full bg-white border-2 border-black p-2 font-bold text-xs text-black"
                        />
                      </div>

                      <div className="bg-slate-50 border-2 border-black p-2 flex flex-col justify-center">
                        <span className="text-[10px] font-black uppercase text-slate-500">Line Total (incl. GST)</span>
                        <span className="font-mono font-black text-sm text-black">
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
                className="w-full bg-white border-3 border-black p-2.5 font-mono font-bold text-xs text-black"
              />
            </div>

            <div>
              <label className="block text-xs font-black uppercase mb-1">Payment Terms</label>
              <input
                type="text"
                value={paymentTerms}
                onChange={(e) => setPaymentTerms(e.target.value)}
                className="w-full bg-white border-3 border-black p-2.5 font-bold text-xs text-black"
              />
            </div>

            <div>
              <label className="block text-xs font-black uppercase mb-1">Quote Valid Until</label>
              <input
                type="date"
                value={validUntil}
                onChange={(e) => setValidUntil(e.target.value)}
                className="w-full bg-white border-3 border-black p-2 font-bold text-xs text-black"
              />
            </div>
          </div>

          <div>
            <label className="block text-xs font-black uppercase mb-1">
              Delivery Lead Time &amp; Additional Commercial Notes
            </label>
            <input
              type="text"
              value={notes}
              onChange={(e) => setNotes(e.target.value)}
              placeholder="e.g. Delivery within 24 hours of PO; unloading included"
              className="w-full bg-white border-3 border-black p-2.5 font-bold text-xs text-black"
            />
          </div>

          {/* Summary Total Box */}
          <div className="p-4 bg-black text-white border-3 border-black flex flex-col sm:flex-row justify-between items-start sm:items-center gap-4">
            <div className="text-xs space-y-0.5">
              <div>Subtotal: {formatInr(subtotalPaise)} &bull; GST: {formatInr(taxPaise)} &bull; Delivery: {formatInr(deliveryPaise)}</div>
              <div className="text-lg font-black text-[#FF5500] font-mono">
                Grand Total Landed Quote: {formatInr(grandTotalPaise)}
              </div>
            </div>
            <button
              type="submit"
              disabled={submitting}
              className="px-6 py-3 bg-[#FF5500] text-black font-black uppercase text-xs border-2 border-white shadow-[3px_3px_0px_#fff] hover:translate-x-[1px] hover:translate-y-[1px] transition disabled:opacity-50"
            >
              {submitting ? "Submitting Quote..." : "Submit Official Quotation →"}
            </button>
          </div>
        </form>
      </div>
    </div>
  );
}
