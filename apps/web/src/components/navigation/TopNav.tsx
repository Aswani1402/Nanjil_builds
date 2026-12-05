"use client";

import React, { useState, useEffect } from "react";
import Link from "next/link";
import { usePathname, useRouter } from "next/navigation";
import LocationModal from "@/components/location/LocationModal";
import SignInSelectionModal from "@/components/auth/SignInSelectionModal";
import NanjilBuildsLogo from "@/components/brand/NanjilBuildsLogo";

interface AuthUser {
  user_id: string;
  email: string;
  full_name: string;
  role: string;
  org_type: string;
  org_name?: string;
}

export default function TopNav() {
  const pathname = usePathname();
  const router = useRouter();

  const [currentUser, setCurrentUser] = useState<AuthUser | null>(null);
  const [isAuthLoading, setIsAuthLoading] = useState(true);
  const [userMenuOpen, setUserMenuOpen] = useState(false);
  const [mobileMenuOpen, setMobileMenuOpen] = useState(false);

  const [locationModalOpen, setLocationModalOpen] = useState(false);
  const [currentLocation, setCurrentLocation] = useState("Kanyakumari, Tamil Nadu");

  const [signInModalOpen, setSignInModalOpen] = useState(false);
  const [signInPrompt, setSignInPrompt] = useState<string | undefined>(undefined);
  const [signInNextPath, setSignInNextPath] = useState<string | undefined>(undefined);
  const [notification, setNotification] = useState<string | null>(null);

  useEffect(() => {
    try {
      const storedToken = localStorage.getItem("nb_token");
      const storedUser = localStorage.getItem("nb_user");
      if (storedToken && storedUser) {
        setCurrentUser(JSON.parse(storedUser));
      } else {
        setCurrentUser(null);
      }
      const storedLoc = localStorage.getItem("nb_location");
      if (storedLoc) {
        setCurrentLocation(storedLoc);
      }
    } catch (e) {
      console.error("Error reading session state:", e);
    } finally {
      setIsAuthLoading(false);
    }

    const handleStorageChange = () => {
      try {
        const storedToken = localStorage.getItem("nb_token");
        const storedUser = localStorage.getItem("nb_user");
        if (storedToken && storedUser) {
          setCurrentUser(JSON.parse(storedUser));
        } else {
          setCurrentUser(null);
        }
        const storedLoc = localStorage.getItem("nb_location");
        if (storedLoc) setCurrentLocation(storedLoc);
      } catch (e) {
        console.error(e);
      }
    };

    window.addEventListener("storage", handleStorageChange);
    return () => window.removeEventListener("storage", handleStorageChange);
  }, [pathname]);

  const isAuthorizedBuilder = Boolean(
    currentUser &&
      (currentUser.role === "admin" ||
        currentUser.role === "buyer" ||
        currentUser.role === "approver" ||
        currentUser.org_type === "builder")
  );
  const isVendorUser = Boolean(
    currentUser && (currentUser.org_type === "vendor" || currentUser.role === "vendor_admin")
  );

  const handleSelectLocation = (newLoc: string) => {
    setCurrentLocation(newLoc);
    try {
      localStorage.setItem("nb_location", newLoc);
      window.dispatchEvent(new Event("nb-location-changed"));
    } catch (e) {
      console.error(e);
    }
  };

  const handleSignOut = () => {
    localStorage.removeItem("nb_token");
    localStorage.removeItem("nb_user");
    setCurrentUser(null);
    setUserMenuOpen(false);
    setMobileMenuOpen(false);
    router.push("/");
  };

  const handleRfqsClick = (e: React.MouseEvent) => {
    e.preventDefault();
    if (!currentUser) {
      setSignInPrompt("Sign in to view or manage active RFQs");
      setSignInNextPath("/portal/builder");
      setSignInModalOpen(true);
      return;
    }
    if (isVendorUser) {
      router.push("/portal/vendor");
    } else {
      router.push("/portal/builder");
    }
  };

  const handlePostRequirementClick = (e: React.MouseEvent) => {
    e.preventDefault();
    if (!currentUser) {
      setSignInPrompt("Sign in as a Builder to post a new purchase requirement");
      setSignInNextPath("/post-requirement");
      setSignInModalOpen(true);
      return;
    }
    if (isAuthorizedBuilder) {
      router.push("/post-requirement");
    } else {
      setNotification("Posting requirements is reserved for Builder accounts. You are signed in as a Supplier.");
      setTimeout(() => setNotification(null), 5000);
    }
  };

  const handlePurchaseManagementClick = (e: React.MouseEvent) => {
    e.preventDefault();
    if (!currentUser) {
      setSignInPrompt("Sign in to access Purchase Management & Orders");
      setSignInNextPath("/purchase-management");
      setSignInModalOpen(true);
      return;
    }
    if (isVendorUser) {
      router.push("/portal/vendor");
    } else {
      router.push("/purchase-management");
    }
  };

  const openSignInModal = () => {
    setSignInPrompt(undefined);
    setSignInNextPath(undefined);
    setSignInModalOpen(true);
  };

  const navItemClass = (active: boolean) =>
    `px-2.5 py-1.5 rounded-md text-xs font-semibold tracking-wide whitespace-nowrap transition-colors ${
      active
        ? "bg-[#B94E24] text-white border border-[#FDE7D2]/60"
        : "text-white/90 hover:text-white hover:bg-[#B94E24]/55"
    }`;

  return (
    <>
      <header className="bg-[#7C2F12] text-white border-b-2 border-[#B94E24] sticky top-0 z-40 select-none">
        {notification && (
          <div className="bg-[#FDE7D2] border-b border-[#B94E24] px-4 py-2 text-center text-xs font-semibold text-[#292522] flex items-center justify-between">
            <span>{notification}</span>
            <button
              onClick={() => setNotification(null)}
              className="ml-2 font-bold border border-[#292522]/30 rounded px-1.5 bg-white text-xs hover:bg-[#292522] hover:text-white"
            >
              ✕
            </button>
          </div>
        )}

        <div className="w-full max-w-[1600px] mx-auto px-3 sm:px-6 lg:px-8 h-16 sm:h-20 flex items-center justify-between gap-3">
          {/* Logo */}
          <Link href="/" aria-label="NanjilBuilds home" className="shrink-0 focus-visible:outline-none">
            <NanjilBuildsLogo showTagline={true} size="md" variant="onDark" />
          </Link>

          {/* Desktop Global Navigation */}
          <nav className="hidden xl:flex items-center gap-1 2xl:gap-2">
            <Link href="/" className={navItemClass(pathname === "/")}>
              Home
            </Link>
            <Link href="/catalogue" className={navItemClass(pathname.startsWith("/catalogue"))}>
              Materials
            </Link>
            <Link href="/services" className={navItemClass(pathname.startsWith("/services"))}>
              Services
            </Link>
            <Link href="/vendors" className={navItemClass(pathname.startsWith("/vendors"))}>
              Vendors
            </Link>
            <button
              type="button"
              onClick={handleRfqsClick}
              className={navItemClass(
                pathname.startsWith("/portal/builder") && !pathname.startsWith("/portal/builder/integrations")
              )}
            >
              RFQs
            </button>
            <button
              type="button"
              onClick={handlePurchaseManagementClick}
              className={navItemClass(pathname.startsWith("/purchase-management"))}
            >
              Purchase Management
            </button>
            {!isAuthLoading && isAuthorizedBuilder && (
              <Link
                href="/portal/builder/integrations"
                className={navItemClass(pathname.startsWith("/portal/builder/integrations"))}
              >
                API &amp; Integrations
              </Link>
            )}
          </nav>

          {/* Right Action Block (Desktop) */}
          <div className="hidden xl:flex items-center gap-2.5 shrink-0">
            <button
              onClick={() => setLocationModalOpen(true)}
              suppressHydrationWarning
              className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium rounded-md bg-[#64240C] text-[#FDE7D2] border border-[#EFA36B]/40 hover:bg-[#B94E24] hover:text-white transition whitespace-nowrap"
              title="Click to detect or change region"
            >
              <span aria-hidden="true">📍</span>
              <span className="max-w-[115px] truncate" suppressHydrationWarning>
                {currentLocation.split(",")[0].trim()}
              </span>
              <span className="text-[10px]">▾</span>
            </button>

            {(!currentUser || isAuthorizedBuilder) && (
              <button
                onClick={handlePostRequirementClick}
                className="inline-flex items-center justify-center px-3.5 py-1.5 text-xs font-semibold rounded-md bg-[#FDE7D2] text-[#292522] border border-[#EFA36B] hover:bg-[#EFA36B] transition whitespace-nowrap"
              >
                + Post Requirement
              </button>
            )}

            {!isAuthLoading && (
              currentUser ? (
                <div className="flex items-center gap-2">
                  <div className="relative">
                    <button
                      onClick={() => setUserMenuOpen(!userMenuOpen)}
                      className="inline-flex items-center gap-2 px-2.5 py-1.5 text-xs font-semibold rounded-md bg-white text-[#292522] border border-[#FDE7D2] hover:bg-[#FDE7D2] transition whitespace-nowrap"
                    >
                      <span className="w-5 h-5 rounded-full bg-[#B94E24] text-white font-bold flex items-center justify-center text-[10px]">
                        {currentUser.full_name ? currentUser.full_name.charAt(0).toUpperCase() : "U"}
                      </span>
                      <span className="max-w-[100px] truncate">{currentUser.full_name || currentUser.email}</span>
                      <span className="text-[10px] px-1.5 py-0.5 rounded bg-[#FDE7D2] text-[#7C2F12] font-bold">
                        {currentUser.role === "admin" ? "ADMIN" : currentUser.org_type?.toUpperCase() || "USER"}
                      </span>
                    </button>

                    {userMenuOpen && (
                      <div className="absolute right-0 mt-2 w-64 bg-white text-[#292522] rounded-lg border border-[#292522]/20 shadow-lg py-2 z-50">
                        <div className="px-4 py-2.5 border-b border-[#FDE7D2] text-xs">
                          <div className="font-bold text-[#292522] truncate">{currentUser.full_name}</div>
                          <div className="text-[11px] text-[#292522]/70 truncate">{currentUser.email}</div>
                          <div className="mt-1 inline-block text-[10px] font-semibold uppercase px-2 py-0.5 rounded bg-[#FDE7D2] text-[#7C2F12]">
                            {currentUser.role === "admin" ? "Platform Admin" : `${currentUser.org_type || "builder"} account`}
                          </div>
                        </div>

                        {currentUser.role === "admin" ? (
                          <>
                            <Link
                              href="/portal/admin"
                              onClick={() => setUserMenuOpen(false)}
                              className="block px-4 py-2 text-xs font-semibold hover:bg-[#FFF7ED] border-b border-[#FDE7D2]"
                            >
                              Platform Admin Console
                            </Link>
                            <Link
                              href="/portal/builder"
                              onClick={() => setUserMenuOpen(false)}
                              className="block px-4 py-2 text-xs font-semibold hover:bg-[#FFF7ED] border-b border-[#FDE7D2]"
                            >
                              Builder Procurement Portal
                            </Link>
                            <Link
                              href="/portal/builder/integrations"
                              onClick={() => setUserMenuOpen(false)}
                              className="block px-4 py-2 text-xs font-semibold hover:bg-[#FFF7ED] border-b border-[#FDE7D2]"
                            >
                              API &amp; Integrations
                            </Link>
                            <Link
                              href="/portal/vendor"
                              onClick={() => setUserMenuOpen(false)}
                              className="block px-4 py-2 text-xs font-semibold hover:bg-[#FFF7ED] border-b border-[#FDE7D2]"
                            >
                              Supplier Quotation Portal
                            </Link>
                          </>
                        ) : isVendorUser ? (
                          <Link
                            href="/portal/vendor"
                            onClick={() => setUserMenuOpen(false)}
                            className="block px-4 py-2 text-xs font-semibold hover:bg-[#FFF7ED] border-b border-[#FDE7D2]"
                          >
                            Supplier Workspace
                          </Link>
                        ) : (
                          <>
                            <Link
                              href="/portal/builder"
                              onClick={() => setUserMenuOpen(false)}
                              className="block px-4 py-2 text-xs font-semibold hover:bg-[#FFF7ED] border-b border-[#FDE7D2]"
                            >
                              Builder Procurement Portal
                            </Link>
                            <Link
                              href="/portal/builder/integrations"
                              onClick={() => setUserMenuOpen(false)}
                              className="block px-4 py-2 text-xs font-semibold hover:bg-[#FFF7ED] border-b border-[#FDE7D2]"
                            >
                              API &amp; Integrations
                            </Link>
                          </>
                        )}

                        <button
                          onClick={handleSignOut}
                          className="w-full text-left px-4 py-2 text-xs font-semibold text-[#B94E24] hover:bg-[#FFF7ED]"
                        >
                          Sign Out
                        </button>
                      </div>
                    )}
                  </div>
                </div>
              ) : (
                <button
                  onClick={openSignInModal}
                  className="inline-flex items-center justify-center px-4 py-1.5 text-xs font-semibold rounded-md bg-white text-[#7C2F12] border border-[#FDE7D2] hover:bg-[#FDE7D2] hover:text-[#292522] transition whitespace-nowrap"
                >
                  Sign In
                </button>
              )
            )}
          </div>

          {/* Mobile Menu Controls */}
          <div className="flex xl:hidden items-center gap-2">
            <button
              onClick={() => setLocationModalOpen(true)}
              suppressHydrationWarning
              className="px-2.5 py-1.5 text-[11px] font-medium rounded-md bg-[#64240C] text-[#FDE7D2] border border-[#EFA36B]/40"
            >
              📍 <span suppressHydrationWarning>{currentLocation.split(",")[0].trim()}</span>
            </button>

            <button
              onClick={() => setMobileMenuOpen(!mobileMenuOpen)}
              aria-label="Toggle navigation menu"
              aria-expanded={mobileMenuOpen}
              aria-controls="mobile-navigation"
              className="w-9 h-9 rounded-md flex items-center justify-center bg-[#B94E24] border border-[#FDE7D2]/50 font-bold text-base text-white hover:bg-[#EFA36B] hover:text-[#292522] transition"
            >
              {mobileMenuOpen ? "✕" : "☰"}
            </button>
          </div>
        </div>

        {/* Responsive Mobile Dropdown Drawer */}
        {mobileMenuOpen && (
          <div id="mobile-navigation" className="xl:hidden border-t border-[#B94E24] bg-[#64240C] text-white p-4 space-y-3">
            <div className="grid grid-cols-2 sm:grid-cols-3 gap-2 text-xs font-semibold">
              <Link
                href="/"
                onClick={() => setMobileMenuOpen(false)}
                className="px-3 py-2 rounded-md bg-[#7C2F12] border border-[#EFA36B]/30 text-white hover:bg-[#B94E24]"
              >
                Home
              </Link>
              <Link
                href="/catalogue"
                onClick={() => setMobileMenuOpen(false)}
                className="px-3 py-2 rounded-md bg-[#7C2F12] border border-[#EFA36B]/30 text-white hover:bg-[#B94E24]"
              >
                Materials
              </Link>
              <Link
                href="/services"
                onClick={() => setMobileMenuOpen(false)}
                className="px-3 py-2 rounded-md bg-[#7C2F12] border border-[#EFA36B]/30 text-white hover:bg-[#B94E24]"
              >
                Services
              </Link>
              <Link
                href="/vendors"
                onClick={() => setMobileMenuOpen(false)}
                className="px-3 py-2 rounded-md bg-[#7C2F12] border border-[#EFA36B]/30 text-white hover:bg-[#B94E24]"
              >
                Vendors
              </Link>
              <button
                type="button"
                onClick={(e) => {
                  setMobileMenuOpen(false);
                  handleRfqsClick(e);
                }}
                className="px-3 py-2 rounded-md bg-[#7C2F12] border border-[#EFA36B]/30 text-left text-white hover:bg-[#B94E24]"
              >
                RFQs
              </button>
              <button
                type="button"
                onClick={(e) => {
                  setMobileMenuOpen(false);
                  handlePurchaseManagementClick(e);
                }}
                className="px-3 py-2 rounded-md bg-[#7C2F12] border border-[#EFA36B]/30 text-left text-white hover:bg-[#B94E24]"
              >
                Purchase Mgmt
              </button>
              {isAuthorizedBuilder && (
                <Link
                  href="/portal/builder/integrations"
                  onClick={() => setMobileMenuOpen(false)}
                  className="col-span-2 sm:col-span-3 px-3 py-2 rounded-md bg-[#B94E24] border border-[#FDE7D2]/50 text-white text-center"
                >
                  API &amp; Integrations
                </Link>
              )}
            </div>

            <div className="pt-2 border-t border-[#B94E24] flex flex-col gap-2">
              {(!currentUser || isAuthorizedBuilder) && (
                <button
                  onClick={(e) => {
                    setMobileMenuOpen(false);
                    handlePostRequirementClick(e);
                  }}
                  className="w-full py-2.5 px-4 text-xs font-semibold rounded-md bg-[#FDE7D2] text-[#292522] border border-[#EFA36B]"
                >
                  + Post Requirement
                </button>
              )}

              {currentUser ? (
                <div className="p-2.5 rounded-md bg-[#7C2F12] border border-[#EFA36B]/30 text-xs flex justify-between items-center gap-2">
                  <div className="min-w-0">
                    <div className="font-bold text-white truncate">{currentUser.full_name}</div>
                    <div className="text-[11px] text-[#FDE7D2]/80 truncate">{currentUser.email}</div>
                  </div>
                  <button
                    onClick={handleSignOut}
                    className="px-3 py-1.5 rounded bg-white text-[#7C2F12] text-xs font-semibold shrink-0"
                  >
                    Sign Out
                  </button>
                </div>
              ) : (
                <button
                  onClick={() => {
                    setMobileMenuOpen(false);
                    openSignInModal();
                  }}
                  className="w-full py-2.5 rounded-md text-xs font-semibold bg-white text-[#7C2F12]"
                >
                  Sign In / Register
                </button>
              )}
            </div>
          </div>
        )}
      </header>

      <LocationModal
        isOpen={locationModalOpen}
        onClose={() => setLocationModalOpen(false)}
        currentLocation={currentLocation}
        onSelectLocation={handleSelectLocation}
      />

      <SignInSelectionModal
        isOpen={signInModalOpen}
        onClose={() => setSignInModalOpen(false)}
        promptMessage={signInPrompt}
        nextPath={signInNextPath}
      />
    </>
  );
}
