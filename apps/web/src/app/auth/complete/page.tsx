"use client";

import { useEffect } from "react";
import { useRouter } from "next/navigation";

export default function GoogleCompletePage() {
  const router = useRouter();

  useEffect(() => {
    try {
      const params = new URLSearchParams(window.location.search);
      const payload = params.get("payload");
      const nextPath = params.get("next");
      if (!payload) {
        router.replace("/auth?error=google_missing");
        return;
      }
      const binary = atob(payload.replace(/-/g, "+").replace(/_/g, "/"));
      const bytes = Uint8Array.from(binary, (char) => char.charCodeAt(0));
      const data = JSON.parse(new TextDecoder().decode(bytes));
      localStorage.setItem("nb_token", data.access_token);
      localStorage.setItem("nb_user", JSON.stringify(data));
      const safeNext = nextPath && nextPath.startsWith("/") && !nextPath.startsWith("//") ? nextPath : "";
      if (safeNext && safeNext !== "/admin" && safeNext !== "/portal/admin") {
        router.replace(safeNext);
      } else if (data.role === "admin") {
        router.replace("/admin");
      } else if (data.org_type === "vendor") {
        router.replace("/portal/vendor");
      } else {
        router.replace("/portal/builder");
      }
    } catch {
      router.replace("/auth?error=google_decode");
    }
  }, [router]);

  return (
    <div className="min-h-screen bg-[#FEF7EC] flex items-center justify-center p-6">
      <div className="border-4 border-[#2C2624] bg-white p-6 shadow-[4px_4px_0px_#2C2624] font-black uppercase tracking-wider text-[#2C2624]">
        Completing Google sign-in...
      </div>
    </div>
  );
}
