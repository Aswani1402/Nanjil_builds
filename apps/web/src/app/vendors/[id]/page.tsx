"use client";

import React, { useState, useEffect } from "react";
import { useParams } from "next/navigation";
import Link from "next/link";
import { fetchApi } from "@/lib/api";

export default function VendorDetailPage() {
  const params = useParams();
  const vendorId = params.id as string;

  const [vendor, setVendor] = useState<any>(null);
  const [loading, setLoading] = useState<boolean>(true);
  const [claimOpen, setClaimOpen] = useState<boolean>(false);
  const [claimName, setClaimName] = useState<string>("");
  const [claimPhone, setClaimPhone] = useState<string>("");
  const [claimConsent, setClaimConsent] = useState<boolean>(true);
  const [claimedSuccess, setClaimedSuccess] = useState<boolean>(false);
  const [authToken, setAuthToken] = useState<string>("");
  const [canClaimAuth, setCanClaimAuth] = useState<boolean>(false);

  useEffect(() => {
    try {
      const tok = localStorage.getItem("nb_token") || "";
      const usrStr = localStorage.getItem("nb_user");
      const usr = usrStr ? JSON.parse(usrStr) : null;
      setAuthToken(tok);
      setCanClaimAuth(
        Boolean(tok && usr && (usr.org_type === "vendor" || usr.role === "vendor" || usr.role === "vendor_admin" || usr.role === "admin"))
      );
    } catch {
      setAuthToken("");
      setCanClaimAuth(false);
    }
  }, []);

  useEffect(() => {
    fetchApi(`/vendors/${vendorId}`)
      .then((data) => {
        setVendor(data);
        setLoading(false);
      })
      .catch((err) => {
        console.error("Error loading vendor:", err);
        setLoading(false);
      });
  }, [vendorId]);

  const handleClaim = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!authToken || !canClaimAuth) {
      alert("Please sign in with a supplier account first to claim this listing.");
      return;
    }
    try {
      await fetchApi(`/vendors/${vendorId}/claim`, {
        method: "POST",
        headers: { Authorization: `Bearer ${authToken}` },
        body: JSON.stringify({
          contact_person: claimName,
          phone: claimPhone,
          whatsapp_opt_in: claimConsent,
        }),
      });
      setClaimedSuccess(true);
      setTimeout(() => {
        setClaimOpen(false);
        setClaimedSuccess(false);
        fetchApi(`/vendors/${vendorId}`).then(setVendor);
      }, 2000);
    } catch (err: any) {
      alert(`Claim failed: ${err.message}`);
    }
  };

  if (loading) return <div className="py-20 text-center text-sm text-slate-500">Loading vendor profile...</div>;
  if (!vendor) return <div className="py-20 text-center text-sm text-slate-500">Vendor profile not found.</div>;

  return (
    <div className="max-w-4xl mx-auto px-4 sm:px-6 lg:px-8 py-10 space-y-8">
      <div className="flex justify-between items-center">
        <Link href="/vendors" className="text-xs font-semibold text-slate-600 hover:text-slate-900">
          ← Back to Vendor Directory
        </Link>
        <span className="font-mono text-xs text-slate-500">{vendor.id}</span>
      </div>

      <div className="bg-white rounded-2xl border border-slate-200 p-8 shadow-sm space-y-6">
        <div className="flex justify-between items-start">
          <div>
            <h1 className="text-3xl font-extrabold text-slate-900">{vendor.name}</h1>
            <p className="text-sm text-slate-600 mt-1">
              {vendor.town}, Kanyakumari District • PIN {vendor.pincode}
            </p>
          </div>
          {vendor.is_verified ? (
            <span className="px-3 py-1 bg-emerald-100 text-emerald-800 text-xs font-bold rounded-full">
              ✓ VERIFIED VENDOR
            </span>
          ) : (
            <span className="px-3 py-1 bg-slate-100 text-slate-600 text-xs font-semibold rounded-full">
              UNVERIFIED DIRECTORY LISTING
            </span>
          )}
        </div>

        <div className="space-y-4 pt-4 border-t border-slate-100 text-sm">
          <div>
            <span className="font-semibold text-slate-800">Operational Address:</span>
            <p className="text-slate-600 mt-0.5">{vendor.address || "Contact confirmed during direct RFQ"}</p>
          </div>

          <div>
            <span className="font-semibold text-slate-800">Products & Specialties:</span>
            <p className="text-slate-600 mt-0.5">{vendor.products_summary || "General construction supplies"}</p>
          </div>

          <div>
            <span className="font-semibold text-slate-800">Mapped Categories:</span>
            <div className="flex flex-wrap gap-2 mt-2">
              {vendor.categories?.map((c: any, i: number) => (
                <span key={i} className="text-xs bg-amber-50 text-amber-800 px-2.5 py-1 rounded-md border border-amber-200">
                  {c.category} ({c.subcategory})
                </span>
              ))}
            </div>
          </div>

          {Array.isArray(vendor.material_mappings) && vendor.material_mappings.length > 0 && (
            <div>
              <span className="font-semibold text-slate-800">Mapped Materials ({vendor.material_mappings.length}):</span>
              <div className="flex flex-wrap gap-2 mt-2">
                {vendor.material_mappings.slice(0, 12).map((m: any) => (
                  <Link
                    key={m.material_id}
                    href={`/catalogue/${m.material_id}`}
                    className="text-xs bg-slate-100 text-slate-800 px-2.5 py-1 rounded-md border border-slate-300 hover:bg-amber-100"
                  >
                    {m.material_name}
                  </Link>
                ))}
              </div>
            </div>
          )}

          {Array.isArray(vendor.service_mappings) && vendor.service_mappings.length > 0 && (
            <div>
              <span className="font-semibold text-slate-800">Mapped Services &amp; Rentals ({vendor.service_mappings.length}):</span>
              <div className="flex flex-wrap gap-2 mt-2">
                {vendor.service_mappings.slice(0, 12).map((s: any) => (
                  <Link
                    key={s.service_id}
                    href={`/services/${s.service_id}`}
                    className="text-xs bg-cyan-50 text-cyan-900 px-2.5 py-1 rounded-md border border-cyan-200 hover:bg-cyan-100"
                  >
                    {s.service_name}
                  </Link>
                ))}
              </div>
            </div>
          )}
        </div>

        <div className="pt-6 border-t border-slate-100 flex justify-between items-center">
          {!vendor.is_verified && (
            <button
              onClick={() => setClaimOpen(true)}
              className="px-4 py-2 border border-amber-600 text-amber-700 text-xs font-bold rounded-lg hover:bg-amber-50"
            >
              Are you the owner? Claim Profile
            </button>
          )}
          <Link
            href={`/post-requirement?vendor_id=${encodeURIComponent(vendor.id)}&vendor_name=${encodeURIComponent(vendor.name)}`}
            className="px-6 py-2.5 bg-slate-900 text-white text-xs font-bold rounded-lg hover:bg-slate-800 shadow"
          >
            Invite to Commercial RFQ
          </Link>
        </div>
      </div>

      {claimOpen && (
        <div className="fixed inset-0 bg-slate-900/50 flex items-center justify-center p-4 z-50">
          <div className="bg-white rounded-2xl max-w-md w-full p-6 shadow-xl space-y-4">
            <h3 className="text-lg font-bold text-slate-900">Claim Profile for {vendor.name}</h3>
            {claimedSuccess ? (
              <div className="p-4 bg-emerald-50 text-emerald-800 text-xs font-semibold rounded-lg text-center">
                Claim submitted! Admin review in progress.
              </div>
            ) : !canClaimAuth ? (
              <div className="space-y-3 text-xs text-slate-700">
                <p>
                  For account security, only signed-in supplier accounts can submit an ownership claim for{" "}
                  <strong>{vendor.name}</strong>.
                </p>
                <div className="flex justify-end gap-2 pt-2">
                  <button
                    type="button"
                    onClick={() => setClaimOpen(false)}
                    className="px-3 py-1.5 border border-slate-300 rounded text-xs"
                  >
                    Cancel
                  </button>
                  <Link
                    href={`/auth?role=vendor&next=${encodeURIComponent(`/vendors/${vendorId}`)}`}
                    className="px-4 py-1.5 bg-amber-600 text-white rounded text-xs font-bold"
                  >
                    Sign In / Register as Supplier &rarr;
                  </Link>
                </div>
              </div>
            ) : (
              <form onSubmit={handleClaim} className="space-y-3">
                <div>
                  <label className="text-xs font-medium text-slate-700">Contact Person</label>
                  <input
                    required
                    type="text"
                    value={claimName}
                    onChange={(e) => setClaimName(e.target.value)}
                    className="w-full px-3 py-2 border border-slate-300 rounded text-xs"
                  />
                </div>
                <div>
                  <label className="text-xs font-medium text-slate-700">Phone</label>
                  <input
                    required
                    type="tel"
                    value={claimPhone}
                    onChange={(e) => setClaimPhone(e.target.value)}
                    className="w-full px-3 py-2 border border-slate-300 rounded text-xs"
                  />
                </div>
                <div className="flex items-center space-x-2">
                  <input
                    type="checkbox"
                    id="consentModal"
                    checked={claimConsent}
                    onChange={(e) => setClaimConsent(e.target.checked)}
                    className="rounded text-amber-600"
                  />
                  <label htmlFor="consentModal" className="text-xs text-slate-600">
                    I consent to receiving digital RFQ notifications on WhatsApp.
                  </label>
                </div>
                <div className="flex justify-end space-x-2 pt-2">
                  <button
                    type="button"
                    onClick={() => setClaimOpen(false)}
                    className="px-3 py-1.5 border border-slate-300 rounded text-xs"
                  >
                    Cancel
                  </button>
                  <button type="submit" className="px-4 py-1.5 bg-amber-600 text-white rounded text-xs font-bold">
                    Submit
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
