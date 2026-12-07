"use client";

import React, { useEffect, useState } from "react";
import Link from "next/link";
import { fetchApi } from "@/lib/api";

const ALL_EVENTS = [
  { id: "rfq.created", label: "rfq.created (Auto-created RFQ + signed vendor links)" },
  { id: "quote.received", label: "quote.received (Immediate webhook as each vendor submits)" },
  { id: "rfq.comparison_ready", label: "rfq.comparison_ready (Configurable delayed or immediate comparison)" },
  { id: "rfq.completed", label: "rfq.completed (Final comparison summary when RFQ closes)" },
  { id: "purchase_order.created", label: "purchase_order.created (Approver awards a quote and issues a PO)" },
  { id: "purchase_order.status_updated", label: "purchase_order.status_updated (Acknowledgement, GRN or status change)" },
];

export default function BuilderIntegrationsPage() {
  const [token, setToken] = useState<string>("");
  const [loading, setLoading] = useState<boolean>(true);
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);

  const [data, setData] = useState<any>(null);
  const [displayName, setDisplayName] = useState<string>("");
  const [provider, setProvider] = useState<string>("amal");
  const [isEnabled, setIsEnabled] = useState<boolean>(true);
  const [comparisonWindowMinutes, setComparisonWindowMinutes] = useState<number>(0);

  const [newKeyLabel, setNewKeyLabel] = useState<string>("Amal ERP Key");
  const [revealedApiKey, setRevealedApiKey] = useState<string | null>(null);

  const [webhookUrl, setWebhookUrl] = useState<string>("");
  const [subscribedEvents, setSubscribedEvents] = useState<string[]>([
    "rfq.created",
    "quote.received",
    "rfq.comparison_ready",
    "rfq.completed",
    "purchase_order.created",
    "purchase_order.status_updated",
  ]);
  const [webhookEnabled, setWebhookEnabled] = useState<boolean>(true);
  const [revealedWebhookSecret, setRevealedWebhookSecret] = useState<string | null>(null);

  const loadConfig = async (authToken: string) => {
    try {
      const res: any = await fetchApi("/integrations/config", {
        headers: { Authorization: `Bearer ${authToken}` },
      });
      setData(res);
      setDisplayName(res.integration?.display_name || "");
      setProvider(res.integration?.provider || "generic");
      setIsEnabled(Boolean(res.integration?.is_enabled));
      setComparisonWindowMinutes(Number(res.integration?.comparison_window_minutes || 0));

      const ep = Array.isArray(res.webhooks) && res.webhooks[0] ? res.webhooks[0] : null;
      if (ep) {
        setWebhookUrl(ep.url || "");
        setSubscribedEvents(Array.isArray(ep.subscribed_events) ? ep.subscribed_events : ALL_EVENTS.map((e) => e.id));
        setWebhookEnabled(Boolean(ep.is_enabled));
      }
    } catch (err: any) {
      setError(err?.message || "Failed to load integration configuration.");
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    const t = typeof window !== "undefined" ? localStorage.getItem("nb_token") || "" : "";
    setToken(t);
    if (!t) {
      setLoading(false);
      return;
    }
    loadConfig(t);
  }, []);

  const handleSaveIntegration = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);
    setNotice(null);
    try {
      await fetchApi("/integrations/config", {
        method: "PATCH",
        headers: { Authorization: `Bearer ${token}` },
        body: JSON.stringify({
          display_name: displayName,
          provider,
          is_enabled: isEnabled,
          comparison_window_minutes: comparisonWindowMinutes,
        }),
      });
      setNotice("Integration settings saved.");
      await loadConfig(token);
    } catch (err: any) {
      setError(err?.message || "Failed to update settings.");
    }
  };

  const handleGenerateApiKey = async () => {
    setError(null);
    setNotice(null);
    try {
      const res: any = await fetchApi("/integrations/api-keys", {
        method: "POST",
        headers: { Authorization: `Bearer ${token}` },
        body: JSON.stringify({ label: newKeyLabel }),
      });
      setRevealedApiKey(res.api_key);
      setNotice("New API key generated. Copy it now — it will never be shown again.");
      await loadConfig(token);
    } catch (err: any) {
      setError(err?.message || "Failed to create API key.");
    }
  };

  const handleRevokeKey = async (keyId: string) => {
    setError(null);
    setNotice(null);
    try {
      await fetchApi(`/integrations/api-keys/${encodeURIComponent(keyId)}/revoke`, {
        method: "POST",
        headers: { Authorization: `Bearer ${token}` },
      });
      setNotice("API key revoked immediately.");
      await loadConfig(token);
    } catch (err: any) {
      setError(err?.message || "Failed to revoke API key.");
    }
  };

  const handleSaveWebhook = async (rotateSecret = false) => {
    setError(null);
    setNotice(null);
    try {
      const res: any = await fetchApi("/integrations/webhook", {
        method: "PUT",
        headers: { Authorization: `Bearer ${token}` },
        body: JSON.stringify({
          url: webhookUrl,
          subscribed_events: subscribedEvents,
          is_enabled: webhookEnabled,
          rotate_secret: rotateSecret,
        }),
      });
      if (res.signing_secret) {
        setRevealedWebhookSecret(res.signing_secret);
      }
      setNotice(rotateSecret ? "Webhook endpoint saved & signing secret rotated." : "Webhook configuration saved.");
      await loadConfig(token);
    } catch (err: any) {
      setError(err?.message || "Failed to save webhook endpoint.");
    }
  };

  const handleTestWebhook = async () => {
    setError(null);
    setNotice(null);
    try {
      const res: any = await fetchApi("/integrations/webhook/test", {
        method: "POST",
        headers: { Authorization: `Bearer ${token}` },
      });
      setNotice(`Test webhook status: ${res.status}${res.http_status ? ` (HTTP ${res.http_status})` : ""}`);
      await loadConfig(token);
    } catch (err: any) {
      setError(err?.message || "Failed to send test webhook.");
    }
  };

  const handleDispatchDueComparisons = async () => {
    setError(null);
    setNotice(null);
    try {
      const res: any = await fetchApi("/integrations/webhooks/dispatch-due", {
        method: "POST",
        headers: { Authorization: `Bearer ${token}` },
        body: JSON.stringify({ force: true }),
      });
      setNotice(`Dispatched ${res.dispatched_count || 0} scheduled comparison notification(s).`);
      await loadConfig(token);
    } catch (err: any) {
      setError(err?.message || "Failed to dispatch scheduled comparison notifications.");
    }
  };

  const handleRetryDelivery = async (deliveryId: string) => {
    setError(null);
    setNotice(null);
    try {
      const res: any = await fetchApi(`/integrations/webhook/deliveries/${encodeURIComponent(deliveryId)}/retry`, {
        method: "POST",
        headers: { Authorization: `Bearer ${token}` },
      });
      setNotice(`Delivery retry result: ${res.status} (attempt #${res.attempt_count})`);
      await loadConfig(token);
    } catch (err: any) {
      setError(err?.message || "Failed to retry webhook delivery.");
    }
  };

  if (loading) {
    return (
      <div className="max-w-5xl mx-auto px-4 py-16 text-center font-black uppercase text-xs">
        Loading Builder Integrations Console...
      </div>
    );
  }

  if (!token) {
    return (
      <div className="max-w-lg mx-auto px-4 py-16">
        <div className="bg-white border-4 border-[#2C2624] p-8 shadow-[8px_8px_0px_#2C2624] text-center space-y-4">
          <h1 className="text-xl font-black uppercase">Builder Sign-In Required</h1>
          <p className="text-xs font-bold text-[#2C2624]">
            Sign in as a Builder or Admin to manage API keys and outgoing webhooks for external apps like Amal.
          </p>
          <Link
            href="/portal/builder"
            className="inline-block px-5 py-2.5 bg-[#B94D24] text-white font-black uppercase text-xs border-2 border-[#2C2624] shadow-[3px_3px_0px_#2C2624]"
          >
            Go to Builder Portal Sign-In →
          </Link>
        </div>
      </div>
    );
  }

  return (
    <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 py-8 space-y-8 selection:bg-[#B94D24] selection:text-white">
      {/* Header & Breadcrumb */}
      <div className="bg-white border-4 border-[#2C2624] p-6 shadow-[8px_8px_0px_#2C2624] flex flex-col sm:flex-row justify-between items-start sm:items-center gap-4">
        <div>
          <div className="text-[11px] font-black uppercase tracking-wider text-[#2C2624] mb-1">
            Builder Portal &rarr; Settings &rarr; Integrations &rarr; API &amp; Webhooks
          </div>
          <h1 className="text-2xl sm:text-3xl font-black uppercase tracking-tight text-[#2C2624]">
            Builder ERP Integration &amp; Webhooks
          </h1>
          <p className="text-xs font-bold text-[#2C2624] mt-1">
            Connect external builder apps (e.g. Amal) via API Key &amp; Idempotency-Key. Inbound requests create RFQs automatically; quotes dispatch immediately; Purchase Orders remain strictly manual.
          </p>
        </div>
        <Link
          href="/portal/builder"
          className="px-4 py-2 bg-white text-[#2C2624] font-black uppercase text-xs border-2 border-[#2C2624] shadow-[3px_3px_0px_#2C2624] hover:bg-[#2C2624] hover:text-white transition"
        >
          ← Back to Builder Portal
        </Link>
      </div>

      {error && (
        <div className="p-4 bg-[#B94D24] border-3 border-[#2C2624] text-[#7D301A] text-xs font-black uppercase">
          ⚠ {error}
        </div>
      )}
      {notice && (
        <div className="p-4 bg-[#FFE1C3]/30 border-3 border-[#2C2624] text-[#2C2624] text-xs font-black uppercase">
          ✓ {notice}
        </div>
      )}

      {/* Integration Profile Card */}
      <form
        onSubmit={handleSaveIntegration}
        className="bg-white border-4 border-[#2C2624] p-6 shadow-[6px_6px_0px_#2C2624] space-y-4"
      >
        <div className="flex flex-wrap justify-between items-center gap-2 border-b-2 border-[#2C2624] pb-2">
          <h2 className="text-base font-black uppercase">1. Builder App Profile</h2>
          <span className="text-[11px] font-mono font-bold px-2 py-0.5 bg-[#FEF7EC] border border-[#2C2624]">
            Org: {data?.organization?.name || "Builder"}
          </span>
        </div>

        <div className="grid grid-cols-1 md:grid-cols-4 gap-4 items-end">
          <div>
            <label className="block text-xs font-black uppercase mb-1">Connected App Name</label>
            <input
              type="text"
              value={displayName}
              onChange={(e) => setDisplayName(e.target.value)}
              className="w-full p-2.5 border-2 border-[#2C2624] text-xs font-bold"
            />
          </div>
          <div>
            <label className="block text-xs font-black uppercase mb-1">Provider Profile</label>
            <select
              value={provider}
              onChange={(e) => setProvider(e.target.value)}
              className="w-full p-2.5 border-2 border-[#2C2624] text-xs font-bold bg-white"
            >
              <option value="amal">Amal Builder ERP</option>
              <option value="generic">Generic Webhook / REST Client</option>
            </select>
          </div>
          <div>
            <label className="block text-xs font-black uppercase mb-1">
              Comparison Delay (minutes)
            </label>
            <input
              type="number"
              min={0}
              max={1440}
              value={comparisonWindowMinutes}
              onChange={(e) => setComparisonWindowMinutes(Math.max(0, Math.min(1440, Number(e.target.value) || 0)))}
              className="w-full p-2.5 border-2 border-[#2C2624] text-xs font-bold"
            />
            <p className="text-[10px] font-bold text-[#2C2624] mt-1">
              0 = immediate comparison notification. Max 1440 (24 hours).
            </p>
          </div>
          <div className="flex items-center justify-between gap-4">
            <label className="inline-flex items-center gap-2 text-xs font-black uppercase cursor-pointer">
              <input
                type="checkbox"
                checked={isEnabled}
                onChange={(e) => setIsEnabled(e.target.checked)}
                className="w-4 h-4 accent-[#2C2624]"
              />
              Integration Active
            </label>
            <button
              type="submit"
              className="px-4 py-2.5 bg-[#2C2624] text-white font-black uppercase text-xs border-2 border-[#2C2624] hover:bg-[#B94D24] hover:text-white transition"
            >
              Save Profile
            </button>
          </div>
        </div>
      </form>

      {/* API Keys + Webhook Configuration Grid */}
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-8">
        {/* API KEYS */}
        <div className="bg-white border-4 border-[#2C2624] p-6 shadow-[6px_6px_0px_#2C2624] space-y-5">
          <div className="border-b-2 border-[#2C2624] pb-2">
            <h2 className="text-base font-black uppercase">2. API Keys (Bearer Token Auth)</h2>
            <p className="text-xs font-bold text-[#2C2624] mt-0.5">
              Hashed at rest with SHA-256. Keys can be rotated or revoked with zero downtime.
            </p>
          </div>

          <div className="flex gap-2">
            <input
              type="text"
              value={newKeyLabel}
              onChange={(e) => setNewKeyLabel(e.target.value)}
              placeholder="Key label (e.g. Amal Production)"
              className="flex-1 p-2.5 border-2 border-[#2C2624] text-xs font-bold"
            />
            <button
              type="button"
              onClick={handleGenerateApiKey}
              className="px-4 py-2.5 bg-[#B94D24] text-white font-black uppercase text-xs border-2 border-[#2C2624] shadow-[3px_3px_0px_#2C2624]"
            >
              + Generate API Key
            </button>
          </div>

          {revealedApiKey && (
            <div className="p-4 bg-[#FEF7EC] border-3 border-[#2C2624] space-y-2">
              <div className="text-xs font-black uppercase text-[#2C2624]">
                Copy API Key Now (Shown Once Only):
              </div>
              <input
                type="text"
                readOnly
                value={revealedApiKey}
                onClick={(e) => (e.target as HTMLInputElement).select()}
                className="w-full p-2 bg-white border-2 border-[#2C2624] font-mono text-xs font-bold"
              />
            </div>
          )}

          <div className="space-y-2">
            {(data?.api_keys || []).map((k: any) => (
              <div
                key={k.id}
                className="p-3 border-2 border-[#2C2624] flex items-center justify-between gap-2 text-xs"
              >
                <div>
                  <span className="font-mono font-black">{k.key_prefix}...</span>
                  <div className="text-[10px] font-bold text-[#2C2624]">
                    Created: {k.created_at || "—"} {k.last_used_at ? `• Last used: ${k.last_used_at}` : ""}
                  </div>
                </div>
                {k.is_active ? (
                  <button
                    type="button"
                    onClick={() => handleRevokeKey(k.id)}
                    className="px-2.5 py-1 bg-[#FFE1C3] text-[#7D301A] font-black uppercase text-[10px] border border-[#2C2624]"
                  >
                    Revoke Key
                  </button>
                ) : (
                  <span className="px-2 py-0.5 bg-[#FEF7EC] text-[#2C2624] font-black uppercase text-[10px] border border-[#2C2624]">
                    Revoked
                  </span>
                )}
              </div>
            ))}
          </div>
        </div>

        {/* OUTGOING WEBHOOKS */}
        <div className="bg-white border-4 border-[#2C2624] p-6 shadow-[6px_6px_0px_#2C2624] space-y-5">
          <div className="border-b-2 border-[#2C2624] pb-2">
            <h2 className="text-base font-black uppercase">3. Outgoing Webhooks (HMAC Signed)</h2>
            <p className="text-xs font-bold text-[#2C2624] mt-0.5">
              Retries automatically at 1m, 5m, 30m, 2h, and 12h. Header: <code>X-Nanjil-Signature</code>.
            </p>
          </div>

          <div className="space-y-3">
            <div>
              <label className="block text-xs font-black uppercase mb-1">HTTPS Webhook Endpoint URL</label>
              <input
                type="url"
                value={webhookUrl}
                onChange={(e) => setWebhookUrl(e.target.value)}
                placeholder="https://erp.example.com/webhooks/nanjilbuilds"
                className="w-full p-2.5 border-2 border-[#2C2624] font-mono text-xs font-bold"
              />
            </div>

            <div className="space-y-1.5">
              <div className="text-xs font-black uppercase">Subscribed Events</div>
              {ALL_EVENTS.map((ev) => (
                <label key={ev.id} className="flex items-center gap-2 text-xs font-bold cursor-pointer">
                  <input
                    type="checkbox"
                    checked={subscribedEvents.includes(ev.id)}
                    onChange={(e) => {
                      setSubscribedEvents((prev) =>
                        e.target.checked ? Array.from(new Set([...prev, ev.id])) : prev.filter((x) => x !== ev.id)
                      );
                    }}
                    className="w-4 h-4 accent-[#2C2624]"
                  />
                  <span>{ev.label}</span>
                </label>
              ))}
            </div>

            <label className="inline-flex items-center gap-2 text-xs font-black uppercase cursor-pointer">
              <input
                type="checkbox"
                checked={webhookEnabled}
                onChange={(e) => setWebhookEnabled(e.target.checked)}
                className="w-4 h-4 accent-[#2C2624]"
              />
              Deliveries Enabled
            </label>

            {revealedWebhookSecret && (
              <div className="p-3 bg-[#FFE1C3]/20 border-2 border-[#2C2624] space-y-1">
                <div className="text-xs font-black uppercase">Webhook HMAC Secret (Shown Once Only):</div>
                <input
                  type="text"
                  readOnly
                  value={revealedWebhookSecret}
                  onClick={(e) => (e.target as HTMLInputElement).select()}
                  className="w-full p-2 bg-white border-2 border-[#2C2624] font-mono text-xs font-bold"
                />
              </div>
            )}

            <div className="flex flex-wrap gap-2 pt-2">
              <button
                type="button"
                onClick={() => handleSaveWebhook(false)}
                className="px-4 py-2 bg-[#2C2624] text-white font-black uppercase text-xs border-2 border-[#2C2624]"
              >
                Save Webhook
              </button>
              <button
                type="button"
                onClick={() => handleSaveWebhook(true)}
                className="px-4 py-2 bg-white text-[#2C2624] font-black uppercase text-xs border-2 border-[#2C2624] hover:bg-[#FEF7EC]"
              >
                Rotate Secret
              </button>
              <button
                type="button"
                onClick={handleTestWebhook}
                className="px-4 py-2 bg-[#FFE1C3] text-[#2C2624] font-black uppercase text-xs border-2 border-[#2C2624] shadow-[2px_2px_0px_#2C2624]"
              >
                Send Test Webhook
              </button>
              <button
                type="button"
                onClick={handleDispatchDueComparisons}
                className="px-4 py-2 bg-white text-[#2C2624] font-black uppercase text-xs border-2 border-[#2C2624] hover:bg-[#FEF7EC]"
              >
                Dispatch Due Comparisons
              </button>
            </div>
          </div>
        </div>
      </div>

      {/* RECENT DELIVERIES LOG */}
      <div className="bg-white border-4 border-[#2C2624] p-6 shadow-[6px_6px_0px_#2C2624] space-y-4">
        <div className="border-b-2 border-[#2C2624] pb-2 flex justify-between items-center">
          <h2 className="text-base font-black uppercase">4. Webhook Delivery Logs &amp; Retries</h2>
          <span className="text-xs font-black bg-[#2C2624] text-white px-2.5 py-1">
            {(data?.recent_deliveries || []).length} events
          </span>
        </div>

        {(data?.recent_deliveries || []).length === 0 ? (
          <p className="text-xs font-bold text-[#2C2624]">No webhook deliveries recorded yet.</p>
        ) : (
          <div className="overflow-x-auto max-h-[380px]">
            <table className="min-w-full divide-y-2 divide-black text-left text-xs">
              <thead className="bg-[#FEF7EC] font-black uppercase sticky top-0">
                <tr>
                  <th className="px-3 py-2 border-r border-[#2C2624]">Event</th>
                  <th className="px-3 py-2 border-r border-[#2C2624]">Status</th>
                  <th className="px-3 py-2 border-r border-[#2C2624]">HTTP</th>
                  <th className="px-3 py-2 border-r border-[#2C2624]">Attempts</th>
                  <th className="px-3 py-2 border-r border-[#2C2624]">Error / Next Retry</th>
                  <th className="px-3 py-2 text-right">Action</th>
                </tr>
              </thead>
              <tbody className="divide-y border-[#2C2624] font-bold">
                {(data?.recent_deliveries || []).map((d: any) => (
                  <tr key={d.id}>
                    <td className="px-3 py-2 border-r border-[#2C2624] font-mono">{d.event_type}</td>
                    <td className="px-3 py-2 border-r border-[#2C2624] uppercase">
                      <span
                        className={`px-2 py-0.5 border border-[#2C2624] text-[10px] ${
                          d.status === "delivered"
                            ? "bg-[#FFE1C3]"
                            : d.status === "retrying"
                            ? "bg-[#FFE1C3]"
                            : "bg-[#FFE1C3]"
                        }`}
                      >
                        {d.status}
                      </span>
                    </td>
                    <td className="px-3 py-2 border-r border-[#2C2624] font-mono">{d.last_http_status ?? "—"}</td>
                    <td className="px-3 py-2 border-r border-[#2C2624]">{d.attempt_count}</td>
                    <td className="px-3 py-2 border-r border-[#2C2624] text-[#2C2624] max-w-xs truncate">
                      {d.last_error || (d.delivered_at ? `Delivered ${d.delivered_at}` : "—")}
                    </td>
                    <td className="px-3 py-2 text-right">
                      <button
                        type="button"
                        onClick={() => handleRetryDelivery(d.id)}
                        className="px-2.5 py-1 bg-white text-[#2C2624] font-black uppercase text-[10px] border border-[#2C2624] hover:bg-[#B94D24]"
                      >
                        Retry Now
                      </button>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </div>

      {/* AMAL QUICK START SNIPPET */}
      <div className="bg-[#2C2624] text-white border-4 border-[#2C2624] p-6 shadow-[6px_6px_0px_#B94D24] space-y-3">
        <h2 className="text-sm font-black uppercase text-[#B94D24]">
          Amal / External Builder ERP Integration Contract
        </h2>
        <p className="text-xs text-[#2C2624] font-bold">
          Send a Purchase Request (Indent) with your Bearer API Key and an Idempotency-Key. NanjilBuilds creates the Requirement + RFQ automatically and delivers vendor quote links and rates via webhook:
        </p>
        <pre className="p-3 bg-[#2C2624] border border-[#2C2624] font-mono text-[11px] overflow-x-auto text-[#7D301A]">
{`POST /api/v1/integrations/requirements
Authorization: Bearer <API_KEY>
Idempotency-Key: <UNIQUE_REQUEST_KEY>
{
  "builder_reference": "AMAL-REQ-1001",
  "project": { "code": "PRJ-NGL-001", "name": "Nagercoil Commercial Complex" },
  "delivery_location": "Asaripallam Road, Nagercoil",
  "required_by": "2026-12-28",
  "items": [{ "material": "OPC 53 Grade Cement", "quantity": 120, "unit": "Bags" }],
  "external_vendors": [{ "vendor_ref": "AMAL-V-01", "name": "Regular Concrete Supplier" }]
}`}
        </pre>
      </div>
    </div>
  );
}
