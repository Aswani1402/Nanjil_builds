import "./globals.css";
import React from "react";
import Link from "next/link";
import TopNav from "@/components/navigation/TopNav";
import NanjilBuildsLogo from "@/components/brand/NanjilBuildsLogo";

export const metadata = {
  title: "NanjilBuilds.in — Construction Materials, Services & Procurement Platform",
  description: "B2B construction marketplace, materials directory, services, and procurement platform for Kanyakumari District.",
  icons: {
    icon: "/icon.svg",
  },
};

export const viewport = {
  themeColor: "#7C2F12",
};

export default function RootLayout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="en" suppressHydrationWarning>
      <body
        suppressHydrationWarning
        className="min-h-screen flex flex-col bg-[#FFF7ED] text-[#292522] selection:bg-[#FDE7D2] selection:text-[#292522]"
      >
        <TopNav />
        <a
          href="#main-content"
          className="sr-only focus:not-sr-only focus:fixed focus:left-4 focus:top-4 focus:z-[100] focus:rounded-md focus:bg-[#FDE7D2] focus:px-4 focus:py-2 focus:text-sm focus:font-semibold focus:text-[#292522] focus:shadow-lg"
        >
          Skip to main content
        </a>
        <main id="main-content" className="flex-1">
          {children}
        </main>

        <footer className="bg-[#292522] text-[#FDE7D2]/85 py-12 border-t-4 border-[#B94E24]">
          <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 grid grid-cols-1 md:grid-cols-4 gap-8">
            <div className="space-y-3">
              <NanjilBuildsLogo size="sm" variant="onDark" />
              <p className="text-xs text-[#FDE7D2]/75 leading-relaxed">
                Construction materials directory, services network, and governed procurement workspace for builders, contractors, and suppliers across Kanyakumari District.
              </p>
            </div>
            <div>
              <h4 className="text-white text-sm font-semibold mb-3">Coverage Areas</h4>
              <ul className="text-xs space-y-1.5 text-[#FDE7D2]/80">
                <li>Nagercoil (Vadasery, Kottar, Asaripallam)</li>
                <li>Thuckalay &amp; Padmanabhapuram</li>
                <li>Marthandam &amp; Kuzhithurai</li>
                <li>Colachel, Karungal, Thingalnagar</li>
              </ul>
            </div>
            <div>
              <h4 className="text-white text-sm font-semibold mb-3">Platform Navigation</h4>
              <ul className="text-xs space-y-1.5">
                <li><Link href="/catalogue" className="hover:text-[#EFA36B] transition">Materials Catalogue</Link></li>
                <li><Link href="/services" className="hover:text-[#EFA36B] transition">Services &amp; Equipment Rentals</Link></li>
                <li><Link href="/vendors" className="hover:text-[#EFA36B] transition">Local Vendor Directory</Link></li>
                <li><Link href="/portal/builder" className="hover:text-[#EFA36B] transition">Builder Procurement Portal</Link></li>
              </ul>
            </div>
            <div>
              <h4 className="text-white text-sm font-semibold mb-3">Governance</h4>
              <p className="text-xs text-[#FDE7D2]/75 leading-relaxed mb-2">
                DPDP Act 2023 compliant. Integer paise financial accounting. Authorized builder approval required for every Purchase Order.
              </p>
              <span className="text-[11px] text-[#EFA36B]">© 2026 NanjilBuilds.in</span>
            </div>
          </div>
        </footer>
      </body>
    </html>
  );
}
