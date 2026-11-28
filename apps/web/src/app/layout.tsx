import "./globals.css";
import React from "react";
import TopNav from "@/components/navigation/TopNav";

export const metadata = {
  title: "NanjilBuilds.in — Construction Materials, Services & Procurement Platform",
  description: "B2B construction marketplace, materials directory, services, and procurement platform for Kanyakumari District.",
};

export default function RootLayout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="en" suppressHydrationWarning>
      <body
        suppressHydrationWarning
        className="min-h-screen flex flex-col bg-[#F8FAFC] text-slate-900 selection:bg-[#FF5500] selection:text-black"
      >
        <TopNav />
        <main className="flex-1">{children}</main>

        <footer className="bg-slate-900 text-slate-400 py-12 border-t border-slate-800">
          <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 grid grid-cols-1 md:grid-cols-4 gap-8">
            <div>
              <h3 className="text-white text-base font-semibold mb-3">NanjilBuilds.in</h3>
              <p className="text-xs text-slate-400 leading-relaxed">
                The premier construction materials directory and procurement SaaS for builders, contractors, and suppliers across Kanyakumari District.
              </p>
            </div>
            <div>
              <h4 className="text-white text-sm font-medium mb-3">Coverage Areas</h4>
              <ul className="text-xs space-y-1.5">
                <li>Nagercoil (Vadasery, Kottar, Asaripallam)</li>
                <li>Thuckalay & Padmanabhapuram</li>
                <li>Marthandam & Kuzhithurai</li>
                <li>Colachel, Karungal, Thingalnagar</li>
              </ul>
            </div>
            <div>
              <h4 className="text-white text-sm font-medium mb-3">Core Modules</h4>
              <ul className="text-xs space-y-1.5">
                <li>6,319 Construction Materials</li>
                <li>272 Local Verified Suppliers</li>
                <li>Automated RFQ & Quote Comparison</li>
                <li>Binding Digital Purchase Orders</li>
              </ul>
            </div>
            <div>
              <h4 className="text-white text-sm font-medium mb-3">Governance</h4>
              <p className="text-xs text-slate-400 leading-relaxed mb-2">
                DPDP Act 2023 compliant. Integer paise financial calculations. AI is restricted to text extraction.
              </p>
              <span className="text-[11px] text-slate-500">© 2026 NanjilBuilds.in. All rights reserved.</span>
            </div>
          </div>
        </footer>
      </body>
    </html>
  );
}
