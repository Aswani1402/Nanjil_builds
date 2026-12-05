"use client";

import React, { useEffect, useState } from "react";
import Link from "next/link";
import { fetchApi } from "@/lib/api";

interface ServiceCategory {
  id: string;
  name: string;
  slug: string;
  description: string | null;
  sort_order: number;
  services_count: number;
  verified_providers_count: number;
  mapped_providers_count: number;
}

interface ServiceItem {
  id: string;
  service_code: string;
  service_category_id: string;
  category_name: string;
  name: string;
  slug: string;
  provider_type: string;
  description: string | null;
  pricing_unit: string;
  rfq_details_prompt: string | null;
  mapped_providers_count: number;
}

export default function ServicesPage() {
  const [categories, setCategories] = useState<ServiceCategory[]>([]);
  const [services, setServices] = useState<ServiceItem[]>([]);
  const [selectedCat, setSelectedCat] = useState<string>("");
  const [providerType, setProviderType] = useState<string>("");
  const [search, setSearch] = useState<string>("");
  const [loading, setLoading] = useState<boolean>(true);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    fetchApi<ServiceCategory[]>("/services/categories")
      .then((res) => setCategories(Array.isArray(res) ? res : []))
      .catch((err) => setError(err?.message || "Failed to load service categories"));
  }, []);

  useEffect(() => {
    setLoading(true);
    const params = new URLSearchParams({ limit: "100" });
    if (selectedCat) params.append("category_id", selectedCat);
    if (providerType) params.append("provider_type", providerType);
    if (search.trim()) params.append("q", search.trim());

    fetchApi<{ items: ServiceItem[]; total: number }>(`/services?${params.toString()}`)
      .then((res) => {
        setServices(res.items || []);
        setLoading(false);
      })
      .catch((err) => {
        setError(err?.message || "Failed to load services");
        setLoading(false);
      });
  }, [selectedCat, providerType, search]);

  return (
    <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 py-10 space-y-10 selection:bg-[#00E5FF] selection:text-black">
      <div className="bg-white border-4 border-black p-6 sm:p-10 shadow-[8px_8px_0px_#000]">
        <div className="inline-block bg-[#00E5FF] text-black px-3 py-1 text-xs font-black uppercase tracking-wider border-2 border-black mb-3 shadow-[2px_2px_0px_#000]">
          LIVE SERVICE &amp; RENTAL TAXONOMY
        </div>
        <h1 className="text-3xl sm:text-5xl font-black uppercase tracking-tight text-black mb-3">
          Services, Contractors &amp; Equipment Rental
        </h1>
        <p className="text-sm sm:text-base font-bold text-slate-700 max-w-4xl leading-relaxed">
          Browse persisted engineering services, testing labs, scaffolding, transport fleets, and earthmoving equipment rentals across Kanyakumari District — each linked directly to RFQ workflows and local providers.
        </p>

        {/* Search & Provider-Type Filter */}
        <div className="mt-8 space-y-4">
          <div className="flex flex-col sm:flex-row gap-3">
            <input
              type="text"
              placeholder="Search services or rentals (e.g. JCB Backhoe, Core Cutting, Soil Testing, Masonry)..."
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              className="flex-1 p-3.5 text-sm font-bold border-2 border-black focus:outline-none focus:ring-2 focus:ring-[#00E5FF] shadow-[3px_3px_0px_#000]"
            />
            <select
              value={providerType}
              onChange={(e) => setProviderType(e.target.value)}
              className="w-full sm:w-56 p-3.5 text-xs font-black uppercase border-2 border-black bg-white shadow-[3px_3px_0px_#000]"
            >
              <option value="">All Service Types</option>
              <option value="equipment_rental">Equipment Rentals</option>
              <option value="service_provider">Trade &amp; Contractors</option>
              <option value="testing_lab">Testing &amp; Inspection</option>
            </select>
            {search && (
              <button
                onClick={() => setSearch("")}
                className="px-4 py-3 bg-white text-black text-xs font-black uppercase border-2 border-black shadow-[3px_3px_0px_#000]"
              >
                Clear
              </button>
            )}
          </div>

          <div className="flex flex-wrap gap-2 pt-2">
            <button
              onClick={() => setSelectedCat("")}
              className={`px-3 py-1.5 text-xs font-black uppercase tracking-wider border-2 border-black transition ${
                selectedCat === ""
                  ? "bg-black text-white shadow-[2px_2px_0px_#FF5500]"
                  : "bg-white text-black hover:bg-slate-100 shadow-[2px_2px_0px_#000]"
              }`}
            >
              All Groups ({categories.reduce((acc, c) => acc + c.services_count, 0)})
            </button>
            {categories.map((c) => (
              <button
                key={c.id}
                onClick={() => setSelectedCat(c.id)}
                className={`px-3 py-1.5 text-xs font-black uppercase tracking-wider border-2 border-black transition ${
                  selectedCat === c.id
                    ? "bg-[#00E5FF] text-black shadow-[2px_2px_0px_#000]"
                    : "bg-white text-black hover:bg-slate-100 shadow-[2px_2px_0px_#000]"
                }`}
              >
                {c.name} ({c.services_count})
              </button>
            ))}
          </div>
        </div>
      </div>

      {error && (
        <div className="p-4 border-3 border-black bg-red-50 text-red-900 font-bold text-xs uppercase">
          {error}
        </div>
      )}

      {/* Services Grid */}
      {loading ? (
        <div className="py-16 text-center font-black uppercase text-xs border-4 border-black bg-white shadow-[6px_6px_0px_#000]">
          Loading persisted services &amp; rental offerings...
        </div>
      ) : services.length === 0 ? (
        <div className="p-10 border-4 border-black bg-white shadow-[6px_6px_0px_#000] text-center space-y-3">
          <h2 className="text-lg font-black uppercase">No matching services found</h2>
          <p className="text-xs font-bold text-slate-600">
            Try clearing your search or category filter, or post a custom service RFQ directly.
          </p>
          <Link
            href="/post-requirement"
            className="inline-block px-5 py-2.5 bg-[#FF5500] text-black font-black uppercase text-xs border-2 border-black shadow-[3px_3px_0px_#000]"
          >
            Post Custom Service RFQ →
          </Link>
        </div>
      ) : (
        <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-6">
          {services.map((svc) => (
            <div
              key={svc.id}
              className="bg-white border-4 border-black p-6 shadow-[6px_6px_0px_#000] flex flex-col justify-between space-y-4"
            >
              <div>
                <div className="flex items-center justify-between gap-2 mb-3">
                  <span className="font-mono text-[10px] font-black uppercase px-2 py-0.5 border border-black bg-[#00E5FF] text-black">
                    {svc.service_code}
                  </span>
                  <span className="text-[10px] font-black uppercase px-2 py-0.5 border border-black bg-white text-black">
                    {svc.mapped_providers_count} {svc.mapped_providers_count === 1 ? "provider" : "providers"}
                  </span>
                </div>

                <div className="text-[10px] font-black uppercase text-slate-500 mb-1">
                  {svc.category_name} &bull; {svc.provider_type.replace("_", " ")}
                </div>

                <Link
                  href={`/services/${svc.id}`}
                  className="text-lg font-black uppercase text-black hover:text-[#FF5500] transition block leading-snug"
                >
                  {svc.name}
                </Link>

                <p className="text-xs font-bold text-slate-600 mt-2 leading-relaxed">
                  {svc.description || "Commercial construction service & site execution package."}
                </p>

                <div className="mt-3 text-[11px] font-black uppercase text-black">
                  Billing Unit: <span className="px-1.5 py-0.5 bg-slate-100 border border-black">{svc.pricing_unit}</span>
                </div>
              </div>

              <div className="pt-4 border-t-2 border-black flex gap-2">
                <Link
                  href={`/services/${svc.id}`}
                  className="flex-1 py-2 text-center bg-white text-black font-black text-xs uppercase border-2 border-black hover:bg-slate-100 transition"
                >
                  Providers ({svc.mapped_providers_count})
                </Link>
                <Link
                  href={`/post-requirement?service_id=${encodeURIComponent(svc.id)}&service_name=${encodeURIComponent(svc.name)}&unit=${encodeURIComponent(svc.pricing_unit || "Job")}`}
                  className="flex-1 py-2 text-center bg-black hover:bg-neutral-800 text-white font-black text-xs uppercase border-2 border-black shadow-[2px_2px_0px_#FF5500] transition"
                >
                  Request RFQ →
                </Link>
              </div>
            </div>
          ))}
        </div>
      )}
    </div>
  );
}
