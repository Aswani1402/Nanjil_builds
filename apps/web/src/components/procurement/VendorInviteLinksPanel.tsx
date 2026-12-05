"use client";

import React, { useEffect, useState } from "react";
import Link from "next/link";
import { fetchApi } from "@/lib/api";

interface InvitedVendorLink {
  invitation_id: string;
  vendor_id: string;
  vendor_name: string;
  town: string;
  phone: string;
  is_verified: boolean;
  status: string; // invited, viewed, quoted
  invited_at?: string | null;
  first_opened_at?: string | null;
  first_responded_at?: string | null;
  signed_path: string;
}

function formatShortTimestamp(value?: string | null): string | null {
  if (!value) return null;
  const d = new Date(value);
  if (Number.isNaN(d.getTime())) return null;
  return d.toLocaleString("en-IN", {
    day: "2-digit",
    month: "short",
    hour: "2-digit",
    minute: "2-digit",
  });
}

interface VendorInviteLinksPanelProps {
  rfqId: string;
  rfqNumber?: string | null;
  title?: string;
  token: string;
  initialInvitations?: InvitedVendorLink[];
}

export default function VendorInviteLinksPanel({
  rfqId,
  rfqNumber,
  title,
  token,
  initialInvitations = [],
}: VendorInviteLinksPanelProps) {
  const [invitations, setInvitations] = useState<InvitedVendorLink[]>(initialInvitations);
  const [loading, setLoading] = useState(false);
  const [vendorSearch, setVendorSearch] = useState("");
  const [searchResults, setSearchResults] = useState<any[]>([]);
  const [searching, setSearching] = useState(false);
  const [copiedVendorId, setCopiedVendorId] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    setInvitations(initialInvitations || []);
  }, [initialInvitations, rfqId]);

  const handleGenerateAutoLinks = async () => {
    if (!rfqId || !token) return;
    setLoading(true);
    setError(null);
    try {
      const res: any = await fetchApi(`/procurement/rfqs/${encodeURIComponent(rfqId)}/invite-links`, {
        method: "POST",
        headers: { Authorization: `Bearer ${token}` },
        body: JSON.stringify({ auto_match: true }),
      });
      setInvitations(res.invited_vendors || []);
    } catch (err: any) {
      setError(err.message || "Could not generate vendor deep links.");
    } finally {
      setLoading(false);
    }
  };

  const handleInviteSpecificVendor = async (vendorId: string) => {
    if (!rfqId || !token) return;
    setLoading(true);
    setError(null);
    try {
      const res: any = await fetchApi(`/procurement/rfqs/${encodeURIComponent(rfqId)}/invite-links`, {
        method: "POST",
        headers: { Authorization: `Bearer ${token}` },
        body: JSON.stringify({ vendor_ids: [vendorId], auto_match: false }),
      });
      setInvitations(res.invited_vendors || []);
      setVendorSearch("");
      setSearchResults([]);
    } catch (err: any) {
      setError(err.message || "Could not add supplier link.");
    } finally {
      setLoading(false);
    }
  };

  const handleSearchVendors = async (q: string) => {
    setVendorSearch(q);
    if (q.trim().length < 2) {
      setSearchResults([]);
      return;
    }
    setSearching(true);
    try {
      const res: any = await fetchApi(`/vendors?q=${encodeURIComponent(q.trim())}&limit=8`);
      setSearchResults(res.items || []);
    } catch {
      setSearchResults([]);
    } finally {
      setSearching(false);
    }
  };

  const getFullUrl = (path: string) =>
    typeof window !== "undefined" ? `${window.location.origin}${path}` : path;

  const handleCopy = async (vendorId: string, signedPath: string) => {
    const url = getFullUrl(signedPath);
    try {
      await navigator.clipboard.writeText(url);
      setCopiedVendorId(vendorId);
      setTimeout(() => setCopiedVendorId(null), 2500);
    } catch {
      alert(url);
    }
  };

  const getWhatsAppHref = (inv: InvitedVendorLink) => {
    const cleanDigits = String(inv.phone || "").replace(/\D/g, "");
    const phoneParam = cleanDigits.length === 10 ? `91${cleanDigits}` : cleanDigits;
    const url = getFullUrl(inv.signed_path);
    const msg = `Hello ${inv.vendor_name}, please submit your material rates for ${title || "Purchase Requirement"} (${rfqNumber || rfqId}) via your personal NanjilBuilds quote link:\n${url}`;
    return phoneParam
      ? `https://wa.me/${phoneParam}?text=${encodeURIComponent(msg)}`
      : `https://wa.me/?text=${encodeURIComponent(msg)}`;
  };

  return (
    <div className="p-4 bg-[#F8FAFC] border-3 border-black shadow-[4px_4px_0px_#000] space-y-3">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div>
          <span className="text-[10px] font-black uppercase bg-black text-[#00E5FF] px-2 py-0.5">
            SIGNED PER-VENDOR DEEP LINKS &amp; TRACKING
          </span>
          <p className="text-[11px] font-bold text-slate-700 mt-1">
            Generate tamper-proof personal links for suppliers. Opening a link locks their store identity, tracks &ldquo;Viewed&rdquo; &amp; &ldquo;Quoted&rdquo; status, and pre-fills past rates.
          </p>
        </div>

        <button
          type="button"
          onClick={handleGenerateAutoLinks}
          disabled={loading || !token}
          className="px-3 py-2 bg-[#00E5FF] text-black font-black uppercase text-[11px] border-2 border-black shadow-[2px_2px_0px_#000] hover:translate-x-[1px] hover:translate-y-[1px] disabled:opacity-50"
        >
          {loading ? "Generating..." : "⚡ Auto-Match & Generate Vendor Links"}
        </button>
      </div>

      {error && (
        <div className="p-2 bg-rose-50 border-2 border-black text-[11px] font-bold text-rose-800">
          {error}
        </div>
      )}

      {/* Search & Invite Specific Vendor */}
      {token && (
        <div className="relative">
          <input
            type="text"
            value={vendorSearch}
            onChange={(e) => handleSearchVendors(e.target.value)}
            placeholder="Search Kanyakumari supplier directory to issue a signed link (e.g. Bharat, Nagercoil, Steel)..."
            className="w-full bg-white border-2 border-black p-2 text-xs font-bold text-black"
          />
          {searching && (
            <span className="absolute right-3 top-2 text-[10px] font-black uppercase text-slate-500">
              Searching...
            </span>
          )}
          {searchResults.length > 0 && (
            <div className="mt-1 bg-white border-2 border-black divide-y divide-slate-200 max-h-44 overflow-y-auto shadow-[4px_4px_0px_#000]">
              {searchResults.map((v) => (
                <button
                  key={v.id}
                  type="button"
                  onClick={() => handleInviteSpecificVendor(v.id)}
                  className="w-full text-left px-3 py-2 hover:bg-[#FFF7ED] flex items-center justify-between gap-2 text-xs"
                >
                  <div>
                    <span className="font-black text-black uppercase">{v.name}</span>
                    <span className="ml-2 text-[10px] font-bold text-slate-600">
                      {v.town} &bull; {v.phone}
                    </span>
                  </div>
                  <span className="text-[10px] font-black uppercase bg-[#FF5500] text-black px-2 py-0.5 border border-black">
                    + Issue Link
                  </span>
                </button>
              ))}
            </div>
          )}
        </div>
      )}

      {/* Invited Vendor Links List */}
      {invitations.length === 0 ? (
        <div className="p-3 bg-white border-2 border-dashed border-slate-400 text-[11px] font-bold text-slate-600">
          No vendor-specific links issued yet. Click <strong>Auto-Match &amp; Generate Vendor Links</strong> or search for a supplier above.
        </div>
      ) : (
        <div className="space-y-2 max-h-64 overflow-y-auto pr-1">
          {invitations.map((inv) => (
            <div
              key={inv.vendor_id}
              className="p-2.5 bg-white border-2 border-black flex flex-col sm:flex-row sm:items-center justify-between gap-2 text-xs"
            >
              <div>
                <div className="flex flex-wrap items-center gap-1.5">
                  <span className="font-black uppercase text-black">{inv.vendor_name}</span>
                  {inv.is_verified && (
                    <span className="text-[9px] font-black uppercase bg-[#00E676] text-black px-1.5 py-0.5 border border-black">
                      ✓ Verified
                    </span>
                  )}
                  <span
                    className={`text-[9px] font-black uppercase px-1.5 py-0.5 border border-black ${
                      inv.status === "quoted"
                        ? "bg-[#00E676] text-black"
                        : inv.status === "viewed"
                        ? "bg-[#00E5FF] text-black"
                        : "bg-slate-100 text-black"
                    }`}
                  >
                    {inv.status}
                  </span>
                </div>
                <div className="text-[10px] font-bold text-slate-600 mt-0.5">
                  {inv.town} &bull; {inv.phone}
                </div>
                <div className="text-[10px] font-mono text-slate-500 mt-0.5 flex flex-wrap gap-x-3 gap-y-0.5">
                  {formatShortTimestamp(inv.invited_at) && (
                    <span>Invited: {formatShortTimestamp(inv.invited_at)}</span>
                  )}
                  {formatShortTimestamp(inv.first_opened_at) && (
                    <span className="text-sky-700 font-bold">
                      Opened: {formatShortTimestamp(inv.first_opened_at)}
                    </span>
                  )}
                  {formatShortTimestamp(inv.first_responded_at) && (
                    <span className="text-emerald-700 font-bold">
                      Quoted: {formatShortTimestamp(inv.first_responded_at)}
                    </span>
                  )}
                </div>
              </div>

              <div className="flex flex-wrap items-center gap-1.5">
                <button
                  type="button"
                  onClick={() => handleCopy(inv.vendor_id, inv.signed_path)}
                  className="px-2.5 py-1 bg-[#FF5500] text-black font-black uppercase text-[10px] border-2 border-black"
                >
                  {copiedVendorId === inv.vendor_id ? "✓ Copied!" : "Copy Signed Link"}
                </button>
                <a
                  href={getWhatsAppHref(inv)}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="px-2.5 py-1 bg-[#00E676] text-black font-black uppercase text-[10px] border-2 border-black"
                >
                  WhatsApp
                </a>
                <Link
                  href={inv.signed_path}
                  target="_blank"
                  className="px-2.5 py-1 bg-black text-white font-black uppercase text-[10px] border-2 border-black"
                >
                  Open ↗
                </Link>
              </div>
            </div>
          ))}
        </div>
      )}
    </div>
  );
}
