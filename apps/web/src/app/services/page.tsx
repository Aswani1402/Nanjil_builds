"use client";

import React, { useState } from "react";
import Link from "next/link";

const SERVICE_GROUPS = [
  {
    title: "Skilled & General Labour",
    desc: "Masons, bar benders, carpenters, electricians, plumbers, painters, tile layers, and site helpers",
    count: "48 providers listed",
    color: "bg-[#00E676]",
    items: [
      "Master Masons & Bricklayers",
      "Steel Bar Benders & Shuttering Carpenters",
      "Licensed Building Electricians",
      "Sanitary & Plumbing Technicians",
      "Putty, Primer & Emulsion Painters",
      "Tile, Granite & Marble Laying Artisans",
      "Structural Welder & Fabricator Crews",
      "Daily Wage Construction Helpers"
    ]
  },
  {
    title: "Machinery & Equipment Rental",
    desc: "JCB backhoe loaders, tracked excavators, mini-tippers, compactor rollers, cranes and pumps",
    count: "64 equipment fleets",
    color: "bg-[#00E5FF]",
    items: [
      "JCB 3DX & 4DX Backhoe Loaders",
      "Tata Hitachi Tracked Excavators (10T - 20T)",
      "Hydraulic Mobile Boom Cranes",
      "Tandem & Vibratory Soil Compactors",
      "Silent Diesel Generators (15kVA - 125kVA)",
      "Submersible Dewatering Trash Pumps",
      "Transit Ready-Mix Mixers & Concrete Pumps",
      "Tractor & Tipper Site Haulage Vehicles"
    ]
  },
  {
    title: "Scaffolding & Staging Systems",
    desc: "MS staging, steel shuttering plates, cuplock systems, props and safety barricades",
    count: "32 rental yards",
    color: "bg-white",
    items: [
      "Heavy-Duty Cuplock Scaffolding",
      "MS Shuttering Plates (Centering Sheets)",
      "Telescopic Adjustable Steel Props (Acrow)",
      "H-Frame Mobile Scaffolding Towers",
      "Safety Catch Nets & Debris Screens",
      "Suspended Cradle Access Platforms"
    ]
  },
  {
    title: "Specialist Site & Engineering Services",
    desc: "Geotechnical soil testing, borewell drilling, structural core cutting, retrofitting and waterproofing",
    count: "52 specialist contractors",
    color: "bg-[#FF5500]",
    items: [
      "Geotechnical Soil Investigation & Core Bore",
      "Rotary DTH Deep Borewell Drilling",
      "Diamond Wall Sawing & RCC Core Cutting",
      "Crystalline & Membrane Waterproofing",
      "Structural Retrofitting & Column Jacketing",
      "Total Station Topographical Land Survey",
      "Solar Rooftop EPC & HT Electrical Substation",
      "Rainwater Harvesting Recharge Wells"
    ]
  },
  {
    title: "Transport & Logistics",
    desc: "Tipper lorries, bulk aggregate transport, cement haulage, and site delivery services",
    count: "38 fleet operators",
    color: "bg-[#00E5FF]",
    items: [
      "10-Wheeler & 6-Wheeler Tipper Lorries",
      "Bulk M-Sand & Jelly Transport",
      "Cement Bag Covered Haulage",
      "TMT Steel Rebar Extended Bed Trailers",
      "Local Light Commercial Vehicles (Tata Ace/Pickups)"
    ]
  },
  {
    title: "Waste, Demolition & Site Support",
    desc: "Debris removal, rubble clearance, portable site cabins, and temporary site facilities",
    count: "26 support teams",
    color: "bg-[#00E676]",
    items: [
      "Mechanical Hydraulic Breaker Demolition",
      "Construction Debris & Rubble Haulage",
      "Portable Site Office & Security Cabins",
      "Temporary Bio-Toilets & Sanitation Units",
      "Wheel Wash & Dust Suppression Systems"
    ]
  }
];

export default function ServicesPage() {
  const [search, setSearch] = useState("");
  const [selectedGroup, setSelectedGroup] = useState<string>("all");

  const filteredGroups = SERVICE_GROUPS.filter((g) => {
    if (selectedGroup !== "all" && g.title !== selectedGroup) return false;
    if (!search.trim()) return true;
    const q = search.toLowerCase();
    return (
      g.title.toLowerCase().includes(q) ||
      g.desc.toLowerCase().includes(q) ||
      g.items.some((item) => item.toLowerCase().includes(q))
    );
  });

  return (
    <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 py-10 space-y-10 animate-in fade-in duration-150 selection:bg-[#00E5FF] selection:text-black">
      {/* Category Banner */}
      <div className="bg-white border-4 border-black p-6 sm:p-10 shadow-[8px_8px_0px_#000]">
        <div className="inline-block bg-[#00E5FF] text-black px-3 py-1 text-xs font-black uppercase tracking-wider border-2 border-black mb-3 shadow-[2px_2px_0px_#000]">
          CONSTRUCTION SERVICES DIRECTORY
        </div>
        <h1 className="text-3xl sm:text-5xl font-black uppercase tracking-tight text-black mb-3">
          Services, Contractors & Equipment Rental
        </h1>
        <p className="text-sm sm:text-base font-bold text-slate-700 max-w-4xl leading-relaxed">
          Access verified trade contractors, equipment fleets, rental staging yards, and specialist engineering teams across Kanyakumari District (Nagercoil, Marthandam, Thuckalay, Colachel).
        </p>

        {/* Search Controls */}
        <div className="mt-8 space-y-4">
          <div className="flex flex-col sm:flex-row gap-3">
            <input
              type="text"
              placeholder="Search services (e.g. Excavator, Shuttering rental, Masonry, Soil testing)..."
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              className="flex-1 p-3.5 text-sm font-bold border-2 border-black focus:outline-none focus:ring-2 focus:ring-[#00E5FF] shadow-[3px_3px_0px_#000]"
            />
            {search && (
              <button
                onClick={() => setSearch("")}
                className="px-4 py-3 bg-white text-black text-xs font-black uppercase border-2 border-black shadow-[3px_3px_0px_#000]"
              >
                Clear
              </button>
            )}
          </div>

          <div className="flex flex-wrap gap-2 pt-2">
            <button
              onClick={() => setSelectedGroup("all")}
              className={`px-3 py-1.5 text-xs font-black uppercase tracking-wider border-2 border-black transition ${
                selectedGroup === "all"
                  ? "bg-black text-white shadow-[2px_2px_0px_#FF5500]"
                  : "bg-white text-black hover:bg-slate-100 shadow-[2px_2px_0px_#000]"
              }`}
            >
              All Services ({SERVICE_GROUPS.reduce((acc, g) => acc + g.items.length, 0)})
            </button>
            {SERVICE_GROUPS.map((g) => (
              <button
                key={g.title}
                onClick={() => setSelectedGroup(g.title)}
                className={`px-3 py-1.5 text-xs font-black uppercase tracking-wider border-2 border-black transition ${
                  selectedGroup === g.title
                    ? "bg-[#00E5FF] text-black shadow-[2px_2px_0px_#000]"
                    : "bg-white text-black hover:bg-slate-100 shadow-[2px_2px_0px_#000]"
                }`}
              >
                {g.title}
              </button>
            ))}
          </div>
        </div>
      </div>

      {/* Services Listings Grid */}
      <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-6">
        {filteredGroups.map((group, idx) => (
          <div
            key={idx}
            className="bg-white border-4 border-black p-6 shadow-[6px_6px_0px_#000] flex flex-col justify-between"
          >
            <div>
              <div className="flex items-center justify-between mb-3">
                <span className={`text-[10px] font-black uppercase px-2 py-0.5 border border-black shadow-[1px_1px_0px_#000] ${group.color} text-black`}>
                  {group.count}
                </span>
                <span className="text-xl">🛠️</span>
              </div>
              <h2 className="text-xl font-black uppercase text-black mb-2 leading-snug">
                {group.title}
              </h2>
              <p className="text-xs font-bold text-slate-600 mb-5 leading-relaxed">
                {group.desc}
              </p>

              {/* Items List */}
              <div className="space-y-2 border-t-2 border-black pt-4 mb-6">
                <div className="text-[11px] font-black uppercase tracking-wider text-black mb-1">
                  Available Specialties:
                </div>
                {group.items.map((item, i) => (
                  <div key={i} className="flex items-center gap-2 text-xs font-bold text-black">
                    <span className="text-[#FF5500] font-black">▶</span>
                    <span>{item}</span>
                  </div>
                ))}
              </div>
            </div>

            <div className="pt-4 border-t border-slate-200">
              <Link
                href={`/portal/builder?rfq_service=${encodeURIComponent(group.title)}`}
                className="block w-full py-2.5 text-center bg-black hover:bg-neutral-800 text-white font-black text-xs uppercase tracking-wider border-2 border-black shadow-[3px_3px_0px_#FF5500] active:translate-x-[1px] active:translate-y-[1px] active:shadow-none transition"
              >
                Request Service Quote →
              </Link>
            </div>
          </div>
        ))}
      </div>
    </div>
  );
}
