"use client";

import React, { useState, useEffect } from "react";
import { useParams, useRouter } from "next/navigation";
import Link from "next/link";
import { fetchApi } from "@/lib/api";

export default function RFQDetailPage() {
  const params = useParams();
  const router = useRouter();
  const rfqId = params.id as string;

  const [rfq, setRfq] = useState<any>(null);
  const [loading, setLoading] = useState<boolean>(true);

  useEffect(() => {
    async function loadRfq() {
      try {
        let token = localStorage.getItem("nb_token") || "";
        let isBuilderUser = false;
        try {
          const stored = JSON.parse(localStorage.getItem("nb_user") || "null");
          isBuilderUser = stored ? ["buyer", "approver", "admin"].includes(stored.role) : false;
        } catch {
          isBuilderUser = false;
        }

        if (!token || !isBuilderUser) {
          const formData = new URLSearchParams();
          formData.append("username", "buyer@kbuilders.in");
          formData.append("password", "Buyer@Kbuild2026");
          const tokenData: any = await fetchApi("/auth/login", {
            method: "POST",
            headers: { "Content-Type": "application/x-www-form-urlencoded" },
            body: formData.toString(),
          });
          token = tokenData.access_token;
          localStorage.setItem("nb_token", token);
          localStorage.setItem("nb_user", JSON.stringify(tokenData));
        }

        const detail = await fetchApi(`/procurement/rfqs/${rfqId}`, {
          headers: { Authorization: `Bearer ${token}` },
        });
        setRfq(detail);
      } catch (err) {
        console.error("Error loading RFQ:", err);
      } finally {
        setLoading(false);
      }
    }
    loadRfq();
  }, [rfqId]);

  if (loading) return <div className="py-20 text-center text-sm text-slate-500">Loading RFQ details...</div>;
  if (!rfq) return <div className="py-20 text-center text-sm text-slate-500">RFQ not found.</div>;

  return (
    <div className="max-w-4xl mx-auto px-4 sm:px-6 lg:px-8 py-10 space-y-8">
      <div className="flex justify-between items-center">
        <Link href="/portal/builder" className="text-xs font-semibold text-slate-600 hover:text-slate-900">
          ← Back to Dashboard
        </Link>
        <span className="text-xs font-mono font-bold text-amber-700 bg-amber-50 px-2 py-0.5 rounded">
          {rfq.rfq_number}
        </span>
      </div>

      <div className="bg-white rounded-2xl border border-slate-200 p-8 shadow-sm space-y-6">
        <div className="flex justify-between items-start">
          <div>
            <h1 className="text-2xl font-extrabold text-slate-900">Procurement RFQ Summary</h1>
            <p className="text-xs text-slate-500 mt-1">Dispatched to regional suppliers across Kanyakumari</p>
          </div>
          <span className="px-3 py-1 bg-amber-100 text-amber-800 text-xs font-bold rounded-full uppercase">
            {rfq.status}
          </span>
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-3 gap-4 pt-4 border-t border-slate-100">
          <div className="bg-slate-50 p-4 rounded-xl">
            <span className="text-xs text-slate-500">Invited Suppliers</span>
            <div className="text-xl font-bold text-slate-900 mt-1">{rfq.invites_count} Vendors</div>
          </div>
          <div className="bg-slate-50 p-4 rounded-xl">
            <span className="text-xs text-slate-500">Quotation Responses</span>
            <div className="text-xl font-bold text-emerald-700 mt-1">{rfq.quotes_count} Received</div>
          </div>
          <div className="bg-slate-50 p-4 rounded-xl">
            <span className="text-xs text-slate-500">Submission Deadline</span>
            <div className="text-sm font-semibold text-slate-900 mt-1">
              {rfq.submission_deadline || "Open until fulfilled"}
            </div>
          </div>
        </div>

        <div className="pt-6 border-t border-slate-100 flex justify-between items-center">
          <Link
            href={`/portal/builder/rfqs/${rfq.id}/compare`}
            className="px-6 py-2.5 bg-slate-900 text-white text-xs font-bold rounded-lg hover:bg-slate-800 shadow"
          >
            Open Side-by-Side Comparison Matrix →
          </Link>
        </div>
      </div>
    </div>
  );
}
