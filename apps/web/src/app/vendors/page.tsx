"use client";

import React, { useState, useEffect } from "react";
import { fetchApi } from "@/lib/api";

interface Vendor {
  id: string;
  name: string;
  phone: string;
  contact_person: string | null;
  address: string | null;
  town: string;
  pincode: string;
  products_summary: string | null;
  is_verified: boolean;
  verification_status: string;
  whatsapp_opt_in: boolean;
}

function mapLocationToTown(location: string | null): string {
  if (!location) return "";
  const value = location.toLowerCase();
  const known: Array<[string, string]> = [
    ["nagercoil", "Nagercoil"],
    ["thuckalay", "Thuckalay"],
    ["padmanabhapuram", "Thuckalay"],
    ["marthandam", "Marthandam"],
    ["kuzhithurai", "Marthandam"],
    ["colachel", "Colachel"],
    ["karungal", "Karungal"],
    ["kottaram", "Kottaram"],
    ["kanyakumari", "Kanyakumari"],
    ["suchindram", "Suchindram"],
    ["thingalnagar", "Thingalnagar"],
    ["asaripallam", "Asaripallam"],
    ["vadasery", "Vadasery"],
    ["kottar", "Kottar"],
  ];
  for (const [needle, town] of known) {
    if (value.includes(needle)) return town;
  }
  return "";
}

export default function VendorsDirectoryPage() {
  const [vendors, setVendors] = useState<Vendor[]>([]);
  const [total, setTotal] = useState<number>(0);
  const [search, setSearch] = useState<string>("");
  const [town, setTown] = useState<string>("");
  const [verifiedOnly, setVerifiedOnly] = useState<boolean>(false);
  const [materialFilter, setMaterialFilter] = useState<string>("");
  const [serviceFilter, setServiceFilter] = useState<string>("");
  const [claimVendorId, setClaimVendorId] = useState<string | null>(null);
  const [claimName, setClaimName] = useState<string>("");
  const [claimPhone, setClaimPhone] = useState<string>("");
  const [claimConsent, setClaimConsent] = useState<boolean>(true);
  const [claimSuccess, setClaimSuccess] = useState<boolean>(false);

  useEffect(() => {
    try {
      const sp = new URLSearchParams(window.location.search);
      if (sp.get("material_id")) setMaterialFilter(sp.get("material_id") || "");
      if (sp.get("service_id")) setServiceFilter(sp.get("service_id") || "");
      if (sp.get("verified_only") === "true") setVerifiedOnly(true);
    } catch {
      // ignore
    }
    const applyStoredLocation = () => {
      try {
        const stored = localStorage.getItem("nb_location");
        const mapped = mapLocationToTown(stored);
        if (mapped) setTown(mapped);
      } catch {
        // ignore storage errors
      }
    };
    applyStoredLocation();
    window.addEventListener("nb-location-changed", applyStoredLocation);
    window.addEventListener("storage", applyStoredLocation);
    return () => {
      window.removeEventListener("nb-location-changed", applyStoredLocation);
      window.removeEventListener("storage", applyStoredLocation);
    };
  }, []);

  useEffect(() => {
    const params = new URLSearchParams({ limit: "50" });
    if (search) params.append("q", search);
    if (town) params.append("town", town);
    if (verifiedOnly) params.append("verified_only", "true");
    if (materialFilter) params.append("material_id", materialFilter);
    if (serviceFilter) params.append("service_id", serviceFilter);

    fetchApi<{ items: Vendor[]; total: number }>(`/vendors?${params.toString()}`)
      .then((res) => {
        setVendors(res.items);
        setTotal(res.total);
      })
      .catch((err) => console.error("Error loading vendors:", err));
  }, [search, town, verifiedOnly, materialFilter, serviceFilter]);

  const handleClaim = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!claimVendorId) return;

    try {
      await fetchApi(`/vendors/${claimVendorId}/claim`, {
        method: "POST",
        body: JSON.stringify({
          contact_person: claimName,
          phone: claimPhone,
          whatsapp_opt_in: claimConsent,
        }),
      });
      setClaimSuccess(true);
      setTimeout(() => {
        setClaimVendorId(null);
        setClaimSuccess(false);
      }, 2000);
    } catch (err: any) {
      alert(`Claim failed: ${err.message}`);
    }
  };

  const towns = [
    "Nagercoil",
    "Thuckalay",
    "Marthandam",
    "Colachel",
    "Kottaram",
    "Karungal",
    "Suchindram",
    "Kanyakumari",
    "Thingalnagar",
    "Asaripallam",
    "Vadasery",
    "Kottar",
  ];

  return (
    <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 py-10 space-y-8">
      <div>
        <h1 className="text-3xl font-extrabold text-slate-900">Kanyakumari Vendor Directory</h1>
        <p className="text-sm text-slate-500 mt-1">
          {total > 0 ? `${total} listed local` : "Local"} building material suppliers, ready-mix yards, quarry operators, and fabricators.
        </p>
      </div>

      {/* Search & Town Filters */}
      <div className="flex flex-col sm:flex-row gap-4 items-center bg-white p-4 rounded-xl border border-slate-200 shadow-sm">
        <input
          type="text"
          placeholder="Search by vendor name, materials (e.g. Hollow bricks, M-sand)..."
          value={search}
          onChange={(e) => setSearch(e.target.value)}
          className="flex-1 w-full px-4 py-2 border border-slate-300 rounded-lg text-sm focus:outline-none focus:ring-2 focus:ring-amber-500"
        />
        <select
          value={town}
          onChange={(e) => setTown(e.target.value)}
          className="w-full sm:w-52 px-3 py-2 border border-slate-300 rounded-lg text-sm focus:outline-none focus:ring-2 focus:ring-amber-500"
        >
          <option value="">All Localities</option>
          {towns.map((t) => (
            <option key={t} value={t}>
              {t}
            </option>
          ))}
        </select>
        <label className="inline-flex items-center gap-2 text-xs font-semibold text-slate-700 whitespace-nowrap cursor-pointer">
          <input
            type="checkbox"
            checked={verifiedOnly}
            onChange={(e) => setVerifiedOnly(e.target.checked)}
            className="rounded text-amber-600 focus:ring-amber-500"
          />
          Verified Only
        </label>
      </div>

      {/* Vendors Grid */}
      <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-6">
        {vendors.map((v) => (
          <div
            key={v.id}
            className="bg-white rounded-xl border border-slate-200 p-5 shadow-sm hover:border-amber-400 transition flex flex-col justify-between space-y-4"
          >
            <div className="space-y-2">
              <div className="flex justify-between items-start gap-2">
                <a href={`/vendors/${v.id}`} className="font-bold text-slate-900 text-base hover:text-amber-700 hover:underline">
                  {v.name}
                </a>
                {v.is_verified ? (
                  <span className="text-[10px] font-bold px-2 py-0.5 rounded bg-emerald-100 text-emerald-800">
                    VERIFIED
                  </span>
                ) : (
                  <span className="text-[10px] font-bold px-2 py-0.5 rounded bg-slate-100 text-slate-600">
                    DIRECTORY LISTED
                  </span>
                )}
              </div>

              <div className="text-xs text-slate-600 flex items-center space-x-2">
                <span className="font-semibold text-slate-800">{v.town}</span>
                <span>•</span>
                <span>PIN {v.pincode}</span>
              </div>

              <p className="text-xs text-slate-500 line-clamp-2">
                {v.products_summary || "Building materials supplier"}
              </p>

              <div className="text-xs text-slate-500 border-t border-slate-100 pt-2">
                <span className="font-mono">{v.phone}</span>
              </div>
            </div>

            <div className="pt-2 border-t border-slate-100 flex justify-between items-center">
              <button
                onClick={() => setClaimVendorId(v.id)}
                className="text-xs font-semibold text-amber-600 hover:text-amber-700"
              >
                Claim This Profile →
              </button>
              <a
                href={`/post-requirement?vendor_id=${encodeURIComponent(v.id)}&vendor_name=${encodeURIComponent(v.name)}`}
                className="px-3 py-1 bg-amber-50 text-amber-800 font-semibold text-xs rounded hover:bg-amber-100"
              >
                Send Direct RFQ
              </a>
            </div>
          </div>
        ))}
      </div>

      {/* Claim Modal */}
      {claimVendorId && (
        <div className="fixed inset-0 bg-slate-900/50 flex items-center justify-center p-4 z-50">
          <div className="bg-white rounded-2xl max-w-md w-full p-6 shadow-xl space-y-4">
            <h3 className="text-lg font-bold text-slate-900">Claim Vendor Profile</h3>
            <p className="text-xs text-slate-500">
              Provide authorized contact details. In accordance with DPDP Act 2023, automated RFQs will only be sent upon confirmation.
            </p>

            {claimSuccess ? (
              <div className="p-4 bg-emerald-50 text-emerald-800 text-xs font-semibold rounded-lg text-center">
                Claim submitted! Admin review in progress.
              </div>
            ) : (
              <form onSubmit={handleClaim} className="space-y-4">
                <div>
                  <label className="text-xs font-semibold text-slate-700">Contact Person Name</label>
                  <input
                    required
                    type="text"
                    value={claimName}
                    onChange={(e) => setClaimName(e.target.value)}
                    className="w-full px-3 py-2 border border-slate-300 rounded text-xs focus:ring-2 focus:ring-amber-500"
                  />
                </div>
                <div>
                  <label className="text-xs font-semibold text-slate-700">Verified WhatsApp Phone Number</label>
                  <input
                    required
                    type="tel"
                    value={claimPhone}
                    onChange={(e) => setClaimPhone(e.target.value)}
                    className="w-full px-3 py-2 border border-slate-300 rounded text-xs focus:ring-2 focus:ring-amber-500"
                  />
                </div>
                <div className="flex items-center space-x-2">
                  <input
                    type="checkbox"
                    id="consent"
                    checked={claimConsent}
                    onChange={(e) => setClaimConsent(e.target.checked)}
                    className="rounded text-amber-600 focus:ring-amber-500"
                  />
                  <label htmlFor="consent" className="text-xs text-slate-600">
                    I consent to receiving digital RFQ notifications on WhatsApp.
                  </label>
                </div>
                <div className="flex justify-end space-x-3 pt-2">
                  <button
                    type="button"
                    onClick={() => setClaimVendorId(null)}
                    className="px-4 py-2 border border-slate-300 rounded text-xs font-semibold"
                  >
                    Cancel
                  </button>
                  <button
                    type="submit"
                    className="px-4 py-2 bg-amber-600 text-white rounded text-xs font-semibold hover:bg-amber-700"
                  >
                    Submit Claim
                  </button>
                </div>
              </form>
            )}
          </div>
        </div>
      )}
    </div>
  );
}
