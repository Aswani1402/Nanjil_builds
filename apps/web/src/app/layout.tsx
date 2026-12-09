import "./globals.css";
import React from "react";
import Link from "next/link";
import TopNav from "@/components/navigation/TopNav";
import SiteFooter from "@/components/layout/SiteFooter";

export const metadata = {
  title: "NanjilBuilds.in — Construction Materials, Services & Procurement Platform",
  description: "B2B construction marketplace, materials directory, services, and procurement platform for Kanyakumari District.",
  icons: {
    icon: "/icon.svg",
  },
};

export const viewport = {
  themeColor: "#7D301A",
};

export default function RootLayout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="en" suppressHydrationWarning>
      <body
        suppressHydrationWarning
        className="min-h-screen flex flex-col bg-[#FEF7EC] text-[#2C2624] selection:bg-[#FFE1C3] selection:text-[#2C2624]"
      >
        <TopNav />
        <a
          href="#main-content"
          className="sr-only focus:not-sr-only focus:fixed focus:left-4 focus:top-4 focus:z-[100] focus:border-2 focus:border-[#2C2624] focus:bg-[#FEF7EC] focus:px-4 focus:py-2 focus:text-sm focus:font-semibold focus:text-[#2C2624] focus:shadow-nb"
        >
          Skip to main content
        </a>
        <main id="main-content" className="flex-1">
          {children}
        </main>

        <SiteFooter />
      </body>
    </html>
  );
}
