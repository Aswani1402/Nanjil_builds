"use client";

import React from "react";
import { useRouter } from "next/navigation";

interface SignInSelectionModalProps {
  isOpen: boolean;
  onClose: () => void;
  promptMessage?: string;
  nextPath?: string;
}

export default function SignInSelectionModal({
  isOpen,
  onClose,
  promptMessage,
  nextPath,
}: SignInSelectionModalProps) {
  const router = useRouter();

  if (!isOpen) return null;

  const navigateToAuth = (role: "builder" | "vendor", mode: "login" | "register") => {
    onClose();
    const nextQuery = role === "builder" && nextPath ? `&next=${encodeURIComponent(nextPath)}` : "";
    router.push(`/auth?role=${role}&mode=${mode}${nextQuery}`);
  };

  return (
    <div className="fixed inset-0 z-[100] flex items-center justify-center p-4 bg-black/60 backdrop-blur-sm animate-in fade-in duration-150">
      <div
        className="relative w-full max-w-2xl bg-white border-4 border-black shadow-[8px_8px_0px_#000] p-6 sm:p-8"
        onClick={(e) => e.stopPropagation()}
      >
        {/* Close Button */}
        <button
          onClick={onClose}
          aria-label="Close sign-in modal"
          className="absolute top-4 right-4 w-9 h-9 flex items-center justify-center bg-white border-2 border-black font-black text-black hover:bg-black hover:text-white transition shadow-[2px_2px_0px_#000]"
        >
          ✕
        </button>

        {/* Modal Header */}
        <div className="text-center mb-6">
          <div className="inline-block bg-[#FF5500] text-black px-3 py-1 text-xs font-black uppercase tracking-wider border-2 border-black mb-2 shadow-[2px_2px_0px_#000]">
            ACCOUNT SELECTION
          </div>
          <h2 className="text-2xl sm:text-3xl font-black uppercase tracking-tight text-black">
            How would you like to sign in?
          </h2>
          {promptMessage ? (
            <div className="mt-2 p-2 bg-amber-50 border-2 border-black text-xs font-black text-amber-900 inline-block">
              🔒 {promptMessage}
            </div>
          ) : (
            <p className="mt-2 text-xs sm:text-sm font-bold text-slate-600">
              Select your role to access your dedicated procurement or supplier workspace
            </p>
          )}
        </div>

        {/* Dual Cards */}
        <div className="grid grid-cols-1 sm:grid-cols-2 gap-6 my-6">
          {/* BUILDER CARD */}
          <div className="bg-white border-4 border-black p-5 shadow-[4px_4px_0px_#000] hover:translate-x-[2px] hover:translate-y-[2px] hover:shadow-[2px_2px_0px_#000] transition flex flex-col justify-between">
            <div>
              <div className="flex items-center justify-between mb-3">
                <span className="bg-[#FF5500] text-black text-[10px] font-black uppercase px-2 py-0.5 border border-black shadow-[1px_1px_0px_#000]">
                  BUYER / BUILDER
                </span>
                <span className="text-2xl">🏗️</span>
              </div>
              <h3 className="text-lg font-black uppercase text-black mb-1">
                Builder & Developer
              </h3>
              <p className="text-xs font-bold text-slate-600 leading-relaxed mb-4">
                For contractors, civil engineers, architects, and project managers procuring construction materials and services in Kanyakumari.
              </p>
              <ul className="text-[11px] font-bold text-slate-700 space-y-1 mb-5">
                <li>✓ Post purchase requirements</li>
                <li>✓ Dispatch RFQs to local suppliers</li>
                <li>✓ Compare side-by-side quotes in integer paise</li>
                <li>✓ Issue binding digital Purchase Orders</li>
              </ul>
            </div>

            <div className="space-y-2 pt-2 border-t-2 border-black">
              <button
                onClick={() => navigateToAuth("builder", "login")}
                className="w-full py-2.5 px-4 bg-[#FF5500] hover:bg-[#e04b00] text-black font-black text-xs uppercase tracking-wider border-2 border-black shadow-[2px_2px_0px_#000] active:translate-x-[1px] active:translate-y-[1px] active:shadow-none transition"
              >
                Sign In as Builder →
              </button>
              <button
                onClick={() => navigateToAuth("builder", "register")}
                className="w-full py-2 px-4 bg-white hover:bg-slate-100 text-black font-black text-[11px] uppercase tracking-wider border-2 border-black shadow-[2px_2px_0px_#000] transition"
              >
                New Builder? Register
              </button>
            </div>
          </div>

          {/* VENDOR CARD */}
          <div className="bg-white border-4 border-black p-5 shadow-[4px_4px_0px_#000] hover:translate-x-[2px] hover:translate-y-[2px] hover:shadow-[2px_2px_0px_#000] transition flex flex-col justify-between">
            <div>
              <div className="flex items-center justify-between mb-3">
                <span className="bg-[#00E5FF] text-black text-[10px] font-black uppercase px-2 py-0.5 border border-black shadow-[1px_1px_0px_#000]">
                  SUPPLIER / VENDOR
                </span>
                <span className="text-2xl">🚛</span>
              </div>
              <h3 className="text-lg font-black uppercase text-black mb-1">
                Material & Service Supplier
              </h3>
              <p className="text-xs font-bold text-slate-600 leading-relaxed mb-4">
                For brickyards, steel merchants, quarries, cement dealers, hardware stores, and heavy machinery/rental contractors.
              </p>
              <ul className="text-[11px] font-bold text-slate-700 space-y-1 mb-5">
                <li>✓ Receive incoming buyer quotation requests</li>
                <li>✓ Submit official GST quotes</li>
                <li>✓ Claim and verify business profile</li>
                <li>✓ Confirm digital purchase orders</li>
              </ul>
            </div>

            <div className="space-y-2 pt-2 border-t-2 border-black">
              <button
                onClick={() => navigateToAuth("vendor", "login")}
                className="w-full py-2.5 px-4 bg-[#00E5FF] hover:bg-[#00cbe3] text-black font-black text-xs uppercase tracking-wider border-2 border-black shadow-[2px_2px_0px_#000] active:translate-x-[1px] active:translate-y-[1px] active:shadow-none transition"
              >
                Sign In as Vendor →
              </button>
              <button
                onClick={() => navigateToAuth("vendor", "register")}
                className="w-full py-2 px-4 bg-white hover:bg-slate-100 text-black font-black text-[11px] uppercase tracking-wider border-2 border-black shadow-[2px_2px_0px_#000] transition"
              >
                New Vendor? Register
              </button>
            </div>
          </div>
        </div>

        {/* Footer info */}
        <div className="text-center pt-2 text-[11px] font-bold text-slate-500">
          Official Google OAuth and secure password authentication supported.
        </div>
      </div>
    </div>
  );
}
