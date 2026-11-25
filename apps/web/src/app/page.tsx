import Link from "next/link";
import React from "react";

export default function HomePage() {
  const categories = [
    { name: "Exterior", count: "1,240 items", desc: "Earthworks, bricks, aggregates, roofing, drainage" },
    { name: "Interior", count: "1,850 items", desc: "Tiles, flooring, gypsum, false ceiling, sanitaryware" },
    { name: "MEP & Building Services", count: "980 items", desc: "Pipes, pumps, electrical cables, switchgear, solar" },
    { name: "Machinery & Tools", count: "420 items", desc: "Concrete mixers, power tools, scaffolding, lifts" },
    { name: "Materials, Metals, Timber & Chemicals", count: "890 items", desc: "Cement, TMT rebar, structural steel, plywood" },
    { name: "Doors, Windows & Facades", count: "340 items", desc: "UPVC windows, teak doors, structural glazing" },
    { name: "Paints, Finishes & Coatings", count: "290 items", desc: "Wall putty, emulsions, primers, waterproofing" },
    { name: "Landscape & Hardscape", count: "110 items", desc: "Paver blocks, natural stone, turf, kerbstones" },
    { name: "Healthcare & Hospital", count: "95 items", desc: "Cleanroom panels, medical gas pipes, vinyl flooring" },
    { name: "Security & Surveillance", count: "104 items", desc: "CCTV, boom barriers, fire alarms, access control" },
  ];

  return (
    <div className="space-y-16 py-10">
      {/* Hero Section */}
      <section className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 text-center space-y-6">
        <div className="inline-flex items-center px-3 py-1 rounded-full text-xs font-medium bg-amber-100 text-amber-900 mb-2">
          Kanyakumari District B2B Construction Marketplace
        </div>
        <h1 className="text-4xl sm:text-5xl font-extrabold tracking-tight text-slate-900 max-w-4xl mx-auto">
          Procure Construction Materials from <span className="text-amber-600">272 Local Suppliers</span> in Nagercoil
        </h1>
        <p className="text-base sm:text-lg text-slate-600 max-w-2xl mx-auto">
          Access 6,319 verified material specifications, dispatch digital RFQs, receive side-by-side quotations in integer paise, and issue binding purchase orders.
        </p>
        <div className="flex flex-col sm:flex-row justify-center gap-4 pt-4">
          <Link
            href="/catalogue"
            className="px-6 py-3 rounded-lg bg-amber-600 text-white font-semibold text-sm hover:bg-amber-700 shadow-md transition"
          >
            Browse 6,319 Materials
          </Link>
          <Link
            href="/vendors"
            className="px-6 py-3 rounded-lg bg-white border border-slate-300 text-slate-700 font-semibold text-sm hover:bg-slate-50 shadow-sm transition"
          >
            Search 272 Vendors
          </Link>
        </div>

        {/* Stats Strip */}
        <div className="grid grid-cols-2 sm:grid-cols-4 gap-4 max-w-4xl mx-auto pt-8 border-t border-slate-200">
          <div className="bg-white p-4 rounded-xl border border-slate-200 shadow-sm">
            <div className="text-2xl font-bold text-amber-600">6,319</div>
            <div className="text-xs text-slate-500 font-medium">Material Items</div>
          </div>
          <div className="bg-white p-4 rounded-xl border border-slate-200 shadow-sm">
            <div className="text-2xl font-bold text-slate-900">184</div>
            <div className="text-xs text-slate-500 font-medium">Subcategories</div>
          </div>
          <div className="bg-white p-4 rounded-xl border border-slate-200 shadow-sm">
            <div className="text-2xl font-bold text-amber-600">272</div>
            <div className="text-xs text-slate-500 font-medium">Local Vendors</div>
          </div>
          <div className="bg-white p-4 rounded-xl border border-slate-200 shadow-sm">
            <div className="text-2xl font-bold text-emerald-600">100%</div>
            <div className="text-xs text-slate-500 font-medium">Deterministic Math</div>
          </div>
        </div>
      </section>

      {/* Categories Grid */}
      <section className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 space-y-6">
        <div className="flex justify-between items-end">
          <div>
            <h2 className="text-2xl font-bold text-slate-900">Explore 10 Construction Categories</h2>
            <p className="text-sm text-slate-500">Standardized regional taxonomy mapped to local suppliers</p>
          </div>
          <Link href="/catalogue" className="text-sm font-semibold text-amber-600 hover:text-amber-700">
            View All Materials →
          </Link>
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-6">
          {categories.map((c, i) => (
            <Link
              key={i}
              href={`/catalogue?category=${encodeURIComponent(c.name)}`}
              className="p-5 bg-white rounded-xl border border-slate-200 hover:border-amber-500 hover:shadow-md transition group"
            >
              <div className="flex justify-between items-start mb-2">
                <h3 className="font-bold text-slate-900 group-hover:text-amber-600 transition">{c.name}</h3>
                <span className="text-[11px] font-semibold bg-amber-50 text-amber-700 px-2 py-0.5 rounded-full">
                  {c.count}
                </span>
              </div>
              <p className="text-xs text-slate-500 line-clamp-2">{c.desc}</p>
            </Link>
          ))}
        </div>
      </section>

      {/* Procurement Workflow Overview */}
      <section className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 bg-slate-900 text-white rounded-2xl p-8 sm:p-12 space-y-8">
        <div className="text-center max-w-2xl mx-auto space-y-2">
          <h2 className="text-2xl sm:text-3xl font-bold">End-to-End Procurement Workflow</h2>
          <p className="text-xs sm:text-sm text-slate-400">
            From indent to binding purchase order in 4 transparent stages.
          </p>
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-4 gap-6 text-center">
          <div className="p-4 bg-slate-800/80 rounded-xl border border-slate-700 space-y-2">
            <div className="w-8 h-8 mx-auto bg-amber-500 text-slate-900 font-bold rounded-full flex items-center justify-center text-sm">1</div>
            <h4 className="font-semibold text-sm">1. Post Indent</h4>
            <p className="text-xs text-slate-400">Create project requirements via Builder Portal or Amal ERP Webhook.</p>
          </div>
          <div className="p-4 bg-slate-800/80 rounded-xl border border-slate-700 space-y-2">
            <div className="w-8 h-8 mx-auto bg-amber-500 text-slate-900 font-bold rounded-full flex items-center justify-center text-sm">2</div>
            <h4 className="font-semibold text-sm">2. Match & RFQ</h4>
            <p className="text-xs text-slate-400">Auto-match verified vendors across Nagercoil, Thuckalay & Marthandam.</p>
          </div>
          <div className="p-4 bg-slate-800/80 rounded-xl border border-slate-700 space-y-2">
            <div className="w-8 h-8 mx-auto bg-amber-500 text-slate-900 font-bold rounded-full flex items-center justify-center text-sm">3</div>
            <h4 className="font-semibold text-sm">3. Side-by-Side Matrix</h4>
            <p className="text-xs text-slate-400">Compare quotes deterministically down to integer paise with GST & delivery.</p>
          </div>
          <div className="p-4 bg-slate-800/80 rounded-xl border border-slate-700 space-y-2">
            <div className="w-8 h-8 mx-auto bg-emerald-500 text-slate-900 font-bold rounded-full flex items-center justify-center text-sm">4</div>
            <h4 className="font-semibold text-sm">4. Award & Binding PO</h4>
            <p className="text-xs text-slate-400">Approver signs off, issuing sequential PO-NGL-YYYY-XXXX.</p>
          </div>
        </div>
      </section>
    </div>
  );
}
