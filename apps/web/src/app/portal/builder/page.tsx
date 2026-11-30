"use client";

import React, { useState, useEffect } from "react";
import Link from "next/link";
import { fetchApi } from "@/lib/api";

type ActiveTab = "overview" | "projects" | "requests" | "rfqs" | "pos";

interface ProjectItem {
  id: string;
  name: string;
  project_code: string;
  site_address: string;
  town: string;
  pincode: string;
  budget_inr: string;
  status: string;
  requirements_count?: number;
  pos_count?: number;
  created_at: string;
}

interface DashboardMetrics {
  active_projects: number;
  purchase_requests: number;
  rfqs_awaiting: number;
  quotes_received: number;
  comparison_pending: number;
  approvals_pending: number;
  pos_issued: number;
  deliveries_pending: number;
}

interface ReqLineItemInput {
  material_id: string;
  material_name: string;
  subcategory_name: string;
  quantity: number;
  unit: string;
  spec_notes: string;
  search_query: string;
  search_results: any[];
  is_searching: boolean;
}

export default function BuilderPortalPage() {
  const [activeTab, setActiveTab] = useState<ActiveTab>("overview");
  const [token, setToken] = useState<string>("");
  const [user, setUser] = useState<any>(null);
  const [isLoggedIn, setIsLoggedIn] = useState<boolean>(false);

  // Authentication inputs
  const [email, setEmail] = useState<string>("buyer@kbuilders.in");
  const [password, setPassword] = useState<string>("Buyer@Kbuild2026");

  // Dashboard Data
  const [metrics, setMetrics] = useState<DashboardMetrics | null>(null);
  const [projects, setProjects] = useState<ProjectItem[]>([]);
  const [requirements, setRequirements] = useState<any[]>([]);
  const [rfqs, setRfqs] = useState<any[]>([]);
  const [pos, setPos] = useState<any[]>([]);
  const [recentActivity, setRecentActivity] = useState<any[]>([]);
  const [loading, setLoading] = useState<boolean>(true);

  // Selected Project for Detail Modal/View
  const [selectedProject, setSelectedProject] = useState<any>(null);
  const [loadingProjectDetail, setLoadingProjectDetail] = useState<boolean>(false);

  // Create Project Form
  const [showCreateProject, setShowCreateProject] = useState<boolean>(false);
  const [newProjectName, setNewProjectName] = useState<string>("");
  const [newSiteAddress, setNewSiteAddress] = useState<string>("");
  const [newTown, setNewTown] = useState<string>("Nagercoil");
  const [newPincode, setNewPincode] = useState<string>("629001");
  const [newBudgetINR, setNewBudgetINR] = useState<string>("2500000");
  const [createProjectError, setCreateProjectError] = useState<string | null>(null);
  const [isCreatingProject, setIsCreatingProject] = useState<boolean>(false);

  // Create Purchase Requirement Form
  const [showCreateRequirement, setShowCreateRequirement] = useState<boolean>(false);
  const [reqProjectId, setReqProjectId] = useState<string>("");
  const [reqTitle, setReqTitle] = useState<string>("");
  const [reqDeliveryAddress, setReqDeliveryAddress] = useState<string>("");
  const [reqDeliveryDate, setReqDeliveryDate] = useState<string>("");
  const [reqItems, setReqItems] = useState<ReqLineItemInput[]>([
    {
      material_id: "",
      material_name: "",
      subcategory_name: "General",
      quantity: 100,
      unit: "Bags",
      spec_notes: "",
      search_query: "",
      search_results: [],
      is_searching: false,
    }
  ]);
  const [createReqError, setCreateReqError] = useState<string | null>(null);
  const [isCreatingReq, setIsCreatingReq] = useState<boolean>(false);

  // Selected Requirement for Detail View
  const [selectedRequirement, setSelectedRequirement] = useState<any>(null);
  const [loadingReqDetail, setLoadingReqDetail] = useState<boolean>(false);

  // Amal Webhook / Import Modal
  const [showAmalModal, setShowAmalModal] = useState<boolean>(false);
  const [amalIndentId, setAmalIndentId] = useState<string>("");
  const [amalProjectCode, setAmalProjectCode] = useState<string>("");
  const [amalTitle, setAmalTitle] = useState<string>("");
  const [amalSiteAddress, setAmalSiteAddress] = useState<string>("");
  const [amalDeliveryDate, setAmalDeliveryDate] = useState<string>("");
  const [amalItems, setAmalItems] = useState<Array<{
    material_name: string;
    category_hint: string;
    quantity: number;
    unit: string;
    spec: string;
  }>>([
    { material_name: "UltraTech Super Cement", category_hint: "Cement & Aggregates", quantity: 250, unit: "Bags", spec: "IS 12269 grade 53 OPC" },
    { material_name: "Fe550D TMT Steel 16mm", category_hint: "Steel & Structural", quantity: 5, unit: "Tonnes", spec: "Primary steel with test cert" }
  ]);
  const [amalImportError, setAmalImportError] = useState<string | null>(null);
  const [isImportingAmal, setIsImportingAmal] = useState<boolean>(false);

  // Quick Action Notification
  const [actionNotice, setActionNotice] = useState<string | null>(null);
  const [prefillApplied, setPrefillApplied] = useState<boolean>(false);

  // --- Phase 4 RFQ Creation & Detail State ---
  const [showCreateRfqModal, setShowCreateRfqModal] = useState<boolean>(false);
  const [rfqRequirement, setRfqRequirement] = useState<any>(null);
  const [rfqStep, setRfqStep] = useState<number>(1); // 1: Select Items, 2: Details & Vendors, 3: Review & Submit
  const [selectedLineItemIds, setSelectedLineItemIds] = useState<string[]>([]);
  const [rfqTitle, setRfqTitle] = useState<string>("");
  const [rfqDeadline, setRfqDeadline] = useState<string>("");
  const [rfqDeliveryAddress, setRfqDeliveryAddress] = useState<string>("");
  const [rfqInstructions, setRfqInstructions] = useState<string>("");
  const [matchedVendors, setMatchedVendors] = useState<any[]>([]);
  const [selectedVendorIds, setSelectedVendorIds] = useState<string[]>([]);
  const [isLoadingMatches, setIsLoadingMatches] = useState<boolean>(false);
  const [isSubmittingRfq, setIsSubmittingRfq] = useState<boolean>(false);
  const [rfqError, setRfqError] = useState<string | null>(null);

  // Selected RFQ Detail View Modal
  const [selectedRfqDetail, setSelectedRfqDetail] = useState<any>(null);
  const [isLoadingRfqDetail, setIsLoadingRfqDetail] = useState<boolean>(false);

  useEffect(() => {
    const storedToken = localStorage.getItem("nb_token");
    const storedUser = localStorage.getItem("nb_user");
    if (storedToken && storedUser) {
      setToken(storedToken);
      setUser(JSON.parse(storedUser));
      setIsLoggedIn(true);
      loadDashboardData(storedToken);
    } else {
      setIsLoggedIn(false);
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    if (!isLoggedIn || loading || prefillApplied) return;
    const params = new URLSearchParams(window.location.search);
    const service = params.get("rfq_service");
    const openCart = params.get("cart") === "1";
    const materialId = params.get("material_id");
    const materialName = params.get("material_name");

    let items: ReqLineItemInput[] = [];

    if (service) {
      items = [
        {
          material_id: "",
          material_name: service,
          subcategory_name: service,
          quantity: 1,
          unit: "Unit",
          spec_notes: "Service quote request",
          search_query: service,
          search_results: [],
          is_searching: false,
        },
      ];
    } else if (openCart) {
      try {
        const cart = JSON.parse(localStorage.getItem("nb_requisition_cart") || "[]");
        items = (Array.isArray(cart) ? cart : []).map((c: any) => ({
          material_id: c.material_id || "",
          material_name: c.material_name || "",
          subcategory_name: c.subcategory_name || "General",
          quantity: Number(c.quantity) || 1,
          unit: c.unit || "Unit",
          spec_notes: "",
          search_query: c.material_name || "",
          search_results: [],
          is_searching: false,
        }));
      } catch {
        items = [];
      }
    } else if (materialName || materialId) {
      items = [
        {
          material_id: materialId || "",
          material_name: materialName || "",
          subcategory_name: "General",
          quantity: 1,
          unit: "Unit",
          spec_notes: "",
          search_query: materialName || "",
          search_results: [],
          is_searching: false,
        },
      ];
    }

    setPrefillApplied(true);
    if (items.length === 0) return;

    setReqItems(items);
    setReqTitle(
      service
        ? `Service Quote: ${service}`
        : items.length > 1
        ? "Requisition Cart Request"
        : `Requirement for ${items[0].material_name}`
    );
    if (projects.length > 0) setReqDeliveryAddress(projects[0].site_address);
    if (openCart) {
      localStorage.removeItem("nb_requisition_cart");
      setActionNotice("Requisition cart loaded into a new purchase requirement.");
      setTimeout(() => setActionNotice(null), 5000);
    }
    setShowCreateRequirement(true);
    window.history.replaceState({}, "", "/portal/builder");
  }, [isLoggedIn, loading, prefillApplied, projects, reqDeliveryAddress]);

  const performLogin = async (loginEmail: string, loginPass: string) => {
    setLoading(true);
    try {
      const formData = new URLSearchParams();
      formData.append("username", loginEmail);
      formData.append("password", loginPass);

      const res: any = await fetchApi("/auth/login", {
        method: "POST",
        headers: { "Content-Type": "application/x-www-form-urlencoded" },
        body: formData.toString(),
      });
      const data = res;
      localStorage.setItem("nb_token", data.access_token);
      localStorage.setItem("nb_user", JSON.stringify(data));
      setToken(data.access_token);
      setUser(data);
      setIsLoggedIn(true);
      loadDashboardData(data.access_token);
    } catch (err: any) {
      console.error("Login error:", err);
      setLoading(false);
    }
  };

  const loadDashboardData = async (jwtToken: string) => {
    setLoading(true);
    const authHeaders = { Authorization: `Bearer ${jwtToken}` };

    try {
      // 1. Load 8 metrics & recent activity
      const metricsData: any = await fetchApi("/procurement/builder/metrics", { headers: authHeaders });
      setMetrics(metricsData.metrics);
      setRecentActivity(metricsData.recent_activity || []);

      // 2. Load Projects
      const projData: any = await fetchApi("/projects", { headers: authHeaders });
      setProjects(projData);
      if (projData.length > 0 && !reqProjectId) {
        setReqProjectId(projData[0].id);
        setReqDeliveryAddress(projData[0].site_address);
        setAmalProjectCode(projData[0].project_code);
        setAmalSiteAddress(projData[0].site_address);
      }

      // 3. Load Requirements
      const reqData: any = await fetchApi("/procurement/requirements", { headers: authHeaders });
      setRequirements(reqData);

      // 4. Load RFQs
      const rfqData: any = await fetchApi("/procurement/rfqs", { headers: authHeaders });
      setRfqs(rfqData);

      // 5. Load POs
      const poData: any = await fetchApi("/procurement/purchase-orders", { headers: authHeaders });
      setPos(poData);

      setLoading(false);
    } catch (err) {
      console.error("Error loading builder dashboard:", err);
      setLoading(false);
    }
  };

  const handleCreateProject = async (e: React.FormEvent) => {
    e.preventDefault();
    setCreateProjectError(null);
    if (!newProjectName.trim() || !newSiteAddress.trim()) {
      setCreateProjectError("Project name and site address are required.");
      return;
    }

    setIsCreatingProject(true);
    try {
      const budgetPaise = Math.round(parseFloat(newBudgetINR || "0") * 100);
      const res: any = await fetchApi("/projects", {
        method: "POST",
        headers: { Authorization: `Bearer ${token}` },
        body: JSON.stringify({
          name: newProjectName.trim(),
          site_address: newSiteAddress.trim(),
          town: newTown.trim(),
          pincode: newPincode.trim(),
          budget_paise: budgetPaise,
        }),
      });

      setShowCreateProject(false);
      setNewProjectName("");
      setNewSiteAddress("");
      setActionNotice(`Project "${res.name}" created with Permanent Reference: ${res.project_code}`);
      loadDashboardData(token);
      setTimeout(() => setActionNotice(null), 5000);
    } catch (err: any) {
      setCreateProjectError(err.message || "Failed to create project.");
    } finally {
      setIsCreatingProject(false);
    }
  };

  const openProjectDetail = async (projectId: string) => {
    setLoadingProjectDetail(true);
    setSelectedProject(null);
    try {
      const pDetail = await fetchApi(`/projects/${projectId}`, {
        headers: { Authorization: `Bearer ${token}` },
      });
      setSelectedProject(pDetail);
    } catch (err) {
      console.error("Error fetching project detail:", err);
    } finally {
      setLoadingProjectDetail(false);
    }
  };

  const openRequirementDetail = async (reqId: string) => {
    setLoadingReqDetail(true);
    setSelectedRequirement(null);
    try {
      const detail: any = await fetchApi(`/procurement/requirements/${reqId}`, {
        headers: { Authorization: `Bearer ${token}` },
      });
      setSelectedRequirement(detail);
    } catch (err: any) {
      console.error("Error fetching requirement detail:", err);
    } finally {
      setLoadingReqDetail(false);
    }
  };

  // Phase 4: Open Create RFQ Workflow from a Requirement
  const openCreateRfqModal = (req: any) => {
    setRfqRequirement(req);
    setRfqStep(1);
    setRfqError(null);
    setRfqTitle(`RFQ for ${req.title || "Materials"}`);
    setRfqDeliveryAddress(req.delivery_address || "");
    const today = new Date();
    today.setDate(today.getDate() + 7);
    setRfqDeadline(today.toISOString().split("T")[0]);
    setRfqInstructions("Please provide all-inclusive pricing (material + standard GST + delivery to site). Specify valid period.");

    // Default select line items that are NOT in an active RFQ
    const availableItemIds = (req.items || [])
      .filter((it: any) => !it.is_in_active_rfq)
      .map((it: any) => it.id);
    setSelectedLineItemIds(availableItemIds);
    setMatchedVendors([]);
    setSelectedVendorIds([]);
    setShowCreateRfqModal(true);
  };

  const handleFetchVendorMatches = async () => {
    if (selectedLineItemIds.length === 0) {
      setRfqError("Select at least one material line item to proceed.");
      return;
    }
    setRfqError(null);
    setIsLoadingMatches(true);
    try {
      const res: any = await fetchApi(`/procurement/requirements/${rfqRequirement.id}/match-vendors`, {
        method: "POST",
        headers: {
          Authorization: `Bearer ${token}`,
          "Content-Type": "application/json",
        },
        body: JSON.stringify({ line_item_ids: selectedLineItemIds }),
      });
      setMatchedVendors(res.vendors || []);
      // Pre-select top verified vendors by default
      const verifiedIds = (res.vendors || [])
        .filter((v: any) => v.is_verified)
        .slice(0, 5)
        .map((v: any) => v.vendor_id);
      setSelectedVendorIds(verifiedIds);
      setRfqStep(2);
    } catch (err: any) {
      setRfqError(err.message || "Failed to match suppliers for selected items.");
    } finally {
      setIsLoadingMatches(false);
    }
  };

  const handleSubmitRfq = async () => {
    if (selectedLineItemIds.length === 0) {
      setRfqError("At least one line item must be selected.");
      return;
    }
    setRfqError(null);
    setIsSubmittingRfq(true);
    try {
      const payload = {
        requirement_id: rfqRequirement.id,
        line_item_ids: selectedLineItemIds,
        title: rfqTitle.trim() || undefined,
        submission_deadline: rfqDeadline || undefined,
        delivery_address: rfqDeliveryAddress.trim() || undefined,
        instructions: rfqInstructions.trim() || undefined,
        vendor_ids: selectedVendorIds,
      };

      const res: any = await fetchApi("/procurement/rfqs", {
        method: "POST",
        headers: {
          Authorization: `Bearer ${token}`,
          "Content-Type": "application/json",
        },
        body: JSON.stringify(payload),
      });

      setShowCreateRfqModal(false);
      setActionNotice(`RFQ Reference ${res.rfq_number} created with ${res.line_items_count} line items & ${res.invited_vendors_count} suppliers invited!`);
      loadDashboardData(token);
      setActiveTab("rfqs");
      setTimeout(() => setActionNotice(null), 6000);
    } catch (err: any) {
      setRfqError(err.message || "Failed to create RFQ.");
    } finally {
      setIsSubmittingRfq(false);
    }
  };

  const openRfqDetail = async (rfqId: string) => {
    setIsLoadingRfqDetail(true);
    setSelectedRfqDetail(null);
    try {
      const detail: any = await fetchApi(`/procurement/rfqs/${rfqId}`, {
        headers: { Authorization: `Bearer ${token}` },
      });
      setSelectedRfqDetail(detail);
    } catch (err: any) {
      console.error("Error fetching RFQ detail:", err);
    } finally {
      setIsLoadingRfqDetail(false);
    }
  };

  // Live Material Search for Dynamic Rows
  const handleMaterialSearch = async (index: number, query: string) => {
    const updated = [...reqItems];
    updated[index].search_query = query;
    updated[index].material_name = query;
    setReqItems(updated);

    if (query.trim().length < 2) {
      updated[index].search_results = [];
      setReqItems([...updated]);
      return;
    }

    updated[index].is_searching = true;
    try {
      const res: any = await fetchApi(`/catalogue/materials?q=${encodeURIComponent(query)}&limit=8`);
      updated[index].search_results = res.items || [];
    } catch (err) {
      console.error("Material search error:", err);
      updated[index].search_results = [];
    } finally {
      updated[index].is_searching = false;
      setReqItems([...updated]);
    }
  };

  const handleSelectMaterial = (index: number, mat: any) => {
    const updated = [...reqItems];
    updated[index].material_id = mat.id;
    updated[index].material_name = mat.name;
    updated[index].subcategory_name = mat.subcategory_name || "General";
    updated[index].unit = mat.unit || updated[index].unit || "Unit";
    updated[index].search_query = mat.name;
    updated[index].search_results = [];
    if (mat.spec && !updated[index].spec_notes) {
      updated[index].spec_notes = mat.spec;
    }
    setReqItems(updated);
  };

  const addRequirementRow = () => {
    setReqItems([
      ...reqItems,
      {
        material_id: "",
        material_name: "",
        subcategory_name: "General",
        quantity: 50,
        unit: "Nos",
        spec_notes: "",
        search_query: "",
        search_results: [],
        is_searching: false,
      }
    ]);
  };

  const removeRequirementRow = (index: number) => {
    if (reqItems.length <= 1) return;
    setReqItems(reqItems.filter((_, i) => i !== index));
  };

  const handleCreateRequirement = async (e: React.FormEvent) => {
    e.preventDefault();
    setCreateReqError(null);

    if (!reqTitle.trim()) {
      setCreateReqError("Requirement title is required.");
      return;
    }
    if (!reqDeliveryAddress.trim()) {
      setCreateReqError("Delivery site address is required.");
      return;
    }
    if (reqItems.length === 0) {
      setCreateReqError("Add at least one material line item.");
      return;
    }

    for (let i = 0; i < reqItems.length; i++) {
      const it = reqItems[i];
      if (!it.material_name.trim()) {
        setCreateReqError(`Line item #${i + 1}: Material name is required.`);
        return;
      }
      if (it.quantity <= 0) {
        setCreateReqError(`Line item #${i + 1}: Quantity must be greater than zero.`);
        return;
      }
      if (!it.unit.trim()) {
        setCreateReqError(`Line item #${i + 1}: Unit is required.`);
        return;
      }
    }

    setIsCreatingReq(true);
    try {
      const payload = {
        project_id: reqProjectId ? reqProjectId.trim() : null,
        title: reqTitle.trim(),
        delivery_address: reqDeliveryAddress.trim(),
        delivery_date: reqDeliveryDate || null,
        items: reqItems.map((it) => ({
          material_id: it.material_id || null,
          material_name: it.material_name.trim(),
          subcategory_name: it.subcategory_name.trim() || "General",
          quantity: Number(it.quantity),
          unit: it.unit.trim(),
          spec_notes: it.spec_notes.trim() || null,
        })),
      };

      const res: any = await fetchApi("/procurement/requirements", {
        method: "POST",
        headers: { Authorization: `Bearer ${token}` },
        body: JSON.stringify(payload),
      });

      setShowCreateRequirement(false);
      setReqTitle("");
      setReqDeliveryDate("");
      setReqItems([
        {
          material_id: "",
          material_name: "",
          subcategory_name: "General",
          quantity: 100,
          unit: "Bags",
          spec_notes: "",
          search_query: "",
          search_results: [],
          is_searching: false,
        }
      ]);

      setActionNotice(`Requirement "${res.title}" created with Permanent ID: ${res.requirement_code}`);
      loadDashboardData(token);
      setActiveTab("requests");
      setTimeout(() => setActionNotice(null), 5000);
    } catch (err: any) {
      setCreateReqError(err.message || "Failed to create requirement.");
    } finally {
      setIsCreatingReq(false);
    }
  };

  const handleAmalImport = async (e: React.FormEvent) => {
    e.preventDefault();
    setAmalImportError(null);
    if (!amalIndentId.trim() || !amalProjectCode.trim() || !amalTitle.trim() || !amalSiteAddress.trim()) {
      setAmalImportError("All header fields are required.");
      return;
    }

    setIsImportingAmal(true);
    try {
      const payload = {
        external_indent_id: amalIndentId.trim(),
        project_code: amalProjectCode.trim(),
        title: amalTitle.trim(),
        site_address: amalSiteAddress.trim(),
        delivery_date: amalDeliveryDate || null,
        items: amalItems.map((it) => ({
          material_name: it.material_name.trim(),
          category_hint: it.category_hint.trim(),
          quantity: Number(it.quantity),
          unit: it.unit.trim(),
          spec: it.spec.trim() || null,
        })),
      };

      const data: any = await fetchApi("/amal/webhook/indent", {
        method: "POST",
        headers: { Authorization: `Bearer ${token}` },
        body: JSON.stringify(payload),
      });

      setShowAmalModal(false);
      setAmalIndentId("");
      setAmalTitle("");
      setActionNotice(`Amal Indent "${payload.external_indent_id}" ingested with Canonical Reference: ${data.requirement_code || data.requirement_id}`);
      loadDashboardData(token);
      setActiveTab("requests");
      setTimeout(() => setActionNotice(null), 5000);
    } catch (err: any) {
      setAmalImportError(err.message || "Failed to ingest Amal indent.");
    } finally {
      setIsImportingAmal(false);
    }
  };

  const towns = [
    "Nagercoil",
    "Thuckalay",
    "Marthandam",
    "Colachel",
    "Karungal",
    "Kottaram",
    "Kanyakumari",
    "Suchindram",
    "Thingalnagar",
  ];

  if (!isLoggedIn && !loading) {
    return (
      <div className="min-h-[75vh] flex items-center justify-center p-6 bg-slate-50">
        <div className="max-w-md w-full bg-white border-4 border-black p-8 shadow-[8px_8px_0px_#000] text-center space-y-6">
          <div className="w-16 h-16 bg-[#FF5500] text-black border-2 border-black flex items-center justify-center text-3xl font-black mx-auto shadow-[3px_3px_0px_#000]">
            🔒
          </div>
          <div className="space-y-2">
            <h2 className="text-2xl font-black uppercase text-black">Sign In Required</h2>
            <p className="text-xs font-bold text-slate-600 leading-relaxed">
              Post Requirement, Digital RFQ Dispatch, and Purchase Management are protected builder features. Please sign in or register to access this procurement workspace.
            </p>
          </div>
          <div className="space-y-3 pt-2">
            <Link
              href="/auth?role=builder&mode=login"
              className="block w-full py-3 bg-[#FF5500] hover:bg-[#e04b00] text-black font-black text-xs uppercase tracking-wider border-2 border-black shadow-[3px_3px_0px_#000] active:translate-x-[1px] active:translate-y-[1px] active:shadow-none transition"
            >
              Sign In as Builder →
            </Link>
            <Link
              href="/auth?role=builder&mode=register"
              className="block w-full py-2.5 bg-white hover:bg-slate-100 text-black font-black text-xs uppercase tracking-wider border-2 border-black shadow-[3px_3px_0px_#000] transition"
            >
              New Builder? Create Account
            </Link>
          </div>
        </div>
      </div>
    );
  }

  return (
    <div className="min-h-screen bg-white text-black font-sans selection:bg-[#FF5500] selection:text-white pb-16">
      {/* Top Banner / Org Context Bar */}
      <div className="bg-white border-b-4 border-black px-4 sm:px-8 py-3">
        <div className="max-w-7xl mx-auto flex flex-col sm:flex-row sm:items-center justify-between gap-3">
          <div className="flex items-center gap-3">
            <span className="bg-[#FF5500] text-black font-black px-3 py-1 border-2 border-black uppercase text-xs sm:text-sm tracking-wider shadow-[2px_2px_0px_#000]">
              BUILDER PORTAL
            </span>
            <span className="text-xs font-black uppercase tracking-tight text-black">
              ORGANIZATION: {user?.org_name || "KANYAKUMARI BUILDERS & INFRA LTD"}
            </span>
          </div>

          {/* Navigation Tabs */}
          <div className="flex flex-wrap items-center gap-1.5 sm:gap-2">
            <button
              onClick={() => setActiveTab("overview")}
              className={`px-3 py-1.5 text-xs font-black uppercase border-2 border-black transition ${
                activeTab === "overview"
                  ? "bg-black text-white shadow-[2px_2px_0px_#FF5500]"
                  : "bg-white text-black hover:bg-[#FF5500]"
              }`}
            >
              Dashboard
            </button>
            <button
              onClick={() => setActiveTab("projects")}
              className={`px-3 py-1.5 text-xs font-black uppercase border-2 border-black transition ${
                activeTab === "projects"
                  ? "bg-black text-white shadow-[2px_2px_0px_#FF5500]"
                  : "bg-white text-black hover:bg-[#FF5500]"
              }`}
            >
              Projects ({projects.length})
            </button>
            <button
              onClick={() => setActiveTab("requests")}
              className={`px-3 py-1.5 text-xs font-black uppercase border-2 border-black transition ${
                activeTab === "requests"
                  ? "bg-black text-white shadow-[2px_2px_0px_#FF5500]"
                  : "bg-white text-black hover:bg-[#FF5500]"
              }`}
            >
              Requests ({requirements.length})
            </button>
            <button
              onClick={() => setActiveTab("rfqs")}
              className={`px-3 py-1.5 text-xs font-black uppercase border-2 border-black transition ${
                activeTab === "rfqs"
                  ? "bg-black text-white shadow-[2px_2px_0px_#FF5500]"
                  : "bg-white text-black hover:bg-[#FF5500]"
              }`}
            >
              RFQs ({rfqs.length})
            </button>
            <button
              onClick={() => setActiveTab("pos")}
              className={`px-3 py-1.5 text-xs font-black uppercase border-2 border-black transition ${
                activeTab === "pos"
                  ? "bg-black text-white shadow-[2px_2px_0px_#FF5500]"
                  : "bg-white text-black hover:bg-[#FF5500]"
              }`}
            >
              POs ({pos.length})
            </button>
          </div>
        </div>
      </div>

      {/* Action Notification Banner */}
      {actionNotice && (
        <div className="bg-white border-b-4 border-black px-4 py-2.5 shadow-[0px_4px_0px_#000]">
          <div className="max-w-7xl mx-auto flex justify-between items-center text-xs font-black uppercase">
            <span>&check; {actionNotice}</span>
            <button
              onClick={() => setActionNotice(null)}
              className="bg-black text-white px-2 py-0.5 border border-black hover:bg-[#FF5500] hover:text-black"
            >
              DISMISS
            </button>
          </div>
        </div>
      )}

      {/* Main Content Area */}
      <main className="max-w-7xl mx-auto px-4 sm:px-8 pt-8 pb-16">
        {/* ========================================================
            TAB 1: OVERVIEW COMMAND CENTER
           ======================================================== */}
        {activeTab === "overview" && (
          <div className="space-y-8">
            {/* Header & Quick Action Bar */}
            <div className="flex flex-col md:flex-row justify-between items-start md:items-end gap-4 border-b-4 border-black pb-6">
              <div>
                <h1 className="text-3xl sm:text-4xl font-black uppercase tracking-tight text-black">
                  Procurement Command Center
                </h1>
                <p className="text-xs sm:text-sm font-bold uppercase text-black/70 mt-1">
                  Kanyakumari District &bull; Real-time Project Inquiries & Supplier Fulfillment
                </p>
              </div>

              <div className="flex flex-wrap items-center gap-3">
                <button
                  type="button"
                  onClick={() => setShowCreateProject(true)}
                  className="px-4 py-2.5 bg-[#FF5500] text-black font-black uppercase text-xs border-3 border-black shadow-[3px_3px_0px_#000] hover:translate-x-[1px] hover:translate-y-[1px] hover:shadow-none transition"
                >
                  + Create Project
                </button>
                <button
                  type="button"
                  onClick={() => setShowCreateRequirement(true)}
                  className="px-4 py-2.5 bg-[#FF5500] text-black font-black uppercase text-xs border-3 border-black shadow-[3px_3px_0px_#000] hover:translate-x-[1px] hover:translate-y-[1px] hover:shadow-none transition"
                >
                  + New Requirement
                </button>
                <Link
                  href="/catalogue"
                  className="px-4 py-2.5 bg-white text-black font-black uppercase text-xs border-3 border-black shadow-[3px_3px_0px_#000] hover:bg-[#FF5500] transition"
                >
                  Materials Catalogue
                </Link>
                <button
                  type="button"
                  onClick={() => {
                    if (projects.length > 0) {
                      setAmalProjectCode(projects[0].project_code);
                      setAmalSiteAddress(projects[0].site_address);
                    }
                    setAmalIndentId(`IND-AMAL-${Math.floor(1000 + Math.random() * 9000)}`);
                    setAmalTitle("Phase 1 Structural Concrete & Masonry");
                    setShowAmalModal(true);
                  }}
                  className="px-4 py-2.5 bg-white text-black font-black uppercase text-xs border-3 border-black shadow-[3px_3px_0px_#000] hover:bg-[#FF5500] transition"
                >
                  Import from Amal
                </button>
              </div>
            </div>

            {/* 8 SUMMARY METRIC CARDS */}
            <div>
              <div className="flex justify-between items-center mb-3">
                <h2 className="text-sm font-black uppercase tracking-wider text-black">
                  Operational Metrics & Milestones
                </h2>
                <span className="text-[11px] font-bold uppercase text-black/60">
                  Live Database Counters
                </span>
              </div>

              <div className="grid grid-cols-2 md:grid-cols-4 gap-4">
                {/* 1. Active Projects */}
                <div
                  onClick={() => setActiveTab("projects")}
                  className="bg-white border-3 border-black p-4 shadow-[4px_4px_0px_#000] cursor-pointer hover:-translate-y-1 hover:shadow-[6px_6px_0px_#000] transition-all"
                >
                  <span className="text-[10px] font-black uppercase text-black/70 tracking-wider">
                    01. Active Projects
                  </span>
                  <div className="text-3xl sm:text-4xl font-black mt-1 text-black">
                    {metrics?.active_projects ?? projects.length}
                  </div>
                  <span className="text-[10px] font-bold uppercase underline text-[#FF5500] mt-2 block">
                    View Projects &rarr;
                  </span>
                </div>

                {/* 2. Purchase Requests */}
                <div
                  onClick={() => setActiveTab("requests")}
                  className="bg-white border-3 border-black p-4 shadow-[4px_4px_0px_#000] cursor-pointer hover:-translate-y-1 hover:shadow-[6px_6px_0px_#000] transition-all"
                >
                  <span className="text-[10px] font-black uppercase text-black/70 tracking-wider">
                    02. Purchase Requests
                  </span>
                  <div className="text-3xl sm:text-4xl font-black mt-1 text-black">
                    {metrics?.purchase_requests ?? requirements.length}
                  </div>
                  <span className="text-[10px] font-bold uppercase underline text-[#FF5500] mt-2 block">
                    View Requests &rarr;
                  </span>
                </div>

                {/* 3. RFQs Awaiting Quotations */}
                <div
                  onClick={() => setActiveTab("rfqs")}
                  className="bg-white border-3 border-black p-4 shadow-[4px_4px_0px_#000] cursor-pointer hover:-translate-y-1 hover:shadow-[6px_6px_0px_#000] transition-all"
                >
                  <span className="text-[10px] font-black uppercase text-black/70 tracking-wider">
                    03. Awaiting RFQs
                  </span>
                  <div className="text-3xl sm:text-4xl font-black mt-1 text-black">
                    {metrics?.rfqs_awaiting ?? rfqs.length}
                  </div>
                  <span className="text-[10px] font-bold uppercase underline text-[#FF5500] mt-2 block">
                    View Broadcasts &rarr;
                  </span>
                </div>

                {/* 4. Quotations Received */}
                <div
                  onClick={() => setActiveTab("rfqs")}
                  className="bg-white border-3 border-black p-4 shadow-[4px_4px_0px_#000] cursor-pointer hover:-translate-y-1 hover:shadow-[6px_6px_0px_#000] transition-all"
                >
                  <span className="text-[10px] font-black uppercase text-black/70 tracking-wider">
                    04. Quotes Received
                  </span>
                  <div className="text-3xl sm:text-4xl font-black mt-1 text-black">
                    {metrics?.quotes_received ?? 0}
                  </div>
                  <span className="text-[10px] font-bold uppercase underline text-[#FF5500] mt-2 block">
                    Review Responses &rarr;
                  </span>
                </div>

                {/* 5. Comparison Pending */}
                <div
                  onClick={() => setActiveTab("rfqs")}
                  className="bg-white border-3 border-black p-4 shadow-[4px_4px_0px_#000] cursor-pointer hover:-translate-y-1 hover:shadow-[6px_6px_0px_#000] transition-all"
                >
                  <span className="text-[10px] font-black uppercase text-black/70 tracking-wider">
                    05. Comparison Pending
                  </span>
                  <div className="text-3xl sm:text-4xl font-black mt-1 text-black">
                    {metrics?.comparison_pending ?? 0}
                  </div>
                  <span className="text-[10px] font-bold uppercase underline text-[#FF5500] mt-2 block">
                    Side-by-Side Matrix &rarr;
                  </span>
                </div>

                {/* 6. Approvals Pending */}
                <div
                  onClick={() => setActiveTab("rfqs")}
                  className="bg-white border-3 border-black p-4 shadow-[4px_4px_0px_#000] cursor-pointer hover:-translate-y-1 hover:shadow-[6px_6px_0px_#000] transition-all"
                >
                  <span className="text-[10px] font-black uppercase text-black/70 tracking-wider">
                    06. Approvals Pending
                  </span>
                  <div className="text-3xl sm:text-4xl font-black mt-1 text-black">
                    {metrics?.approvals_pending ?? 0}
                  </div>
                  <span className="text-[10px] font-bold uppercase underline text-[#FF5500] mt-2 block">
                    Authorize Awards &rarr;
                  </span>
                </div>

                {/* 7. Supplier POs Issued */}
                <div
                  onClick={() => setActiveTab("pos")}
                  className="bg-white border-3 border-black p-4 shadow-[4px_4px_0px_#000] cursor-pointer hover:-translate-y-1 hover:shadow-[6px_6px_0px_#000] transition-all"
                >
                  <span className="text-[10px] font-black uppercase text-black/70 tracking-wider">
                    07. POs Issued
                  </span>
                  <div className="text-3xl sm:text-4xl font-black mt-1 text-black">
                    {metrics?.pos_issued ?? pos.length}
                  </div>
                  <span className="text-[10px] font-bold uppercase underline text-[#FF5500] mt-2 block">
                    Track Orders &rarr;
                  </span>
                </div>

                {/* 8. Deliveries Pending */}
                <div
                  onClick={() => setActiveTab("pos")}
                  className="bg-white border-3 border-black p-4 shadow-[4px_4px_0px_#000] cursor-pointer hover:-translate-y-1 hover:shadow-[6px_6px_0px_#000] transition-all"
                >
                  <span className="text-[10px] font-black uppercase text-black/70 tracking-wider">
                    08. Deliveries Pending
                  </span>
                  <div className="text-3xl sm:text-4xl font-black mt-1 text-black">
                    {metrics?.deliveries_pending ?? 0}
                  </div>
                  <span className="text-[10px] font-bold uppercase underline text-[#FF5500] mt-2 block">
                    Fulfillment Status &rarr;
                  </span>
                </div>
              </div>
            </div>

            {/* Split View: Recent Requests & Audit Timeline */}
            <div className="grid grid-cols-1 lg:grid-cols-2 gap-8">
              {/* Recent Requests Section */}
              <div className="border-4 border-black p-6 bg-white shadow-[6px_6px_0px_#000]">
                <div className="flex justify-between items-center border-b-3 border-black pb-3 mb-4">
                  <h3 className="text-base font-black uppercase tracking-tight text-black">
                    Recent Purchase Requests
                  </h3>
                  <button
                    onClick={() => setActiveTab("requests")}
                    className="text-xs font-bold uppercase underline text-[#FF5500]"
                  >
                    View All &rarr;
                  </button>
                </div>

                {requirements.length === 0 ? (
                  <p className="text-xs font-bold uppercase text-black/60 py-4 text-center">
                    No purchase requests submitted yet.
                  </p>
                ) : (
                  <div className="space-y-3">
                    {requirements.slice(0, 4).map((req) => (
                      <div
                        key={req.id}
                        onClick={() => openRequirementDetail(req.id)}
                        className="p-3 border-2 border-black bg-white hover:bg-[#FF5500]/10 flex items-center justify-between transition cursor-pointer"
                      >
                        <div>
                          <div className="flex items-center gap-2 mb-1">
                            <span className="font-mono text-[10px] font-black uppercase bg-black text-white px-1.5 py-0.5">
                              {req.requirement_code || req.id}
                            </span>
                            <span className="text-[9px] font-black uppercase border border-black px-1.5 py-0.2">
                              {req.source}
                            </span>
                          </div>
                          <div className="font-bold text-xs uppercase text-black">
                            {req.title}
                          </div>
                          <div className="text-[10px] font-bold text-black/60 uppercase">
                            {req.project_name} &bull; {req.items_count || 1} ITEM(S)
                          </div>
                        </div>
                        <span className="text-[10px] font-black uppercase px-2 py-1 bg-[#FF5500] text-black border border-black">
                          {req.status}
                        </span>
                      </div>
                    ))}
                  </div>
                )}
              </div>

              {/* Audit Timeline Section */}
              <div className="border-4 border-black p-6 bg-white shadow-[6px_6px_0px_#000]">
                <div className="flex justify-between items-center border-b-3 border-black pb-3 mb-4">
                  <h3 className="text-base font-black uppercase tracking-tight text-black">
                    Audit Activity Timeline
                  </h3>
                  <span className="text-[11px] font-bold uppercase text-black/60">
                    Immutable System Log
                  </span>
                </div>

                {recentActivity.length === 0 ? (
                  <p className="text-xs font-bold uppercase text-black/60 py-4 text-center">
                    No recent audit events.
                  </p>
                ) : (
                  <div className="space-y-2.5">
                    {recentActivity.slice(0, 5).map((log) => (
                      <div
                        key={log.id}
                        className="p-2.5 border-2 border-black bg-white flex items-center justify-between text-xs"
                      >
                        <div className="flex items-center gap-2">
                          <span className="font-black uppercase text-black">
                            &bull; {log.action}
                          </span>
                          <span className="text-[10px] font-mono text-black/60 uppercase">
                            {log.entity_type}
                          </span>
                        </div>
                        <span className="text-[10px] font-mono text-black/60">
                          {log.timestamp.split("T")[0]}
                        </span>
                      </div>
                    ))}
                  </div>
                )}
              </div>
            </div>
          </div>
        )}

        {/* ========================================================
            TAB 2: PROJECT MANAGEMENT & LISTING
           ======================================================== */}
        {activeTab === "projects" && (
          <div className="space-y-6">
            <div className="flex flex-col sm:flex-row justify-between items-start sm:items-center gap-4 border-b-4 border-black pb-4">
              <div>
                <h1 className="text-2xl sm:text-3xl font-black uppercase tracking-tight">
                  Construction Projects
                </h1>
                <p className="text-xs sm:text-sm font-bold uppercase text-black/70 mt-1">
                  Active job sites and permanent project references across Kanyakumari
                </p>
              </div>
              <button
                type="button"
                onClick={() => setShowCreateProject(true)}
                className="px-5 py-2.5 bg-[#FF5500] text-black font-black uppercase text-xs border-3 border-black shadow-[3px_3px_0px_#000] hover:translate-x-[1px] hover:translate-y-[1px] hover:shadow-none transition"
              >
                + New Project
              </button>
            </div>

            {/* Projects Grid */}
            {projects.length === 0 ? (
              <div className="border-4 border-black p-8 text-center bg-white shadow-[6px_6px_0px_#000]">
                <h3 className="text-lg font-black uppercase">No Projects Found</h3>
                <p className="text-xs font-bold uppercase text-black/60 mt-1">
                  Create your first project to start generating purchase requests and broadcasting RFQs.
                </p>
                <button
                  type="button"
                  onClick={() => setShowCreateProject(true)}
                  className="mt-4 px-4 py-2 bg-[#FF5500] text-black font-black uppercase text-xs border-2 border-black"
                >
                  Create Project Now
                </button>
              </div>
            ) : (
              <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-6">
                {projects.map((proj) => (
                  <div
                    key={proj.id}
                    className="border-3 border-black p-5 bg-white shadow-[5px_5px_0px_#000] flex flex-col justify-between"
                  >
                    <div>
                      <div className="flex justify-between items-start gap-2 mb-2">
                        <span className="font-mono text-xs font-black uppercase bg-black text-white px-2 py-0.5">
                          {proj.project_code}
                        </span>
                        <span className="text-[10px] font-black uppercase px-2 py-0.5 bg-[#FF5500] text-black border border-black">
                          {proj.status}
                        </span>
                      </div>
                      <h3 className="text-lg font-black uppercase tracking-tight text-black mt-1">
                        {proj.name}
                      </h3>
                      <p className="text-xs font-bold uppercase text-black/70 mt-2">
                        📍 {proj.site_address}
                        <br />
                        {proj.town}, KANYAKUMARI &bull; PIN {proj.pincode}
                      </p>

                      <div className="mt-4 pt-3 border-t-2 border-black grid grid-cols-2 gap-2 text-xs">
                        <div className="bg-slate-50 p-2 border border-black">
                          <span className="block text-[10px] font-black uppercase text-slate-500">Requirements</span>
                          <span className="font-mono font-black text-base text-black">{proj.requirements_count || 0}</span>
                        </div>
                        <div className="bg-slate-50 p-2 border border-black">
                          <span className="block text-[10px] font-black uppercase text-slate-500">Purchase Orders</span>
                          <span className="font-mono font-black text-base text-[#FF5500]">{proj.pos_count || 0}</span>
                        </div>
                      </div>
                    </div>

                    <div className="mt-6 pt-3 border-t-2 border-black flex gap-2">
                      <button
                        type="button"
                        onClick={() => openProjectDetail(proj.id)}
                        className="flex-1 py-2 bg-white text-black font-black uppercase text-xs border-2 border-black hover:bg-black hover:text-white transition"
                      >
                        Project Details
                      </button>
                      <button
                        type="button"
                        onClick={() => {
                          setReqProjectId(proj.id);
                          setReqDeliveryAddress(proj.site_address);
                          setShowCreateRequirement(true);
                        }}
                        className="px-3 py-2 bg-[#FF5500] text-black font-black uppercase text-xs border-2 border-black hover:shadow-none transition"
                      >
                        + Request
                      </button>
                    </div>
                  </div>
                ))}
              </div>
            )}
          </div>
        )}

        {/* ========================================================
            TAB 3: PURCHASE REQUESTS LIST
           ======================================================== */}
        {activeTab === "requests" && (
          <div className="space-y-6">
            <div className="flex flex-col sm:flex-row justify-between items-start sm:items-center gap-4 border-b-4 border-black pb-4">
              <div>
                <h1 className="text-2xl sm:text-3xl font-black uppercase tracking-tight">
                  Purchase Requests
                </h1>
                <p className="text-xs sm:text-sm font-bold uppercase text-black/70 mt-1">
                  Procurement requests entered directly or imported from Amal ERP
                </p>
              </div>
              <div className="flex gap-2">
                <button
                  type="button"
                  onClick={() => setShowCreateRequirement(true)}
                  className="px-4 py-2 bg-[#FF5500] text-black font-black uppercase text-xs border-3 border-black shadow-[3px_3px_0px_#000] hover:translate-x-[1px] hover:translate-y-[1px] hover:shadow-none transition"
                >
                  + New Purchase Request
                </button>
                <button
                  type="button"
                  onClick={() => {
                    if (projects.length > 0) {
                      setAmalProjectCode(projects[0].project_code);
                      setAmalSiteAddress(projects[0].site_address);
                    }
                    setAmalIndentId(`IND-AMAL-${Math.floor(1000 + Math.random() * 9000)}`);
                    setAmalTitle("Phase 1 Masonry Blocks & Rebar");
                    setShowAmalModal(true);
                  }}
                  className="px-4 py-2 bg-white text-black font-black uppercase text-xs border-3 border-black shadow-[3px_3px_0px_#000] hover:bg-[#FF5500] transition"
                >
                  Import from Amal
                </button>
              </div>
            </div>

            {requirements.length === 0 ? (
              <div className="border-4 border-black p-8 text-center bg-white shadow-[6px_6px_0px_#000]">
                <h3 className="text-lg font-black uppercase">No Purchase Requests</h3>
                <p className="text-xs font-bold uppercase text-black/60 mt-1">
                  No material requirements have been drafted or submitted.
                </p>
                <button
                  type="button"
                  onClick={() => setShowCreateRequirement(true)}
                  className="mt-4 px-4 py-2 bg-[#FF5500] text-black font-black uppercase text-xs border-2 border-black"
                >
                  Create Requirement Now
                </button>
              </div>
            ) : (
              <div className="space-y-4">
                {requirements.map((req) => (
                  <div
                    key={req.id}
                    className="border-3 border-black p-5 bg-white shadow-[4px_4px_0px_#000] flex flex-col md:flex-row md:items-center justify-between gap-4"
                  >
                    <div>
                      <div className="flex items-center gap-2 mb-1">
                        <span className="font-mono text-xs font-black uppercase bg-black text-white px-2 py-0.5">
                          {req.requirement_code || req.id}
                        </span>
                        <span className={`text-[10px] font-black uppercase px-2 py-0.5 border border-black ${
                          req.source === "amal" ? "bg-[#FF5500] text-black" : "bg-white text-black"
                        }`}>
                          SOURCE: {req.source}
                        </span>
                        {req.project_code && (
                          <span className="font-mono text-[10px] font-black uppercase bg-white border border-black px-1.5 py-0.5">
                            PROJECT: {req.project_code}
                          </span>
                        )}
                      </div>
                      <h3 className="text-base font-black uppercase tracking-tight text-black">
                        {req.title}
                      </h3>
                      <div className="text-xs font-bold uppercase text-black/60 mt-1">
                        Project: {req.project_name || "Assigned Project"} &bull; {req.items_count || 1} Material Line Item(s) &bull; Required: {req.delivery_date || "Open schedule"}
                      </div>
                      <div className="text-[11px] font-bold uppercase text-black/50 mt-0.5">
                        📍 {req.delivery_address}
                      </div>
                    </div>

                    <div className="flex items-center gap-3">
                      <span className="text-xs font-black uppercase px-3 py-1 bg-[#FF5500] text-black border-2 border-black">
                        {req.status}
                      </span>
                      <button
                        type="button"
                        onClick={() => openRequirementDetail(req.id)}
                        className="px-3 py-1.5 bg-white text-black font-black uppercase text-xs border-2 border-black hover:bg-black hover:text-white transition"
                      >
                        View Details
                      </button>
                      <button
                        type="button"
                        onClick={async () => {
                          try {
                            const detail: any = await fetchApi(`/procurement/requirements/${req.id}`, {
                              headers: { Authorization: `Bearer ${token}` },
                            });
                            openCreateRfqModal(detail);
                          } catch (err: any) {
                            console.error(err);
                          }
                        }}
                        className="px-3 py-1.5 bg-[#FF5500] text-black font-black uppercase text-xs border-2 border-black shadow-[2px_2px_0px_#000] hover:translate-x-[1px] hover:translate-y-[1px] hover:shadow-none transition"
                      >
                        + Create RFQ
                      </button>
                    </div>
                  </div>
                ))}
              </div>
            )}
          </div>
        )}

        {/* ========================================================
            TAB 4: RFQS & QUOTATION BROADCASTS
           ======================================================== */}
        {activeTab === "rfqs" && (
          <div className="space-y-6">
            <div className="flex flex-col sm:flex-row justify-between items-start sm:items-center gap-4 border-b-4 border-black pb-4">
              <div>
                <h1 className="text-2xl sm:text-3xl font-black uppercase tracking-tight">
                  Quotation Requests (RFQs)
                </h1>
                <p className="text-xs sm:text-sm font-bold uppercase text-black/70 mt-1">
                  RFQs broadcast to local suppliers and incoming price quotes
                </p>
              </div>
            </div>

            {rfqs.length === 0 ? (
              <div className="border-4 border-black p-8 text-center bg-white shadow-[6px_6px_0px_#000]">
                <h3 className="text-lg font-black uppercase">No Active RFQs</h3>
                <p className="text-xs font-bold uppercase text-black/60 mt-1">
                  Create a purchase request to broadcast RFQ invitations to matching vendors.
                </p>
              </div>
            ) : (
              <div className="space-y-4">
                {rfqs.map((rfq) => (
                  <div
                    key={rfq.id}
                    className="border-3 border-black p-5 bg-white shadow-[4px_4px_0px_#000] flex flex-col md:flex-row md:items-center justify-between gap-4"
                  >
                    <div>
                      <div className="flex flex-wrap items-center gap-2 mb-1">
                        <span className="font-mono text-xs font-black uppercase bg-[#FF5500] text-black px-2 py-0.5 border border-black">
                          {rfq.rfq_number}
                        </span>
                        <span className="text-[10px] font-black uppercase bg-black text-white px-2 py-0.5">
                          Status: {rfq.status}
                        </span>
                        {rfq.requirement_code && (
                          <span className="text-[10px] font-black uppercase bg-white text-black border border-black px-1.5 py-0.5">
                            Req: {rfq.requirement_code}
                          </span>
                        )}
                        {rfq.project_name && (
                          <span className="text-[10px] font-black uppercase bg-white text-black border border-black px-1.5 py-0.5">
                            Project: {rfq.project_name}
                          </span>
                        )}
                      </div>
                      <h3 className="text-base font-black uppercase text-black mt-1">
                        {rfq.title || `RFQ ${rfq.rfq_number}`}
                      </h3>
                      <div className="text-xs font-bold uppercase text-black/70 mt-1">
                        {rfq.line_items_count || 0} Material Line Item(s) &bull; {rfq.invites_count || 0} Vendors Invited &bull; {rfq.quotes_count || 0} Quotes Received
                      </div>
                      <div className="text-[11px] font-bold text-black/60 uppercase mt-0.5">
                        Submission Deadline: {rfq.submission_deadline || "Open until fulfilled"} {rfq.delivery_address && `• 📍 ${rfq.delivery_address}`}
                      </div>
                    </div>

                    <div className="flex items-center gap-3">
                      <button
                        type="button"
                        onClick={() => openRfqDetail(rfq.id)}
                        className="px-3 py-2 bg-white text-black font-black uppercase text-xs border-2 border-black hover:bg-black hover:text-white transition"
                      >
                        View Items & Vendors
                      </button>
                      <Link
                        href={`/portal/builder/rfqs/${rfq.id}/compare`}
                        className="px-4 py-2 bg-black text-white font-black uppercase text-xs border-2 border-black hover:bg-[#FF5500] hover:text-black transition"
                      >
                        Compare Quotes &rarr;
                      </Link>
                    </div>
                  </div>
                ))}
              </div>
            )}
          </div>
        )}

        {/* ========================================================
            TAB 5: PURCHASE ORDERS (ISSUED ORDERS)
           ======================================================== */}
        {activeTab === "pos" && (
          <div className="space-y-6">
            <div className="flex flex-col sm:flex-row justify-between items-start sm:items-center gap-4 border-b-4 border-black pb-4">
              <div>
                <h1 className="text-2xl sm:text-3xl font-black uppercase tracking-tight">
                  Supplier Purchase Orders
                </h1>
                <p className="text-xs sm:text-sm font-bold uppercase text-black/70 mt-1">
                  Legally binding purchase orders issued to awarded suppliers
                </p>
              </div>
            </div>

            {pos.length === 0 ? (
              <div className="border-4 border-black p-8 text-center bg-white shadow-[6px_6px_0px_#000]">
                <h3 className="text-lg font-black uppercase">No Purchase Orders Issued</h3>
                <p className="text-xs font-bold uppercase text-black/60 mt-1">
                  Authorize awarded quotations to generate official supplier purchase orders.
                </p>
              </div>
            ) : (
              <div className="space-y-4">
                {pos.map((po) => (
                  <div
                    key={po.id}
                    className="border-3 border-black p-5 bg-white shadow-[4px_4px_0px_#000] flex flex-col md:flex-row md:items-center justify-between gap-4"
                  >
                    <div>
                      <div className="flex items-center gap-2 mb-1">
                        <span className="font-mono text-xs font-black uppercase bg-black text-white px-2 py-0.5">
                          {po.po_number}
                        </span>
                        <span className="text-[10px] font-black uppercase bg-[#FF5500] text-black border border-black px-2 py-0.5">
                          Status: {po.status}
                        </span>
                      </div>
                      <h3 className="text-base font-black uppercase text-black mt-1">
                        Supplier: {po.vendor_name}
                      </h3>
                      <div className="text-xs font-bold text-black/60 uppercase mt-0.5">
                        Issued Date: {po.created_at.split("T")[0]} &bull; Total Value:{" "}
                        <span className="font-mono font-black text-black">
                          {po.total_inr}
                        </span>
                      </div>
                    </div>

                    <div className="flex items-center gap-3">
                      <span className="text-xs font-black uppercase px-3 py-1 bg-white text-black border-2 border-black">
                        Track Delivery
                      </span>
                    </div>
                  </div>
                ))}
              </div>
            )}
          </div>
        )}
      </main>

      {/* ========================================================
          MODAL 1: CREATE PROJECT (NEO-BRUTALIST)
         ======================================================== */}
      {showCreateProject && (
        <div className="fixed inset-0 z-50 bg-black/70 flex items-center justify-center p-4">
          <div className="bg-white border-4 border-black shadow-[10px_10px_0px_#000] max-w-lg w-full p-6 sm:p-8 space-y-6">
            <div className="flex justify-between items-center border-b-3 border-black pb-3">
              <h2 className="text-xl font-black uppercase tracking-tight">
                Create Construction Project
              </h2>
              <button
                type="button"
                onClick={() => setShowCreateProject(false)}
                className="text-xs font-black uppercase px-2 py-1 bg-white border-2 border-black hover:bg-[#FF5500]"
              >
                [CLOSE]
              </button>
            </div>

            {createProjectError && (
              <div className="p-3 bg-white border-2 border-black text-xs font-black uppercase text-black">
                <span className="bg-[#FF5500] text-white px-1.5 py-0.5 mr-1">ERROR</span>
                {createProjectError}
              </div>
            )}

            <form onSubmit={handleCreateProject} className="space-y-4">
              <div>
                <label className="block text-xs font-black uppercase tracking-wider mb-1">
                  Project Name <span className="text-[#FF5500]">*</span>
                </label>
                <input
                  type="text"
                  value={newProjectName}
                  onChange={(e) => setNewProjectName(e.target.value)}
                  placeholder="e.g. Cape Comorin Heights Phase 1"
                  className="w-full bg-white border-3 border-black p-2.5 font-bold text-sm text-black focus:outline-none focus:border-[#FF5500]"
                />
              </div>

              <div>
                <label className="block text-xs font-black uppercase tracking-wider mb-1">
                  Site Address <span className="text-[#FF5500]">*</span>
                </label>
                <input
                  type="text"
                  value={newSiteAddress}
                  onChange={(e) => setNewSiteAddress(e.target.value)}
                  placeholder="e.g. Plot 14, Asaripallam Road, Vadasery"
                  className="w-full bg-white border-3 border-black p-2.5 font-bold text-sm text-black focus:outline-none focus:border-[#FF5500]"
                />
              </div>

              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="block text-xs font-black uppercase tracking-wider mb-1">
                    Locality / Town
                  </label>
                  <select
                    value={newTown}
                    onChange={(e) => setNewTown(e.target.value)}
                    className="w-full bg-white border-3 border-black p-2.5 font-bold text-xs text-black focus:outline-none focus:border-[#FF5500]"
                  >
                    {towns.map((t) => (
                      <option key={t} value={t}>
                        {t}
                      </option>
                    ))}
                  </select>
                </div>

                <div>
                  <label className="block text-xs font-black uppercase tracking-wider mb-1">
                    Postal PIN
                  </label>
                  <input
                    type="text"
                    value={newPincode}
                    onChange={(e) => setNewPincode(e.target.value)}
                    placeholder="629001"
                    className="w-full bg-white border-3 border-black p-2.5 font-bold text-xs text-black focus:outline-none focus:border-[#FF5500]"
                  />
                </div>
              </div>

              <div className="p-3 bg-slate-50 border-2 border-black text-xs font-bold text-slate-700 flex items-center gap-2">
                <span className="text-base">🏷️</span>
                <span>The backend will automatically generate a permanent, unique <strong>Project ID</strong> (e.g., <code>NB-2026-XXXX</code>) upon creation.</span>
              </div>

              <div className="pt-2 flex justify-end gap-3">
                <button
                  type="button"
                  onClick={() => setShowCreateProject(false)}
                  className="px-4 py-2.5 bg-white text-black font-black uppercase text-xs border-2 border-black hover:bg-black hover:text-white"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  disabled={isCreatingProject}
                  className="px-6 py-2.5 bg-[#FF5500] text-black font-black uppercase text-xs border-3 border-black shadow-[3px_3px_0px_#000] hover:translate-x-[1px] hover:translate-y-[1px] hover:shadow-none"
                >
                  {isCreatingProject ? "Saving..." : "Create Project"}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* ========================================================
          MODAL 2: PROJECT DETAIL VIEW (NEO-BRUTALIST)
         ======================================================== */}
      {selectedProject && (
        <div className="fixed inset-0 z-50 bg-black/70 flex items-center justify-center p-4">
          <div className="bg-white border-4 border-black shadow-[10px_10px_0px_#000] max-w-2xl w-full p-6 sm:p-8 space-y-6 max-h-[90vh] overflow-y-auto">
            <div className="flex justify-between items-center border-b-3 border-black pb-3">
              <div>
                <span className="font-mono text-xs font-black uppercase px-2 py-0.5 bg-black text-white">
                  {selectedProject.project_code}
                </span>
                <h2 className="text-xl sm:text-2xl font-black uppercase tracking-tight text-black mt-1">
                  {selectedProject.name}
                </h2>
              </div>
              <button
                type="button"
                onClick={() => setSelectedProject(null)}
                className="text-xs font-black uppercase px-2 py-1 bg-white border-2 border-black hover:bg-[#FF5500]"
              >
                [CLOSE]
              </button>
            </div>

            <div className="space-y-4">
              <div className="grid grid-cols-2 gap-3 text-xs">
                <div className="p-3 border-2 border-black bg-white">
                  <span className="font-black text-black/60 block uppercase">Site Location</span>
                  <div className="font-bold uppercase mt-1">
                    {selectedProject.site_address}, {selectedProject.town} &bull; PIN {selectedProject.pincode}
                  </div>
                </div>
                <div className="p-3 border-2 border-black bg-white">
                  <span className="font-black text-black/60 block uppercase">Budget Allocation</span>
                  <div className="font-mono font-black text-base mt-1">
                    {selectedProject.budget_inr}
                  </div>
                </div>
              </div>

              {/* Requirements under this project */}
              <div className="pt-2">
                <h4 className="text-xs font-black uppercase tracking-wider mb-2">
                  Associated Purchase Requests ({selectedProject.requirements?.length || 0})
                </h4>
                {selectedProject.requirements?.length === 0 ? (
                  <p className="text-xs font-bold uppercase text-black/60 p-3 border border-black">
                    No purchase requests linked to this project yet.
                  </p>
                ) : (
                  <div className="space-y-2">
                    {selectedProject.requirements?.map((req: any) => (
                      <div
                        key={req.id}
                        onClick={() => openRequirementDetail(req.id)}
                        className="p-2.5 border-2 border-black bg-white flex items-center justify-between text-xs cursor-pointer hover:bg-[#FF5500]/10"
                      >
                        <span className="font-bold uppercase">{req.title}</span>
                        <span className="font-black uppercase px-2 py-0.5 bg-[#FF5500] text-black border border-black text-[10px]">
                          {req.status}
                        </span>
                      </div>
                    ))}
                  </div>
                )}
              </div>

              {/* Purchase Orders under this project */}
              <div className="pt-2">
                <h4 className="text-xs font-black uppercase tracking-wider mb-2">
                  Issued Supplier Purchase Orders ({selectedProject.purchase_orders?.length || 0})
                </h4>
                {selectedProject.purchase_orders?.length === 0 ? (
                  <p className="text-xs font-bold uppercase text-black/60 p-3 border border-black">
                    No supplier POs issued for this project yet.
                  </p>
                ) : (
                  <div className="space-y-2">
                    {selectedProject.purchase_orders?.map((po: any) => (
                      <div
                        key={po.id}
                        className="p-2.5 border-2 border-black bg-white flex items-center justify-between text-xs"
                      >
                        <div>
                          <span className="font-mono font-black">{po.po_number}</span>
                          <span className="text-black/60 ml-2 font-bold uppercase">
                            {po.vendor_name}
                          </span>
                        </div>
                        <span className="font-mono font-black">{po.total_inr}</span>
                      </div>
                    ))}
                  </div>
                )}
              </div>
            </div>

            <div className="pt-4 border-t-3 border-black flex justify-end">
              <button
                type="button"
                onClick={() => setSelectedProject(null)}
                className="px-5 py-2 bg-black text-white font-black uppercase text-xs border-2 border-black"
              >
                Close View
              </button>
            </div>
          </div>
        </div>
      )}

      {/* ========================================================
          MODAL 3: NEW PURCHASE REQUIREMENT FORM (PHASE 3)
         ======================================================== */}
      {showCreateRequirement && (
        <div className="fixed inset-0 z-50 bg-black/70 flex items-center justify-center p-4">
          <div className="bg-white border-4 border-black shadow-[10px_10px_0px_#000] max-w-4xl w-full p-6 sm:p-8 space-y-6 max-h-[92vh] overflow-y-auto">
            <div className="flex justify-between items-center border-b-3 border-black pb-3">
              <div>
                <span className="bg-[#FF5500] text-black font-black uppercase text-[10px] px-2 py-0.5 border border-black">
                  PHASE 3 WORKFLOW
                </span>
                <h2 className="text-xl sm:text-2xl font-black uppercase tracking-tight mt-1">
                  Create Purchase Requirement
                </h2>
              </div>
              <button
                type="button"
                onClick={() => setShowCreateRequirement(false)}
                className="text-xs font-black uppercase px-2 py-1 bg-white border-2 border-black hover:bg-[#FF5500]"
              >
                [CLOSE]
              </button>
            </div>

            {createReqError && (
              <div className="p-3 bg-white border-2 border-black text-xs font-black uppercase text-black">
                <span className="bg-[#FF5500] text-white px-1.5 py-0.5 mr-1">ERROR</span>
                {createReqError}
              </div>
            )}

            <form onSubmit={handleCreateRequirement} className="space-y-6">
              {/* Project Selection & Title */}
              <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                <div>
                  <label className="block text-xs font-black uppercase tracking-wider mb-1">
                    Assign to Project (Optional)
                  </label>
                  <select
                    value={reqProjectId}
                    onChange={(e) => {
                      setReqProjectId(e.target.value);
                      const proj = projects.find((p) => p.id === e.target.value);
                      if (proj) setReqDeliveryAddress(proj.site_address);
                    }}
                    className="w-full bg-white border-3 border-black p-2.5 font-bold text-xs text-black focus:outline-none focus:border-[#FF5500]"
                  >
                    <option value="">(No Project • Direct Quick Requirement)</option>
                    {projects.map((p) => (
                      <option key={p.id} value={p.id}>
                        [{p.project_code}] {p.name}
                      </option>
                    ))}
                  </select>
                  {reqProjectId ? (
                    <div className="mt-1 text-[11px] font-black text-emerald-800 bg-emerald-50 p-1.5 border border-emerald-600 flex items-center gap-1.5">
                      <span>✓</span>
                      <span>Target Project ID: <strong>{projects.find((p) => p.id === reqProjectId)?.project_code}</strong></span>
                    </div>
                  ) : (
                    <div className="mt-1 text-[11px] font-bold text-slate-600">
                      ℹ Direct requisition will be processed without creating a dedicated project.
                    </div>
                  )}
                </div>

                <div>
                  <label className="block text-xs font-black uppercase tracking-wider mb-1">
                    Requirement Title <span className="text-[#FF5500]">*</span>
                  </label>
                  <input
                    type="text"
                    value={reqTitle}
                    onChange={(e) => setReqTitle(e.target.value)}
                    placeholder="e.g. Foundation Concrete & Rebar Batch 1"
                    className="w-full bg-white border-3 border-black p-2.5 font-bold text-xs text-black focus:outline-none focus:border-[#FF5500]"
                  />
                </div>
              </div>

              {/* Delivery Details */}
              <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
                <div className="md:col-span-2">
                  <label className="block text-xs font-black uppercase tracking-wider mb-1">
                    Site Delivery Address <span className="text-[#FF5500]">*</span>
                  </label>
                  <input
                    type="text"
                    value={reqDeliveryAddress}
                    onChange={(e) => setReqDeliveryAddress(e.target.value)}
                    placeholder="e.g. Plot 14, Asaripallam Road, Vadasery"
                    className="w-full bg-white border-3 border-black p-2.5 font-bold text-xs text-black focus:outline-none focus:border-[#FF5500]"
                  />
                </div>

                <div>
                  <label className="block text-xs font-black uppercase tracking-wider mb-1">
                    Required Delivery Date
                  </label>
                  <input
                    type="date"
                    value={reqDeliveryDate}
                    onChange={(e) => setReqDeliveryDate(e.target.value)}
                    className="w-full bg-white border-3 border-black p-2 font-bold text-xs text-black focus:outline-none focus:border-[#FF5500]"
                  />
                </div>
              </div>

              {/* Dynamic Multiple Material Rows */}
              <div className="border-3 border-black p-4 bg-white space-y-4">
                <div className="flex justify-between items-center border-b-2 border-black pb-2">
                  <span className="text-xs font-black uppercase tracking-wider">
                    Material Line Items ({reqItems.length})
                  </span>
                  <button
                    type="button"
                    onClick={addRequirementRow}
                    className="px-3 py-1 bg-[#FF5500] text-black font-black uppercase text-xs border-2 border-black hover:bg-black hover:text-white transition"
                  >
                    + Add Material Row
                  </button>
                </div>

                <div className="space-y-4">
                  {reqItems.map((item, idx) => (
                    <div
                      key={idx}
                      className="border-2 border-black p-3 bg-white space-y-3 relative shadow-[2px_2px_0px_#000]"
                    >
                      <div className="flex justify-between items-center">
                        <span className="text-[11px] font-black uppercase bg-black text-white px-2 py-0.5">
                          Line Item #{idx + 1}
                        </span>
                        {reqItems.length > 1 && (
                          <button
                            type="button"
                            onClick={() => removeRequirementRow(idx)}
                            className="text-[10px] font-black uppercase px-2 py-0.5 bg-white border border-black hover:bg-black hover:text-white"
                          >
                            Remove
                          </button>
                        )}
                      </div>

                      {/* Material Search & Autocomplete */}
                      <div className="relative">
                        <label className="block text-[10px] font-black uppercase tracking-wider mb-0.5">
                          Search 6,319 Catalogue Materials or Custom Name <span className="text-[#FF5500]">*</span>
                        </label>
                        <input
                          type="text"
                          value={item.search_query}
                          onChange={(e) => handleMaterialSearch(idx, e.target.value)}
                          placeholder="Type 'cement', 'steel', 'brick', 'sand', 'paint'..."
                          className="w-full bg-white border-2 border-black p-2 font-bold text-xs text-black focus:outline-none focus:border-[#FF5500]"
                        />

                        {/* Autocomplete Dropdown */}
                        {item.search_results && item.search_results.length > 0 && (
                          <div className="absolute left-0 right-0 top-full mt-1 z-30 bg-white border-3 border-black shadow-[4px_4px_0px_#000] max-h-48 overflow-y-auto">
                            {item.search_results.map((mat: any) => (
                              <div
                                key={mat.id}
                                onClick={() => handleSelectMaterial(idx, mat)}
                                className="p-2 border-b border-black/20 hover:bg-[#FF5500]/20 cursor-pointer text-xs"
                              >
                                <div className="font-black uppercase text-black">{mat.name}</div>
                                <div className="text-[10px] text-black/70 font-bold uppercase">
                                  {mat.subcategory_name} &bull; Unit: {mat.unit || "Unit"} &bull; {mat.spec || "Standard Spec"}
                                </div>
                              </div>
                            ))}
                          </div>
                        )}
                      </div>

                      <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                        <div>
                          <label className="block text-[10px] font-black uppercase tracking-wider mb-0.5">
                            Quantity <span className="text-[#FF5500]">*</span>
                          </label>
                          <input
                            type="number"
                            min="1"
                            value={item.quantity}
                            onChange={(e) => {
                              const updated = [...reqItems];
                              updated[idx].quantity = parseInt(e.target.value) || 0;
                              setReqItems(updated);
                            }}
                            className="w-full bg-white border-2 border-black p-1.5 font-bold text-xs text-black"
                          />
                        </div>

                        <div>
                          <label className="block text-[10px] font-black uppercase tracking-wider mb-0.5">
                            Unit <span className="text-[#FF5500]">*</span>
                          </label>
                          <select
                            value={item.unit}
                            onChange={(e) => {
                              const updated = [...reqItems];
                              updated[idx].unit = e.target.value;
                              setReqItems(updated);
                            }}
                            className="w-full bg-white border-2 border-black p-1.5 font-bold text-xs text-black"
                          >
                            <option value="Bags">Bags</option>
                            <option value="Tonnes">Tonnes</option>
                            <option value="Nos">Nos (Pieces)</option>
                            <option value="Sq.Ft">Sq.Ft</option>
                            <option value="Cu.Ft">Cu.Ft</option>
                            <option value="Cum">Cum (Cubic Metre)</option>
                            <option value="Meters">Meters</option>
                            <option value="Litres">Litres</option>
                            <option value="Unit">Unit</option>
                          </select>
                        </div>

                        <div>
                          <label className="block text-[10px] font-black uppercase tracking-wider mb-0.5">
                            Subcategory Tag
                          </label>
                          <input
                            type="text"
                            value={item.subcategory_name}
                            onChange={(e) => {
                              const updated = [...reqItems];
                              updated[idx].subcategory_name = e.target.value;
                              setReqItems(updated);
                            }}
                            className="w-full bg-white border-2 border-black p-1.5 font-bold text-xs text-black"
                          />
                        </div>
                      </div>

                      <div>
                        <label className="block text-[10px] font-black uppercase tracking-wider mb-0.5">
                          Technical Specifications & Notes (Optional)
                        </label>
                        <input
                          type="text"
                          value={item.spec_notes}
                          onChange={(e) => {
                            const updated = [...reqItems];
                            updated[idx].spec_notes = e.target.value;
                            setReqItems(updated);
                          }}
                          placeholder="e.g. 53-grade OPC, Fe550D test-certified, 9-inch solid block"
                          className="w-full bg-white border-2 border-black p-1.5 font-bold text-xs text-black"
                        />
                      </div>
                    </div>
                  ))}
                </div>
              </div>

              <div className="p-3 bg-white border-2 border-black text-[11px] font-bold uppercase text-black/80">
                Notice: A permanent requirement ID (e.g. <span className="font-mono font-black text-black">REQ-YYYYMMDD-XXX</span>) will be automatically assigned on submission.
              </div>

              <div className="pt-2 flex justify-end gap-3">
                <button
                  type="button"
                  onClick={() => setShowCreateRequirement(false)}
                  className="px-4 py-2.5 bg-white text-black font-black uppercase text-xs border-2 border-black hover:bg-black hover:text-white"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  disabled={isCreatingReq}
                  className="px-6 py-2.5 bg-[#FF5500] text-black font-black uppercase text-xs border-3 border-black shadow-[3px_3px_0px_#000] hover:translate-x-[1px] hover:translate-y-[1px] hover:shadow-none"
                >
                  {isCreatingReq ? "Submitting..." : "Submit Purchase Requirement"}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* ========================================================
          MODAL 4: REQUIREMENT DETAIL VIEW (NEO-BRUTALIST)
         ======================================================== */}
      {selectedRequirement && (
        <div className="fixed inset-0 z-50 bg-black/70 flex items-center justify-center p-4">
          <div className="bg-white border-4 border-black shadow-[10px_10px_0px_#000] max-w-3xl w-full p-6 sm:p-8 space-y-6 max-h-[90vh] overflow-y-auto">
            <div className="flex justify-between items-center border-b-3 border-black pb-3">
              <div>
                <div className="flex items-center gap-2">
                  <span className="font-mono text-xs font-black uppercase px-2 py-0.5 bg-black text-white">
                    {selectedRequirement.requirement_code || selectedRequirement.id}
                  </span>
                  <span className={`text-[10px] font-black uppercase px-2 py-0.5 border border-black ${
                    selectedRequirement.source === "amal" ? "bg-[#FF5500] text-black" : "bg-white text-black"
                  }`}>
                    SOURCE: {selectedRequirement.source}
                  </span>
                </div>
                <h2 className="text-xl sm:text-2xl font-black uppercase tracking-tight text-black mt-1">
                  {selectedRequirement.title}
                </h2>
              </div>
              <button
                type="button"
                onClick={() => setSelectedRequirement(null)}
                className="text-xs font-black uppercase px-2 py-1 bg-white border-2 border-black hover:bg-[#FF5500]"
              >
                [CLOSE]
              </button>
            </div>

            <div className="space-y-4 text-xs">
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div className="p-3 border-2 border-black bg-white">
                  <span className="font-black text-black/60 block uppercase">Project Information</span>
                  <div className="font-bold uppercase mt-1">
                    {selectedRequirement.project_name}
                    {selectedRequirement.project_code && (
                      <span className="ml-2 font-mono font-black text-black">
                        ({selectedRequirement.project_code})
                      </span>
                    )}
                  </div>
                </div>

                <div className="p-3 border-2 border-black bg-white">
                  <span className="font-black text-black/60 block uppercase">Delivery Target</span>
                  <div className="font-bold uppercase mt-1">
                    Schedule: {selectedRequirement.delivery_date || "Open Schedule"}
                  </div>
                  <div className="text-black/70 mt-0.5">
                    📍 {selectedRequirement.delivery_address}
                  </div>
                </div>
              </div>

              {/* Material Line Items Table */}
              <div className="border-3 border-black bg-white">
                <div className="p-3 bg-black text-white font-black uppercase tracking-wider text-xs flex justify-between">
                  <span>Material Line Items ({selectedRequirement.items?.length || 0})</span>
                  <span>Quantity & RFQ Status</span>
                </div>
                <div className="divide-y-2 divide-black">
                  {selectedRequirement.items?.map((it: any, i: number) => (
                    <div key={it.id || i} className="p-3 flex justify-between items-center text-xs">
                      <div>
                        <div className="flex items-center gap-2">
                          <span className="font-black uppercase text-black">
                            {i + 1}. {it.material_name}
                          </span>
                          {it.is_in_active_rfq && (
                            <span className="font-mono text-[9px] font-black uppercase bg-[#FF5500] text-black px-1.5 py-0.5 border border-black">
                              In Active {it.active_rfq_number}
                            </span>
                          )}
                        </div>
                        <div className="text-[10px] font-bold text-black/60 uppercase mt-0.5">
                          Category: {it.subcategory_name || "General"}
                        </div>
                        {it.spec_notes && (
                          <div className="text-[10px] font-mono text-black/70 mt-0.5">
                            Spec: {it.spec_notes}
                          </div>
                        )}
                      </div>
                      <div className="text-right">
                        <span className="font-mono font-black text-sm text-black block">
                          {it.quantity} {it.unit}
                        </span>
                      </div>
                    </div>
                  ))}
                </div>
              </div>
            </div>

            <div className="pt-4 border-t-3 border-black flex justify-between items-center gap-3">
              <button
                type="button"
                onClick={() => {
                  const req = selectedRequirement;
                  setSelectedRequirement(null);
                  openCreateRfqModal(req);
                }}
                className="px-5 py-2 bg-[#FF5500] text-black font-black uppercase text-xs border-2 border-black shadow-[2px_2px_0px_#000] hover:translate-x-[1px] hover:translate-y-[1px] hover:shadow-none transition"
              >
                + Create RFQ from this Requirement
              </button>
              <button
                type="button"
                onClick={() => setSelectedRequirement(null)}
                className="px-5 py-2 bg-black text-white font-black uppercase text-xs border-2 border-black hover:bg-[#FF5500] hover:text-black transition"
              >
                Close View
              </button>
            </div>
          </div>
        </div>
      )}

      {/* ========================================================
          MODAL 5: AMAL ERP IMPORT SIMULATION (PHASE 3)
         ======================================================== */}
      {showAmalModal && (
        <div className="fixed inset-0 z-50 bg-black/70 flex items-center justify-center p-4">
          <div className="bg-white border-4 border-black shadow-[10px_10px_0px_#000] max-w-xl w-full p-6 sm:p-8 space-y-5 max-h-[90vh] overflow-y-auto">
            <div className="flex justify-between items-center border-b-3 border-black pb-3">
              <div>
                <span className="bg-[#FF5500] text-black font-black uppercase text-[10px] px-2 py-0.5 border border-black">
                  EXTERNAL INTEGRATION
                </span>
                <h2 className="text-xl font-black uppercase tracking-tight mt-1">
                  Amal ERP Webhook Ingestion
                </h2>
              </div>
              <button
                type="button"
                onClick={() => setShowAmalModal(false)}
                className="text-xs font-black uppercase px-2 py-1 bg-white border-2 border-black hover:bg-[#FF5500]"
              >
                [CLOSE]
              </button>
            </div>

            {amalImportError && (
              <div className="p-3 bg-white border-2 border-black text-xs font-black uppercase text-black">
                <span className="bg-[#FF5500] text-white px-1.5 py-0.5 mr-1">ERROR</span>
                {amalImportError}
              </div>
            )}

            <form onSubmit={handleAmalImport} className="space-y-4 text-xs">
              <div className="p-3 bg-white border-2 border-black text-[11px] font-bold uppercase text-black/80">
                Notice: Simulates an inbound JSON requisition event from Amal ERP hitting <span className="font-mono text-black font-black">/api/v1/amal/webhook/indent</span>. Idempotent and mapped directly into canonical NanjilBuilds requirements.
              </div>

              <div>
                <label className="block text-xs font-black uppercase tracking-wider mb-1">
                  Amal External Indent ID <span className="text-[#FF5500]">*</span>
                </label>
                <input
                  type="text"
                  value={amalIndentId}
                  onChange={(e) => setAmalIndentId(e.target.value)}
                  placeholder="e.g. IND-AMAL-9021"
                  className="w-full bg-white border-3 border-black p-2 font-mono font-bold text-xs text-black"
                />
              </div>

              <div>
                <label className="block text-xs font-black uppercase tracking-wider mb-1">
                  Project Reference Code <span className="text-[#FF5500]">*</span>
                </label>
                <input
                  type="text"
                  value={amalProjectCode}
                  onChange={(e) => setAmalProjectCode(e.target.value)}
                  placeholder="e.g. NB-2026-0010"
                  className="w-full bg-white border-3 border-black p-2 font-mono font-bold text-xs text-black"
                />
              </div>

              <div>
                <label className="block text-xs font-black uppercase tracking-wider mb-1">
                  Requisition Title <span className="text-[#FF5500]">*</span>
                </label>
                <input
                  type="text"
                  value={amalTitle}
                  onChange={(e) => setAmalTitle(e.target.value)}
                  placeholder="e.g. Phase 1 Masonry Blocks & Rebar"
                  className="w-full bg-white border-3 border-black p-2 font-bold text-xs text-black"
                />
              </div>

              <div>
                <label className="block text-xs font-black uppercase tracking-wider mb-1">
                  Delivery Site Address <span className="text-[#FF5500]">*</span>
                </label>
                <input
                  type="text"
                  value={amalSiteAddress}
                  onChange={(e) => setAmalSiteAddress(e.target.value)}
                  placeholder="e.g. Plot 12, Main Road, Nagercoil"
                  className="w-full bg-white border-3 border-black p-2 font-bold text-xs text-black"
                />
              </div>

              {/* Items Preview */}
              <div className="border-2 border-black p-3 bg-white space-y-2">
                <span className="font-black uppercase tracking-wider block">
                  Items to Ingest ({amalItems.length}):
                </span>
                {amalItems.map((it, i) => (
                  <div key={i} className="flex justify-between border-b border-black/20 pb-1">
                    <span className="font-bold uppercase">{it.material_name} ({it.category_hint})</span>
                    <span className="font-mono font-black">{it.quantity} {it.unit}</span>
                  </div>
                ))}
              </div>

              <div className="pt-2 flex justify-end gap-3">
                <button
                  type="button"
                  onClick={() => setShowAmalModal(false)}
                  className="px-4 py-2.5 bg-white text-black font-black uppercase text-xs border-2 border-black hover:bg-black hover:text-white"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  disabled={isImportingAmal}
                  className="px-6 py-2.5 bg-[#FF5500] text-black font-black uppercase text-xs border-3 border-black shadow-[3px_3px_0px_#000] hover:translate-x-[1px] hover:translate-y-[1px] hover:shadow-none"
                >
                  {isImportingAmal ? "Ingesting..." : "Ingest Amal Indent"}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* ========================================================
          MODAL 6: CREATE RFQ & VENDOR MATCHING WORKFLOW (PHASE 4)
         ======================================================== */}
      {showCreateRfqModal && rfqRequirement && (
        <div className="fixed inset-0 z-50 bg-black/75 flex items-center justify-center p-4">
          <div className="bg-white border-4 border-black shadow-[12px_12px_0px_#000] max-w-4xl w-full p-6 sm:p-8 space-y-6 max-h-[92vh] overflow-y-auto">
            {/* Modal Header */}
            <div className="flex justify-between items-start border-b-4 border-black pb-4">
              <div>
                <div className="flex items-center gap-2">
                  <span className="bg-[#FF5500] text-black font-black uppercase text-[10px] px-2 py-0.5 border border-black shadow-[1px_1px_0px_#000]">
                    PHASE 4 RFQ WORKFLOW
                  </span>
                  <span className="font-mono text-xs font-black uppercase px-2 py-0.5 bg-black text-white">
                    {rfqRequirement.requirement_code || rfqRequirement.id}
                  </span>
                  <span className="text-xs font-bold uppercase text-black/70">
                    Project: {rfqRequirement.project_name || "Assigned Project"}
                  </span>
                </div>
                <h2 className="text-2xl sm:text-3xl font-black uppercase tracking-tight text-black mt-1">
                  Create Quotation Request (RFQ)
                </h2>
              </div>
              <button
                type="button"
                onClick={() => setShowCreateRfqModal(false)}
                className="text-xs font-black uppercase px-2.5 py-1.5 bg-white border-2 border-black hover:bg-[#FF5500] transition"
              >
                [CLOSE]
              </button>
            </div>

            {/* Stepper Indicator */}
            <div className="grid grid-cols-3 border-3 border-black bg-white text-xs font-black uppercase text-center">
              <div className={`p-2.5 border-r-3 border-black ${rfqStep === 1 ? "bg-[#FF5500] text-black" : rfqStep > 1 ? "bg-black text-white" : "bg-white text-black/40"}`}>
                1. Select Line Items
              </div>
              <div className={`p-2.5 border-r-3 border-black ${rfqStep === 2 ? "bg-[#FF5500] text-black" : rfqStep > 2 ? "bg-black text-white" : "bg-white text-black/40"}`}>
                2. Details & Matching
              </div>
              <div className={`p-2.5 ${rfqStep === 3 ? "bg-[#FF5500] text-black" : "bg-white text-black/40"}`}>
                3. Review & Issue RFQ
              </div>
            </div>

            {/* Error Message */}
            {rfqError && (
              <div className="p-3 bg-white border-3 border-black text-xs font-black uppercase text-black shadow-[2px_2px_0px_#000]">
                <span className="bg-[#FF5500] text-black px-1.5 py-0.5 mr-2">NOTICE</span>
                {rfqError}
              </div>
            )}

            {/* STEP 1: SELECT LINE ITEMS */}
            {rfqStep === 1 && (
              <div className="space-y-4">
                <div className="p-3 bg-white border-2 border-black text-xs font-bold uppercase text-black/80">
                  Select which material line items from this requirement to include in this RFQ. You can create multiple trade-specific RFQs from the same requirement (e.g. one for Cement, another for Steel or Masonry).
                </div>

                <div className="border-3 border-black bg-white divide-y-2 divide-black">
                  <div className="p-3 bg-black text-white font-black uppercase text-xs flex justify-between items-center">
                    <span>Available Requirement Line Items ({rfqRequirement.items?.length || 0})</span>
                    <span>Action / Status</span>
                  </div>

                  {rfqRequirement.items?.map((it: any) => {
                    const isChecked = selectedLineItemIds.includes(it.id);
                    const isLocked = Boolean(it.is_in_active_rfq);

                    return (
                      <div
                        key={it.id}
                        className={`p-4 flex items-center justify-between gap-4 transition ${
                          isLocked ? "bg-gray-100 opacity-70" : isChecked ? "bg-[#FF5500]/10" : "bg-white"
                        }`}
                      >
                        <div className="flex items-center gap-3">
                          <input
                            type="checkbox"
                            disabled={isLocked}
                            checked={isChecked}
                            onChange={(e) => {
                              if (e.target.checked) {
                                setSelectedLineItemIds([...selectedLineItemIds, it.id]);
                              } else {
                                setSelectedLineItemIds(selectedLineItemIds.filter((id) => id !== it.id));
                              }
                            }}
                            className="w-5 h-5 accent-[#FF5500] border-2 border-black cursor-pointer disabled:cursor-not-allowed"
                          />
                          <div>
                            <div className="flex items-center gap-2">
                              <span className="font-black uppercase text-sm text-black">
                                {it.material_name}
                              </span>
                              {isLocked ? (
                                <span className="font-mono text-[9px] font-black uppercase bg-black text-white px-2 py-0.5">
                                  LOCKED IN {it.active_rfq_number}
                                </span>
                              ) : (
                                <span className="text-[10px] font-black uppercase bg-[#FF5500] text-black px-1.5 py-0.5 border border-black">
                                  AVAILABLE
                                </span>
                              )}
                            </div>
                            <div className="text-xs font-bold text-black/60 uppercase mt-0.5">
                              Subcategory: {it.subcategory_name || "General"} &bull; Unit: {it.unit}
                              {it.spec_notes && ` • Spec: ${it.spec_notes}`}
                            </div>
                          </div>
                        </div>

                        <div className="text-right">
                          <span className="font-mono font-black text-base text-black block">
                            {it.quantity} {it.unit}
                          </span>
                        </div>
                      </div>
                    );
                  })}
                </div>

                <div className="flex justify-between items-center pt-2">
                  <div className="text-xs font-black uppercase">
                    Selected Items: <span className="font-mono text-sm text-[#FF5500]">{selectedLineItemIds.length}</span> of {rfqRequirement.items?.length || 0}
                  </div>
                  <button
                    type="button"
                    disabled={selectedLineItemIds.length === 0 || isLoadingMatches}
                    onClick={handleFetchVendorMatches}
                    className="px-6 py-2.5 bg-[#FF5500] text-black font-black uppercase text-xs border-3 border-black shadow-[3px_3px_0px_#000] hover:translate-x-[1px] hover:translate-y-[1px] hover:shadow-none disabled:opacity-50 disabled:cursor-not-allowed transition"
                  >
                    {isLoadingMatches ? "Matching Local Suppliers..." : "Proceed to Matching & Details \u2192"}
                  </button>
                </div>
              </div>
            )}

            {/* STEP 2: RFQ DETAILS & VENDOR MATCHING */}
            {rfqStep === 2 && (
              <div className="space-y-6">
                {/* RFQ Meta Settings */}
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                  <div>
                    <label className="block text-xs font-black uppercase tracking-wider mb-1">
                      RFQ Title <span className="text-[#FF5500]">*</span>
                    </label>
                    <input
                      type="text"
                      value={rfqTitle}
                      onChange={(e) => setRfqTitle(e.target.value)}
                      className="w-full bg-white border-3 border-black p-2 font-bold text-xs text-black focus:outline-none focus:border-[#FF5500]"
                      placeholder="e.g. RFQ for Structural Steel & TMT Rebars"
                    />
                  </div>

                  <div>
                    <label className="block text-xs font-black uppercase tracking-wider mb-1">
                      Quotation Submission Deadline <span className="text-[#FF5500]">*</span>
                    </label>
                    <input
                      type="date"
                      value={rfqDeadline}
                      onChange={(e) => setRfqDeadline(e.target.value)}
                      className="w-full bg-white border-3 border-black p-2 font-bold text-xs text-black focus:outline-none focus:border-[#FF5500]"
                    />
                  </div>
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                  <div>
                    <label className="block text-xs font-black uppercase tracking-wider mb-1">
                      Delivery Site Address
                    </label>
                    <input
                      type="text"
                      value={rfqDeliveryAddress}
                      onChange={(e) => setRfqDeliveryAddress(e.target.value)}
                      className="w-full bg-white border-3 border-black p-2 font-bold text-xs text-black focus:outline-none focus:border-[#FF5500]"
                      placeholder="e.g. Asaripallam Construction Site, Nagercoil"
                    />
                  </div>

                  <div>
                    <label className="block text-xs font-black uppercase tracking-wider mb-1">
                      Instructions to Vendors
                    </label>
                    <input
                      type="text"
                      value={rfqInstructions}
                      onChange={(e) => setRfqInstructions(e.target.value)}
                      className="w-full bg-white border-3 border-black p-2 font-bold text-xs text-black focus:outline-none focus:border-[#FF5500]"
                      placeholder="e.g. Quote including GST, unloading, and site delivery"
                    />
                  </div>
                </div>

                {/* Vendor Matching Cards */}
                <div className="border-3 border-black p-4 bg-white space-y-4">
                  <div className="flex flex-col sm:flex-row justify-between sm:items-center gap-2 border-b-2 border-black pb-2">
                    <div>
                      <span className="text-xs font-black uppercase tracking-wider">
                        Matched Kanyakumari District Suppliers ({matchedVendors.length})
                      </span>
                      <p className="text-[11px] font-bold text-black/60 uppercase">
                        Matched via Catalogue Subcategories, Aliases, and Products Summaries
                      </p>
                    </div>
                    <div className="text-xs font-black uppercase">
                      Invited: <span className="font-mono text-[#FF5500]">{selectedVendorIds.length}</span>
                    </div>
                  </div>

                  {matchedVendors.length === 0 ? (
                    <div className="p-4 border-2 border-black text-center text-xs font-bold uppercase text-black/60">
                      No automated vendor matches found for the selected material subcategories. You can proceed and broadcast to general district suppliers later.
                    </div>
                  ) : (
                    <div className="grid grid-cols-1 md:grid-cols-2 gap-3 max-h-72 overflow-y-auto p-1">
                      {matchedVendors.map((vnd: any) => {
                        const isInvited = selectedVendorIds.includes(vnd.vendor_id);

                        return (
                          <div
                            key={vnd.vendor_id}
                            onClick={() => {
                              if (isInvited) {
                                setSelectedVendorIds(selectedVendorIds.filter((id) => id !== vnd.vendor_id));
                              } else {
                                setSelectedVendorIds([...selectedVendorIds, vnd.vendor_id]);
                              }
                            }}
                            className={`border-2 border-black p-3 cursor-pointer transition relative shadow-[2px_2px_0px_#000] ${
                              isInvited ? "bg-[#FF5500]/15 border-black" : "bg-white hover:bg-gray-50"
                            }`}
                          >
                            <div className="flex items-start justify-between gap-2">
                              <div className="flex items-center gap-2">
                                <input
                                  type="checkbox"
                                  checked={isInvited}
                                  onChange={() => {}} // handled by parent div onClick
                                  className="w-4 h-4 accent-[#FF5500] cursor-pointer"
                                />
                                <div>
                                  <h4 className="font-black uppercase text-xs text-black">
                                    {vnd.name}
                                  </h4>
                                  <div className="text-[10px] font-bold text-black/70 uppercase">
                                    📍 {vnd.town}, {vnd.district} {vnd.pincode ? `• ${vnd.pincode}` : ""}
                                  </div>
                                </div>
                              </div>

                              <div className="flex flex-col items-end gap-1">
                                {vnd.is_verified ? (
                                  <span className="text-[9px] font-black uppercase bg-black text-white px-1.5 py-0.5 border border-black">
                                    VERIFIED
                                  </span>
                                ) : (
                                  <span className="text-[9px] font-black uppercase bg-white text-black border border-black px-1.5 py-0.5">
                                    UNVERIFIED
                                  </span>
                                )}
                              </div>
                            </div>

                            {/* Match Type Badge & Explanation */}
                            <div className="mt-2 pt-2 border-t border-black/20 text-[10px]">
                              <div className="flex items-center gap-1.5 mb-1">
                                <span className={`px-1.5 py-0.5 font-black uppercase text-[9px] ${
                                  vnd.match_type === "subcategory_match"
                                    ? "bg-[#FF5500] text-black"
                                    : vnd.match_type === "alias_match"
                                    ? "bg-black text-white"
                                    : "bg-white text-black border border-black"
                                }`}>
                                  {vnd.match_type === "subcategory_match" ? "SUBCATEGORY MATCH" : vnd.match_type === "alias_match" ? "ALIAS MATCH" : "KEYWORD CANDIDATE"}
                                </span>
                              </div>
                              <p className="text-black/70 font-mono text-[9px] truncate">
                                {vnd.match_explanation}
                              </p>
                              <div className="text-[9px] font-bold text-black/60 mt-0.5">
                                Phone: {vnd.phone_masked || "On File"}
                              </div>
                            </div>
                          </div>
                        );
                      })}
                    </div>
                  )}
                </div>

                <div className="flex justify-between items-center pt-2">
                  <button
                    type="button"
                    onClick={() => setRfqStep(1)}
                    className="px-4 py-2 bg-white text-black font-black uppercase text-xs border-2 border-black hover:bg-black hover:text-white"
                  >
                    &larr; Back to Items
                  </button>
                  <button
                    type="button"
                    onClick={() => setRfqStep(3)}
                    className="px-6 py-2.5 bg-[#FF5500] text-black font-black uppercase text-xs border-3 border-black shadow-[3px_3px_0px_#000] hover:translate-x-[1px] hover:translate-y-[1px] hover:shadow-none transition"
                  >
                    Proceed to Final Review &rarr;
                  </button>
                </div>
              </div>
            )}

            {/* STEP 3: REVIEW & ISSUE RFQ */}
            {rfqStep === 3 && (
              <div className="space-y-6">
                <div className="border-3 border-black p-4 bg-white space-y-3">
                  <h3 className="font-black uppercase text-sm border-b-2 border-black pb-1">
                    RFQ Specification Summary
                  </h3>
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 text-xs">
                    <div>
                      <span className="font-bold text-black/60 block uppercase">RFQ Title:</span>
                      <span className="font-black uppercase">{rfqTitle}</span>
                    </div>
                    <div>
                      <span className="font-bold text-black/60 block uppercase">Submission Deadline:</span>
                      <span className="font-black font-mono uppercase">{rfqDeadline || "Open"}</span>
                    </div>
                    <div>
                      <span className="font-bold text-black/60 block uppercase">Delivery Location:</span>
                      <span className="font-bold uppercase">{rfqDeliveryAddress || "As per project site"}</span>
                    </div>
                    <div>
                      <span className="font-bold text-black/60 block uppercase">Vendor Instructions:</span>
                      <span className="font-bold">{rfqInstructions || "Standard commercial terms"}</span>
                    </div>
                  </div>
                </div>

                {/* Items in this RFQ */}
                <div className="border-3 border-black bg-white">
                  <div className="p-3 bg-black text-white font-black uppercase text-xs flex justify-between">
                    <span>Line Items Included ({selectedLineItemIds.length})</span>
                    <span>Quantity</span>
                  </div>
                  <div className="divide-y-2 divide-black">
                    {rfqRequirement.items
                      ?.filter((it: any) => selectedLineItemIds.includes(it.id))
                      .map((it: any, idx: number) => (
                        <div key={it.id} className="p-3 flex justify-between items-center text-xs">
                          <div>
                            <span className="font-black uppercase">{idx + 1}. {it.material_name}</span>
                            <span className="text-[10px] font-bold text-black/60 uppercase block">
                              Category: {it.subcategory_name} {it.spec_notes && `• Spec: ${it.spec_notes}`}
                            </span>
                          </div>
                          <span className="font-mono font-black text-sm">{it.quantity} {it.unit}</span>
                        </div>
                      ))}
                  </div>
                </div>

                {/* Invited Suppliers Summary */}
                <div className="border-2 border-black p-3 bg-white text-xs">
                  <span className="font-black uppercase block mb-1">
                    Selected Suppliers to Invite ({selectedVendorIds.length}):
                  </span>
                  <div className="flex flex-wrap gap-1.5">
                    {selectedVendorIds.length === 0 ? (
                      <span className="text-black/60 font-bold uppercase">No suppliers selected yet (can be broadcast later).</span>
                    ) : (
                      matchedVendors
                        .filter((v: any) => selectedVendorIds.includes(v.vendor_id))
                        .map((v: any) => (
                          <span key={v.vendor_id} className="px-2 py-0.5 bg-black text-white font-black uppercase text-[10px]">
                            {v.name} ({v.town})
                          </span>
                        ))
                    )}
                  </div>
                </div>

                <div className="p-3 bg-white border-2 border-black text-[11px] font-bold uppercase text-black/80">
                  Notice: Generating this RFQ assigns a permanent, sequential reference <span className="font-mono font-black text-black">RFQ-NGL-YYYY-XXXX</span> and immediately opens quotation intake for invited suppliers.
                </div>

                <div className="flex justify-between items-center pt-2">
                  <button
                    type="button"
                    onClick={() => setRfqStep(2)}
                    className="px-4 py-2 bg-white text-black font-black uppercase text-xs border-2 border-black hover:bg-black hover:text-white"
                  >
                    &larr; Back to Matching
                  </button>
                  <button
                    type="button"
                    disabled={isSubmittingRfq}
                    onClick={handleSubmitRfq}
                    className="px-8 py-3 bg-[#FF5500] text-black font-black uppercase text-sm border-3 border-black shadow-[4px_4px_0px_#000] hover:translate-x-[1px] hover:translate-y-[1px] hover:shadow-none transition disabled:opacity-50"
                  >
                    {isSubmittingRfq ? "Issuing RFQ..." : "\u2713 Confirm & Issue RFQ"}
                  </button>
                </div>
              </div>
            )}
          </div>
        </div>
      )}

      {/* ========================================================
          MODAL 7: RFQ DETAIL VIEW (LINE ITEMS & INVITED VENDORS)
         ======================================================== */}
      {selectedRfqDetail && (
        <div className="fixed inset-0 z-50 bg-black/75 flex items-center justify-center p-4">
          <div className="bg-white border-4 border-black shadow-[12px_12px_0px_#000] max-w-3xl w-full p-6 sm:p-8 space-y-6 max-h-[92vh] overflow-y-auto">
            <div className="flex justify-between items-start border-b-4 border-black pb-3">
              <div>
                <div className="flex items-center gap-2">
                  <span className="font-mono text-xs font-black uppercase bg-[#FF5500] text-black px-2 py-0.5 border border-black shadow-[1px_1px_0px_#000]">
                    {selectedRfqDetail.rfq_number}
                  </span>
                  <span className="text-[10px] font-black uppercase bg-black text-white px-2 py-0.5">
                    STATUS: {selectedRfqDetail.status}
                  </span>
                </div>
                <h2 className="text-xl sm:text-2xl font-black uppercase tracking-tight text-black mt-1">
                  {selectedRfqDetail.title}
                </h2>
              </div>
              <button
                type="button"
                onClick={() => setSelectedRfqDetail(null)}
                className="text-xs font-black uppercase px-2.5 py-1 bg-white border-2 border-black hover:bg-[#FF5500]"
              >
                [CLOSE]
              </button>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 text-xs">
              <div className="p-3 border-2 border-black bg-white">
                <span className="font-black text-black/60 block uppercase">Associated Requirement & Project</span>
                <div className="font-bold uppercase mt-1">
                  {selectedRfqDetail.requirement_code && (
                    <span className="font-mono font-black text-black block">
                      Requirement: {selectedRfqDetail.requirement_code}
                    </span>
                  )}
                  {selectedRfqDetail.project_name && (
                    <span className="text-black/80 block mt-0.5">
                      Project: {selectedRfqDetail.project_name} ({selectedRfqDetail.project_code || ""})
                    </span>
                  )}
                </div>
              </div>

              <div className="p-3 border-2 border-black bg-white">
                <span className="font-black text-black/60 block uppercase">Commercial Parameters</span>
                <div className="font-bold uppercase mt-1">
                  Deadline: {selectedRfqDetail.submission_deadline || "Open"}
                </div>
                {selectedRfqDetail.delivery_address && (
                  <div className="text-black/70 mt-0.5">
                    📍 {selectedRfqDetail.delivery_address}
                  </div>
                )}
              </div>
            </div>

            {/* Line Items Table */}
            <div className="border-3 border-black bg-white">
              <div className="p-3 bg-black text-white font-black uppercase tracking-wider text-xs flex justify-between">
                <span>Material Line Items ({selectedRfqDetail.line_items?.length || 0})</span>
                <span>Requested Quantity</span>
              </div>
              <div className="divide-y-2 divide-black">
                {selectedRfqDetail.line_items?.map((it: any, idx: number) => (
                  <div key={it.rfq_line_item_id || idx} className="p-3 flex justify-between items-center text-xs">
                    <div>
                      <div className="font-black uppercase text-black">
                        {idx + 1}. {it.material_name}
                      </div>
                      <div className="text-[10px] font-bold text-black/60 uppercase">
                        Subcategory: {it.subcategory_name || "General"}
                        {it.spec_notes && ` • Spec: ${it.spec_notes}`}
                      </div>
                    </div>
                    <span className="font-mono font-black text-sm text-black">
                      {it.quantity} {it.unit}
                    </span>
                  </div>
                ))}
              </div>
            </div>

            {/* Invited Vendors */}
            <div className="border-3 border-black bg-white">
              <div className="p-3 bg-black text-white font-black uppercase tracking-wider text-xs flex justify-between">
                <span>Invited District Suppliers ({selectedRfqDetail.invited_vendors?.length || 0})</span>
                <span>Invitation Status</span>
              </div>
              <div className="divide-y-2 divide-black">
                {selectedRfqDetail.invited_vendors?.length === 0 ? (
                  <div className="p-3 text-center text-xs font-bold uppercase text-black/60">
                    No suppliers invited directly.
                  </div>
                ) : (
                  selectedRfqDetail.invited_vendors?.map((v: any, idx: number) => (
                    <div key={v.invitation_id || idx} className="p-3 flex justify-between items-center text-xs">
                      <div>
                        <div className="flex items-center gap-2">
                          <span className="font-black uppercase text-black">
                            {idx + 1}. {v.vendor_name}
                          </span>
                          {v.is_verified && (
                            <span className="text-[9px] font-black uppercase bg-[#FF5500] text-black px-1.5 py-0.2 border border-black">
                              VERIFIED
                            </span>
                          )}
                        </div>
                        <div className="text-[10px] font-bold text-black/60 uppercase">
                          📍 {v.town}
                        </div>
                      </div>
                      <span className="font-mono font-black text-xs uppercase px-2 py-0.5 bg-black text-white">
                        {v.status}
                      </span>
                    </div>
                  ))
                )}
              </div>
            </div>

            <div className="pt-4 border-t-3 border-black flex justify-between items-center">
              <Link
                href={`/portal/builder/rfqs/${selectedRfqDetail.id}/compare`}
                className="px-5 py-2.5 bg-[#FF5500] text-black font-black uppercase text-xs border-2 border-black shadow-[2px_2px_0px_#000] hover:translate-x-[1px] hover:translate-y-[1px] hover:shadow-none transition"
              >
                View Quotations & Compare &rarr;
              </Link>
              <button
                type="button"
                onClick={() => setSelectedRfqDetail(null)}
                className="px-5 py-2 bg-black text-white font-black uppercase text-xs border-2 border-black hover:bg-[#FF5500] hover:text-black transition"
              >
                Close
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
