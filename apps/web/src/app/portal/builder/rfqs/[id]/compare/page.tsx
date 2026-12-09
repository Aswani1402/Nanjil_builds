"use client";

import React, { useState, useEffect } from "react";
import Link from "next/link";
import { useParams, useRouter } from "next/navigation";
import { API_BASE_URL, fetchApi } from "@/lib/api";

export default function CompareQuotesPage() {
  const params = useParams();
  const router = useRouter();
  const rfqId = params.id as string;

  const [token, setToken] = useState<string>("");
  const [authRequired, setAuthRequired] = useState<boolean>(false);
  const [data, setData] = useState<any>(null);
  const [loading, setLoading] = useState<boolean>(true);
  const [loadError, setLoadError] = useState<string | null>(null);
  const [awardingId, setAwardingId] = useState<string | null>(null);
  const [awardSuccess, setAwardSuccess] = useState<any>(null);

  useEffect(() => {
    async function loadComparison() {
      setLoading(true);
      setLoadError(null);
      try {
        const storedToken = localStorage.getItem("nb_token") || "";
        const storedUserStr = localStorage.getItem("nb_user");
        const parsed = storedUserStr ? JSON.parse(storedUserStr) : null;
        const isBuilderUser = parsed
          ? ["buyer", "approver", "admin"].includes(parsed.role) || parsed.org_type === "builder"
          : false;

        if (!storedToken || !isBuilderUser) {
          setAuthRequired(true);
          setLoading(false);
          return;
        }

        setToken(storedToken);
        const matrixData = await fetchApi(`/procurement/quotes/compare/${rfqId}`, {
          headers: { Authorization: `Bearer ${storedToken}` },
        });
        setData(matrixData);
      } catch (err: any) {
        setLoadError(err.message || "Could not load quote comparison matrix.");
      } finally {
        setLoading(false);
      }
    }
    loadComparison();
  }, [rfqId]);

  const handleAward = async (quoteId: string) => {
    if (!token) {
      setAuthRequired(true);
      return;
    }
    setAwardingId(quoteId);
    try {
      const awardRes: any = await fetchApi(`/procurement/quotes/${quoteId}/award`, {
        method: "POST",
        headers: { Authorization: `Bearer ${token}` },
        body: JSON.stringify({ notes: "Authorized via Comparison Matrix" }),
      });

      setAwardSuccess(awardRes);
    } catch (err: any) {
      alert(`Award authorization failed: ${err.message}`);
    } finally {
      setAwardingId(null);
    }
  };

  const handleDownloadPoPdf = async (poId: string, poNumber: string) => {
    try {
      const res = await fetch(`${API_BASE_URL}/procurement/purchase-orders/${encodeURIComponent(poId)}/pdf`, {
        headers: { Authorization: `Bearer ${token}` },
      });
      if (!res.ok) throw new Error(`HTTP ${res.status}`);
      const blob = await res.blob();
      const url = URL.createObjectURL(blob);
      const a = document.createElement("a");
      a.href = url;
      a.download = `${poNumber || "purchase-order"}.pdf`;
      a.click();
      URL.revokeObjectURL(url);
    } catch (err: any) {
      alert(`Could not download PO PDF: ${err.message}`);
    }
  };

  if (loading) return <div className="py-20 text-center text-sm text-[#2C2624]">Loading comparison matrix...</div>;

  if (authRequired) {
    return (
      <div className="max-w-lg mx-auto px-4 py-16">
        <div className="bg-white border-4 border-[#2C2624] p-8 shadow-[4px_4px_0px_#2C2624] text-center space-y-4">
          <h1 className="text-xl font-black uppercase text-[#2C2624]">Builder Sign In Required</h1>
          <p className="text-xs font-bold text-[#2C2624]">
            Sign in with your Builder account to compare supplier quotations and issue Purchase Orders for this RFQ.
          </p>
          <Link
            href={`/auth?role=builder&mode=login&next=${encodeURIComponent(`/portal/builder/rfqs/${rfqId}/compare`)}`}
            className="inline-block px-5 py-2.5 bg-[#B94D24] text-white font-black text-xs uppercase border-2 border-[#2C2624] shadow-[3px_3px_0px_#2C2624]"
          >
            Sign In to Compare &amp; Award &rarr;
          </Link>
        </div>
      </div>
    );
  }

  if (loadError) {
    return (
      <div className="max-w-lg mx-auto px-4 py-16">
        <div className="bg-white border-4 border-[#2C2624] p-8 shadow-[4px_4px_0px_#2C2624] text-center space-y-4">
          <h1 className="text-xl font-black uppercase text-[#2C2624]">Unable to Load Matrix</h1>
          <p className="text-xs font-bold text-[#7D301A]">{loadError}</p>
          <Link
            href="/purchase-management"
            className="inline-block px-4 py-2 bg-[#2C2624] text-white font-black text-xs uppercase border-2 border-[#2C2624]"
          >
            &larr; Back to Purchase Management
          </Link>
        </div>
      </div>
    );
  }

  return (
    <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 py-10 space-y-8">
      <div className="flex justify-between items-center">
        <div>
          <span className="text-xs font-mono font-bold text-[#7D301A] bg-[#FFE1C3] px-2 py-0.5 rounded">
            {data?.rfq_number || rfqId}
          </span>
          <h1 className="text-3xl font-extrabold text-[#2C2624] mt-1">Side-by-Side Quotation Matrix</h1>
          <p className="text-sm text-[#2C2624]">
            Deterministic integer paise comparison across {data?.quotes_count || 0} vendor submissions.
          </p>
        </div>
        <button
          onClick={() => router.push("/portal/builder")}
          className="px-4 py-2 border border-[#2C2624] rounded text-xs font-semibold hover:bg-[#FEF7EC]"
        >
          ← Back to Dashboard
        </button>
      </div>

      {awardSuccess && (
        <div className="p-6 bg-[#FFE1C3] border-2 border-[#2C2624] rounded-2xl text-[#7D301A] flex flex-wrap items-center justify-between gap-4">
          <div className="space-y-1">
            <div className="text-base font-bold">✓ Purchase Order Successfully Generated!</div>
            <div className="text-xs">
              Binding Purchase Order Number: <span className="font-mono font-bold">{awardSuccess.po_number}</span>
            </div>
            <div className="text-xs">
              Committed Total Landed Value: <span className="font-bold">{awardSuccess.total_inr}</span>
            </div>
          </div>
          <div className="flex flex-wrap gap-2">
            <button
              type="button"
              onClick={() => handleDownloadPoPdf(awardSuccess.po_id, awardSuccess.po_number)}
              className="px-4 py-2 bg-[#2C2624] text-white font-bold text-xs rounded-lg hover:bg-[#2C2624]"
            >
              📄 Download PO PDF
            </button>
            <Link
              href="/purchase-management"
              className="px-4 py-2 bg-white border border-[#2C2624] text-[#7D301A] font-bold text-xs rounded-lg hover:bg-[#FFE1C3]"
            >
              Purchase Management &rarr;
            </Link>
          </div>
        </div>
      )}

      {/* Recommendation Banner */}
      {data?.recommendation && (
        <div className="bg-[#FFE1C3] border border-[#2C2624] p-5 rounded-xl flex justify-between items-center">
          <div>
            <span className="text-[10px] font-bold uppercase bg-[#FFE1C3] text-[#7D301A] px-2 py-0.5 rounded">
              Algorithmic Recommendation
            </span>
            <div className="text-base font-bold text-[#2C2624] mt-1">
              Lowest Landed Cost: {data.recommendation.vendor_name} ({data.recommendation.lowest_total_inr})
            </div>
            <p className="text-xs text-[#2C2624] mt-0.5">{data.recommendation.reason}</p>
          </div>
          <button
            onClick={() => handleAward(data.recommendation.recommended_quote_id)}
            className="px-5 py-2.5 bg-[#FFE1C3] text-white font-bold text-xs rounded-lg hover:bg-[#FFE1C3] shadow transition"
          >
            Authorize & Award Winner
          </button>
        </div>
      )}

      {/* Comparison Table */}
      <div className="bg-white rounded-xl border border-[#2C2624] shadow-sm overflow-x-auto">
        <table className="min-w-full divide-y divide-[#2C2624] text-left text-sm">
          <thead className="bg-[#FEF7EC] text-[#2C2624] font-semibold text-xs uppercase">
            <tr>
              <th className="px-6 py-4">Commercial Parameter</th>
              {data?.comparison_matrix?.map((q: any) => (
                <th key={q.quote_id} className="px-6 py-4">
                  <div>{q.vendor_name}</div>
                  <div className="text-[10px] font-normal text-[#2C2624]">
                    {q.vendor_town} • {q.is_verified ? "Verified" : "Directory Listed"}
                  </div>
                </th>
              ))}
            </tr>
          </thead>
          <tbody className="divide-y divide-[#2C2624]">
            <tr>
              <td className="px-6 py-4 font-semibold text-[#2C2624]">Quote Reference</td>
              {data?.comparison_matrix?.map((q: any) => (
                <td key={q.quote_id} className="px-6 py-4 font-mono text-xs text-[#2C2624]">
                  {q.quote_number}
                </td>
              ))}
            </tr>
            <tr>
              <td className="px-6 py-4 font-semibold text-[#2C2624]">Payment Terms</td>
              {data?.comparison_matrix?.map((q: any) => (
                <td key={q.quote_id} className="px-6 py-4 text-xs text-[#2C2624]">
                  {q.payment_terms || "30 days"}
                </td>
              ))}
            </tr>
            <tr>
              <td className="px-6 py-4 font-semibold text-[#2C2624]">Material Subtotal</td>
              {data?.comparison_matrix?.map((q: any) => (
                <td key={q.quote_id} className="px-6 py-4 font-mono text-xs">
                  ₹{(q.subtotal_paise / 100).toLocaleString("en-IN", { minimumFractionDigits: 2 })}
                </td>
              ))}
            </tr>
            <tr>
              <td className="px-6 py-4 font-semibold text-[#2C2624]">GST (18%)</td>
              {data?.comparison_matrix?.map((q: any) => (
                <td key={q.quote_id} className="px-6 py-4 font-mono text-xs">
                  ₹{(q.tax_paise / 100).toLocaleString("en-IN", { minimumFractionDigits: 2 })}
                </td>
              ))}
            </tr>
            <tr>
              <td className="px-6 py-4 font-semibold text-[#2C2624]">Site Delivery Charges</td>
              {data?.comparison_matrix?.map((q: any) => (
                <td key={q.quote_id} className="px-6 py-4 font-mono text-xs">
                  ₹{(q.delivery_paise / 100).toLocaleString("en-IN", { minimumFractionDigits: 2 })}
                </td>
              ))}
            </tr>
            <tr className="bg-[#FFE1C3]/40">
              <td className="px-6 py-4 font-bold text-[#2C2624]">Total Landed Price</td>
              {data?.comparison_matrix?.map((q: any) => (
                <td key={q.quote_id} className="px-6 py-4 font-mono text-base font-black text-[#7D301A]">
                  {q.total_inr}
                </td>
              ))}
            </tr>
            <tr>
              <td className="px-6 py-4 font-semibold text-[#2C2624]">Commercial Action</td>
              {data?.comparison_matrix?.map((q: any) => (
                <td key={q.quote_id} className="px-6 py-4">
                  <button
                    disabled={awardingId === q.quote_id}
                    onClick={() => handleAward(q.quote_id)}
                    className="w-full py-2 bg-[#2C2624] text-white rounded text-xs font-semibold hover:bg-[#2C2624] transition disabled:opacity-50"
                  >
                    {awardingId === q.quote_id ? "Issuing PO..." : "Award Quote & Issue PO"}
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
