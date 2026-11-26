"use client";

import React, { useState, useEffect } from "react";
import Link from "next/link";
import { fetchApi } from "@/lib/api";

export default function BuilderPortalPage() {
  const [projects, setProjects] = useState<any[]>([]);
  const [requirements, setRequirements] = useState<any[]>([]);
  const [rfqs, setRfqs] = useState<any[]>([]);
  const [pos, setPos] = useState<any[]>([]);
  const [token, setToken] = useState<string>("");
  const [isLoggedIn, setIsLoggedIn] = useState<boolean>(false);
  const [email, setEmail] = useState<string>("buyer@kbuilders.in");
  const [password, setPassword] = useState<string>("Buyer@Kbuild2026");

  // Project creation form
  const [showProjectModal, setShowProjectModal] = useState<boolean>(false);
  const [projectName, setProjectName] = useState<string>("Cape Comorin Heights Phase 1");
  const [projectBudget, setProjectBudget] = useState<number>(25000000);

  // Multi-line indent creator form
  const [showIndentModal, setShowIndentModal] = useState<boolean>(false);
  const [indentTitle, setIndentTitle] = useState<string>("");
  const [siteAddress, setSiteAddress] = useState<string>("Plot 14, Asaripallam Road, Vadasery, Nagercoil");
  const [matName, setMatName] = useState<string>("OPC 53 Grade Cement");
  const [subcatName, setSubcatName] = useState<string>("Cement, lime and binders");
  const [qty, setQty] = useState<number>(500);
  const [unit, setUnit] = useState<string>("Bags");

  const handleLogin = async (e: React.FormEvent) => {
    e.preventDefault();
    try {
      const formData = new URLSearchParams();
      formData.append("username", email);
      formData.append("password", password);

      const res: any = await fetch("http://127.0.0.1:8000/api/v1/auth/login", {
        method: "POST",
        headers: { "Content-Type": "application/x-www-form-urlencoded" },
        body: formData.toString(),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.detail);
      setToken(data.access_token);
      setIsLoggedIn(true);
      loadDashboardData(data.access_token);
    } catch (err: any) {
      alert(`Login failed: ${err.message}`);
    }
  };

  const loadDashboardData = async (jwtToken: string) => {
    const authHeaders = { Authorization: `Bearer ${jwtToken}` };
    try {
      const projData: any = await fetchApi("/projects", { headers: authHeaders });
      setProjects(projData);

      const reqData: any = await fetchApi("/procurement/requirements", { headers: authHeaders });
      setRequirements(reqData);

      const rfqData: any = await fetchApi("/procurement/rfqs", { headers: authHeaders });
      setRfqs(rfqData);

      const poData: any = await fetchApi("/procurement/purchase-orders", { headers: authHeaders });
      setPos(poData);
    } catch (err) {
      console.error("Dashboard data load error:", err);
    }
  };

  const handleCreateIndent = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!projects[0]) return;
    try {
      await fetchApi("/procurement/requirements", {
        method: "POST",
        headers: { Authorization: `Bearer ${token}` },
        body: JSON.stringify({
          project_id: projects[0].id,
          title: indentTitle,
          delivery_address: siteAddress,
          delivery_date: "2026-12-25",
          items: [
            {
              material_name: matName,
              subcategory_name: subcatName,
              quantity: qty,
              unit: unit,
            },
          ],
        }),
      });
      setShowIndentModal(false);
      setIndentTitle("");
      loadDashboardData(token);
    } catch (err: any) {
      alert(`Failed to create indent: ${err.message}`);
    }
  };

  const handleCreateProject = async (e: React.FormEvent) => {
    e.preventDefault();
    try {
      await fetchApi("/projects", {
        method: "POST",
        headers: { Authorization: `Bearer ${token}` },
        body: JSON.stringify({
          name: projectName,
          project_code: `PRJ-NGL-${Math.floor(100 + Math.random() * 900)}`,
          site_address: siteAddress,
          town: "Nagercoil",
          budget_paise: projectBudget * 100,
        }),
      });
      setShowProjectModal(false);
      loadDashboardData(token);
    } catch (err: any) {
      alert(`Failed to create project: ${err.message}`);
    }
  };

  return (
    <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 py-10 space-y-8">
      <div className="flex justify-between items-center">
        <div>
          <h1 className="text-3xl font-extrabold text-slate-900">Builder Procurement Portal</h1>
          <p className="text-sm text-slate-500 mt-1">
            Manage commercial construction indents, supplier matching, and purchase orders.
          </p>
        </div>
        {!isLoggedIn ? (
          <div className="text-xs text-amber-700 bg-amber-50 p-2 rounded border border-amber-200">
            Sign in as buyer to create requirements
          </div>
        ) : (
          <div className="flex items-center space-x-3">
            <button
              onClick={() => setShowProjectModal(true)}
              className="px-3 py-2 bg-slate-100 text-slate-800 rounded-lg text-xs font-semibold hover:bg-slate-200 border border-slate-300"
            >
              + Create New Project
            </button>
            <button
              onClick={() => setShowIndentModal(true)}
              className="px-4 py-2 bg-amber-600 text-white rounded-lg text-xs font-semibold hover:bg-amber-700 shadow-sm"
            >
              + Create New Requirement
            </button>
            <button
              onClick={() => {
                setIsLoggedIn(false);
                setToken("");
                setProjects([]);
                setRequirements([]);
                setRfqs([]);
                setPos([]);
              }}
              className="px-3 py-2 border border-slate-300 text-slate-600 rounded-lg text-xs font-semibold hover:bg-slate-50"
            >
              Sign Out
            </button>
          </div>
        )}
      </div>

      {!isLoggedIn ? (
        <div className="max-w-md mx-auto bg-white p-6 rounded-2xl border border-slate-200 shadow-md space-y-4">
          <h3 className="text-base font-bold text-slate-900">Buyer Workspace Login</h3>
          <p className="text-xs text-slate-500">
            Default credentials for Kanyakumari Builders & Infra Ltd:
          </p>
          <form onSubmit={handleLogin} className="space-y-3">
            <div>
              <label className="text-xs font-medium text-slate-700">Email</label>
              <input
                type="email"
                value={email}
                onChange={(e) => setEmail(e.target.value)}
                className="w-full px-3 py-2 border border-slate-300 rounded text-xs focus:ring-2 focus:ring-amber-500"
              />
            </div>
            <div>
              <label className="text-xs font-medium text-slate-700">Password</label>
              <input
                type="password"
                value={password}
                onChange={(e) => setPassword(e.target.value)}
                className="w-full px-3 py-2 border border-slate-300 rounded text-xs focus:ring-2 focus:ring-amber-500"
              />
            </div>
            <button
              type="submit"
              className="w-full py-2 bg-amber-600 text-white font-semibold text-xs rounded hover:bg-amber-700 transition"
            >
              Sign In to Builder Portal
            </button>
          </form>
        </div>
      ) : (
        <div className="space-y-8">
          {/* Active Projects Banner */}
          {projects.map((p) => (
            <div key={p.id} className="bg-white p-6 rounded-xl border border-slate-200 shadow-sm flex justify-between items-center">
              <div>
                <span className="text-[10px] font-mono uppercase bg-slate-100 text-slate-600 px-2 py-0.5 rounded">
                  {p.project_code}
                </span>
                <h2 className="text-xl font-bold text-slate-900 mt-1">{p.name}</h2>
                <p className="text-xs text-slate-500">{p.site_address} ({p.town})</p>
              </div>
              <div className="text-right">
                <span className="text-xs text-slate-500">Allocated Budget</span>
                <div className="text-xl font-bold text-slate-900">{p.budget_inr}</div>
              </div>
            </div>
          ))}

          {/* Active RFQs Grid */}
          <div className="bg-white rounded-xl border border-slate-200 shadow-sm overflow-hidden">
            <div className="px-6 py-4 border-b border-slate-200 flex justify-between items-center bg-slate-50">
              <h3 className="text-sm font-bold text-slate-900">Active Procurement RFQs</h3>
              <span className="text-xs text-slate-500">{rfqs.length} Active</span>
            </div>
            <div className="divide-y divide-slate-200">
              {rfqs.map((rfq) => (
                <div key={rfq.id} className="p-6 flex flex-col sm:flex-row justify-between items-start sm:items-center gap-4 hover:bg-slate-50/50">
                  <div className="space-y-1">
                    <span className="text-xs font-mono font-bold text-amber-700 bg-amber-50 px-2 py-0.5 rounded">
                      {rfq.rfq_number}
                    </span>
                    <div className="text-xs text-slate-600">
                      Invited Suppliers: <span className="font-semibold text-slate-800">{rfq.invites_count} vendors</span>
                      {" • "}
                      Quotes Received: <span className="font-semibold text-emerald-700">{rfq.quotes_count} submissions</span>
                    </div>
                  </div>
                  <div className="flex items-center space-x-3">
                    <span className="text-xs px-2.5 py-1 bg-amber-100 text-amber-800 rounded font-semibold uppercase">
                      {rfq.status}
                    </span>
                    <Link
                      href={`/portal/builder/rfqs/${rfq.id}/compare`}
                      className="px-4 py-2 bg-slate-900 text-white rounded text-xs font-semibold hover:bg-slate-800 transition"
                    >
                      View Comparison Matrix →
                    </Link>
                  </div>
                </div>
              ))}
            </div>
          </div>

          {/* Purchase Orders Stream */}
          <div className="bg-white rounded-xl border border-slate-200 shadow-sm overflow-hidden">
            <div className="px-6 py-4 border-b border-slate-200 flex justify-between items-center bg-slate-50">
              <h3 className="text-sm font-bold text-slate-900">Binding Purchase Orders (POs)</h3>
              <span className="text-xs text-slate-500">{pos.length} Issued</span>
            </div>
            <div className="divide-y divide-slate-200">
              {pos.map((po) => (
                <div key={po.id} className="p-6 flex justify-between items-center hover:bg-slate-50/50">
                  <div className="space-y-1">
                    <span className="font-mono text-xs font-bold text-slate-800">{po.po_number}</span>
                    <div className="text-sm font-semibold text-slate-900">{po.vendor_name}</div>
                    <div className="text-xs text-slate-500">{po.delivery_address}</div>
                  </div>
                  <div className="text-right space-y-1">
                    <div className="text-base font-bold text-slate-900">{po.total_inr}</div>
                    <span className="inline-block text-[11px] font-semibold px-2 py-0.5 rounded bg-emerald-100 text-emerald-800 uppercase">
                      {po.status}
                    </span>
                  </div>
                </div>
              ))}
            </div>
          </div>
        </div>
      )}

      {/* Project Creation Modal */}
      {showProjectModal && (
        <div className="fixed inset-0 bg-slate-900/50 flex items-center justify-center p-4 z-50">
          <div className="bg-white rounded-2xl max-w-lg w-full p-6 shadow-xl space-y-4">
            <h3 className="text-lg font-bold text-slate-900">Create New Construction Project</h3>
            <form onSubmit={handleCreateProject} className="space-y-3">
              <div>
                <label className="text-xs font-medium text-slate-700">Project Name</label>
                <input
                  required
                  type="text"
                  value={projectName}
                  onChange={(e) => setProjectName(e.target.value)}
                  className="w-full px-3 py-2 border border-slate-300 rounded text-xs focus:ring-2 focus:ring-amber-500"
                />
              </div>
              <div>
                <label className="text-xs font-medium text-slate-700">Allocated Budget (INR)</label>
                <input
                  required
                  type="number"
                  value={projectBudget}
                  onChange={(e) => setProjectBudget(Number(e.target.value))}
                  className="w-full px-3 py-2 border border-slate-300 rounded text-xs focus:ring-2 focus:ring-amber-500"
                />
              </div>
              <div>
                <label className="text-xs font-medium text-slate-700">Site Location / Address</label>
                <input
                  required
                  type="text"
                  value={siteAddress}
                  onChange={(e) => setSiteAddress(e.target.value)}
                  className="w-full px-3 py-2 border border-slate-300 rounded text-xs focus:ring-2 focus:ring-amber-500"
                />
              </div>
              <div className="flex justify-end space-x-3 pt-3">
                <button
                  type="button"
                  onClick={() => setShowProjectModal(false)}
                  className="px-4 py-2 border border-slate-300 rounded text-xs font-semibold"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  className="px-4 py-2 bg-slate-900 text-white rounded text-xs font-semibold hover:bg-slate-800"
                >
                  Create Project
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* Indent Creation Modal */}
      {showIndentModal && (
        <div className="fixed inset-0 bg-slate-900/50 flex items-center justify-center p-4 z-50">
          <div className="bg-white rounded-2xl max-w-lg w-full p-6 shadow-xl space-y-4">
            <h3 className="text-lg font-bold text-slate-900">Post New Material Requirement</h3>
            <form onSubmit={handleCreateIndent} className="space-y-3">
              <div>
                <label className="text-xs font-medium text-slate-700">Requirement Title</label>
                <input
                  required
                  type="text"
                  placeholder="e.g. 2nd Floor Slab Concrete Materials"
                  value={indentTitle}
                  onChange={(e) => setIndentTitle(e.target.value)}
                  className="w-full px-3 py-2 border border-slate-300 rounded text-xs focus:ring-2 focus:ring-amber-500"
                />
              </div>
              <div>
                <label className="text-xs font-medium text-slate-700">Material Specification</label>
                <input
                  required
                  type="text"
                  value={matName}
                  onChange={(e) => setMatName(e.target.value)}
                  className="w-full px-3 py-2 border border-slate-300 rounded text-xs focus:ring-2 focus:ring-amber-500"
                />
              </div>
              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="text-xs font-medium text-slate-700">Quantity</label>
                  <input
                    required
                    type="number"
                    value={qty}
                    onChange={(e) => setQty(Number(e.target.value))}
                    className="w-full px-3 py-2 border border-slate-300 rounded text-xs focus:ring-2 focus:ring-amber-500"
                  />
                </div>
                <div>
                  <label className="text-xs font-medium text-slate-700">Unit</label>
                  <input
                    required
                    type="text"
                    value={unit}
                    onChange={(e) => setUnit(e.target.value)}
                    className="w-full px-3 py-2 border border-slate-300 rounded text-xs focus:ring-2 focus:ring-amber-500"
                  />
                </div>
              </div>
              <div>
                <label className="text-xs font-medium text-slate-700">Site Delivery Address</label>
                <input
                  required
                  type="text"
                  value={siteAddress}
                  onChange={(e) => setSiteAddress(e.target.value)}
                  className="w-full px-3 py-2 border border-slate-300 rounded text-xs focus:ring-2 focus:ring-amber-500"
                />
              </div>
              <div className="flex justify-end space-x-3 pt-3">
                <button
                  type="button"
                  onClick={() => setShowIndentModal(false)}
                  className="px-4 py-2 border border-slate-300 rounded text-xs font-semibold"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  className="px-4 py-2 bg-amber-600 text-white rounded text-xs font-semibold hover:bg-amber-700"
                >
                  Submit Indent & Match Suppliers
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
}
