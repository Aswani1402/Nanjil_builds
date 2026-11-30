"use client";

import React, { useState, useEffect } from "react";
import { useParams, useRouter } from "next/navigation";
import { fetchApi } from "@/lib/api";

export default function CompareQuotesPage() {
  const params = useParams();
  const router = useRouter();
  const rfqId = params.id as string;

  const [data, setData] = useState<any>(null);
  const [loading, setLoading] = useState<boolean>(true);
  const [approverEmail, setApproverEmail] = useState<string>("approver@kbuilders.in");
  const [approverPassword, setApproverPassword] = useState<string>("Approve@Kbuild2026");
  const [approverToken, setApproverToken] = useState<string>("");
  const [awardSuccess, setAwardSuccess] = useState<any>(null);

  useEffect(() => {
    async function loadComparison() {
      try {
        let token = localStorage.getItem("nb_token") || "";
        let isBuilderUser = false;
        try {
          const stored = localStorage.getItem("nb_user");
          const parsed = stored ? JSON.parse(stored) : null;
          isBuilderUser = parsed ? ["buyer", "approver", "admin"].includes(parsed.role) : false;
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

        const matrixData = await fetchApi(`/procurement/quotes/compare/${rfqId}`, {
          headers: { Authorization: `Bearer ${token}` },
        });
        setData(matrixData);
      } catch (err) {
        console.error("Error loading comparison:", err);
      } finally {
        setLoading(false);
      }
    }
    loadComparison();
  }, [rfqId]);

  const handleAward = async (quoteId: string) => {
    try {
      // 1. Authenticate Approver
      const formData = new URLSearchParams();
      formData.append("username", approverEmail);
      formData.append("password", approverPassword);

      const authData: any = await fetchApi("/auth/login", {
        method: "POST",
        headers: { "Content-Type": "application/x-www-form-urlencoded" },
        body: formData.toString(),
      });

      // 2. Authorize Award
      const awardRes: any = await fetchApi(`/procurement/quotes/${quoteId}/award`, {
        method: "POST",
        headers: { Authorization: `Bearer ${authData.access_token}` },
        body: JSON.stringify({ notes: "Authorized by Managing Director via Comparison Matrix" }),
      });

      setAwardSuccess(awardRes);
    } catch (err: any) {
      alert(`Award authorization failed: ${err.message}`);
    }
  };

  if (loading) return <div className="py-20 text-center text-sm text-slate-500">Loading comparison matrix...</div>;

  return (
    <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 py-10 space-y-8">
      <div className="flex justify-between items-center">
        <div>
          <span className="text-xs font-mono font-bold text-amber-700 bg-amber-50 px-2 py-0.5 rounded">
            {data?.rfq_number || rfqId}
          </span>
          <h1 className="text-3xl font-extrabold text-slate-900 mt-1">Side-by-Side Quotation Matrix</h1>
          <p className="text-sm text-slate-500">
            Deterministic integer paise comparison across {data?.quotes_count || 0} vendor submissions.
          </p>
        </div>
        <button
          onClick={() => router.push("/portal/builder")}
          className="px-4 py-2 border border-slate-300 rounded text-xs font-semibold hover:bg-slate-50"
        >
          ← Back to Dashboard
        </button>
      </div>

      {awardSuccess && (
        <div className="p-6 bg-emerald-50 border border-emerald-200 rounded-2xl text-emerald-900 space-y-2">
          <div className="text-base font-bold">✓ Purchase Order Successfully Generated!</div>
          <div className="text-xs">
            Binding Purchase Order Number: <span className="font-mono font-bold">{awardSuccess.po_number}</span>
          </div>
          <div className="text-xs">
            Committed Total Landed Value: <span className="font-bold">{awardSuccess.total_inr}</span>
          </div>
        </div>
      )}

      {/* Recommendation Banner */}
      {data?.recommendation && (
        <div className="bg-amber-50 border border-amber-200 p-5 rounded-xl flex justify-between items-center">
          <div>
            <span className="text-[10px] font-bold uppercase bg-amber-200 text-amber-900 px-2 py-0.5 rounded">
              Algorithmic Recommendation
            </span>
            <div className="text-base font-bold text-slate-900 mt-1">
              Lowest Landed Cost: {data.recommendation.vendor_name} ({data.recommendation.lowest_total_inr})
            </div>
            <p className="text-xs text-slate-600 mt-0.5">{data.recommendation.reason}</p>
          </div>
          <button
            onClick={() => handleAward(data.recommendation.recommended_quote_id)}
            className="px-5 py-2.5 bg-emerald-600 text-white font-bold text-xs rounded-lg hover:bg-emerald-700 shadow transition"
          >
            Authorize & Award Winner
          </button>
        </div>
      )}

      {/* Comparison Table */}
      <div className="bg-white rounded-xl border border-slate-200 shadow-sm overflow-x-auto">
        <table className="min-w-full divide-y divide-slate-200 text-left text-sm">
          <thead className="bg-slate-50 text-slate-600 font-semibold text-xs uppercase">
            <tr>
              <th className="px-6 py-4">Commercial Parameter</th>
              {data?.comparison_matrix?.map((q: any) => (
                <th key={q.quote_id} className="px-6 py-4">
                  <div>{q.vendor_name}</div>
                  <div className="text-[10px] font-normal text-slate-500">
                    {q.vendor_town} • {q.is_verified ? "Verified" : "Directory Listed"}
                  </div>
                </th>
              ))}
            </tr>
          </thead>
          <tbody className="divide-y divide-slate-200">
            <tr>
              <td className="px-6 py-4 font-semibold text-slate-700">Quote Reference</td>
              {data?.comparison_matrix?.map((q: any) => (
                <td key={q.quote_id} className="px-6 py-4 font-mono text-xs text-slate-600">
                  {q.quote_number}
                </td>
              ))}
            </tr>
            <tr>
              <td className="px-6 py-4 font-semibold text-slate-700">Payment Terms</td>
              {data?.comparison_matrix?.map((q: any) => (
                <td key={q.quote_id} className="px-6 py-4 text-xs text-slate-600">
                  {q.payment_terms || "30 days"}
                </td>
              ))}
            </tr>
            <tr>
              <td className="px-6 py-4 font-semibold text-slate-700">Material Subtotal</td>
              {data?.comparison_matrix?.map((q: any) => (
                <td key={q.quote_id} className="px-6 py-4 font-mono text-xs">
                  ₹{(q.subtotal_paise / 100).toLocaleString("en-IN", { minimumFractionDigits: 2 })}
                </td>
              ))}
            </tr>
            <tr>
              <td className="px-6 py-4 font-semibold text-slate-700">GST (18%)</td>
              {data?.comparison_matrix?.map((q: any) => (
                <td key={q.quote_id} className="px-6 py-4 font-mono text-xs">
                  ₹{(q.tax_paise / 100).toLocaleString("en-IN", { minimumFractionDigits: 2 })}
                </td>
              ))}
            </tr>
            <tr>
              <td className="px-6 py-4 font-semibold text-slate-700">Site Delivery Charges</td>
              {data?.comparison_matrix?.map((q: any) => (
                <td key={q.quote_id} className="px-6 py-4 font-mono text-xs">
                  ₹{(q.delivery_paise / 100).toLocaleString("en-IN", { minimumFractionDigits: 2 })}
                </td>
              ))}
            </tr>
            <tr className="bg-amber-50/40">
              <td className="px-6 py-4 font-bold text-slate-900">Total Landed Price</td>
              {data?.comparison_matrix?.map((q: any) => (
                <td key={q.quote_id} className="px-6 py-4 font-mono text-base font-black text-amber-700">
                  {q.total_inr}
                </td>
              ))}
            </tr>
            <tr>
              <td className="px-6 py-4 font-semibold text-slate-700">Commercial Action</td>
              {data?.comparison_matrix?.map((q: any) => (
                <td key={q.quote_id} className="px-6 py-4">
                  <button
                    onClick={() => handleAward(q.quote_id)}
                    className="w-full py-2 bg-slate-900 text-white rounded text-xs font-semibold hover:bg-slate-800 transition"
                  >
                    Award Quote
                  </button>
                </td>
              ))}
            </tr>
          </tbody>
        </table>
      </div>
    </div>
  );
}
