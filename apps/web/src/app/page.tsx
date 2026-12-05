import Link from "next/link";
import React from "react";
import { NanjilBuildsMark } from "@/components/brand/NanjilBuildsLogo";
import { getHomepageStatsData } from "@/lib/homepage-data";

export const dynamic = "force-dynamic";

const CATEGORY_DESCRIPTIONS: Record<string, string> = {
  Interior: "Tiles, flooring, gypsum boards, false ceilings, sanitaryware & interior fittings",
  Exterior: "Bricks, blocks, aggregates, M-Sand, roofing sheets & exterior drainage",
  "MEP & Building Services": "UPVC/CPVC pipes, pumps, cables, switchgear, lighting & solar systems",
  "Materials, Metals, Timber & Chemicals": "Cement, TMT rebar, structural steel, waterproofing chemicals & timber",
  "Machinery & Tools": "Concrete mixers, shuttering plates, scaffolding, power tools & compaction rigs",
  "Doors, Windows & Facades": "UPVC frames, flush & teak doors, hardware & architectural glazing",
  "Paints, Finishes & Coatings": "Wall putty, exterior emulsions, primers, wood finishes & coatings",
  "Landscape & Hardscape": "Paver blocks, kerbstones, natural stone & boundary materials",
  "Security & Surveillance": "CCTV cameras, boom barriers, fire alarms & access control hardware",
  "Healthcare & Hospital": "Modular cleanroom partitions, vinyl flooring & specialized fixtures",
};

export default async function HomePage() {
  const stats = await getHomepageStatsData();

  return (
    <div className="bg-[#FFF7ED] text-[#292522] py-10 sm:py-16 space-y-16 sm:space-y-20">
      {/* Hero Section */}
      <section className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8">
        <div className="bg-white border border-[#EFA36B]/60 rounded-xl p-6 sm:p-10 lg:p-12 shadow-sm grid grid-cols-1 lg:grid-cols-12 gap-8 items-center">
          <div className="lg:col-span-7 space-y-6">
            <div className="inline-flex items-center gap-2 px-3 py-1.5 rounded-full bg-[#FDE7D2] border border-[#EFA36B] text-[#7C2F12] text-xs font-semibold tracking-wide">
              <NanjilBuildsMark size={18} />
              <span>Kanyakumari District B2B Construction Procurement</span>
            </div>

            <h1 className="text-3xl sm:text-4xl lg:text-5xl font-bold tracking-tight text-[#292522] leading-tight">
              Find materials.{" "}
              <span className="text-[#B94E24]">Connect with suppliers.</span>
            </h1>

            <p className="text-sm sm:text-base text-[#292522]/80 max-w-2xl leading-relaxed">
              One place to manage construction procurement, verified and directory vendors, site services, digital RFQs, and integer-paise quotations across Nagercoil, Marthandam, Thuckalay, and Colachel.
            </p>

            {/* Primary Entry Points: Materials, Services, Vendors */}
            <div className="flex flex-wrap items-center gap-3 pt-1">
              <Link
                href="/catalogue"
                className="px-5 py-3 rounded-lg bg-[#B94E24] text-white text-xs sm:text-sm font-semibold hover:bg-[#7C2F12] transition whitespace-nowrap"
              >
                Browse {stats.materialsCount.toLocaleString("en-IN")} Materials →
              </Link>
              <Link
                href="/services"
                className="px-5 py-3 rounded-lg bg-[#FDE7D2] text-[#292522] border border-[#EFA36B] text-xs sm:text-sm font-semibold hover:bg-[#EFA36B] transition whitespace-nowrap"
              >
                Explore Services{stats.servicesCount > 0 ? ` (${stats.servicesCount})` : ""} →
              </Link>
              <Link
                href="/vendors"
                className="px-5 py-3 rounded-lg bg-white text-[#292522] border border-[#292522]/25 text-xs sm:text-sm font-semibold hover:border-[#B94E24] hover:text-[#B94E24] transition whitespace-nowrap"
              >
                Search {stats.vendorsCount.toLocaleString("en-IN")} Vendors →
              </Link>
            </div>
          </div>

          {/* Right Live Stats Grid */}
          <div className="lg:col-span-5 grid grid-cols-2 gap-4">
            {/* Vendor Count Card: Dark Terracotta / Terracotta with crisp WHITE numbers and WHITE label */}
            <Link
              href="/vendors"
              className="p-5 rounded-xl bg-[#B94E24] text-white border border-[#7C2F12] hover:bg-[#7C2F12] transition flex flex-col justify-between"
            >
              <div className="text-xs font-semibold uppercase tracking-wider text-white/95">
                Listed Suppliers
              </div>
              <div className="mt-3">
                <div className="text-3xl sm:text-4xl font-bold text-white tabular-nums">
                  {stats.vendorsCount.toLocaleString("en-IN")}
                </div>
                <div className="text-xs font-medium text-white mt-1">
                  Vendors across Kanyakumari
                </div>
              </div>
            </Link>

            <Link
              href="/catalogue"
              className="p-5 rounded-xl bg-[#FDE7D2] text-[#292522] border border-[#EFA36B] hover:bg-[#EFA36B]/45 transition flex flex-col justify-between"
            >
              <div className="text-xs font-semibold uppercase tracking-wider text-[#7C2F12]">
                Materials Catalogue
              </div>
              <div className="mt-3">
                <div className="text-3xl sm:text-4xl font-bold text-[#292522] tabular-nums">
                  {stats.materialsCount.toLocaleString("en-IN")}
                </div>
                <div className="text-xs font-medium text-[#292522]/80 mt-1">
                  Across {stats.categoriesCount} categories &amp; {stats.subcategoriesCount} subcategories
                </div>
              </div>
            </Link>

            <Link
              href="/services"
              className="p-5 rounded-xl bg-white text-[#292522] border border-[#292522]/15 hover:border-[#B94E24] transition flex flex-col justify-between"
            >
              <div className="text-xs font-semibold uppercase tracking-wider text-[#B94E24]">
                Services &amp; Rentals
              </div>
              <div className="mt-3">
                <div className="text-3xl sm:text-4xl font-bold text-[#292522] tabular-nums">
                  {stats.servicesCount > 0 ? stats.servicesCount.toLocaleString("en-IN") : "Live"}
                </div>
                <div className="text-xs font-medium text-[#292522]/75 mt-1">
                  Machinery, labs &amp; trade packages
                </div>
              </div>
            </Link>

            <div className="p-5 rounded-xl bg-[#292522] text-white border border-[#292522] flex flex-col justify-between">
              <div className="text-xs font-semibold uppercase tracking-wider text-[#EFA36B]">
                Workflow Guardrails
              </div>
              <div className="mt-3">
                <div className="text-2xl sm:text-3xl font-bold text-white">Integer-safe</div>
                <div className="text-xs font-medium text-[#FDE7D2]/85 mt-1">
                  Integer paise &amp; manual PO sign-off
                </div>
              </div>
            </div>
          </div>
        </div>
      </section>

      {/* Construction Categories Grid */}
      <section className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 space-y-6">
        <div className="flex flex-col sm:flex-row justify-between sm:items-end gap-2 pb-3 border-b border-[#EFA36B]/60">
          <div>
            <h2 className="text-2xl font-bold text-[#292522]">Construction Material Taxonomy</h2>
            <p className="text-xs sm:text-sm text-[#292522]/70 mt-0.5">
              {stats.categoriesCount} primary classifications &bull; {stats.subcategoriesCount} subcategories connected to suppliers
            </p>
          </div>
          <Link
            href="/catalogue"
            className="text-xs font-semibold uppercase tracking-wide text-[#B94E24] hover:text-[#7C2F12] hover:underline"
          >
            View All Materials →
          </Link>
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-5">
          {stats.categories.map((c) => (
            <Link
              key={c.id}
              href={`/catalogue?category=${encodeURIComponent(c.name)}`}
              className="p-5 bg-white rounded-xl border border-[#292522]/15 hover:border-[#B94E24] shadow-sm transition group flex flex-col justify-between"
            >
              <div>
                <div className="flex justify-between items-start gap-2 mb-2">
                  <h3 className="font-bold text-sm text-[#292522] group-hover:text-[#B94E24] transition">
                    {c.name}
                  </h3>
                  <span className="text-[11px] font-semibold bg-[#FDE7D2] text-[#7C2F12] px-2.5 py-0.5 rounded-full border border-[#EFA36B]/70 whitespace-nowrap">
                    {c.materials_count.toLocaleString("en-IN")} items
                  </span>
                </div>
                <p className="text-xs text-[#292522]/75 leading-relaxed">
                  {CATEGORY_DESCRIPTIONS[c.name] || "Verified specifications, grades, and local supplier listings"}
                </p>
              </div>
              <div className="mt-4 pt-3 border-t border-[#FDE7D2] text-xs font-semibold text-[#B94E24] flex items-center justify-between">
                <span>Browse Products</span>
                <span className="group-hover:translate-x-0.5 transition-transform">→</span>
              </div>
            </Link>
          ))}
        </div>
      </section>

      {/* Procurement Lifecycle Overview */}
      <section className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8">
        <div className="bg-[#292522] text-white rounded-xl border border-[#7C2F12] p-6 sm:p-10 space-y-8">
          <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-4 border-b border-white/15 pb-5">
            <div className="space-y-1.5">
              <span className="inline-block bg-[#B94E24] text-white px-2.5 py-1 rounded text-[11px] font-semibold uppercase tracking-wider">
                Governed Workflow
              </span>
              <h2 className="text-2xl sm:text-3xl font-bold">End-to-End Procurement Lifecycle</h2>
              <p className="text-xs sm:text-sm text-[#FDE7D2]/80">
                From site indent or Builder API request to manual Purchase Order issuance in 4 auditable stages.
              </p>
            </div>
            <Link
              href="/post-requirement"
              className="px-4 py-2.5 rounded-lg bg-[#EFA36B] text-[#292522] text-xs font-semibold hover:bg-[#FDE7D2] transition whitespace-nowrap self-start sm:self-auto"
            >
              Post a Requirement →
            </Link>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
            <div className="p-5 rounded-lg bg-white/5 border border-white/15 space-y-2">
              <div className="w-7 h-7 rounded-md bg-[#B94E24] text-white font-bold flex items-center justify-center text-xs">
                1
              </div>
              <h4 className="font-semibold text-sm text-white">Post Requirement</h4>
              <p className="text-xs text-[#FDE7D2]/75 leading-relaxed">
                Submit project line items in the portal or push Purchase Requests from an external Builder ERP via API.
              </p>
            </div>

            <div className="p-5 rounded-lg bg-white/5 border border-white/15 space-y-2">
              <div className="w-7 h-7 rounded-md bg-[#EFA36B] text-[#292522] font-bold flex items-center justify-center text-xs">
                2
              </div>
              <h4 className="font-semibold text-sm text-white">Match &amp; Dispatch RFQ</h4>
              <p className="text-xs text-[#FDE7D2]/75 leading-relaxed">
                Send identity-bound signed RFQ invitations to matched suppliers across Kanyakumari towns.
              </p>
            </div>

            <div className="p-5 rounded-lg bg-white/5 border border-white/15 space-y-2">
              <div className="w-7 h-7 rounded-md bg-[#FDE7D2] text-[#292522] font-bold flex items-center justify-center text-xs">
                3
              </div>
              <h4 className="font-semibold text-sm text-white">Compare Quotations</h4>
              <p className="text-xs text-[#FDE7D2]/75 leading-relaxed">
                Quantities and units stay server-locked while vendors submit unit rates, GST, and delivery lead times.
              </p>
            </div>

            <div className="p-5 rounded-lg bg-white/5 border border-white/15 space-y-2">
              <div className="w-7 h-7 rounded-md bg-white text-[#292522] font-bold flex items-center justify-center text-xs">
                4
              </div>
              <h4 className="font-semibold text-sm text-white">Approve &amp; Issue PO</h4>
              <p className="text-xs text-[#FDE7D2]/75 leading-relaxed">
                Authorized builder approvers review comparisons and manually issue sequential Purchase Orders.
              </p>
            </div>
          </div>
        </div>
      </section>
    </div>
  );
}
