"use client";

import React, { useState, useEffect } from "react";
import { useParams, useRouter } from "next/navigation";
import Link from "next/link";
import { fetchApi } from "@/lib/api";

export default function MaterialDetailPage() {
  const params = useParams();
  const router = useRouter();
  const materialId = params.id as string;

  const [material, setMaterial] = useState<any>(null);
  const [loading, setLoading] = useState<boolean>(true);
  const [error, setError] = useState<string | null>(null);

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

  if (loading) return <div className="py-20 text-center text-sm text-slate-500">Loading material details...</div>;
  if (error || !material) {
    return (
      <div className="max-w-3xl mx-auto py-20 text-center space-y-4">
        <h2 className="text-xl font-bold text-slate-900">Material Not Found</h2>
        <p className="text-xs text-slate-500">{error || "The requested material ID does not exist in the catalogue."}</p>
        <Link href="/catalogue" className="text-xs font-semibold text-amber-600 hover:underline">
          ← Back to Materials Catalogue
        </Link>
      </div>
    );
  }

  return (
    <div className="max-w-4xl mx-auto px-4 sm:px-6 lg:px-8 py-10 space-y-8">
      <div className="flex justify-between items-center">
        <Link href="/catalogue" className="text-xs font-semibold text-slate-600 hover:text-slate-900">
          ← Back to Catalogue
        </Link>
        <span className="font-mono text-xs text-slate-500">{material.id}</span>
      </div>

      <div className="bg-white rounded-2xl border border-slate-200 p-8 shadow-sm space-y-6">
        <div>
          <span className="text-[11px] font-bold uppercase tracking-wider text-amber-700 bg-amber-50 px-2.5 py-1 rounded">
            {material.category?.name || "General"} → {material.subcategory?.name || "Standard"}
          </span>
          <h1 className="text-3xl font-extrabold text-slate-900 mt-3">{material.name}</h1>
          <p className="text-sm text-slate-600 mt-2">{material.spec || "Standard Construction Grade Specification"}</p>
        </div>

        <div className="grid grid-cols-2 sm:grid-cols-3 gap-4 pt-4 border-t border-slate-100">
          <div className="bg-slate-50 p-4 rounded-xl">
            <span className="text-xs text-slate-500">Standard Procurement Unit</span>
            <div className="text-base font-bold text-slate-900 mt-1">{material.unit}</div>
          </div>
          <div className="bg-slate-50 p-4 rounded-xl">
            <span className="text-xs text-slate-500">Regional Availability</span>
            <div className="text-base font-bold text-emerald-700 mt-1">Available in Kanyakumari</div>
          </div>
          <div className="bg-slate-50 p-4 rounded-xl">
            <span className="text-xs text-slate-500">Procurement Channel</span>
            <div className="text-base font-bold text-slate-900 mt-1">Digital RFQ Broadcast</div>
          </div>
        </div>

        <div className="pt-6 border-t border-slate-100 flex justify-between items-center">
          <button
            onClick={() => router.push(`/portal/builder`)}
            className="px-6 py-2.5 bg-amber-600 text-white text-xs font-bold rounded-lg hover:bg-amber-700 shadow transition"
          >
            Create Procurement Requirement for this Item
          </button>
          <Link
            href={`/vendors?category=${encodeURIComponent(material.category?.name || "")}`}
            className="text-xs font-semibold text-slate-600 hover:text-amber-600"
          >
            Find Matching Vendors →
          </Link>
        </div>
      </div>
    </div>
  );
}
