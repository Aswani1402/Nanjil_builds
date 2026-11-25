"use client";

import React, { useState, useEffect } from "react";
import { fetchApi } from "@/lib/api";

export default function AdminConsolePage() {
  const [overview, setOverview] = useState<any>(null);
  const [verifications, setVerifications] = useState<any[]>([]);
  const [auditLogs, setAuditLogs] = useState<any[]>([]);
  const [adminToken, setAdminToken] = useState<string>("");
  const [isLoggedIn, setIsLoggedIn] = useState<boolean>(false);

  const handleAdminLogin = async () => {
    try {
      const formData = new URLSearchParams();
      formData.append("username", "admin@nanjilbuilds.in");
      formData.append("password", "Admin@Nanjil2026");

      const res = await fetch("http://127.0.0.1:8000/api/v1/auth/login", {
        method: "POST",
        headers: { "Content-Type": "application/x-www-form-urlencoded" },
        body: formData.toString(),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.detail);

      setAdminToken(data.access_token);
      setIsLoggedIn(true);

      const authHeaders = { Authorization: `Bearer ${data.access_token}` };
      const ov = await fetchApi("/admin/overview", { headers: authHeaders });
      setOverview(ov);

      const verifs: any = await fetchApi("/admin/verifications", { headers: authHeaders });
      setVerifications(verifs);

      const logs: any = await fetchApi("/admin/audit-logs", { headers: authHeaders });
      setAuditLogs(logs);
    } catch (err: any) {
      alert(`Admin sign-in failed: ${err.message}`);
    }
  };

  const handleReview = async (id: string, decision: "approve" | "reject") => {
    try {
      await fetchApi(`/admin/verifications/${id}/review`, {
        method: "POST",
        headers: { Authorization: `Bearer ${adminToken}` },
        body: JSON.stringify({ decision, notes: `Reviewed by admin: ${decision}` }),
      });
      alert(`Verification ${decision}d.`);
      handleAdminLogin();
    } catch (err: any) {
      alert(`Review action failed: ${err.message}`);
    }
  };

  return (
    <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 py-10 space-y-8">
      <div className="flex justify-between items-center">
        <div>
          <h1 className="text-3xl font-extrabold text-slate-900">Platform Admin Console</h1>
          <p className="text-sm text-slate-500 mt-1">
            Governance, vendor verification queues, launch metrics, and tamper-evident audit logs.
          </p>
        </div>
        {!isLoggedIn ? (
          <button
            onClick={handleAdminLogin}
            className="px-4 py-2 bg-slate-900 text-white rounded text-xs font-semibold hover:bg-slate-800"
          >
            Authenticate as System Admin
          </button>
        ) : (
          <span className="text-xs font-semibold text-emerald-700 bg-emerald-50 px-3 py-1 rounded-full border border-emerald-200">
            ✓ Admin Session Active
          </span>
        )}
      </div>

      {overview && (
        <div className="grid grid-cols-1 sm:grid-cols-3 gap-6">
          <div className="bg-white p-6 rounded-xl border border-slate-200 shadow-sm space-y-2">
            <h3 className="text-xs font-semibold text-slate-500 uppercase">Materials Catalogue</h3>
            <div className="text-3xl font-bold text-slate-900">{overview.catalogue.materials}</div>
            <p className="text-xs text-slate-500">
              Across {overview.catalogue.categories} categories & {overview.catalogue.subcategories} subcategories
            </p>
          </div>
          <div className="bg-white p-6 rounded-xl border border-slate-200 shadow-sm space-y-2">
            <h3 className="text-xs font-semibold text-slate-500 uppercase">Vendor Directory</h3>
            <div className="text-3xl font-bold text-amber-600">{overview.vendors.total_directory_records}</div>
            <p className="text-xs text-slate-500">
              {overview.vendors.verified_records} verified • {overview.vendors.pending_claims} pending claims
            </p>
          </div>
          <div className="bg-white p-6 rounded-xl border border-slate-200 shadow-sm space-y-2">
            <h3 className="text-xs font-semibold text-slate-500 uppercase">Procurement Volume</h3>
            <div className="text-3xl font-bold text-emerald-600">{overview.procurement.purchase_orders}</div>
            <p className="text-xs text-slate-500">
              {overview.procurement.rfqs} RFQs dispatched • {overview.procurement.quotes} quotations received
            </p>
          </div>
        </div>
      )}

      {/* Verification Review Queue */}
      <div className="bg-white rounded-xl border border-slate-200 shadow-sm overflow-hidden">
        <div className="px-6 py-4 border-b border-slate-200 flex justify-between items-center bg-slate-50">
          <h3 className="text-sm font-bold text-slate-900">Vendor Claim & Verification Queue</h3>
          <span className="text-xs text-slate-500">{verifications.length} Items</span>
        </div>
        <div className="divide-y divide-slate-200">
          {verifications.length === 0 ? (
            <div className="p-8 text-center text-xs text-slate-500">
              No pending vendor verification requests in queue.
            </div>
          ) : (
            verifications.map((v) => (
              <div key={v.id} className="p-6 flex justify-between items-center hover:bg-slate-50">
                <div className="space-y-1">
                  <span className="font-bold text-slate-900 text-sm">{v.vendor_name}</span>
                  <div className="text-xs text-slate-500">
                    Doc Type: <span className="font-mono">{v.document_type || "Self-Claim"}</span>
                  </div>
                </div>
                <div className="flex space-x-2">
                  <button
                    onClick={() => handleReview(v.id, "approve")}
                    className="px-3 py-1 bg-emerald-600 text-white rounded text-xs font-semibold hover:bg-emerald-700"
                  >
                    Approve
                  </button>
                  <button
                    onClick={() => handleReview(v.id, "reject")}
                    className="px-3 py-1 bg-red-600 text-white rounded text-xs font-semibold hover:bg-red-700"
                  >
                    Reject
                  </button>
                </div>
              </div>
            ))
          )}
        </div>
      </div>

      {/* Audit Trail */}
      <div className="bg-white rounded-xl border border-slate-200 shadow-sm overflow-hidden">
        <div className="px-6 py-4 border-b border-slate-200 bg-slate-50">
          <h3 className="text-sm font-bold text-slate-900">System Audit Trail</h3>
        </div>
        <div className="overflow-x-auto">
          <table className="min-w-full divide-y divide-slate-200 text-left text-xs">
            <thead className="bg-slate-50 text-slate-600 font-semibold uppercase">
              <tr>
                <th className="px-6 py-3">Timestamp</th>
                <th className="px-6 py-3">Action</th>
                <th className="px-6 py-3">Entity Type</th>
                <th className="px-6 py-3">Entity ID</th>
                <th className="px-6 py-3">Details</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-200">
              {auditLogs.slice(0, 15).map((log) => (
                <tr key={log.id} className="hover:bg-slate-50">
                  <td className="px-6 py-3 font-mono text-slate-500">{log.created_at}</td>
                  <td className="px-6 py-3 font-semibold text-slate-800">{log.action}</td>
                  <td className="px-6 py-3">{log.entity_type}</td>
                  <td className="px-6 py-3 font-mono text-slate-500">{log.entity_id}</td>
                  <td className="px-6 py-3 text-slate-500 max-w-xs truncate">{log.details}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </div>
    </div>
  );
}
