"use client";

import React, { useEffect } from "react";
import { useRouter } from "next/navigation";

// Procurement now lives in the single role-aware dashboard; keep this route as
// an alias so existing bookmarks still land in the right workspace.
export default function PurchaseManagementRedirectPage() {
  const router = useRouter();

  useEffect(() => {
    let target = "/portal/builder";
    try {
      const raw = localStorage.getItem("nb_user");
      const stored = raw ? JSON.parse(raw) : null;
      const isVendor =
        stored && (stored.org_type === "vendor" || stored.role === "vendor_admin" || stored.role === "vendor");
      if (isVendor) target = "/portal/vendor";
    } catch {
      // fall through to the builder dashboard
    }
    router.replace(target);
  }, [router]);

  return (
    <main className="min-h-screen flex items-center justify-center p-6">
      <div className="border-4 border-[#2C2624] bg-white px-6 py-4 shadow-[4px_4px_0px_#2C2624] text-xs font-black uppercase tracking-wide text-[#2C2624]">
        Opening your dashboard…
      </div>
    </main>
  );
}
