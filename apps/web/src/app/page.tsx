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
    <div className="space-y-24 py-16 selection:bg-[#FF5500] selection:text-black">
      {/* Hero Section */}
      <section className="max-w-6xl mx-auto px-4 sm:px-6 lg:px-8 text-center space-y-10">
        <div className="inline-block px-4 py-1.5 bg-[#FF5500] text-black border-2 border-black font-black text-xs uppercase tracking-wider shadow-[3px_3px_0px_#000]">
          Kanyakumari District B2B Construction Marketplace
        </div>

        <h1 className="text-3xl sm:text-5xl lg:text-6xl font-black uppercase tracking-tight text-black max-w-5xl mx-auto leading-snug sm:leading-tight">
          Procure Construction Materials from{" "}
          <span className="inline-block bg-[#FF5500] text-black px-3 py-0.5 border-2 border-black shadow-[3px_3px_0px_#000]">
            272 Local Suppliers
          </span>{" "}
          in Nagercoil
        </h1>

        <p className="text-sm sm:text-lg font-bold text-slate-700 max-w-3xl mx-auto leading-relaxed">
          Access 6,319 verified material specifications, dispatch digital RFQs, receive side-by-side quotations in integer paise, and issue binding digital purchase orders.
        </p>

        {/* Action Buttons */}
        <div className="flex flex-col sm:flex-row justify-center items-center gap-4 pt-4">
          <Link
            href="/catalogue"
            className="w-full sm:w-auto px-7 py-3.5 bg-[#FF5500] text-black font-black text-xs uppercase tracking-wider border-2 border-black shadow-[4px_4px_0px_#000] hover:translate-x-[2px] hover:translate-y-[2px] hover:shadow-[2px_2px_0px_#000] active:translate-x-[3px] active:translate-y-[3px] active:shadow-none transition whitespace-nowrap"
          >
            Browse 6,319 Materials →
          </Link>
          <Link
            href="/services"
            className="w-full sm:w-auto px-7 py-3.5 bg-[#00E5FF] text-black font-black text-xs uppercase tracking-wider border-2 border-black shadow-[4px_4px_0px_#000] hover:translate-x-[2px] hover:translate-y-[2px] hover:shadow-[2px_2px_0px_#000] active:translate-x-[3px] active:translate-y-[3px] active:shadow-none transition whitespace-nowrap"
          >
            Explore Services & Rentals →
          </Link>
          <Link
            href="/vendors"
            className="w-full sm:w-auto px-7 py-3.5 bg-white text-black font-black text-xs uppercase tracking-wider border-2 border-black shadow-[4px_4px_0px_#000] hover:bg-slate-50 hover:translate-x-[2px] hover:translate-y-[2px] hover:shadow-[2px_2px_0px_#000] active:translate-x-[3px] active:translate-y-[3px] active:shadow-none transition whitespace-nowrap"
          >
            Search 272 Vendors →
          </Link>
        </div>

        {/* Stats Strip */}
        <div className="grid grid-cols-2 sm:grid-cols-4 gap-4 sm:gap-6 max-w-4xl mx-auto pt-8">
          <div className="bg-white p-5 border-2 border-black shadow-[4px_4px_0px_#000]">
            <div className="text-3xl sm:text-4xl font-black text-[#FF5500]">6,319</div>
            <div className="text-xs font-black uppercase tracking-wider text-slate-600 mt-1">Material Items</div>
          </div>
          <div className="bg-white p-5 border-2 border-black shadow-[4px_4px_0px_#000]">
            <div className="text-3xl sm:text-4xl font-black text-black">184</div>
            <div className="text-xs font-black uppercase tracking-wider text-slate-600 mt-1">Subcategories</div>
          </div>
          <div className="bg-white p-5 border-2 border-black shadow-[4px_4px_0px_#000]">
            <div className="text-3xl sm:text-4xl font-black text-[#00E5FF]">272</div>
            <div className="text-xs font-black uppercase tracking-wider text-slate-600 mt-1">Local Vendors</div>
          </div>
          <div className="bg-white p-5 border-2 border-black shadow-[4px_4px_0px_#000]">
            <div className="text-3xl sm:text-4xl font-black text-[#00E676]">100%</div>
            <div className="text-xs font-black uppercase tracking-wider text-slate-600 mt-1">Deterministic Math</div>
          </div>
        </div>
      </section>

      {/* Categories Grid */}
      <section className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 space-y-6">
        <div className="flex flex-col sm:flex-row justify-between sm:items-end gap-2 pb-2 border-b-2 border-black">
          <div>
            <h2 className="text-2xl font-black uppercase text-black">Standard Construction Taxonomy</h2>
            <p className="text-xs font-bold text-slate-600">10 regional classifications mapped to verified Kanyakumari suppliers</p>
          </div>
          <Link href="/catalogue" className="text-xs font-black uppercase text-[#FF5500] hover:underline">
            View All Materials →
          </Link>
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-5">
          {categories.map((c, i) => (
            <Link
              key={i}
              href={`/catalogue?category=${encodeURIComponent(c.name)}`}
              className="p-5 bg-white border-2 border-black shadow-[4px_4px_0px_#000] hover:translate-x-1 hover:translate-y-1 hover:shadow-[2px_2px_0px_#000] transition group flex flex-col justify-between"
            >
              <div>
                <div className="flex justify-between items-start mb-2">
                  <h3 className="font-black text-sm uppercase text-black group-hover:text-[#FF5500] transition">
                    {c.name}
                  </h3>
                  <span className="text-[10px] font-black uppercase bg-slate-100 px-2 py-0.5 border border-black">
                    {c.count}
                  </span>
                </div>
                <p className="text-xs font-bold text-slate-600 leading-normal">{c.desc}</p>
              </div>
              <div className="mt-4 pt-2 border-t border-slate-200 text-[11px] font-black uppercase text-black flex items-center justify-between">
                <span>Browse Products</span>
                <span>→</span>
              </div>
            </Link>
          ))}
        </div>
      </section>

      {/* Procurement Workflow Overview */}
      <section className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8">
        <div className="bg-black text-white border-4 border-black shadow-[8px_8px_0px_#000] p-8 sm:p-12 space-y-8">
          <div className="text-center max-w-2xl mx-auto space-y-2">
            <div className="inline-block bg-[#FF5500] text-black px-2 py-0.5 text-xs font-black uppercase tracking-wider border border-white">
              GOVERNED STAGES
            </div>
            <h2 className="text-2xl sm:text-3xl font-black uppercase">End-to-End Procurement Workflow</h2>
            <p className="text-xs sm:text-sm font-bold text-slate-300">
              From requirement indent to binding purchase order in 4 transparent stages.
            </p>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-4 gap-4 text-center">
            <div className="p-4 bg-white/10 border-2 border-white/30 space-y-2">
              <div className="w-8 h-8 mx-auto bg-[#FF5500] text-black font-black border border-black flex items-center justify-center text-sm shadow-[1px_1px_0px_#fff]">
                1
              </div>
              <h4 className="font-black text-xs uppercase text-white">1. Post Indent</h4>
              <p className="text-[11px] font-bold text-slate-300">Create project requirements via Builder Portal or Amal ERP Webhook.</p>
            </div>
            <div className="p-4 bg-white/10 border-2 border-white/30 space-y-2">
              <div className="w-8 h-8 mx-auto bg-[#FF5500] text-black font-black border border-black flex items-center justify-center text-sm shadow-[1px_1px_0px_#fff]">
                2
              </div>
              <h4 className="font-black text-xs uppercase text-white">2. Match & RFQ</h4>
              <p className="text-[11px] font-bold text-slate-300">Auto-match verified vendors across Nagercoil, Thuckalay & Marthandam.</p>
            </div>
            <div className="p-4 bg-white/10 border-2 border-white/30 space-y-2">
              <div className="w-8 h-8 mx-auto bg-[#FF5500] text-black font-black border border-black flex items-center justify-center text-sm shadow-[1px_1px_0px_#fff]">
                3
              </div>
              <h4 className="font-black text-xs uppercase text-white">3. Side-by-Side Matrix</h4>
              <p className="text-[11px] font-bold text-slate-300">Compare quotes deterministically down to integer paise with GST & delivery.</p>
            </div>
            <div className="p-4 bg-white/10 border-2 border-white/30 space-y-2">
              <div className="w-8 h-8 mx-auto bg-[#00E676] text-black font-black border border-black flex items-center justify-center text-sm shadow-[1px_1px_0px_#fff]">
                4
              </div>
              <h4 className="font-black text-xs uppercase text-white">4. Award & PO</h4>
              <p className="text-[11px] font-bold text-slate-300">Authorized approver signs off, issuing sequential PO-NGL-2026-XXXX.</p>
            </div>
          </div>
        </div>
      </section>
    </div>
  );
}
