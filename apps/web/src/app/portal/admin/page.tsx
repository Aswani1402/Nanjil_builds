"use client";

import React, { useState, useEffect } from "react";
import Link from "next/link";
import { fetchApi } from "@/lib/api";

type AdminTab = "overview" | "vendors" | "builders" | "materials" | "audit_logs";

export default function AdminConsolePage() {
  const [activeTab, setActiveTab] = useState<AdminTab>("overview");
  const [overview, setOverview] = useState<any>(null);
  const [verifications, setVerifications] = useState<any[]>([]);
  const [auditLogs, setAuditLogs] = useState<any[]>([]);
  const [vendorsList, setVendorsList] = useState<any[]>([]);
  const [buildersList, setBuildersList] = useState<any[]>([]);
  const [categoriesList, setCategoriesList] = useState<any[]>([]);
  const [adminToken, setAdminToken] = useState<string>("");
  const [isLoggedIn, setIsLoggedIn] = useState<boolean>(false);
  const [loading, setLoading] = useState<boolean>(true);

  // Secure login state
  const [email, setEmail] = useState("admin");
  const [password, setPassword] = useState("admin");
  const [loginError, setLoginError] = useState<string | null>(null);
  const [isSubmitting, setIsSubmitting] = useState(false);

  // Add Material Form State
  const [newMatName, setNewMatName] = useState("");
  const [newMatCatId, setNewMatCatId] = useState("");
  const [newMatUnit, setNewMatUnit] = useState("Unit");
  const [newMatSpec, setNewMatSpec] = useState("");
  const [addMatSuccess, setAddMatSuccess] = useState<string | null>(null);
  const [addMatError, setAddMatError] = useState<string | null>(null);
  const [isAddingMat, setIsAddingMat] = useState(false);

  const loadAdminData = async (token: string) => {
    try {
      const authHeaders = { Authorization: `Bearer ${token}` };
      const [ov, verifs, logs, vends, blds, cats] = await Promise.all([
        fetchApi<any>("/admin/overview", { headers: authHeaders }).catch(() => null),
        fetchApi<any>("/admin/verifications", { headers: authHeaders }).catch(() => []),
        fetchApi<any>("/admin/audit-logs", { headers: authHeaders }).catch(() => []),
        fetchApi<any>("/admin/vendors?limit=100", { headers: authHeaders }).catch(() => ({ vendors: [] })),
        fetchApi<any>("/admin/builders", { headers: authHeaders }).catch(() => []),
        fetchApi<any>("/catalogue/categories").catch(() => []),
      ]);

      setOverview(ov);
      setVerifications(verifs || []);
      setAuditLogs(logs || []);
      setVendorsList(vends?.vendors || []);
      setBuildersList(blds || []);
      setCategoriesList(cats || []);
      if (cats && cats.length > 0 && !newMatCatId) {
        setNewMatCatId(cats[0].id);
      }

      setIsLoggedIn(true);
      setAdminToken(token);
    } catch (err: any) {
      console.error("Error loading admin data:", err);
      setIsLoggedIn(false);
      setAdminToken("");
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    try {
      const token = localStorage.getItem("nb_token");
      const userStr = localStorage.getItem("nb_user");
      if (token && userStr) {
        const user = JSON.parse(userStr);
        if (user.role === "admin") {
          loadAdminData(token);
          return;
        }
      }
    } catch (e) {
      console.error(e);
    }
    setLoading(false);
  }, []);

  const handleAdminLoginSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setLoginError(null);
    setIsSubmitting(true);

    try {
      const formData = new URLSearchParams();
      formData.append("username", email.trim());
      formData.append("password", password);

      const res = await fetchApi<any>("/auth/login", {
        method: "POST",
        headers: { "Content-Type": "application/x-www-form-urlencoded" },
        body: formData.toString(),
      });

      if (res.role !== "admin") {
        throw new Error("Access Denied: This console is strictly reserved for authorized platform administrators.");
      }

      localStorage.setItem("nb_token", res.access_token);
      localStorage.setItem("nb_user", JSON.stringify(res));
      await loadAdminData(res.access_token);
    } catch (err: any) {
      setLoginError(err.message || "Admin authentication failed");
    } finally {
      setIsSubmitting(false);
    }
  };

  const handleToggleVerifyVendor = async (vendorId: string) => {
    try {
      const res: any = await fetchApi(`/admin/vendors/${vendorId}/toggle-verify`, {
        method: "POST",
        headers: { Authorization: `Bearer ${adminToken}` },
      });
      setVendorsList((prev) =>
        prev.map((v) => (v.id === vendorId ? { ...v, is_verified: res.is_verified, verification_status: res.verification_status } : v))
      );
    } catch (err: any) {
      alert(`Error toggling vendor verification: ${err.message}`);
    }
  };

  const handleAddMaterial = async (e: React.FormEvent) => {
    e.preventDefault();
    setAddMatSuccess(null);
    setAddMatError(null);
    if (!newMatName.trim()) {
      setAddMatError("Material name is required");
      return;
    }
    setIsAddingMat(true);
    try {
      const res: any = await fetchApi("/admin/materials", {
        method: "POST",
        headers: { Authorization: `Bearer ${adminToken}` },
        body: JSON.stringify({
          name: newMatName.trim(),
          category_id: newMatCatId,
          unit: newMatUnit.trim() || "Unit",
          spec: newMatSpec.trim() || null,
        }),
      });
      setAddMatSuccess(`Material "${res.name}" successfully added to the platform catalogue!`);
      setNewMatName("");
      setNewMatSpec("");
      // Refresh overview
      const ov = await fetchApi("/admin/overview", { headers: { Authorization: `Bearer ${adminToken}` } });
      setOverview(ov);
    } catch (err: any) {
      setAddMatError(err.message || "Failed to add material");
    } finally {
      setIsAddingMat(false);
    }
  };

  const handleAdminSignOut = () => {
    localStorage.removeItem("nb_token");
    localStorage.removeItem("nb_user");
    setIsLoggedIn(false);
    setAdminToken("");
    setOverview(null);
  };

  if (loading) {
    return (
      <div className="max-w-7xl mx-auto px-4 py-20 text-center font-black uppercase text-sm">
        Verifying administrative authorization...
      </div>
    );
  }

  if (!isLoggedIn) {
    return (
      <div className="max-w-md mx-auto px-4 py-16">
        <div className="bg-white border-4 border-black shadow-[8px_8px_0px_#000] p-6 sm:p-8">
          <div className="text-center mb-6">
            <span className="bg-black text-white px-2.5 py-1 text-xs font-black uppercase tracking-wider border border-black mb-2 inline-block">
              RESTRICTED ACCESS
            </span>
            <h1 className="text-2xl font-black uppercase text-black tracking-tight">
              Platform Admin Console
            </h1>
            <p className="text-xs font-bold text-slate-600 mt-1">
              Authorized personnel only. Enter admin credentials below.
            </p>
          </div>

          {loginError && (
            <div className="mb-4 p-3 bg-rose-50 border-2 border-black text-xs font-black text-rose-800">
              ⚠️ {loginError}
            </div>
          )}

          <form onSubmit={handleAdminLoginSubmit} className="space-y-4">
            <div>
              <label className="block text-xs font-black uppercase tracking-wider text-black mb-1">
                Admin Username or Email
              </label>
              <input
                type="text"
                required
                value={email}
                onChange={(e) => setEmail(e.target.value)}
                placeholder="admin or admin@nanjilbuilds.in"
                className="w-full p-2.5 text-xs font-bold border-2 border-black shadow-[2px_2px_0px_#000] focus:outline-none focus:ring-2 focus:ring-[#FF5500]"
              />
            </div>

            <div>
              <label className="block text-xs font-black uppercase tracking-wider text-black mb-1">
                Password
              </label>
              <input
                type="password"
                required
                value={password}
                onChange={(e) => setPassword(e.target.value)}
                placeholder="admin"
                className="w-full p-2.5 text-xs font-bold border-2 border-black shadow-[2px_2px_0px_#000] focus:outline-none focus:ring-2 focus:ring-[#FF5500]"
              />
            </div>

            <button
              type="submit"
              disabled={isSubmitting}
              className="w-full py-2.5 px-4 bg-black hover:bg-neutral-900 text-white font-black text-xs uppercase tracking-wider border-2 border-black shadow-[3px_3px_0px_#000] active:translate-x-[1px] active:translate-y-[1px] active:shadow-none transition"
            >
              {isSubmitting ? "Authenticating..." : "Sign In to Admin Console →"}
            </button>
          </form>
        </div>
      </div>
    );
  }

  return (
    <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 py-10 space-y-8 animate-in fade-in duration-150">
      {/* Header */}
      <div className="bg-white border-4 border-black p-6 shadow-[6px_6px_0px_#000] flex flex-col md:flex-row justify-between md:items-center gap-4">
        <div>
          <div className="inline-block bg-[#00E5FF] text-black px-2 py-0.5 text-xs font-black uppercase tracking-wider border border-black mb-1">
            GOVERNANCE & SYSTEM OPERATIONS
          </div>
          <h1 className="text-2xl sm:text-3xl font-black uppercase tracking-tight text-black">
            Platform Admin Console
          </h1>
          <p className="text-xs font-bold text-slate-600">
            Kanyakumari District B2B Construction Marketplace &bull; Full Catalog & User Oversight
          </p>
        </div>

        {/* Multi-Portal View Switcher Buttons for Admin */}
        <div className="flex flex-wrap items-center gap-2 sm:gap-3">
          <Link
            href="/portal/builder"
            className="inline-flex items-center gap-1.5 px-3.5 py-2 bg-[#FF5500] text-black font-black text-xs uppercase border-2 border-black shadow-[3px_3px_0px_#000] hover:translate-x-[1px] hover:translate-y-[1px] transition"
          >
            <span>🏗️</span>
            <span>Open Builder Portal &rarr;</span>
          </Link>
          <Link
            href="/portal/vendor"
            className="inline-flex items-center gap-1.5 px-3.5 py-2 bg-[#00E5FF] text-black font-black text-xs uppercase border-2 border-black shadow-[3px_3px_0px_#000] hover:translate-x-[1px] hover:translate-y-[1px] transition"
          >
            <span>🚛</span>
            <span>Open Supplier Portal &rarr;</span>
          </Link>
          <button
            onClick={handleAdminSignOut}
            className="px-3.5 py-2 text-xs font-black uppercase bg-white hover:bg-rose-50 text-rose-700 border-2 border-black shadow-[2px_2px_0px_#000]"
          >
            Sign Out
          </button>
        </div>
      </div>

      {/* Admin Navigation Tabs */}
      <div className="flex flex-wrap gap-2 border-b-4 border-black pb-3">
        {[
          { id: "overview", label: "📊 Overview & Metrics" },
          { id: "vendors", label: `🚛 Vendors Directory (${vendorsList.length})` },
          { id: "builders", label: `🏗️ Builders (${buildersList.length})` },
          { id: "materials", label: "📦 Add / Manage Material" },
          { id: "audit_logs", label: `📋 System Logs (${auditLogs.length})` },
        ].map((tab) => (
          <button
            key={tab.id}
            onClick={() => setActiveTab(tab.id as AdminTab)}
            className={`px-4 py-2.5 text-xs font-black uppercase tracking-wider border-2 border-black transition-all ${
              activeTab === tab.id
                ? "bg-black text-white shadow-[4px_4px_0px_#FF5500] -translate-y-0.5"
                : "bg-white text-black hover:bg-slate-100 shadow-[2px_2px_0px_#000]"
            }`}
          >
            {tab.label}
          </button>
        ))}
      </div>

      {/* TAB 1: OVERVIEW */}
      {activeTab === "overview" && overview && (
        <div className="space-y-6">
          <div className="grid grid-cols-1 sm:grid-cols-3 gap-6">
            <div className="bg-white p-6 border-4 border-black shadow-[6px_6px_0px_#000] space-y-2">
              <h3 className="text-xs font-black text-slate-600 uppercase tracking-wider">Materials Catalogue</h3>
              <div className="text-4xl font-black text-black">{overview.catalogue.materials}</div>
              <p className="text-xs font-bold text-slate-600">
                Across {overview.catalogue.categories} categories & {overview.catalogue.subcategories} subcategories
              </p>
            </div>

            <div className="bg-white p-6 border-4 border-black shadow-[6px_6px_0px_#000] space-y-2">
              <h3 className="text-xs font-black text-slate-600 uppercase tracking-wider">Local Supplier Network</h3>
              <div className="text-4xl font-black text-[#FF5500]">{overview.vendors.total_directory_records}</div>
              <p className="text-xs font-bold text-slate-600">
                {overview.vendors.verified_records} verified suppliers in Kanyakumari
              </p>
            </div>

            <div className="bg-white p-6 border-4 border-black shadow-[6px_6px_0px_#000] space-y-2">
              <h3 className="text-xs font-black text-slate-600 uppercase tracking-wider">Procurement Activity</h3>
              <div className="text-4xl font-black text-black">{overview.procurement.purchase_orders}</div>
              <p className="text-xs font-bold text-slate-600">
                {overview.procurement.rfqs} RFQs &bull; {overview.procurement.quotes} quotations received
              </p>
            </div>
          </div>

          <div className="bg-amber-50 p-6 border-4 border-black shadow-[6px_6px_0px_#000]">
            <h3 className="text-sm font-black uppercase text-black mb-2">⚡ Quick Administrative Actions</h3>
            <p className="text-xs text-slate-700 font-bold mb-4">
              As Super Administrator, you have unrestricted access to inspect both the Builder and Vendor portals in real-time, test requisition flows, verify local merchants, and expand the materials catalogue.
            </p>
            <div className="flex flex-wrap gap-3">
              <Link href="/portal/builder" className="px-4 py-2 bg-black text-white text-xs font-black uppercase border-2 border-black hover:bg-neutral-800">
                🏗️ Test Post Requirement &amp; Projects &rarr;
              </Link>
              <Link href="/portal/vendor" className="px-4 py-2 bg-[#FF5500] text-black text-xs font-black uppercase border-2 border-black hover:opacity-90">
                🚛 Test Supplier Quotation Submission &rarr;
              </Link>
              <button onClick={() => setActiveTab("materials")} className="px-4 py-2 bg-white text-black text-xs font-black uppercase border-2 border-black hover:bg-slate-100">
                ➕ Add New Material to Catalogue &rarr;
              </button>
            </div>
          </div>
        </div>
      )}

      {/* TAB 2: VENDORS DIRECTORY & VERIFICATION */}
      {activeTab === "vendors" && (
        <div className="bg-white border-4 border-black shadow-[6px_6px_0px_#000] overflow-hidden space-y-4 p-6">
          <div className="flex justify-between items-center border-b-2 border-black pb-3">
            <div>
              <h3 className="text-base font-black uppercase text-black">Local Supplier Directory &amp; Verification</h3>
              <p className="text-xs text-slate-600 font-bold">Manage vendor verification status across Kanyakumari District towns</p>
            </div>
            <span className="text-xs font-black bg-[#FF5500] text-black px-2.5 py-1 border-2 border-black">
              Total: {vendorsList.length}
            </span>
          </div>

          <div className="overflow-x-auto max-h-[500px]">
            <table className="min-w-full divide-y-2 divide-black text-left text-xs">
              <thead className="bg-slate-100 text-black font-black uppercase tracking-wider sticky top-0">
                <tr>
                  <th className="px-4 py-2.5 border-r border-black">Supplier Name</th>
                  <th className="px-4 py-2.5 border-r border-black">Town</th>
                  <th className="px-4 py-2.5 border-r border-black">Phone</th>
                  <th className="px-4 py-2.5 border-r border-black">Status</th>
                  <th className="px-4 py-2.5 text-right">Verification Action</th>
                </tr>
              </thead>
              <tbody className="divide-y border-black font-bold text-black">
                {vendorsList.map((v) => (
                  <tr key={v.id} className="hover:bg-slate-50">
                    <td className="px-4 py-3 font-black border-r border-slate-200">{v.name}</td>
                    <td className="px-4 py-3 border-r border-slate-200">{v.town}</td>
                    <td className="px-4 py-3 font-mono border-r border-slate-200">{v.phone || "—"}</td>
                    <td className="px-4 py-3 border-r border-slate-200">
                      <span className={`px-2 py-0.5 border text-[11px] font-black ${
                        v.is_verified ? "bg-emerald-100 text-emerald-800 border-emerald-600" : "bg-amber-100 text-amber-800 border-amber-600"
                      }`}>
                        {v.is_verified ? "✓ Verified" : "⏳ Pending"}
                      </span>
                    </td>
                    <td className="px-4 py-3 text-right">
                      <button
                        onClick={() => handleToggleVerifyVendor(v.id)}
                        className={`px-3 py-1 text-xs font-black uppercase border-2 border-black shadow-[2px_2px_0px_#000] transition ${
                          v.is_verified ? "bg-rose-100 hover:bg-rose-200 text-rose-800" : "bg-[#00E676] hover:bg-emerald-400 text-black"
                        }`}
                      >
                        {v.is_verified ? "Revoke Verification" : "Mark Verified ✓"}
                      </button>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      )}

      {/* TAB 3: BUILDERS DIRECTORY */}
      {activeTab === "builders" && (
        <div className="bg-white border-4 border-black shadow-[6px_6px_0px_#000] overflow-hidden p-6 space-y-4">
          <div className="border-b-2 border-black pb-3 flex justify-between items-center">
            <div>
              <h3 className="text-base font-black uppercase text-black">Registered Builders &amp; Contractors</h3>
              <p className="text-xs text-slate-600 font-bold">Inspect builder accounts, project counts, and active procurement requirements</p>
            </div>
            <span className="text-xs font-black bg-black text-white px-2.5 py-1 border-2 border-black">
              Total: {buildersList.length}
            </span>
          </div>

          <div className="overflow-x-auto">
            <table className="min-w-full divide-y-2 divide-black text-left text-xs">
              <thead className="bg-slate-100 text-black font-black uppercase tracking-wider">
                <tr>
                  <th className="px-4 py-2.5 border-r border-black">Builder Name</th>
                  <th className="px-4 py-2.5 border-r border-black">Email</th>
                  <th className="px-4 py-2.5 border-r border-black">Role</th>
                  <th className="px-4 py-2.5 border-r border-black">Projects Count</th>
                  <th className="px-4 py-2.5">Requirements Count</th>
                </tr>
              </thead>
              <tbody className="divide-y border-black font-bold text-black">
                {buildersList.map((b) => (
                  <tr key={b.id} className="hover:bg-slate-50">
                    <td className="px-4 py-3 font-black border-r border-slate-200">{b.full_name || "Builder Organization"}</td>
                    <td className="px-4 py-3 font-mono border-r border-slate-200">{b.email}</td>
                    <td className="px-4 py-3 uppercase border-r border-slate-200">{b.role}</td>
                    <td className="px-4 py-3 font-black text-black border-r border-slate-200">{b.projects_count} Projects</td>
                    <td className="px-4 py-3 font-black text-[#FF5500]">{b.requirements_count} Requirements</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      )}

      {/* TAB 4: ADD MATERIAL TO CATALOGUE */}
      {activeTab === "materials" && (
        <div className="bg-white border-4 border-black shadow-[6px_6px_0px_#000] p-6 space-y-6">
          <div className="border-b-2 border-black pb-3">
            <h3 className="text-base font-black uppercase text-black">Add New Material Item to Platform Catalogue</h3>
            <p className="text-xs text-slate-600 font-bold">
              Expand the 6,319 verified catalogue items with new materials, trade specifications, and standardized units.
            </p>
          </div>

          {addMatSuccess && (
            <div className="p-3 bg-emerald-50 border-2 border-emerald-600 text-emerald-800 text-xs font-black">
              ✓ {addMatSuccess}
            </div>
          )}
          {addMatError && (
            <div className="p-3 bg-rose-50 border-2 border-rose-600 text-rose-800 text-xs font-black">
              ⚠ {addMatError}
            </div>
          )}

          <form onSubmit={handleAddMaterial} className="space-y-4 max-w-2xl">
            <div>
              <label className="block text-xs font-black uppercase tracking-wider mb-1 text-black">
                Material Name <span className="text-[#FF5500]">*</span>
              </label>
              <input
                type="text"
                required
                value={newMatName}
                onChange={(e) => setNewMatName(e.target.value)}
                placeholder="e.g. Rapid Hardening Portland Cement 53 Grade"
                className="w-full bg-white border-2 border-black p-2.5 font-bold text-xs text-black shadow-[2px_2px_0px_#000] focus:outline-none focus:ring-2 focus:ring-[#FF5500]"
              />
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
              <div>
                <label className="block text-xs font-black uppercase tracking-wider mb-1 text-black">
                  Target Category <span className="text-[#FF5500]">*</span>
                </label>
                <select
                  value={newMatCatId}
                  onChange={(e) => setNewMatCatId(e.target.value)}
                  className="w-full bg-white border-2 border-black p-2.5 font-bold text-xs text-black shadow-[2px_2px_0px_#000] focus:outline-none focus:ring-2 focus:ring-[#FF5500]"
                >
                  {categoriesList.map((cat) => (
                    <option key={cat.id} value={cat.id}>
                      {cat.name}
                    </option>
                  ))}
                </select>
              </div>

              <div>
                <label className="block text-xs font-black uppercase tracking-wider mb-1 text-black">
                  Standard Unit
                </label>
                <input
                  type="text"
                  value={newMatUnit}
                  onChange={(e) => setNewMatUnit(e.target.value)}
                  placeholder="e.g. Bags, MT, Sq.Ft, Nos"
                  className="w-full bg-white border-2 border-black p-2.5 font-bold text-xs text-black shadow-[2px_2px_0px_#000] focus:outline-none focus:ring-2 focus:ring-[#FF5500]"
                />
              </div>
            </div>

            <div>
              <label className="block text-xs font-black uppercase tracking-wider mb-1 text-black">
                Specification / Standard Notes
              </label>
              <textarea
                value={newMatSpec}
                onChange={(e) => setNewMatSpec(e.target.value)}
                rows={2}
                placeholder="e.g. Conforming to IS 12269; 50 kg moisture-proof HDPE packaging"
                className="w-full bg-white border-2 border-black p-2.5 font-bold text-xs text-black shadow-[2px_2px_0px_#000] focus:outline-none focus:ring-2 focus:ring-[#FF5500]"
              />
            </div>

            <button
              type="submit"
              disabled={isAddingMat}
              className="px-6 py-2.5 bg-[#FF5500] hover:bg-[#e04b00] text-black font-black text-xs uppercase border-2 border-black shadow-[3px_3px_0px_#000] active:translate-x-[1px] active:translate-y-[1px] transition"
            >
              {isAddingMat ? "Publishing Material..." : "+ Add Material to Catalogue →"}
            </button>
          </form>
        </div>
      )}

      {/* TAB 5: AUDIT LOGS */}
      {activeTab === "audit_logs" && (
        <div className="bg-white border-4 border-black shadow-[6px_6px_0px_#000] overflow-hidden p-6 space-y-4">
          <div className="border-b-2 border-black pb-3 flex justify-between items-center">
            <div>
              <h3 className="text-base font-black uppercase text-black">System Audit Trail</h3>
              <p className="text-xs text-slate-600 font-bold">Tamper-evident logs of logins, registrations, RFQs, quotes, and approvals</p>
            </div>
            <span className="text-xs font-black bg-black text-white px-2.5 py-1 border-2 border-black">
              Showing {auditLogs.length} events
            </span>
          </div>

          <div className="overflow-x-auto max-h-[500px]">
            <table className="min-w-full divide-y-2 divide-black text-left text-xs">
              <thead className="bg-slate-100 text-black font-black uppercase tracking-wider sticky top-0">
                <tr>
                  <th className="px-4 py-2.5 border-r border-black">Timestamp</th>
                  <th className="px-4 py-2.5 border-r border-black">Action</th>
                  <th className="px-4 py-2.5 border-r border-black">Entity Type</th>
                  <th className="px-4 py-2.5 border-r border-black">Entity ID</th>
                  <th className="px-4 py-2.5">Details</th>
                </tr>
              </thead>
              <tbody className="divide-y border-black font-bold text-black">
                {auditLogs.map((log) => (
                  <tr key={log.id} className="hover:bg-slate-50">
                    <td className="px-4 py-2.5 font-mono text-slate-600 border-r border-slate-200">{log.created_at}</td>
                    <td className="px-4 py-2.5 font-black text-black border-r border-slate-200">{log.action}</td>
                    <td className="px-4 py-2.5 border-r border-slate-200">{log.entity_type}</td>
                    <td className="px-4 py-2.5 font-mono text-slate-600 border-r border-slate-200">{log.entity_id}</td>
                    <td className="px-4 py-2.5 text-slate-700 max-w-xs truncate">{log.details ? JSON.stringify(log.details) : "—"}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      )}
    </div>
  );
}
