"use client";

import React, { useEffect, useState } from "react";
import Link from "next/link";
import { fetchApi } from "@/lib/api";
import RequirementFormView, { type RequirementLineInput } from "@/components/procurement/RequirementFormView";
import VendorInviteLinksPanel from "@/components/procurement/VendorInviteLinksPanel";

export default function PostRequirementPage() {
  const [loading, setLoading] = useState(true);
  const [token, setToken] = useState("");
  const [user, setUser] = useState<any>(null);
  const [projects, setProjects] = useState<any[]>([]);
  const [submittedResult, setSubmittedResult] = useState<any>(null);
  const [copied, setCopied] = useState(false);
  const [prefillTitle, setPrefillTitle] = useState<string>("");
  const [prefillItems, setPrefillItems] = useState<RequirementLineInput[] | undefined>(undefined);
  const [prefillEligibilityMode, setPrefillEligibilityMode] = useState<"invite_only" | "all_eligible">("invite_only");
  const [prefillVendors, setPrefillVendors] = useState<Array<{ id: string; name: string }>>([]);
  const [fromCart, setFromCart] = useState<boolean>(false);

  useEffect(() => {
    async function init() {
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

        if (
          parsedUser.role === "admin" ||
          parsedUser.role === "buyer" ||
          parsedUser.role === "approver" ||
          parsedUser.org_type === "builder"
        ) {
          const projData: any = await fetchApi("/projects", {
            headers: { Authorization: `Bearer ${storedToken}` },
          }).catch(() => []);
          setProjects(Array.isArray(projData) ? projData : []);
        }

        const sp = new URLSearchParams(window.location.search);
        const openCart = sp.get("cart") === "1";
        const modeParam = sp.get("mode");
        if (modeParam === "all_eligible") {
          setPrefillEligibilityMode("all_eligible");
        }
        const service = sp.get("rfq_service") || sp.get("service_name");
        const serviceId = sp.get("service_id");
        const materialId = sp.get("material_id");
        const materialName = sp.get("material_name");
        const unitParam = sp.get("unit");
        const vendorId = sp.get("vendor_id");
        const vendorName = sp.get("vendor_name");

        if (vendorId) {
          setPrefillVendors([{ id: vendorId, name: vendorName || vendorId }]);
        }

        if (openCart) {
          const rawCart = JSON.parse(localStorage.getItem("nb_requisition_cart") || "[]");
          if (Array.isArray(rawCart) && rawCart.length > 0) {
            setPrefillItems(
              rawCart.map((c: any) => ({
                material_id: c.material_id || null,
                service_id: c.service_id || null,
                material_name: c.material_name || "",
                subcategory_name: c.subcategory_name || "General",
                quantity: Number(c.quantity) || 1,
                unit: c.unit || "Unit",
                spec_notes: "",
                search_query: c.material_name || "",
                search_results: [],
                is_searching: false,
              }))
            );
            setPrefillTitle(
              rawCart.length > 1
                ? "Requisition Cart Material Request"
                : `Requirement for ${rawCart[0].material_name || "Material"}`
            );
            setFromCart(true);
          }
        } else if (service || serviceId) {
          setPrefillTitle(`Service Quote: ${service || "Service Request"}`);
          setPrefillItems([
            {
              material_id: null,
              service_id: serviceId || null,
              requirement_kind: "service",
              material_name: service || "",
              subcategory_name: service || "General",
              quantity: 1,
              unit: unitParam || "Job",
              spec_notes: "Service quotation request",
              search_query: service || "",
              search_results: [],
              is_searching: false,
            },
          ]);
        } else if (materialName || materialId) {
          setPrefillTitle(`Requirement for ${materialName || "Catalogue Material"}`);
          setPrefillItems([
            {
              material_id: materialId || null,
              service_id: null,
              material_name: materialName || "",
              subcategory_name: "General",
              quantity: 1,
              unit: unitParam || "Unit",
              spec_notes: "",
              search_query: materialName || "",
              search_results: [],
              is_searching: false,
            },
          ]);
        } else if (vendorId) {
          setPrefillTitle(`Direct RFQ to ${vendorName || "Selected Vendor"}`);
        }
      } catch (e) {
        console.error(e);
      } finally {
        setLoading(false);
      }
    }
    init();
  }, []);

  if (loading) {
    return (
      <div className="max-w-4xl mx-auto px-4 py-16 text-center font-black uppercase text-xs">
        Loading Purchase Requirement Form...
      </div>
    );
  }

  if (!token || !user) {
    return (
      <div className="min-h-[70vh] flex items-center justify-center p-6 bg-[#F8FAFC]">
        <div className="max-w-md w-full bg-white border-4 border-black p-8 shadow-[8px_8px_0px_#000] text-center space-y-5">
          <div className="w-14 h-14 bg-[#FF5500] text-black border-2 border-black flex items-center justify-center text-2xl font-black mx-auto shadow-[3px_3px_0px_#000]">
            🔒
          </div>
          <h1 className="text-2xl font-black uppercase text-black">Builder Sign In Required</h1>
          <p className="text-xs font-bold text-slate-600">
            Sign in as a Builder or Admin to post a purchase requirement and generate a shareable vendor quotation form link.
          </p>
          <div className="space-y-3">
            <Link
              href="/auth?role=builder&mode=login&next=/post-requirement"
              className="block w-full py-3 bg-[#FF5500] text-black font-black text-xs uppercase border-2 border-black shadow-[3px_3px_0px_#000]"
            >
              Sign In to Post Requirement &rarr;
            </Link>
            <Link
              href="/auth?role=builder&mode=register&next=/post-requirement"
              className="block w-full py-2.5 bg-white text-black font-black text-xs uppercase border-2 border-black"
            >
              Create Builder Account
            </Link>
          </div>
        </div>
      </div>
    );
  }

  if (user.org_type === "vendor" && user.role !== "admin") {
    return (
      <div className="max-w-xl mx-auto px-4 py-16">
        <div className="bg-white border-4 border-black p-8 shadow-[8px_8px_0px_#000] text-center space-y-4">
          <h1 className="text-xl font-black uppercase text-black">Builder Account Required</h1>
          <p className="text-xs font-bold text-slate-600">
            Posting purchase requirements is reserved for Builder accounts. You are currently signed in as a Vendor.
          </p>
          <Link
            href="/portal/vendor"
            className="inline-block px-5 py-2.5 bg-[#00E5FF] text-black font-black text-xs uppercase border-2 border-black shadow-[3px_3px_0px_#000]"
          >
            Go to Vendor Portal &rarr;
          </Link>
        </div>
      </div>
    );
  }

  const vendorFormPath = submittedResult?.vendor_form_path || (submittedResult?.rfq_id ? `/quote/${submittedResult.rfq_id}` : "");
  const fullVendorUrl =
    typeof window !== "undefined" && vendorFormPath
      ? `${window.location.origin}${vendorFormPath}`
      : vendorFormPath;

  const handleCopy = async () => {
    if (!fullVendorUrl) return;
    try {
      await navigator.clipboard.writeText(fullVendorUrl);
      setCopied(true);
      setTimeout(() => setCopied(false), 3000);
    } catch {
      alert(fullVendorUrl);
    }
  };

  return (
    <div className="max-w-4xl mx-auto px-4 sm:px-6 py-10 space-y-6">
      {submittedResult ? (
        <div className="bg-white border-4 border-black shadow-[10px_10px_0px_#000] p-6 sm:p-8 space-y-6">
          <div className="flex flex-wrap items-center justify-between gap-3 border-b-3 border-black pb-4">
            <div>
              <span className="bg-[#00E676] text-black font-black uppercase text-xs px-2.5 py-1 border-2 border-black">
                ✓ REQUIREMENT &amp; VENDOR FORM CREATED
              </span>
              <h1 className="text-2xl sm:text-3xl font-black uppercase tracking-tight text-black mt-2">
                {submittedResult.title}
              </h1>
            </div>
            <div className="text-right font-mono text-xs space-y-1">
              <div className="bg-black text-white px-2.5 py-1 font-black">
                {submittedResult.requirement_code}
              </div>
              {submittedResult.rfq_number && (
                <div className="bg-[#FF5500] text-black px-2.5 py-1 font-black border border-black">
                  {submittedResult.rfq_number}
                </div>
              )}
            </div>
          </div>

          <div className="p-5 bg-[#FFF7ED] border-3 border-black shadow-[4px_4px_0px_#000] space-y-3">
            <h2 className="text-sm font-black uppercase text-black">
              🔗 Shareable Vendor Quotation Form Link
            </h2>
            <p className="text-xs font-bold text-slate-700">
              Send this link directly to your suppliers via WhatsApp, SMS, or Email. Clicking it opens the form where they fill in their unit rates, GST %, and delivery charges.
            </p>
            <div className="flex flex-col sm:flex-row gap-2">
              <input
                type="text"
                readOnly
                value={fullVendorUrl}
                onClick={(e) => (e.target as HTMLInputElement).select()}
                className="flex-1 bg-white border-2 border-black p-2.5 font-mono text-xs font-bold text-black"
              />
              <button
                type="button"
                onClick={handleCopy}
                className="px-4 py-2.5 bg-[#FF5500] text-black font-black uppercase text-xs border-2 border-black shadow-[2px_2px_0px_#000]"
              >
                {copied ? "✓ Copied!" : "📋 Copy Link"}
              </button>
              <Link
                href={vendorFormPath}
                target="_blank"
                className="px-4 py-2.5 bg-black text-white font-black uppercase text-xs border-2 border-black text-center hover:bg-[#FF5500] hover:text-black transition"
              >
                Open Vendor Form ↗
              </Link>
            </div>
            <div className="pt-1">
              <a
                href={`https://wa.me/?text=${encodeURIComponent(
                  `Please submit your quotation for ${submittedResult.title} (${submittedResult.requirement_code}) on NanjilBuilds: ${fullVendorUrl}`
                )}`}
                target="_blank"
                rel="noopener noreferrer"
                className="inline-flex items-center gap-1.5 px-3 py-1.5 bg-[#00E676] text-black font-black uppercase text-[11px] border-2 border-black"
              >
                💬 Share Link via WhatsApp
              </a>
            </div>
          </div>

          {submittedResult.rfq_id && (
            <VendorInviteLinksPanel
              rfqId={submittedResult.rfq_id}
              rfqNumber={submittedResult.rfq_number}
              title={submittedResult.title}
              token={token}
            />
          )}

          <div className="flex flex-wrap justify-between items-center gap-3 pt-2 border-t-2 border-black">
            <button
              type="button"
              onClick={() => setSubmittedResult(null)}
              className="px-4 py-2.5 bg-white text-black font-black uppercase text-xs border-2 border-black hover:bg-slate-100"
            >
              + Post Another Requirement
            </button>
            <div className="flex flex-wrap gap-3">
              <Link
                href="/purchase-management"
                className="px-5 py-2.5 bg-black text-white font-black uppercase text-xs border-2 border-black hover:bg-[#FF5500] hover:text-black transition"
              >
                📋 Go to Purchase Management &rarr;
              </Link>
            </div>
          </div>
        </div>
      ) : (
        <RequirementFormView
          mode="create"
          token={token}
          projects={projects}
          initialProjectId={projects[0]?.id || ""}
          initialDeliveryAddress={projects[0]?.site_address || ""}
          initialTitle={prefillTitle}
          initialItems={prefillItems}
          initialEligibilityMode={prefillEligibilityMode}
          initialVendorIds={prefillVendors}
          onProjectCreated={(newProj) => setProjects((prev) => [newProj, ...prev])}
          onSubmitted={(res) => {
            if (fromCart) {
              localStorage.removeItem("nb_requisition_cart");
              setFromCart(false);
            }
            setPrefillItems(undefined);
            setPrefillTitle("");
            setSubmittedResult(res);
          }}
        />
      )}
    </div>
  );
}
