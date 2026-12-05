"use client";

import React, { useState, useEffect } from "react";
import { useParams, useRouter } from "next/navigation";
import Link from "next/link";
import { fetchApi } from "@/lib/api";

interface VendorMatch {
  vendor_id: string;
  name: string;
  town: string;
  district: string;
  state: string;
  pincode: string;
  verification_status: string;
  is_verified: boolean;
  products_summary: string | null;
  match_type: "material_match" | "subcategory_match" | "alias_match" | "keyword_candidate";
  match_types: string[];
  match_explanation: string;
  phone_masked: string;
}

interface ApprovedProductListing {
  id: string;
  vendor_id: string;
  vendor_name: string;
  vendor_town: string;
  product_name: string;
  brand: string | null;
  specification: string | null;
  unit: string;
  unit_price_inr: string | null;
  gst_rate_bps: number | null;
  gst_included: boolean;
  availability_status: string;
  min_order_qty: number | null;
  delivery_locations: string[];
  updated_at: string | null;
}

interface MaterialVendorsResponse {
  material_id: string;
  material_name: string;
  subcategory_name: string;
  total_matched: number;
  verified_count?: number;
  candidate_count?: number;
  approved_listings?: ApprovedProductListing[];
  vendors: VendorMatch[];
}

export default function MaterialDetailPage() {
  const params = useParams();
  const router = useRouter();
  const materialId = params.id as string;

  const [material, setMaterial] = useState<any>(null);
  const [vendorsData, setVendorsData] = useState<MaterialVendorsResponse | null>(null);
  const [verifiedOnly, setVerifiedOnly] = useState<boolean>(false);
  const [loading, setLoading] = useState<boolean>(true);
  const [loadingVendors, setLoadingVendors] = useState<boolean>(true);
  const [error, setError] = useState<string | null>(null);
  const [cartNotice, setCartNotice] = useState<string | null>(null);

  useEffect(() => {
    fetchApi(`/catalogue/materials/${materialId}`)
      .then((data) => {
        setMaterial(data);
        setLoading(false);
      })
      .catch((err) => {
        setError(err.message);
        setLoading(false);
      });
  }, [materialId]);

  useEffect(() => {
    setLoadingVendors(true);
    const qs = verifiedOnly ? "?verified_only=true" : "";
    fetchApi<MaterialVendorsResponse>(`/catalogue/materials/${materialId}/vendors${qs}`)
      .then((data) => {
        setVendorsData(data);
        setLoadingVendors(false);
      })
      .catch((err) => {
        console.error("Error loading matching vendors:", err);
        setLoadingVendors(false);
      });
  }, [materialId, verifiedOnly]);

  const addToRequisitionCart = () => {
    if (!material) return;
    try {
      const raw = localStorage.getItem("nb_requisition_cart");
      const parsed = raw ? JSON.parse(raw) : [];
      const cart = Array.isArray(parsed) ? parsed : [];
      if (!cart.find((item: any) => item.material_id === material.id)) {
        cart.push({
          material_id: material.id,
          material_name: material.name,
          subcategory_name: material.subcategory?.name || material.subcategory_name || "General",
          unit: material.unit || "Unit",
          quantity: 1,
        });
      }
      localStorage.setItem("nb_requisition_cart", JSON.stringify(cart));
      setCartNotice("Added to Requisition Cart");
      setTimeout(() => setCartNotice(null), 2500);
    } catch {
      // ignore storage errors
    }
  };

  if (loading) {
    return (
      <div className="min-h-screen bg-white py-20 text-center font-black uppercase text-black">
        <div className="inline-block p-6 border-4 border-black shadow-[6px_6px_0px_#000]">
          Loading Material Specifications...
        </div>
      </div>
    );
  }

  if (error || !material) {
    return (
      <div className="max-w-3xl mx-auto py-20 px-4 text-center">
        <div className="border-4 border-black p-8 bg-white shadow-[8px_8px_0px_#000] space-y-4">
          <span className="bg-[#FF5500] text-black px-3 py-1 font-black uppercase text-xs border-2 border-black">
            404 NOT FOUND
          </span>
          <h2 className="text-2xl font-black uppercase text-black">Material Not Found</h2>
          <p className="text-xs font-bold text-black uppercase tracking-wide">
            {error || "The requested material ID does not exist in the catalogue."}
          </p>
          <div className="pt-4">
            <Link
              href="/catalogue"
              className="inline-block px-5 py-3 bg-[#FF5500] text-black font-black uppercase text-xs border-3 border-black shadow-[4px_4px_0px_#000] hover:translate-x-1 hover:translate-y-1 hover:shadow-none transition"
            >
              ← Back to Materials Catalogue
            </Link>
          </div>
        </div>
      </div>
    );
  }

  return (
    <div className="min-h-screen bg-white text-black py-10 px-4 sm:px-6 lg:px-8 font-sans selection:bg-[#FF5500] selection:text-white">
      <div className="max-w-5xl mx-auto space-y-8">
        
        {/* Navigation Breadcrumb */}
        <div className="flex justify-between items-center">
          <Link
            href="/catalogue"
            className="inline-flex items-center px-3 py-1.5 bg-white text-black font-black uppercase text-xs border-2 border-black shadow-[2px_2px_0px_#000] hover:bg-[#FF5500] transition"
          >
            ← Back to Catalogue
          </Link>
          <span className="font-mono text-xs font-black uppercase px-2 py-1 bg-white border-2 border-black">
            {material.material_code ? `${material.material_code} • ` : ""}ID: {material.id}
          </span>
        </div>

        {/* Material Specification Card (Neo-Brutalist) */}
        <div className="bg-white border-4 border-black shadow-[8px_8px_0px_#000] p-6 sm:p-8 space-y-6">
          <div>
            <div className="inline-block bg-[#FF5500] text-black px-3 py-1 font-black uppercase text-xs border-2 border-black shadow-[2px_2px_0px_#000] mb-3">
              {material.category?.name || "General"} &bull; {material.subcategory?.name || "Standard"}
            </div>
            <h1 className="text-2xl sm:text-4xl font-black uppercase tracking-tight text-black">
              {material.name}
            </h1>
            <p className="text-sm font-bold text-black/80 mt-2 uppercase tracking-wide">
              {material.spec || "Standard Construction Grade Specification"}
              {material.grade_variant ? ` • Grade: ${material.grade_variant}` : ""}
            </p>
            {Array.isArray(material.aliases) && material.aliases.length > 0 && (
              <div className="mt-3 flex flex-wrap gap-1.5 items-center">
                <span className="text-[10px] font-black uppercase text-black/60 mr-1">Also searched as:</span>
                {material.aliases.map((al: string) => (
                  <span key={al} className="text-[10px] font-bold uppercase px-2 py-0.5 bg-slate-100 border border-black">
                    {al}
                  </span>
                ))}
              </div>
            )}
          </div>

          {/* Properties Grid */}
          <div className="grid grid-cols-1 sm:grid-cols-3 gap-4 pt-4 border-t-3 border-black">
            <div className="bg-white p-4 border-3 border-black shadow-[4px_4px_0px_#000]">
              <span className="text-xs font-black uppercase tracking-wider block text-black/70">
                Standard Unit
              </span>
              <div className="text-xl font-black uppercase mt-1">{material.unit}</div>
            </div>
            <div className="bg-white p-4 border-3 border-black shadow-[4px_4px_0px_#000]">
              <span className="text-xs font-black uppercase tracking-wider block text-black/70">
                Regional Availability
              </span>
              <div className="text-base font-black uppercase mt-1">Kanyakumari District</div>
            </div>
            <div className="bg-white p-4 border-3 border-black shadow-[4px_4px_0px_#000]">
              <span className="text-xs font-black uppercase tracking-wider block text-black/70">
                Procurement
              </span>
              <div className="text-base font-black uppercase mt-1">Digital RFQ Broadcast</div>
            </div>
          </div>

          {/* Call-to-Action Bar */}
          <div className="pt-4 border-t-3 border-black flex flex-col sm:flex-row justify-between items-center gap-4">
            <p className="text-xs font-black uppercase text-black/70">
              {cartNotice ? `✓ ${cartNotice}` : "Procuring for a project in Kanyakumari?"}
            </p>
            <div className="flex flex-wrap gap-3 w-full sm:w-auto">
              <button
                type="button"
                onClick={addToRequisitionCart}
                className="flex-1 sm:flex-initial px-5 py-3 bg-white text-black font-black uppercase tracking-wider text-xs border-3 border-black shadow-[4px_4px_0px_#000] hover:bg-slate-100 transition"
              >
                + Add to Cart
              </button>
              <button
                type="button"
                onClick={() =>
                  router.push(
                    `/post-requirement?material_id=${encodeURIComponent(material.id)}&material_name=${encodeURIComponent(material.name)}&unit=${encodeURIComponent(material.unit || "Unit")}`
                  )
                }
                className="flex-1 sm:flex-initial px-6 py-3 bg-[#FF5500] text-black font-black uppercase tracking-wider text-xs sm:text-sm border-3 border-black shadow-[4px_4px_0px_#000] hover:translate-x-1 hover:translate-y-1 hover:shadow-[2px_2px_0px_#000] active:translate-x-1.5 active:translate-y-1.5 active:shadow-none transition"
              >
                Post Requirement for this Item
              </button>
            </div>
          </div>
        </div>

        {/* IN-PAGE RELATED VENDORS SECTION */}
        <div className="space-y-6">
          <div className="flex flex-col sm:flex-row justify-between items-start sm:items-center gap-2 border-b-4 border-black pb-3">
            <div>
              <h2 className="text-xl sm:text-2xl font-black uppercase tracking-tight text-black flex flex-wrap items-center gap-2">
                <span>Related Vendors in Kanyakumari</span>
                {vendorsData && (
                  <span className="text-xs font-black px-2 py-0.5 bg-black text-white border-2 border-black">
                    {vendorsData.total_matched} Matched ({vendorsData.verified_count ?? 0} Verified)
                  </span>
                )}
              </h2>
              <p className="text-xs font-bold uppercase tracking-wider text-black/70 mt-1">
                Local directory suppliers matching this material mapping, subcategory, or catalogued specialties
              </p>
            </div>
            <label className="inline-flex items-center gap-2 text-xs font-black uppercase cursor-pointer">
              <input
                type="checkbox"
                checked={verifiedOnly}
                onChange={(e) => setVerifiedOnly(e.target.checked)}
                className="w-4 h-4 accent-black"
              />
              Verified Vendors Only
            </label>
          </div>

          {/* VERIFIED APPROVED SUPPLIER PRODUCT LISTINGS (SEPARATE FROM CANDIDATES) */}
          {vendorsData?.approved_listings && vendorsData.approved_listings.length > 0 && (
            <div className="space-y-4">
              <div className="flex flex-wrap items-center justify-between gap-2 border-b-2 border-black pb-2">
                <h3 className="text-lg font-black uppercase text-black">
                  Verified Branded Product Listings ({vendorsData.approved_listings.length})
                </h3>
                <span className="text-[10px] font-black uppercase px-2 py-0.5 bg-[#00E676] border border-black">
                  Admin-Approved Listings
                </span>
              </div>
              <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                {vendorsData.approved_listings.map((pl) => (
                  <div key={pl.id} className="border-4 border-black bg-emerald-50/40 shadow-[4px_4px_0px_#000] p-5 space-y-2">
                    <div className="flex items-start justify-between gap-2">
                      <div>
                        <div className="font-black text-base uppercase text-black">{pl.product_name}</div>
                        <div className="text-xs font-bold text-slate-700">
                          {pl.vendor_name} ({pl.vendor_town})
                          {pl.brand ? ` • Brand: ${pl.brand}` : ""}
                        </div>
                      </div>
                      <span className="text-[10px] font-black uppercase px-2 py-0.5 bg-white border border-black">
                        {pl.availability_status}
                      </span>
                    </div>
                    {pl.specification && (
                      <p className="text-xs font-bold text-slate-600">{pl.specification}</p>
                    )}
                    <div className="flex flex-wrap gap-3 text-xs font-bold pt-1">
                      <span>Price: {pl.unit_price_inr ? `${pl.unit_price_inr} / ${pl.unit}` : "On RFQ"}</span>
                      {pl.gst_rate_bps !== null && (
                        <span>GST: {pl.gst_rate_bps / 100}% ({pl.gst_included ? "Incl." : "Excl."})</span>
                      )}
                      {pl.min_order_qty !== null && <span>MOQ: {pl.min_order_qty} {pl.unit}</span>}
                    </div>
                    {pl.delivery_locations?.length > 0 && (
                      <div className="text-[11px] font-bold text-slate-600">
                        Delivers to: {pl.delivery_locations.join(", ")}
                      </div>
                    )}
                    <div className="text-[10px] font-bold text-slate-500 flex justify-between items-center pt-2 border-t border-black/20">
                      <span>Updated: {pl.updated_at ? String(pl.updated_at).split("T")[0] : "—"}</span>
                      <button
                        type="button"
                        onClick={() =>
                          router.push(
                            `/post-requirement?material_id=${encodeURIComponent(material.id)}&material_name=${encodeURIComponent(pl.product_name)}&unit=${encodeURIComponent(pl.unit || material.unit || "Unit")}&vendor_id=${encodeURIComponent(pl.vendor_id)}&vendor_name=${encodeURIComponent(pl.vendor_name)}`
                          )
                        }
                        className="px-3 py-1 bg-[#FF5500] text-black font-black uppercase border-2 border-black"
                      >
                        Request Quote
                      </button>
                    </div>
                  </div>
                ))}
              </div>
            </div>
          )}

          {loadingVendors ? (
            <div className="p-8 border-4 border-black bg-white text-center font-black uppercase text-xs tracking-wider">
              Finding matching suppliers in database...
            </div>
          ) : !vendorsData || vendorsData.vendors.length === 0 ? (
            /* EMPTY STATE */
            <div className="border-4 border-black bg-white p-8 shadow-[6px_6px_0px_#000] text-center space-y-4">
              <span className="inline-block bg-black text-white text-xs font-black uppercase px-3 py-1 border-2 border-black">
                NO MATCHING SUPPLIERS LISTED
              </span>
              <h3 className="text-lg font-black uppercase text-black">
                No local suppliers are currently listed for this specific subcategory
              </h3>
              <p className="text-xs font-bold uppercase text-black/70 max-w-xl mx-auto leading-relaxed">
                The catalogue contains 6,319 construction items. While 53 subcategories have direct supplier mappings, this item currently has no verified suppliers in the local directory.
              </p>
              <div className="pt-2">
                <button
                  type="button"
                  onClick={() => router.push(`/portal/builder`)}
                  className="px-5 py-2.5 bg-white text-black font-black uppercase text-xs border-3 border-black shadow-[3px_3px_0px_#000] hover:bg-[#FF5500] transition"
                >
                  Create Custom RFQ in Builder Portal
                </button>
              </div>
            </div>
          ) : (
            /* MATCHED VENDORS LIST */
            <div className="grid grid-cols-1 md:grid-cols-2 gap-6">
              {vendorsData.vendors.map((vendor) => {
                // Formatting match type badge
                let matchLabel = "Subcategory Match";
                if (vendor.match_type === "material_match") matchLabel = "Direct Material Mapping";
                if (vendor.match_type === "alias_match") matchLabel = "Alias Cross-Reference";
                if (vendor.match_type === "keyword_candidate") matchLabel = "Keyword Candidate";

                return (
                  <div
                    key={vendor.vendor_id}
                    className="border-4 border-black bg-white shadow-[6px_6px_0px_#000] p-6 flex flex-col justify-between space-y-4"
                  >
                    <div>
                      {/* Top Badges */}
                      <div className="flex flex-wrap items-center justify-between gap-2 mb-3">
                        <span className="text-[10px] font-black uppercase px-2 py-0.5 bg-[#FF5500] text-black border-2 border-black">
                          {matchLabel}
                        </span>

                        {vendor.is_verified ? (
                          <span className="text-[10px] font-black uppercase px-2 py-0.5 bg-black text-white border-2 border-black">
                            ✓ VERIFIED VENDOR
                          </span>
                        ) : (
                          <span className="text-[10px] font-black uppercase px-2 py-0.5 bg-white text-black border-2 border-black">
                            UNVERIFIED DIRECTORY LISTING
                          </span>
                        )}
                      </div>

                      {/* Vendor Name & Location */}
                      <Link
                        href={`/vendors/${vendor.vendor_id}`}
                        className="text-lg font-black uppercase hover:text-[#FF5500] transition block"
                      >
                        {vendor.name}
                      </Link>
                      
                      <div className="mt-1 text-xs font-bold uppercase text-black/80 flex items-center gap-1.5">
                        <span>📍 {vendor.town}, {vendor.district}</span>
                        <span>&bull;</span>
                        <span>PIN {vendor.pincode}</span>
                      </div>

                      {/* Match Explanation */}
                      <div className="mt-3 p-2 bg-white border-2 border-black text-[11px] font-bold uppercase text-black/90">
                        <span className="font-black text-black">Match: </span>
                        {vendor.match_explanation}
                      </div>

                      {/* Products Summary */}
                      {vendor.products_summary && (
                        <div className="mt-3 text-xs font-bold text-black/70 uppercase">
                          <span className="text-black font-black">Specialties: </span>
                          {vendor.products_summary}
                        </div>
                      )}
                    </div>

                    {/* Card Actions */}
                    <div className="pt-4 border-t-3 border-black flex items-center justify-between gap-3">
                      <div className="text-xs font-black uppercase">
                        Price: <span className="underline">On RFQ</span>
                      </div>
                      <div className="flex gap-2">
                        <Link
                          href={`/vendors/${vendor.vendor_id}`}
                          className="px-3 py-1.5 bg-white text-black font-black uppercase text-xs border-2 border-black hover:bg-black hover:text-white transition"
                        >
                          View Profile
                        </Link>
                        <button
                          type="button"
                          onClick={() =>
                            router.push(
                              `/post-requirement?material_id=${encodeURIComponent(material.id)}&material_name=${encodeURIComponent(material.name)}&unit=${encodeURIComponent(material.unit || "Unit")}&vendor_id=${encodeURIComponent(vendor.vendor_id)}&vendor_name=${encodeURIComponent(vendor.name)}`
                            )
                          }
                          className="px-3 py-1.5 bg-[#FF5500] text-black font-black uppercase text-xs border-2 border-black shadow-[2px_2px_0px_#000] hover:translate-x-[1px] hover:translate-y-[1px] hover:shadow-none transition"
                        >
                          Request Quote
                        </button>
                      </div>
                    </div>
                  </div>
                );
              })}
            </div>
          )}
        </div>

      </div>
    </div>
  );
}
