"use client";

import React, { useEffect, useState } from "react";
import Link from "next/link";
import { API_BASE_URL, fetchApi } from "@/lib/api";
import RequirementFormView from "@/components/procurement/RequirementFormView";
import PurchaseOrderDetailModal from "@/components/procurement/PurchaseOrderDetailModal";

type FilterView = "all" | "awaiting_quotes" | "quoted" | "orders";

export default function PurchaseManagementPage() {
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [token, setToken] = useState("");
  const [user, setUser] = useState<any>(null);

  const [projects, setProjects] = useState<any[]>([]);
  const [requirements, setRequirements] = useState<any[]>([]);
  const [purchaseOrders, setPurchaseOrders] = useState<any[]>([]);

  const [filterView, setFilterView] = useState<FilterView>("all");
  const [selectedProjectId, setSelectedProjectId] = useState<string>("");
  const [searchTerm, setSearchTerm] = useState<string>("");
  const [copiedId, setCopiedId] = useState<string | null>(null);

  // View Details Modal (exact Screenshot 2 format)
  const [selectedRequirement, setSelectedRequirement] = useState<any>(null);
  const [loadingDetail, setLoadingDetail] = useState(false);
  const [selectedPoId, setSelectedPoId] = useState<string | null>(null);

  const loadData = async (jwt: string) => {
    setLoading(true);
    setError(null);
    try {
      const data: any = await fetchApi("/procurement/purchase-management", {
        headers: { Authorization: `Bearer ${jwt}` },
      });
      setProjects(data.projects || []);
      setRequirements(data.requirements || []);
      setPurchaseOrders(data.purchase_orders || []);
    } catch (err: any) {
      setError(err.message || "Failed to load Purchase Management data.");
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    const storedToken = localStorage.getItem("nb_token") || "";
    const storedUserStr = localStorage.getItem("nb_user");
    if (!storedToken || !storedUserStr) {
      setLoading(false);
      return;
    }
    try {
      const parsedUser = JSON.parse(storedUserStr);
      setToken(storedToken);
      setUser(parsedUser);
      if (parsedUser.org_type === "vendor" && parsedUser.role !== "admin") {
        setLoading(false);
        return;
      }
      loadData(storedToken);
    } catch {
      setLoading(false);
    }
  }, []);

  const openRequirementDetail = async (reqId: string) => {
    setLoadingDetail(true);
    try {
      const detail: any = await fetchApi(`/procurement/requirements/${reqId}`, {
        headers: { Authorization: `Bearer ${token}` },
      });
      setSelectedRequirement(detail);
    } catch (err: any) {
      alert(err.message || "Could not load requirement details.");
    } finally {
      setLoadingDetail(false);
    }
  };

  const handleCopyLink = async (id: string, path: string) => {
    const fullUrl = typeof window !== "undefined" ? `${window.location.origin}${path}` : path;
    try {
      await navigator.clipboard.writeText(fullUrl);
      setCopiedId(id);
      setTimeout(() => setCopiedId(null), 2500);
    } catch {
      alert(`Vendor Form Link: ${fullUrl}`);
    }
  };

  const handleUpdatePoStatus = async (poId: string, status: string) => {
    try {
      await fetchApi(`/procurement/purchase-orders/${poId}/status`, {
        method: "PATCH",
        headers: { Authorization: `Bearer ${token}` },
        body: JSON.stringify({ status }),
      });
      await loadData(token);
    } catch (err: any) {
      alert(err.message || "Failed to update order status.");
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
      alert(err.message || "Could not download Purchase Order PDF.");
    }
  };

  if (loading) {
    return (
      <div className="max-w-7xl mx-auto px-4 py-20 text-center font-black uppercase text-xs">
        Loading Purchase Management Ledger...
      </div>
    );
  }

  if (!token || !user) {
    return (
      <div className="min-h-[70vh] flex items-center justify-center p-6 bg-[#FEF7EC]">
        <div className="max-w-md w-full bg-white border-4 border-[#2C2624] p-8 shadow-[8px_8px_0px_#2C2624] text-center space-y-5">
          <div className="w-14 h-14 bg-[#B94D24] text-white border-2 border-[#2C2624] flex items-center justify-center text-2xl font-black mx-auto">
            📋
          </div>
          <h1 className="text-2xl font-black uppercase text-[#2C2624]">Purchase Management</h1>
          <p className="text-xs font-bold text-[#2C2624]">
            Sign in as a Builder or Platform Admin to track project requirements, vendor quotation links, received quotes, issued Purchase Orders, and supply status.
          </p>
          <Link
            href="/auth?role=builder&mode=login&next=/purchase-management"
            className="block w-full py-3 bg-[#B94D24] text-white font-black text-xs uppercase border-2 border-[#2C2624] shadow-[3px_3px_0px_#2C2624]"
          >
            Sign In to Purchase Management &rarr;
          </Link>
        </div>
      </div>
    );
  }

  if (user.org_type === "vendor" && user.role !== "admin") {
    return (
      <div className="max-w-xl mx-auto px-4 py-16">
        <div className="bg-white border-4 border-[#2C2624] p-8 shadow-[8px_8px_0px_#2C2624] text-center space-y-4">
          <h1 className="text-xl font-black uppercase text-[#2C2624]">Supplier Account Detected</h1>
          <p className="text-xs font-bold text-[#2C2624]">
            Use the Supplier Workspace to view open RFQs and submit quotes.
          </p>
          <Link
            href="/portal/vendor"
            className="inline-block px-5 py-2.5 bg-[#FFE1C3] text-[#2C2624] font-black text-xs uppercase border-2 border-[#2C2624] shadow-[3px_3px_0px_#2C2624]"
          >
            Open Supplier Workspace &rarr;
          </Link>
        </div>
      </div>
    );
  }

  const filteredRequirements = requirements.filter((r) => {
    if (selectedProjectId && r.project_id !== selectedProjectId) return false;
    if (filterView === "awaiting_quotes" && (r.quotes_count || 0) > 0) return false;
    if (filterView === "quoted" && (r.quotes_count || 0) === 0) return false;
    if (searchTerm.trim()) {
      const q = searchTerm.trim().toLowerCase();
      const hay = `${r.requirement_code} ${r.title} ${r.project_name} ${r.project_code} ${r.rfq_number || ""} ${r.delivery_address}`.toLowerCase();
      if (!hay.includes(q)) return false;
    }
    return true;
  });

  const filteredOrders = purchaseOrders.filter((po) => {
    if (selectedProjectId && po.project_id !== selectedProjectId) return false;
    if (searchTerm.trim()) {
      const q = searchTerm.trim().toLowerCase();
      const hay = `${po.po_number} ${po.vendor_name} ${po.project_name} ${po.project_code} ${po.requirement_code || ""}`.toLowerCase();
      if (!hay.includes(q)) return false;
    }
    return true;
  });

  const totalQuotes = requirements.reduce((sum, r) => sum + (r.quotes_count || 0), 0);
  const deliveredCount = purchaseOrders.filter((po) => po.status === "delivered").length;

  return (
    <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 py-8 space-y-8">
      {/* Header */}
      <div className="bg-white border-4 border-[#2C2624] p-6 shadow-[6px_6px_0px_#2C2624] flex flex-col md:flex-row justify-between md:items-center gap-4">
        <div>
          <span className="bg-[#2C2624] text-white px-2.5 py-0.5 text-[10px] font-black uppercase tracking-wider">
            PROCUREMENT &amp; SUPPLY LEDGER
          </span>
          <h1 className="text-2xl sm:text-3xl font-black uppercase tracking-tight text-[#2C2624] mt-1">
            Purchase Management
          </h1>
          <p className="text-xs font-bold text-[#2C2624] mt-0.5">
            Track every project&apos;s requirements, shareable vendor quote links, supplier bids, issued POs, and deliveries supplied.
          </p>
        </div>

        <div className="flex flex-wrap gap-2">
          <Link
            href="/post-requirement"
            className="px-4 py-2.5 bg-[#B94D24] text-white font-black uppercase text-xs border-2 border-[#2C2624] shadow-[3px_3px_0px_#2C2624] hover:translate-x-[1px] hover:translate-y-[1px] transition"
          >
            + Post Requirement
          </Link>
          <button
            type="button"
            onClick={() => loadData(token)}
            className="px-4 py-2.5 bg-white text-[#2C2624] font-black uppercase text-xs border-2 border-[#2C2624] hover:bg-[#FEF7EC]"
          >
            ↻ Refresh
          </button>
        </div>
      </div>

      {error && (
        <div className="p-4 bg-[#B94D24] border-3 border-[#2C2624] text-xs font-black uppercase text-[#7D301A]">
          ⚠️ {error}
        </div>
      )}

      {/* KPI Strip */}
      <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-5 gap-4">
        <div className="bg-white border-3 border-[#2C2624] p-4 shadow-[4px_4px_0px_#2C2624]">
          <span className="text-[10px] font-black uppercase text-[#2C2624]">Projects</span>
          <div className="text-2xl font-black text-[#2C2624] mt-1">{projects.length}</div>
        </div>
        <div className="bg-white border-3 border-[#2C2624] p-4 shadow-[4px_4px_0px_#2C2624]">
          <span className="text-[10px] font-black uppercase text-[#2C2624]">Requirements</span>
          <div className="text-2xl font-black text-[#2C2624] mt-1">{requirements.length}</div>
        </div>
        <div className="bg-white border-3 border-[#2C2624] p-4 shadow-[4px_4px_0px_#2C2624]">
          <span className="text-[10px] font-black uppercase text-[#2C2624]">Vendor Quotes Received</span>
          <div className="text-2xl font-black text-[#B94D24] mt-1">{totalQuotes}</div>
        </div>
        <div className="bg-white border-3 border-[#2C2624] p-4 shadow-[4px_4px_0px_#2C2624]">
          <span className="text-[10px] font-black uppercase text-[#2C2624]">Purchase Orders Issued</span>
          <div className="text-2xl font-black text-[#2C2624] mt-1">{purchaseOrders.length}</div>
        </div>
        <div className="bg-white border-3 border-[#2C2624] p-4 shadow-[4px_4px_0px_#2C2624]">
          <span className="text-[10px] font-black uppercase text-[#2C2624]">Orders Supplied</span>
          <div className="text-2xl font-black text-[#7D301A] mt-1">{deliveredCount}</div>
        </div>
      </div>

      {/* Filters Bar */}
      <div className="bg-white border-3 border-[#2C2624] p-4 shadow-[4px_4px_0px_#2C2624] flex flex-col lg:flex-row gap-3 justify-between items-stretch lg:items-center">
        <div className="flex flex-wrap gap-2">
          {[
            { id: "all", label: "All Records" },
            { id: "awaiting_quotes", label: "Awaiting Quotes" },
            { id: "quoted", label: "Quotes Received" },
            { id: "orders", label: `Purchase Orders (${purchaseOrders.length})` },
          ].map((tab) => (
            <button
              key={tab.id}
              type="button"
              onClick={() => setFilterView(tab.id as FilterView)}
              className={`px-3 py-1.5 text-xs font-black uppercase border-2 border-[#2C2624] transition ${
                filterView === tab.id
                  ? "bg-[#2C2624] text-white shadow-[2px_2px_0px_#B94D24]"
                  : "bg-white text-[#2C2624] hover:bg-[#FEF7EC]"
              }`}
            >
              {tab.label}
            </button>
          ))}
        </div>

        <div className="flex flex-col sm:flex-row gap-2">
          <select
            value={selectedProjectId}
            onChange={(e) => setSelectedProjectId(e.target.value)}
            className="bg-white border-2 border-[#2C2624] px-3 py-1.5 text-xs font-bold text-[#2C2624]"
          >
            <option value="">All Projects ({projects.length})</option>
            {projects.map((p) => (
              <option key={p.id} value={p.id}>
                [{p.project_code}] {p.name}
              </option>
            ))}
          </select>

          <input
            type="text"
            value={searchTerm}
            onChange={(e) => setSearchTerm(e.target.value)}
            placeholder="Search ID, project, material, supplier..."
            className="bg-white border-2 border-[#2C2624] px-3 py-1.5 text-xs font-bold text-[#2C2624] min-w-[240px]"
          />
        </div>
      </div>

      {/* Section 1: Purchase Requirements & Vendor Quote Links */}
      {filterView !== "orders" && (
        <div className="space-y-4">
          <div className="flex justify-between items-center border-b-3 border-[#2C2624] pb-2">
            <h2 className="text-lg font-black uppercase text-[#2C2624]">
              Projects, Requirements &amp; Vendor Quote Links ({filteredRequirements.length})
            </h2>
          </div>

          {filteredRequirements.length === 0 ? (
            <div className="bg-white border-4 border-[#2C2624] p-8 text-center shadow-[6px_6px_0px_#2C2624] space-y-3">
              <p className="text-sm font-black uppercase text-[#2C2624]">No Purchase Requirements Found</p>
              <p className="text-xs font-bold text-[#2C2624]">
                Create a purchase requirement to automatically generate a shareable vendor quotation form link.
              </p>
              <Link
                href="/post-requirement"
                className="inline-block px-4 py-2 bg-[#B94D24] text-white font-black text-xs uppercase border-2 border-[#2C2624]"
              >
                + Post First Requirement
              </Link>
            </div>
          ) : (
            <div className="space-y-4">
              {filteredRequirements.map((req) => (
                <div
                  key={req.id}
                  className="bg-white border-3 border-[#2C2624] p-5 shadow-[4px_4px_0px_#2C2624] space-y-3"
                >
                  <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-4">
                    <div className="space-y-1">
                      <div className="flex flex-wrap items-center gap-2">
                        <span className="font-mono text-xs font-black bg-[#2C2624] text-white px-2 py-0.5">
                          {req.requirement_code}
                        </span>
                        {req.rfq_number && (
                          <span className="font-mono text-xs font-black bg-[#B94D24] text-white px-2 py-0.5 border border-[#2C2624]">
                            {req.rfq_number}
                          </span>
                        )}
                        {req.project_code && (
                          <span className="font-mono text-[10px] font-black bg-[#FEF7EC] border border-[#2C2624] px-2 py-0.5">
                            PROJECT: {req.project_code}
                          </span>
                        )}
                        <span className="text-[10px] font-black uppercase px-2 py-0.5 border border-[#2C2624] bg-white">
                          {req.quotes_count > 0 ? `${req.quotes_count} QUOTE(S) RECEIVED` : req.status}
                        </span>
                      </div>

                      <h3 className="text-base font-black uppercase text-[#2C2624]">{req.title}</h3>
                      <div className="text-xs font-bold text-[#2C2624] uppercase">
                        Project: {req.project_name} &bull; {req.items_count} Material Item(s) &bull; Delivery:{" "}
                        {req.delivery_date ? String(req.delivery_date).split("T")[0] : "Open schedule"}
                      </div>
                      <div className="text-[11px] font-bold text-[#2C2624]">📍 {req.delivery_address}</div>
                    </div>

                    <div className="flex flex-wrap items-center gap-2">
                      <button
                        type="button"
                        onClick={() => openRequirementDetail(req.id)}
                        disabled={loadingDetail}
                        className="px-3 py-2 bg-white text-[#2C2624] font-black uppercase text-xs border-2 border-[#2C2624] hover:bg-[#2C2624] hover:text-white transition"
                      >
                        View Details
                      </button>

                      <button
                        type="button"
                        onClick={() => handleCopyLink(req.id, req.vendor_form_path)}
                        className="px-3 py-2 bg-[#B94D24] text-white font-black uppercase text-xs border-2 border-[#2C2624] shadow-[2px_2px_0px_#2C2624]"
                      >
                        {copiedId === req.id ? "✓ Link Copied!" : "📋 Copy Vendor Form Link"}
                      </button>

                      <Link
                        href={req.vendor_form_path}
                        target="_blank"
                        className="px-3 py-2 bg-white text-[#2C2624] font-black uppercase text-xs border-2 border-[#2C2624] hover:bg-[#FEF7EC]"
                      >
                        🔗 Open Vendor Form
                      </Link>

                      {req.rfq_id && (
                        <Link
                          href={`/portal/builder/rfqs/${req.rfq_id}/compare`}
                          className="px-3 py-2 bg-[#2C2624] text-white font-black uppercase text-xs border-2 border-[#2C2624] hover:bg-[#B94D24] hover:text-white transition"
                        >
                          ⚖️ Quotes ({req.quotes_count || 0}) &rarr;
                        </Link>
                      )}
                    </div>
                  </div>

                  {/* Inline Quotes Submitted Preview */}
                  {Array.isArray(req.quotes) && req.quotes.length > 0 && (
                    <div className="pt-3 border-t-2 border-[#2C2624] grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-2">
                      {req.quotes.map((q: any) => (
                        <div
                          key={q.id}
                          className="p-2.5 border-2 border-[#2C2624] bg-[#FEF7EC] flex items-center justify-between text-xs"
                        >
                          <div>
                            <div className="font-black text-[#2C2624] uppercase">{q.vendor_name}</div>
                            <div className="text-[10px] font-mono text-[#2C2624]">
                              {q.quote_number} &bull; {q.vendor_town || "Kanyakumari"}
                            </div>
                          </div>
                          <div className="text-right">
                            <div className="font-mono font-black text-[#2C2624]">{q.total_inr}</div>
                            <span
                              className={`text-[9px] font-black uppercase px-1.5 py-0.5 border border-[#2C2624] ${
                                q.status === "awarded" ? "bg-[#FFE1C3] text-[#2C2624]" : "bg-white text-[#2C2624]"
                              }`}
                            >
                              {q.status}
                            </span>
                          </div>
                        </div>
                      ))}
                    </div>
                  )}
                </div>
              ))}
            </div>
          )}
        </div>
      )}

      {/* Section 2: Issued Purchase Orders & Supply Tracking */}
      <div className="space-y-4">
        <div className="flex justify-between items-center border-b-3 border-[#2C2624] pb-2">
          <h2 className="text-lg font-black uppercase text-[#2C2624]">
            Purchase Orders &amp; Supplied Status ({filteredOrders.length})
          </h2>
        </div>

        {filteredOrders.length === 0 ? (
          <div className="bg-white border-3 border-[#2C2624] p-6 text-center shadow-[4px_4px_0px_#2C2624] text-xs font-bold uppercase text-[#2C2624]">
            No Purchase Orders issued yet. Once vendors submit quotes via the form link, compare quotes and authorize an award to issue a PO.
          </div>
        ) : (
          <div className="space-y-3">
            {filteredOrders.map((po) => (
              <div
                key={po.id}
                className="bg-white border-3 border-[#2C2624] p-5 shadow-[4px_4px_0px_#2C2624] flex flex-col lg:flex-row lg:items-center justify-between gap-4"
              >
                <div className="space-y-1">
                  <div className="flex flex-wrap items-center gap-2">
                    <span className="font-mono text-xs font-black bg-[#2C2624] text-white px-2 py-0.5">
                      {po.po_number}
                    </span>
                    <span
                      className={`text-[10px] font-black uppercase px-2 py-0.5 border border-[#2C2624] ${
                        po.status === "delivered"
                          ? "bg-[#FFE1C3] text-[#2C2624]"
                          : "bg-[#B94D24] text-white"
                      }`}
                    >
                      {po.status === "delivered" ? "✓ SUPPLIED / DELIVERED" : po.status}
                    </span>
                    {po.project_code && (
                      <span className="font-mono text-[10px] font-black bg-[#FEF7EC] border border-[#2C2624] px-2 py-0.5">
                        PROJECT: {po.project_code}
                      </span>
                    )}
                    {po.requirement_code && (
                      <span className="font-mono text-[10px] font-black bg-white border border-[#2C2624] px-2 py-0.5">
                        REQ: {po.requirement_code}
                      </span>
                    )}
                  </div>

                  <h3 className="text-base font-black uppercase text-[#2C2624]">
                    Supplied By: {po.vendor_name}
                    {po.vendor_town ? ` (${po.vendor_town})` : ""}
                  </h3>
                  <div className="text-xs font-bold text-[#2C2624] uppercase">
                    Project: {po.project_name}
                    {po.requirement_title ? ` • ${po.requirement_title}` : ""} &bull; Value:{" "}
                    <span className="font-mono font-black text-[#2C2624]">{po.total_inr}</span>
                  </div>
                  <div className="text-[11px] font-bold text-[#2C2624]">
                    📍 {po.delivery_address} &bull; Issued: {po.created_at ? po.created_at.split("T")[0] : ""}
                  </div>
                </div>

                <div className="flex flex-wrap items-center gap-2">
                  <button
                    type="button"
                    onClick={() => setSelectedPoId(po.id)}
                    className="px-3 py-1.5 bg-[#FFE1C3] text-[#2C2624] font-black uppercase text-xs border-2 border-[#2C2624] shadow-[2px_2px_0px_#2C2624]"
                  >
                    Manage GRN / Invoices / Payments
                  </button>
                  <button
                    type="button"
                    onClick={() => handleDownloadPoPdf(po.id, po.po_number)}
                    className="px-3 py-1.5 bg-[#2C2624] text-white font-black uppercase text-xs border-2 border-[#2C2624] hover:bg-[#B94D24] hover:text-white transition"
                  >
                    📄 Download PO PDF
                  </button>
                  {po.status !== "delivered" && (
                    <>
                      {po.status === "issued" && (
                        <button
                          type="button"
                          onClick={() => handleUpdatePoStatus(po.id, "acknowledged")}
                          className="px-3 py-1.5 bg-white text-[#2C2624] font-black uppercase text-xs border-2 border-[#2C2624] hover:bg-[#FEF7EC]"
                        >
                          Mark Acknowledged
                        </button>
                      )}
                      <button
                        type="button"
                        onClick={() => handleUpdatePoStatus(po.id, "delivered")}
                        className="px-3 py-1.5 bg-[#FFE1C3] text-[#2C2624] font-black uppercase text-xs border-2 border-[#2C2624] shadow-[2px_2px_0px_#2C2624]"
                      >
                        ✓ Mark Supplied / Delivered
                      </button>
                    </>
                  )}
                </div>
              </div>
            ))}
          </div>
        )}
      </div>

      {/* View Details Modal in EXACT Screenshot 2 Format */}
      {selectedRequirement && (
        <div className="fixed inset-0 z-50 bg-[#2C2624]/70 flex items-center justify-center p-4">
          <div className="max-w-4xl w-full max-h-[92vh] overflow-y-auto">
            <RequirementFormView
              mode="view"
              token={token}
              requirementData={selectedRequirement}
              onClose={() => setSelectedRequirement(null)}
            />
          </div>
        </div>
      )}
      {selectedPoId && token && (
        <PurchaseOrderDetailModal
          poId={selectedPoId}
          token={token}
          roleMode="builder"
          onClose={() => setSelectedPoId(null)}
          onUpdated={() => loadData(token)}
        />
      )}
    </div>
  );
}
