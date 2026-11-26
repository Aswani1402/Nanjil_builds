"use client";

import React, { useState } from "react";
import { fetchApi } from "@/lib/api";

export default function VendorPortalPage() {
  const [rfqNumber, setRfqNumber] = useState<string>("RFQ-NGL-2026-0001");
  const [vendorId, setVendorId] = useState<string>("vnd_0001");
  const [matName, setMatName] = useState<string>("OPC 53 Grade Cement");
  const [quantity, setQuantity] = useState<number>(500);
  const [unit, setUnit] = useState<string>("Bags");
  const [unitPriceINR, setUnitPriceINR] = useState<number>(390);
  const [deliveryINR, setDeliveryINR] = useState<number>(3000);
  const [paymentTerms, setPaymentTerms] = useState<string>("30 days net");
  const [notes, setNotes] = useState<string>("Standard batch supply with manufacturer warranty");
  const [submittedQuote, setSubmittedQuote] = useState<any>(null);

  // Integer paise calculations
  const unitPricePaise = Math.round(unitPriceINR * 100);
  const subtotalPaise = quantity * unitPricePaise;
  const taxPaise = Math.round((subtotalPaise * 1800) / 10000);
  const deliveryPaise = Math.round(deliveryINR * 100);
  const totalPaise = subtotalPaise + taxPaise + deliveryPaise;

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    try {
      // Authenticate as vendor to query RFQs and submit quotation
      const loginParams = new URLSearchParams();
      loginParams.append("username", "vendor@aonebricks.com");
      loginParams.append("password", "Vendor@AOne2026");

      const authRes = await fetch("http://127.0.0.1:8000/api/v1/auth/login", {
        method: "POST",
        headers: { "Content-Type": "application/x-www-form-urlencoded" },
        body: loginParams.toString(),
      });
      const authData = await authRes.json();
      const rfqs: any = await fetchApi("/procurement/rfqs", {
        headers: { Authorization: `Bearer ${authData.access_token}` },
      });
      const rfq = (Array.isArray(rfqs) && rfqs.find((r: any) => r.rfq_number === rfqNumber)) || (Array.isArray(rfqs) ? rfqs[0] : null);

      if (!rfq) {
        alert("No active RFQs available.");
        return;
      }

      const res: any = await fetchApi("/procurement/quotes", {
        method: "POST",
        body: JSON.stringify({
          rfq_id: rfq.id,
          vendor_id: vendorId,
          valid_until: "2026-12-31",
          payment_terms: paymentTerms,
          delivery_paise: deliveryPaise,
          notes: notes,
          items: [
            {
              material_name: matName,
              quantity: quantity,
              unit: unit,
              unit_price_paise: unitPricePaise,
              tax_rate_bps: 1800,
            },
          ],
        }),
      });

      setSubmittedQuote(res);
    } catch (err: any) {
      alert(`Submission error: ${err.message}`);
    }
  };

  return (
    <div className="max-w-4xl mx-auto px-4 sm:px-6 lg:px-8 py-10 space-y-8">
      <div>
        <h1 className="text-3xl font-extrabold text-slate-900">Supplier Quotation Portal</h1>
        <p className="text-sm text-slate-500 mt-1">
          Submit digital quotation responses with transparent line-item pricing and GST breakdowns.
        </p>
      </div>

      {submittedQuote ? (
        <div className="bg-emerald-50 border border-emerald-200 p-8 rounded-2xl text-emerald-950 space-y-4">
          <div className="text-xl font-bold">✓ Quotation Submitted Successfully!</div>
          <div className="text-sm space-y-1">
            <div>Quote Reference: <span className="font-mono font-bold">{submittedQuote.quote_number}</span></div>
            <div>Calculated Landed Value: <span className="font-bold">{submittedQuote.total_inr}</span></div>
          </div>
          <p className="text-xs text-emerald-800">
            The builder has been notified. You will receive an immediate notification if your quotation is selected and awarded.
          </p>
          <button
            onClick={() => setSubmittedQuote(null)}
            className="px-4 py-2 bg-emerald-700 text-white font-semibold text-xs rounded hover:bg-emerald-800"
          >
            Submit Another Quotation
          </button>
        </div>
      ) : (
        <form onSubmit={handleSubmit} className="bg-white p-6 sm:p-8 rounded-2xl border border-slate-200 shadow-sm space-y-6">
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            <div>
              <label className="text-xs font-semibold text-slate-700">Target RFQ Number</label>
              <input
                type="text"
                value={rfqNumber}
                onChange={(e) => setRfqNumber(e.target.value)}
                className="w-full px-3 py-2 border border-slate-300 rounded text-xs focus:ring-2 focus:ring-amber-500 font-mono"
              />
            </div>
            <div>
              <label className="text-xs font-semibold text-slate-700">Vendor ID (A One Bricks)</label>
              <input
                type="text"
                value={vendorId}
                onChange={(e) => setVendorId(e.target.value)}
                className="w-full px-3 py-2 border border-slate-300 rounded text-xs focus:ring-2 focus:ring-amber-500 font-mono"
              />
            </div>
          </div>

          <div className="border-t border-slate-200 pt-6 space-y-4">
            <h3 className="text-sm font-bold text-slate-900">Quotation Line Items</h3>
            <div className="grid grid-cols-1 sm:grid-cols-4 gap-4">
              <div className="sm:col-span-2">
                <label className="text-xs font-medium text-slate-700">Material Specification</label>
                <input
                  type="text"
                  value={matName}
                  onChange={(e) => setMatName(e.target.value)}
                  className="w-full px-3 py-2 border border-slate-300 rounded text-xs"
                />
              </div>
              <div>
                <label className="text-xs font-medium text-slate-700">Quantity</label>
                <input
                  type="number"
                  value={quantity}
                  onChange={(e) => setQuantity(Number(e.target.value))}
                  className="w-full px-3 py-2 border border-slate-300 rounded text-xs"
                />
              </div>
              <div>
                <label className="text-xs font-medium text-slate-700">Unit</label>
                <input
                  type="text"
                  value={unit}
                  onChange={(e) => setUnit(e.target.value)}
                  className="w-full px-3 py-2 border border-slate-300 rounded text-xs"
                />
              </div>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
              <div>
                <label className="text-xs font-medium text-slate-700">Unit Price (₹ INR)</label>
                <input
                  type="number"
                  value={unitPriceINR}
                  onChange={(e) => setUnitPriceINR(Number(e.target.value))}
                  className="w-full px-3 py-2 border border-slate-300 rounded text-xs"
                />
              </div>
              <div>
                <label className="text-xs font-medium text-slate-700">GST Rate</label>
                <input
                  disabled
                  type="text"
                  value="18.00% (Standard)"
                  className="w-full px-3 py-2 border border-slate-200 bg-slate-50 text-slate-500 rounded text-xs"
                />
              </div>
              <div>
                <label className="text-xs font-medium text-slate-700">Site Delivery Charge (₹)</label>
                <input
                  type="number"
                  value={deliveryINR}
                  onChange={(e) => setDeliveryINR(Number(e.target.value))}
                  className="w-full px-3 py-2 border border-slate-300 rounded text-xs"
                />
              </div>
            </div>
          </div>

          {/* Instant Calculation Preview */}
          <div className="bg-slate-50 p-4 rounded-xl border border-slate-200 space-y-2 text-xs">
            <div className="flex justify-between text-slate-600">
              <span>Material Subtotal:</span>
              <span className="font-mono">₹{(subtotalPaise / 100).toLocaleString("en-IN", { minimumFractionDigits: 2 })}</span>
            </div>
            <div className="flex justify-between text-slate-600">
              <span>GST (18%):</span>
              <span className="font-mono">₹{(taxPaise / 100).toLocaleString("en-IN", { minimumFractionDigits: 2 })}</span>
            </div>
            <div className="flex justify-between text-slate-600">
              <span>Delivery & Handling:</span>
              <span className="font-mono">₹{(deliveryPaise / 100).toLocaleString("en-IN", { minimumFractionDigits: 2 })}</span>
            </div>
            <div className="flex justify-between text-sm font-bold text-slate-900 border-t border-slate-200 pt-2">
              <span>Total Landed Price:</span>
              <span className="font-mono text-amber-700">
                ₹{(totalPaise / 100).toLocaleString("en-IN", { minimumFractionDigits: 2 })}
              </span>
            </div>
          </div>

          <div className="flex justify-end pt-2">
            <button
              type="submit"
              className="px-6 py-2.5 bg-amber-600 text-white font-bold text-xs rounded-lg hover:bg-amber-700 shadow transition"
            >
              Submit Commercial Quote
            </button>
          </div>
        </form>
      )}
    </div>
  );
}
