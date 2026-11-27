import "./globals.css";
import Link from "next/link";
import React from "react";

export const metadata = {
  title: "NanjilBuilds.in — Construction Materials & Procurement Platform",
  description: "B2B construction materials directory and procurement SaaS for Kanyakumari District & Nagercoil.",
};

export default function RootLayout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="en">
      <body className="min-h-screen flex flex-col bg-slate-50 text-slate-900">
        <header className="bg-white border-b border-slate-200 sticky top-0 z-50">
          <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 h-16 flex items-center justify-between">
            <div className="flex items-center space-x-6">
              <Link href="/" className="text-xl font-bold tracking-tight text-amber-600 flex items-center space-x-2">
                <span className="bg-amber-500 text-white p-1.5 rounded-lg text-sm font-black">NB</span>
                <span>NanjilBuilds.in</span>
              </Link>
              <nav className="hidden md:flex space-x-5 text-sm font-medium text-slate-600">
                <Link href="/catalogue" className="hover:text-amber-600 transition">Materials Catalogue</Link>
                <Link href="/vendors" className="hover:text-amber-600 transition">Vendor Directory</Link>
                <Link href="/portal/builder" className="hover:text-amber-600 transition">Builder Portal</Link>
                <Link href="/portal/vendor" className="hover:text-amber-600 transition">Supplier Portal</Link>
                <Link href="/portal/admin" className="hover:text-amber-600 transition">Admin Console</Link>
              </nav>
            </div>
            <div className="flex items-center space-x-3">
              <span className="inline-flex items-center px-2.5 py-0.5 rounded-full text-xs font-medium bg-emerald-100 text-emerald-800">
                ● Nagercoil Live
              </span>
              <Link
                href="/auth"
                className="inline-flex items-center justify-center px-3.5 py-1.5 text-xs font-black uppercase tracking-wider bg-[#FF5500] text-black border-2 border-black shadow-[2px_2px_0px_#000] hover:translate-x-[1px] hover:translate-y-[1px] hover:shadow-none transition"
              >
                Sign In
              </Link>
              <Link
                href="/portal/builder"
                className="inline-flex items-center justify-center px-4 py-2 text-xs font-semibold rounded-lg bg-amber-600 text-white hover:bg-amber-700 shadow-sm transition"
              >
                Post Requirement
              </Link>
            </div>
          </div>
        </header>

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
