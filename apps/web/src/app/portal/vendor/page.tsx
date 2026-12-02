"use client";

import React, { useState, useEffect } from "react";
import Link from "next/link";
import { fetchApi } from "@/lib/api";

interface RFQItem {
  id: string;
  rfq_number: string;
  title: string;
  requirement_id: string;
  requirement_code?: string;
  project_name?: string;
  status: string;
  line_items_count: number;
  delivery_address: string;
  created_at: string;
}

interface RFQLineItemDetail {
  id: string;
  material_name: string;
  quantity: number;
  unit: string;
  spec_notes?: string;
  requirement_line_item_id?: string;
}

interface QuoteLineInput {
  requirement_line_item_id?: string;
  material_name: string;
  quantity: number;
  unit: string;
  unit_price_inr: number;
  tax_rate_bps: number; // 1800 for 18%
}

export default function VendorPortalPage() {
  const [activeTab, setActiveTab] = useState<"rfqs" | "store" | "quotes">("rfqs");
  const [token, setToken] = useState<string | null>(null);
  const [authUser, setAuthUser] = useState<any>(null);
  const [authRequired, setAuthRequired] = useState<boolean>(false);
  const [vendorId, setVendorId] = useState<string>("");
  const [isLoading, setIsLoading] = useState<boolean>(true);

  // RFQ listing & active selection
  const [rfqList, setRfqList] = useState<RFQItem[]>([]);
  const [myQuotes, setMyQuotes] = useState<any[]>([]);
  const [selectedRfq, setSelectedRfq] = useState<any>(null);
  const [quoteItems, setQuoteItems] = useState<QuoteLineInput[]>([]);
  const [deliveryINR, setDeliveryINR] = useState<number>(1500);
  const [paymentTerms, setPaymentTerms] = useState<string>("Immediate on delivery");
  const [quoteNotes, setQuoteNotes] = useState<string>("Standard tested batch with manufacturer test certificate");
  const [isSubmittingQuote, setIsSubmittingQuote] = useState<boolean>(false);
  const [submittedQuoteResult, setSubmittedQuoteResult] = useState<any>(null);

  // Store Profile State (loaded from /vendors/me)
  const [storeData, setStoreData] = useState({
    id: "",
    name: "",
    contact_person: "",
    phone: "",
    address: "",
    town: "Nagercoil",
    pincode: "629001",
    products_summary: "",
    whatsapp_opt_in: true,
    is_verified: false,
    verification_status: "pending",
  });
  const [isSavingStore, setIsSavingStore] = useState<boolean>(false);
  const [storeSaveMessage, setStoreSaveMessage] = useState<string | null>(null);

  // Authentication & Initial Loading (no hardcoded demo credentials)
  useEffect(() => {
    async function initAuth() {
      setIsLoading(true);
      try {
        const storedToken = typeof window !== "undefined" ? localStorage.getItem("nb_token") : null;
        const storedUserStr = typeof window !== "undefined" ? localStorage.getItem("nb_user") : null;
        const parsedUser = storedUserStr ? JSON.parse(storedUserStr) : null;

        if (!storedToken || !parsedUser) {
          setAuthRequired(true);
          setIsLoading(false);
          return;
        }

        const isVendorOrAdmin =
          parsedUser.role === "admin" ||
          parsedUser.role === "vendor" ||
          parsedUser.role === "vendor_admin" ||
          parsedUser.org_type === "vendor";

        if (!isVendorOrAdmin) {
          setAuthUser(parsedUser);
          setAuthRequired(true);
          setIsLoading(false);
          return;
        }

        setAuthUser(parsedUser);
        setToken(storedToken);
        await Promise.all([
          loadVendorProfile(storedToken),
          loadRfqs(storedToken),
          loadMyQuotes(storedToken),
        ]);
      } catch (err) {
        console.error("Initialization error:", err);
      } finally {
        setIsLoading(false);
      }
    }
    initAuth();
  }, []);

  const loadMyQuotes = async (authToken?: string | null) => {
    const t = authToken || token;
    if (!t) return;
    try {
      const res: any = await fetchApi("/vendors/me/quotes", {
        headers: { Authorization: `Bearer ${t}` },
      });
      if (Array.isArray(res)) setMyQuotes(res);
    } catch (e) {
      console.error("Failed to load submitted quotes:", e);
    }
  };

  // Fetch RFQs
  const loadRfqs = async (authToken?: string | null) => {
    try {
      const res: any = await fetchApi("/procurement/rfqs", {
        headers: authToken ? { Authorization: `Bearer ${authToken}` } : {},
      });
      if (Array.isArray(res)) {
        setRfqList(res);
        if (res.length > 0 && !selectedRfq) {
          selectRfqForQuoting(res[0], authToken);
        }
      }
    } catch (e) {
      console.error("Failed to load RFQs:", e);
    }
  };

  // Load Logged-in Vendor Profile
  const loadVendorProfile = async (authToken: string) => {
    try {
      const v: any = await fetchApi("/vendors/me", {
        headers: { Authorization: `Bearer ${authToken}` },
      });
      if (v && v.id) {
        setVendorId(v.id);
        setStoreData({
          id: v.id,
          name: v.name || "",
          contact_person: v.contact_person || "",
          phone: v.phone || "",
          address: v.address || "",
          town: v.town || "Nagercoil",
          pincode: v.pincode || "629001",
          products_summary: v.products_summary || "",
          whatsapp_opt_in: v.whatsapp_opt_in ?? true,
          is_verified: v.is_verified ?? false,
          verification_status: v.verification_status || "pending",
        });
      }
    } catch (e) {
      console.warn("Could not load vendor profile:", e);
    }
  };

  // Select an RFQ to view detail and quote
  const selectRfqForQuoting = async (rfq: RFQItem, authToken?: string | null) => {
    try {
      const t = authToken || token;
      const detail: any = await fetchApi(`/procurement/rfqs/${rfq.id}`, {
        headers: t ? { Authorization: `Bearer ${t}` } : {},
      });
      setSelectedRfq(detail);
      setSubmittedQuoteResult(null);

      // Pre-populate quotation inputs from real requirement line items
      if (detail && detail.items && detail.items.length > 0) {
        setQuoteItems(
          detail.items.map((it: any) => ({
            requirement_line_item_id: it.requirement_line_item_id || it.id,
            material_name: it.material_name,
            quantity: it.quantity,
            unit: it.unit,
            unit_price_inr: it.unit.toLowerCase().includes("bag") ? 385 : it.unit.toLowerCase().includes("tonne") ? 62000 : 150,
            tax_rate_bps: 1800, // 18% Standard GST
          }))
        );
      } else {
        setQuoteItems([]);
      }
    } catch (e) {
      console.error("Failed to fetch RFQ detail:", e);
    }
  };

  // Calculations in Integer Paise
  const subtotalPaise = quoteItems.reduce((acc, item) => {
    return acc + Math.round(item.quantity * item.unit_price_inr * 100);
  }, 0);

  const taxPaise = quoteItems.reduce((acc, item) => {
    const itemSubtotal = item.quantity * item.unit_price_inr * 100;
    return acc + Math.round((itemSubtotal * item.tax_rate_bps) / 10000);
  }, 0);

  const deliveryPaise = Math.round((deliveryINR || 0) * 100);
  const totalPaise = subtotalPaise + taxPaise + deliveryPaise;

  // Handle Quotation Submission
  const handleSubmitQuotation = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!selectedRfq) return;
    setIsSubmittingQuote(true);
    try {
      const payload = {
        rfq_id: selectedRfq.id,
        vendor_id: storeData.id || vendorId,
        valid_until: "2026-12-31",
        payment_terms: paymentTerms,
        delivery_paise: deliveryPaise,
        notes: quoteNotes,
        items: quoteItems.map((it) => ({
          requirement_line_item_id: it.requirement_line_item_id,
          material_name: it.material_name,
          quantity: it.quantity,
          unit: it.unit,
          unit_price_paise: Math.round(it.unit_price_inr * 100),
          tax_rate_bps: it.tax_rate_bps,
          tax_source: "vendor_declared",
          tax_notes: `Standard GST ${it.tax_rate_bps / 100}%`,
        })),
      };

      const res: any = await fetchApi("/procurement/quotes", {
        method: "POST",
        headers: token ? { Authorization: `Bearer ${token}` } : {},
        body: JSON.stringify(payload),
      });

      setSubmittedQuoteResult(res);
      // Reload RFQs & my quotes to update quotes count
      loadRfqs(token);
      loadMyQuotes(token);
    } catch (err: any) {
      alert(`Quotation Error: ${err.message}`);
    } finally {
      setIsSubmittingQuote(false);
    }
  };

  // Handle Store Profile Save
  const handleSaveStore = async (e: React.FormEvent) => {
    e.preventDefault();
    setIsSavingStore(true);
    setStoreSaveMessage(null);
    try {
      await fetchApi("/vendors/me", {
        method: "PUT",
        headers: token ? { Authorization: `Bearer ${token}` } : {},
        body: JSON.stringify({
          name: storeData.name,
          contact_person: storeData.contact_person,
          phone: storeData.phone,
          address: storeData.address,
          town: storeData.town,
          pincode: storeData.pincode,
          products_summary: storeData.products_summary,
          whatsapp_opt_in: storeData.whatsapp_opt_in
        }),
      });
      setStoreSaveMessage("✅ Store profile and catalog details saved successfully!");
      setTimeout(() => setStoreSaveMessage(null), 4000);
    } catch (err: any) {
      alert(`Save error: ${err.message}`);
    } finally {
      setIsSavingStore(false);
    }
  };

  // WhatsApp Shareable Link
  const getWhatsAppShareLink = (rfq: any) => {
    if (!rfq) return "#";
    const appUrl = typeof window !== "undefined" ? window.location.origin : "http://localhost:3000";
    const path = rfq.vendor_form_path || `/quote/${rfq.id}`;
    const text = `*NANJILBUILDS RFQ NOTICE*%0A%0A*RFQ No:* ${rfq.rfq_number || rfq.id}%0A*Project:* ${rfq.project_name || "General Procurement"}%0A*Delivery Town:* ${rfq.delivery_address || "Kanyakumari District"}%0A*Items:* ${rfq.line_items_count || (rfq.items ? rfq.items.length : 1)} materials requested%0A%0A👉 *Submit Quotation online:*%0A${encodeURIComponent(`${appUrl}${path}`)}`;
    return `https://wa.me/?text=${text}`;
  };

  if (authRequired) {
    return (
      <div className="min-h-[70vh] flex items-center justify-center p-6 bg-[#F8FAFC]">
        <div className="max-w-md w-full bg-white border-4 border-black p-8 shadow-[8px_8px_0px_#000] text-center space-y-5">
          <div className="w-14 h-14 bg-[#00E5FF] text-black border-2 border-black flex items-center justify-center text-2xl font-black mx-auto shadow-[3px_3px_0px_#000]">
            🚛
          </div>
          <h1 className="text-2xl font-black uppercase text-black">
            {authUser ? "Supplier Account Required" : "Supplier Sign In Required"}
          </h1>
          <p className="text-xs font-bold text-slate-600">
            {authUser
              ? `You are currently signed in as ${authUser.email} (${authUser.org_type || authUser.role}). Sign in with a Vendor account to manage your supplier profile and RFQ quotes.`
              : "Sign in with your Supplier / Vendor account to view invited RFQs, submit rates, and manage your Kanyakumari store profile."}
          </p>
          <div className="space-y-2.5">
            <Link
              href="/auth?role=vendor&mode=login&next=/portal/vendor"
              className="block w-full py-3 bg-[#00E5FF] text-black font-black text-xs uppercase border-2 border-black shadow-[3px_3px_0px_#000]"
            >
              Sign In as Supplier &rarr;
            </Link>
            <Link
              href="/auth?role=vendor&mode=register&next=/portal/vendor"
              className="block w-full py-2.5 bg-white text-black font-black text-xs uppercase border-2 border-black"
            >
              Register Your Supply Store
            </Link>
          </div>
        </div>
      </div>
    );
  }

  return (
    <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 py-8 space-y-6 selection:bg-[#00E5FF] selection:text-black">
      {/* Top Header Banner */}
      <div className="bg-white border-4 border-black p-6 shadow-[8px_8px_0px_#000] flex flex-col md:flex-row items-start md:items-center justify-between gap-4">
        <div>
          <div className="inline-flex items-center gap-2 bg-[#00E5FF] text-black px-3 py-1 text-xs font-black uppercase tracking-wider border-2 border-black mb-2 shadow-[2px_2px_0px_#000]">
            <span>🚛 SUPPLIER & VENDOR WORKSPACE</span>
            <span>•</span>
            <span>KANYAKUMARI B2B</span>
          </div>
          <h1 className="text-2xl sm:text-3xl font-black uppercase tracking-tight text-black">
            Vendor Quotations & Store Management
          </h1>
          <p className="text-xs sm:text-sm font-bold text-slate-700 mt-1">
            Browse open builder RFQs, submit transparent integer-paise quotations, and manage your verified supplier store.
          </p>
        </div>

        {/* Store Profile Badge / Quick Switcher */}
        <div className="bg-amber-50 border-2 border-black p-3 shadow-[3px_3px_0px_#000] text-xs">
          <div className="font-black text-black uppercase flex items-center gap-1.5">
            <span>🏪 {storeData.name}</span>
            {storeData.is_verified && (
              <span className="bg-emerald-400 text-black text-[10px] px-1 py-0.2 border border-black font-black">
                VERIFIED
              </span>
            )}
          </div>
          <div className="text-slate-600 font-bold text-[11px] mt-0.5">
            📍 {storeData.town} • Phone: {storeData.phone}
          </div>
        </div>
      </div>

      {/* Main Navigation Tabs */}
      <div className="flex flex-wrap gap-2 border-b-4 border-black pb-3">
        <button
          onClick={() => setActiveTab("rfqs")}
          className={`px-5 py-2.5 font-black text-xs uppercase tracking-wider border-2 border-black shadow-[3px_3px_0px_#000] transition ${
            activeTab === "rfqs"
              ? "bg-[#00E5FF] text-black translate-x-[1px] translate-y-[1px]"
              : "bg-white text-black hover:bg-slate-100"
          }`}
        >
          📥 Active RFQs & Direct Quoting ({rfqList.length})
        </button>

        <button
          onClick={() => setActiveTab("store")}
          className={`px-5 py-2.5 font-black text-xs uppercase tracking-wider border-2 border-black shadow-[3px_3px_0px_#000] transition ${
            activeTab === "store"
              ? "bg-[#00E5FF] text-black translate-x-[1px] translate-y-[1px]"
              : "bg-white text-black hover:bg-slate-100"
          }`}
        >
          🏪 My Store Listing & Products
        </button>

        <button
          onClick={() => setActiveTab("quotes")}
          className={`px-5 py-2.5 font-black text-xs uppercase tracking-wider border-2 border-black shadow-[3px_3px_0px_#000] transition ${
            activeTab === "quotes"
              ? "bg-[#00E5FF] text-black translate-x-[1px] translate-y-[1px]"
              : "bg-white text-black hover:bg-slate-100"
          }`}
        >
          📄 My Submitted Quotes ({myQuotes.length})
        </button>

        <Link
          href="/portal/builder"
          className="ml-auto inline-flex items-center gap-1.5 px-4 py-2 font-black text-xs uppercase tracking-wider bg-black text-white border-2 border-black shadow-[3px_3px_0px_#000] hover:bg-neutral-800 transition"
        >
          🏗️ Open Builder Procurement →
        </Link>
      </div>

      {/* TAB 1: ACTIVE RFQS & DIRECT QUOTING */}
      {activeTab === "rfqs" && (
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
          {/* Left Column: RFQ Feed */}
          <div className="lg:col-span-5 space-y-4">
            <div className="bg-white border-4 border-black p-4 shadow-[6px_6px_0px_#000]">
              <div className="flex items-center justify-between mb-3 border-b-2 border-black pb-2">
                <h2 className="text-sm font-black uppercase tracking-wider text-black">
                  Open Requests For Quote (RFQs)
                </h2>
                <span className="text-[10px] font-black bg-slate-100 border border-black px-1.5 py-0.5">
                  {rfqList.length} Active
                </span>
              </div>

              {isLoading ? (
                <div className="p-6 text-center text-xs font-black text-slate-500 animate-pulse">
                  Loading marketplace RFQs...
                </div>
              ) : rfqList.length === 0 ? (
                <div className="p-6 bg-slate-50 border-2 border-dashed border-black text-center text-xs font-bold text-slate-600">
                  No active RFQs available at this moment. When builders post requirements, they will appear here immediately.
                </div>
              ) : (
                <div className="space-y-3 max-h-[600px] overflow-y-auto pr-1">
                  {rfqList.map((rfq) => {
                    const isSelected = selectedRfq?.id === rfq.id;
                    return (
                      <div
                        key={rfq.id}
                        onClick={() => selectRfqForQuoting(rfq)}
                        className={`p-3.5 border-2 border-black cursor-pointer transition ${
                          isSelected
                            ? "bg-amber-100 shadow-[4px_4px_0px_#000] border-black"
                            : "bg-white hover:bg-slate-50 shadow-[2px_2px_0px_#000]"
                        }`}
                      >
                        <div className="flex items-start justify-between gap-2">
                          <div>
                            <div className="font-mono text-xs font-black text-black">
                              {rfq.rfq_number || rfq.id}
                            </div>
                            <div className="text-xs font-black text-slate-900 mt-0.5">
                              {rfq.title || "Material Procurement"}
                            </div>
                          </div>
                          <span className="text-[10px] uppercase font-black px-1.5 py-0.5 bg-emerald-300 border border-black text-black">
                            {rfq.status}
                          </span>
                        </div>

                        <div className="text-[11px] font-bold text-slate-600 mt-2 space-y-0.5">
                          <div>📍 {rfq.delivery_address || "Kanyakumari Site"}</div>
                          {rfq.project_name && <div>🏗️ Project: {rfq.project_name}</div>}
                          {rfq.requirement_code && (
                            <div>🔖 Requisition: <span className="font-mono">{rfq.requirement_code}</span></div>
                          )}
                        </div>

                        <div className="mt-3 flex items-center justify-between text-[11px] font-black border-t border-slate-300 pt-2">
                          <span className="text-slate-700">📦 {rfq.line_items_count || 1} items requested</span>
                          <span className="text-[#FF5500] hover:underline">
                            {isSelected ? "● Quoting Now" : "Quote This →"}
                          </span>
                        </div>
                      </div>
                    );
                  })}
                </div>
              )}
            </div>
          </div>

          {/* Right Column: Detailed RFQ Line Items & Quotation Form */}
          <div className="lg:col-span-7">
            {submittedQuoteResult ? (
              <div className="bg-emerald-50 border-4 border-black p-6 sm:p-8 shadow-[8px_8px_0px_#000] space-y-4 text-black">
                <div className="inline-block bg-emerald-400 text-black px-2.5 py-1 text-xs font-black uppercase border border-black">
                  SUCCESSFUL SUBMISSION
                </div>
                <h2 className="text-2xl font-black uppercase text-emerald-950">
                  Quotation Sent to Builder!
                </h2>
                <div className="bg-white border-2 border-black p-4 space-y-2 text-xs font-bold">
                  <div>Quotation Code: <span className="font-mono font-black text-[#FF5500] text-sm">{submittedQuoteResult.quote_number}</span></div>
                  <div>Calculated Landed Value: <span className="font-black text-base">{submittedQuoteResult.total_inr}</span></div>
                  <div>Target RFQ: <span className="font-mono font-bold">{selectedRfq?.rfq_number}</span></div>
                  <div>Payment Terms: <span className="font-bold">{submittedQuoteResult.payment_terms}</span></div>
                </div>

                <p className="text-xs font-bold text-slate-700">
                  The requisitioning builder has received your price breakdown. Once approved, you will receive a digital Purchase Order (PO).
                </p>

                <div className="flex flex-wrap gap-3 pt-2">
                  <button
                    onClick={() => setSubmittedQuoteResult(null)}
                    className="px-5 py-2.5 bg-black text-white font-black text-xs uppercase tracking-wider border-2 border-black shadow-[3px_3px_0px_#000] hover:bg-neutral-800 transition"
                  >
                    Edit / Submit Another Quote
                  </button>
                  <a
                    href={getWhatsAppShareLink(selectedRfq)}
                    target="_blank"
                    rel="noreferrer"
                    className="inline-flex items-center gap-1.5 px-5 py-2.5 bg-[#25D366] text-black font-black text-xs uppercase tracking-wider border-2 border-black shadow-[3px_3px_0px_#000] hover:bg-emerald-500 transition"
                  >
                    📲 Share on WhatsApp
                  </a>
                </div>
              </div>
            ) : selectedRfq ? (
              <form onSubmit={handleSubmitQuotation} className="bg-white border-4 border-black p-6 sm:p-8 shadow-[8px_8px_0px_#000] space-y-6 text-black">
                {/* RFQ Meta Card */}
                <div className="border-b-2 border-black pb-4">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <div className="font-mono text-sm font-black text-[#FF5500]">
                      {selectedRfq.rfq_number}
                    </div>
                    <a
                      href={getWhatsAppShareLink(selectedRfq)}
                      target="_blank"
                      rel="noreferrer"
                      className="inline-flex items-center gap-1.5 px-3 py-1 bg-[#25D366] hover:bg-emerald-400 text-black text-xs font-black uppercase border border-black shadow-[2px_2px_0px_#000]"
                      title="Share RFQ link via WhatsApp"
                    >
                      📲 Share RFQ Link
                    </a>
                  </div>

                  <h2 className="text-xl font-black uppercase tracking-tight text-black mt-1">
                    {selectedRfq.title}
                  </h2>

                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-2 text-xs font-bold text-slate-700 mt-2">
                    <div>📍 <span className="font-black text-black">Delivery:</span> {selectedRfq.delivery_address}</div>
                    {selectedRfq.project_name && (
                      <div>🏗️ <span className="font-black text-black">Project:</span> {selectedRfq.project_name}</div>
                    )}
                    {selectedRfq.requirement_code && (
                      <div>🔖 <span className="font-black text-black">Requisition:</span> {selectedRfq.requirement_code}</div>
                    )}
                  </div>
                </div>

                {/* Requested Line Items with REAL quantities */}
                <div>
                  <h3 className="text-xs font-black uppercase tracking-wider text-black mb-3">
                    Requested Materials & Quantities (Specify Unit Prices)
                  </h3>

                  {quoteItems.length === 0 ? (
                    <div className="p-4 bg-slate-50 border-2 border-black text-xs font-bold text-slate-600">
                      No material line items found for this RFQ.
                    </div>
                  ) : (
                    <div className="space-y-3">
                      {quoteItems.map((item, idx) => (
                        <div key={idx} className="bg-slate-50 border-2 border-black p-4 shadow-[2px_2px_0px_#000]">
                          <div className="flex items-start justify-between gap-2 mb-2">
                            <div>
                              <div className="font-black text-xs text-black uppercase">{item.material_name}</div>
                              <div className="text-[11px] font-bold text-slate-600">
                                Requested Quantity: <span className="font-black text-black">{item.quantity} {item.unit}</span>
                              </div>
                            </div>
                            <span className="text-[10px] bg-slate-200 border border-black px-1.5 py-0.5 font-black">
                              ITEM #{idx + 1}
                            </span>
                          </div>

                          <div className="grid grid-cols-1 sm:grid-cols-3 gap-3 pt-2 border-t border-slate-300">
                            <div>
                              <label className="block text-[10px] font-black uppercase text-black mb-1">
                                Unit Price (₹ INR / {item.unit}) *
                              </label>
                              <input
                                type="number"
                                required
                                min="1"
                                value={item.unit_price_inr}
                                onChange={(e) => {
                                  const val = Number(e.target.value);
                                  setQuoteItems(quoteItems.map((q, i) => i === idx ? { ...q, unit_price_inr: val } : q));
                                }}
                                className="w-full px-2.5 py-1.5 bg-white text-black font-black border-2 border-black text-xs shadow-[1px_1px_0px_#000]"
                              />
                            </div>

                            <div>
                              <label className="block text-[10px] font-black uppercase text-black mb-1">
                                GST Tax Rate
                              </label>
                              <select
                                value={item.tax_rate_bps}
                                onChange={(e) => {
                                  const val = Number(e.target.value);
                                  setQuoteItems(quoteItems.map((q, i) => i === idx ? { ...q, tax_rate_bps: val } : q));
                                }}
                                className="w-full px-2.5 py-1.5 bg-white text-black font-bold border-2 border-black text-xs shadow-[1px_1px_0px_#000]"
                              >
                                <option value={1800}>18.00% (Standard GST)</option>
                                <option value={2800}>28.00% (High GST)</option>
                                <option value={1200}>12.00% (Intermediate)</option>
                                <option value={500}>5.00% (Concessional)</option>
                                <option value={0}>0.00% (Exempt)</option>
                              </select>
                            </div>

                            <div>
                              <label className="block text-[10px] font-black uppercase text-black mb-1">
                                Item Total (incl. GST)
                              </label>
                              <div className="px-2.5 py-1.5 bg-slate-200 border-2 border-black text-xs font-mono font-black text-black">
                                ₹{(((item.quantity * item.unit_price_inr * 100) + ((item.quantity * item.unit_price_inr * 100 * item.tax_rate_bps) / 10000)) / 100).toLocaleString("en-IN", { minimumFractionDigits: 2 })}
                              </div>
                            </div>
                          </div>
                        </div>
                      ))}
                    </div>
                  )}
                </div>

                {/* Logistics & Payment Terms */}
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-4 border-t-2 border-black pt-4">
                  <div>
                    <label className="block text-xs font-black uppercase tracking-wider text-black mb-1">
                      Site Delivery & Freight (₹ INR) *
                    </label>
                    <input
                      type="number"
                      min="0"
                      value={deliveryINR}
                      onChange={(e) => setDeliveryINR(Number(e.target.value))}
                      className="w-full px-3 py-2 bg-white text-black font-bold border-2 border-black shadow-[2px_2px_0px_#000] text-xs"
                    />
                  </div>

                  <div>
                    <label className="block text-xs font-black uppercase tracking-wider text-black mb-1">
                      Payment Terms *
                    </label>
                    <input
                      type="text"
                      value={paymentTerms}
                      onChange={(e) => setPaymentTerms(e.target.value)}
                      placeholder="e.g. Immediate on delivery, 30 days net"
                      className="w-full px-3 py-2 bg-white text-black font-bold border-2 border-black shadow-[2px_2px_0px_#000] text-xs"
                    />
                  </div>
                </div>

                <div>
                  <label className="block text-xs font-black uppercase tracking-wider text-black mb-1">
                    Quotation Notes / Material Warranty
                  </label>
                  <textarea
                    rows={2}
                    value={quoteNotes}
                    onChange={(e) => setQuoteNotes(e.target.value)}
                    className="w-full px-3 py-2 bg-white text-black font-bold border-2 border-black shadow-[2px_2px_0px_#000] text-xs"
                  />
                </div>

                {/* Instant Integer Paise Calculation Breakdown */}
                <div className="bg-slate-100 p-4 border-2 border-black shadow-[4px_4px_0px_#000] space-y-2 text-xs font-black">
                  <div className="flex justify-between text-slate-800">
                    <span className="uppercase">Material Subtotal:</span>
                    <span className="font-mono text-sm">₹{(subtotalPaise / 100).toLocaleString("en-IN", { minimumFractionDigits: 2 })}</span>
                  </div>
                  <div className="flex justify-between text-slate-800">
                    <span className="uppercase">Calculated GST:</span>
                    <span className="font-mono text-sm">₹{(taxPaise / 100).toLocaleString("en-IN", { minimumFractionDigits: 2 })}</span>
                  </div>
                  <div className="flex justify-between text-slate-800">
                    <span className="uppercase">Freight / Site Delivery:</span>
                    <span className="font-mono text-sm">₹{(deliveryPaise / 100).toLocaleString("en-IN", { minimumFractionDigits: 2 })}</span>
                  </div>
                  <div className="flex justify-between text-base font-black text-black border-t-2 border-black pt-2">
                    <span className="uppercase">Total Landed Price:</span>
                    <span className="font-mono text-[#FF5500] text-lg">
                      ₹{(totalPaise / 100).toLocaleString("en-IN", { minimumFractionDigits: 2 })}
                    </span>
                  </div>
                </div>

                {/* Action Buttons */}
                <div className="flex flex-wrap items-center justify-between gap-3 pt-2">
                  <a
                    href={getWhatsAppShareLink(selectedRfq)}
                    target="_blank"
                    rel="noreferrer"
                    className="px-4 py-3 bg-[#25D366] hover:bg-emerald-400 text-black font-black text-xs uppercase tracking-wider border-2 border-black shadow-[3px_3px_0px_#000] transition inline-flex items-center gap-1.5"
                  >
                    📲 Share WhatsApp Quotation Link
                  </a>

                  <button
                    type="submit"
                    disabled={isSubmittingQuote || quoteItems.length === 0}
                    className="px-8 py-3.5 bg-[#00E5FF] hover:bg-[#00cbe3] text-black font-black text-xs uppercase tracking-wider border-2 border-black shadow-[4px_4px_0px_#000] active:translate-x-[2px] active:translate-y-[2px] active:shadow-none transition disabled:opacity-50"
                  >
                    {isSubmittingQuote ? "Submitting Quotation..." : "Submit Commercial Quote →"}
                  </button>
                </div>
              </form>
            ) : (
              <div className="bg-white border-4 border-black p-8 shadow-[8px_8px_0px_#000] text-center text-xs font-bold text-slate-600">
                Please select an active RFQ from the left to view line items and submit your quote.
              </div>
            )}
          </div>
        </div>
      )}

      {/* TAB 2: STORE LISTING & PROFILE MANAGEMENT */}
      {activeTab === "store" && (
        <div className="max-w-3xl mx-auto">
          <form onSubmit={handleSaveStore} className="bg-white border-4 border-black p-6 sm:p-8 shadow-[8px_8px_0px_#000] space-y-6 text-black">
            <div className="border-b-2 border-black pb-3 flex items-center justify-between">
              <div>
                <h2 className="text-xl font-black uppercase tracking-tight text-black">
                  Manage Store Listing & Products
                </h2>
                <p className="text-xs font-bold text-slate-600 mt-0.5">
                  Update your contact phone, WhatsApp link, and list of supplied materials visible to builders in Kanyakumari.
                </p>
              </div>
              <span className={`text-[10px] font-black uppercase px-2 py-0.5 border border-black ${storeData.is_verified ? "bg-emerald-400" : "bg-amber-300"}`}>
                {storeData.is_verified ? "Verified Supplier" : "Pending Verification"}
              </span>
            </div>

            {storeSaveMessage && (
              <div className="p-3 bg-emerald-100 border-2 border-black text-xs font-black text-emerald-900">
                {storeSaveMessage}
              </div>
            )}

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
              <div>
                <label className="block text-xs font-black uppercase tracking-wider text-black mb-1">
                  Store / Business Name *
                </label>
                <input
                  type="text"
                  required
                  value={storeData.name}
                  onChange={(e) => setStoreData({ ...storeData, name: e.target.value })}
                  className="w-full px-3 py-2.5 bg-white text-black font-bold border-2 border-black shadow-[2px_2px_0px_#000] text-xs"
                />
              </div>

              <div>
                <label className="block text-xs font-black uppercase tracking-wider text-black mb-1">
                  Contact Person *
                </label>
                <input
                  type="text"
                  required
                  value={storeData.contact_person}
                  onChange={(e) => setStoreData({ ...storeData, contact_person: e.target.value })}
                  className="w-full px-3 py-2.5 bg-white text-black font-bold border-2 border-black shadow-[2px_2px_0px_#000] text-xs"
                />
              </div>

              <div>
                <label className="block text-xs font-black uppercase tracking-wider text-black mb-1">
                  Contact Mobile Number *
                </label>
                <input
                  type="text"
                  required
                  value={storeData.phone}
                  onChange={(e) => setStoreData({ ...storeData, phone: e.target.value })}
                  className="w-full px-3 py-2.5 bg-white text-black font-bold border-2 border-black shadow-[2px_2px_0px_#000] text-xs font-mono"
                />
              </div>

              <div>
                <label className="block text-xs font-black uppercase tracking-wider text-black mb-1">
                  Town / Locality *
                </label>
                <input
                  type="text"
                  required
                  value={storeData.town}
                  onChange={(e) => setStoreData({ ...storeData, town: e.target.value })}
                  className="w-full px-3 py-2.5 bg-white text-black font-bold border-2 border-black shadow-[2px_2px_0px_#000] text-xs"
                />
              </div>

              <div className="sm:col-span-2">
                <label className="block text-xs font-black uppercase tracking-wider text-black mb-1">
                  Yard / Warehouse Physical Address *
                </label>
                <input
                  type="text"
                  required
                  value={storeData.address}
                  onChange={(e) => setStoreData({ ...storeData, address: e.target.value })}
                  className="w-full px-3 py-2.5 bg-white text-black font-bold border-2 border-black shadow-[2px_2px_0px_#000] text-xs"
                />
              </div>

              <div className="sm:col-span-2">
                <label className="block text-xs font-black uppercase tracking-wider text-black mb-1">
                  Materials & Products Supplied (Catalog Summary) *
                </label>
                <textarea
                  rows={3}
                  required
                  value={storeData.products_summary}
                  onChange={(e) => setStoreData({ ...storeData, products_summary: e.target.value })}
                  placeholder="e.g. Country Bricks, Wirecut Red Bricks, Solid Blocks, Fly Ash Bricks, Cement, M-Sand, Blue Metal"
                  className="w-full px-3 py-2.5 bg-white text-black font-bold border-2 border-black shadow-[2px_2px_0px_#000] text-xs"
                />
                <p className="text-[11px] font-bold text-slate-500 mt-1">
                  Builders searching for these keywords in Kanyakumari will see your supplier profile and direct RFQs to you.
                </p>
              </div>
            </div>

            <div className="flex items-center gap-2 border-t-2 border-black pt-4">
              <input
                type="checkbox"
                id="wa_opt"
                checked={storeData.whatsapp_opt_in}
                onChange={(e) => setStoreData({ ...storeData, whatsapp_opt_in: e.target.checked })}
                className="w-4 h-4 accent-[#25D366] border-2 border-black"
              />
              <label htmlFor="wa_opt" className="text-xs font-black text-black cursor-pointer">
                Receive instant RFQ notices & builder procurement orders via WhatsApp (Free)
              </label>
            </div>

            {/* Subscription / Lead Token Info Notice */}
            <div className="bg-amber-50 border-2 border-black p-4 text-xs font-bold space-y-1">
              <div className="font-black uppercase text-amber-950 flex items-center gap-1.5">
                <span>⭐ Supplier Leads & Verification Program</span>
              </div>
              <p className="text-slate-700">
                Zero commission on deals. We offer direct ₹10 lead tokens or monthly unlimited subscriptions for top placement across Nagercoil, Marthandam, and Thuckalay.
              </p>
            </div>

            <div className="flex justify-end pt-2">
              <button
                type="submit"
                disabled={isSavingStore}
                className="px-8 py-3 bg-[#FF5500] hover:bg-[#e04b00] text-black font-black text-xs uppercase tracking-wider border-2 border-black shadow-[4px_4px_0px_#000] active:translate-x-[2px] active:translate-y-[2px] active:shadow-none transition disabled:opacity-50"
              >
                {isSavingStore ? "Saving Changes..." : "Save Store Changes →"}
              </button>
            </div>
          </form>
        </div>
      )}

      {/* TAB 3: MY SUBMITTED QUOTES */}
      {activeTab === "quotes" && (
        <div className="bg-white border-4 border-black p-6 shadow-[8px_8px_0px_#000] space-y-4">
          <div className="border-b-2 border-black pb-3 flex items-center justify-between">
            <div>
              <h2 className="text-xl font-black uppercase text-black">My Submitted Quotations</h2>
              <p className="text-xs font-bold text-slate-600 mt-1">
                Live record of quotations submitted by {storeData.name || "your store"}.
              </p>
            </div>
            <span className="font-mono text-xs font-black bg-black text-white px-2.5 py-1">
              {myQuotes.length} Quotes
            </span>
          </div>

          {myQuotes.length === 0 ? (
            <div className="p-6 bg-slate-50 border-2 border-dashed border-black text-center text-xs font-bold text-slate-600">
              No quotations submitted yet. Select an RFQ in the first tab to submit your first quote.
            </div>
          ) : (
            <div className="space-y-3">
              {myQuotes.map((q) => (
                <div
                  key={q.id}
                  className="p-4 border-2 border-black bg-slate-50 flex flex-col sm:flex-row sm:items-center justify-between gap-3"
                >
                  <div>
                    <div className="flex flex-wrap items-center gap-2">
                      <span className="font-mono text-xs font-black bg-black text-white px-2 py-0.5">
                        {q.quote_number}
                      </span>
                      {q.rfq_number && (
                        <span className="font-mono text-xs font-black bg-[#FF5500] text-black px-2 py-0.5 border border-black">
                          {q.rfq_number}
                        </span>
                      )}
                      <span
                        className={`text-[10px] font-black uppercase px-2 py-0.5 border border-black ${
                          q.status === "awarded" ? "bg-[#00E676] text-black" : "bg-white text-black"
                        }`}
                      >
                        {q.status}
                      </span>
                    </div>
                    <div className="text-sm font-black uppercase text-black mt-1">
                      {q.rfq_title || q.project_name || "RFQ Quote"}
                    </div>
                    <div className="text-[11px] font-bold text-slate-600">
                      Terms: {q.payment_terms || "Standard"} &bull; Submitted:{" "}
                      {q.created_at ? q.created_at.split("T")[0] : ""}
                    </div>
                  </div>
                  <div className="text-right">
                    <div className="text-lg font-mono font-black text-black">{q.total_inr}</div>
                  </div>
                </div>
              ))}
            </div>
          )}
        </div>
      )}
    </div>
  );
}
