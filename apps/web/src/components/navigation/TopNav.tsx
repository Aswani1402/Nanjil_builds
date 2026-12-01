"use client";

import React, { useState, useEffect } from "react";
import Link from "next/link";
import { usePathname, useRouter } from "next/navigation";
import LocationModal from "@/components/location/LocationModal";
import SignInSelectionModal from "@/components/auth/SignInSelectionModal";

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

  // Authentication state
  const [currentUser, setCurrentUser] = useState<AuthUser | null>(null);
  const [isAuthLoading, setIsAuthLoading] = useState(true);
  const [userMenuOpen, setUserMenuOpen] = useState(false);

  // Mobile menu state
  const [mobileMenuOpen, setMobileMenuOpen] = useState(false);

  // Location modal state
  const [locationModalOpen, setLocationModalOpen] = useState(false);
  const [currentLocation, setCurrentLocation] = useState("Kanyakumari, Tamil Nadu");

  // Sign-in selection modal state
  const [signInModalOpen, setSignInModalOpen] = useState(false);
  const [signInPrompt, setSignInPrompt] = useState<string | undefined>(undefined);
  const [signInNextPath, setSignInNextPath] = useState<string | undefined>(undefined);

  // Notification message banner
  const [notification, setNotification] = useState<string | null>(null);

  // Load auth state and location from localStorage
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

  // Protected Action Handler: Post Requirement
  const handlePostRequirementClick = (e: React.MouseEvent) => {
    e.preventDefault();
    if (!currentUser) {
      setSignInPrompt("Sign in as a Builder to post a new purchase requirement");
      setSignInNextPath("/post-requirement");
      setSignInModalOpen(true);
      return;
    }

    if (currentUser.role === "admin" || currentUser.org_type === "builder" || currentUser.role === "buyer") {
      router.push("/post-requirement");
    } else {
      setNotification("Posting requirements is reserved for Builder/Developer accounts. You are currently signed in as a Supplier/Vendor.");
      setTimeout(() => setNotification(null), 5000);
    }
  };

  // Protected Action Handler: Purchase Management
  const handlePurchaseManagementClick = (e: React.MouseEvent) => {
    e.preventDefault();
    if (!currentUser) {
      setSignInPrompt("Sign in to access Purchase Management & Orders");
      setSignInNextPath("/purchase-management");
      setSignInModalOpen(true);
      return;
    }

    if (currentUser.org_type === "vendor" || currentUser.role === "vendor_admin") {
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

  return (
    <>
      <header className="bg-white border-b-4 border-black sticky top-0 z-40 select-none">
        {notification && (
          <div className="bg-amber-400 border-b-2 border-black px-4 py-2 text-center text-xs font-black text-black flex items-center justify-between">
            <span>⚠️ {notification}</span>
            <button
              onClick={() => setNotification(null)}
              className="ml-2 font-black border border-black px-1.5 bg-white text-xs hover:bg-black hover:text-white"
            >
              ✕
            </button>
          </div>
        )}

        <div className="w-full max-w-[1700px] mx-auto px-2 sm:px-4 lg:px-4 xl:px-8 h-20 flex items-center justify-between gap-1.5 lg:gap-2 xl:gap-6">
          {/* 1. NanjilBuilds.in Brand Logo */}
          <div className="flex items-center gap-2 lg:gap-3 xl:gap-8 shrink-0">
            <Link
              href="/"
              className="flex items-center gap-2 group focus:outline-none shrink-0"
            >
              <span className="bg-[#FF5500] text-white px-2.5 py-1 text-sm lg:text-base xl:text-lg font-black tracking-tight rounded-xl shadow-[2px_2px_0px_#000] group-hover:scale-105 transition-transform flex items-center justify-center">
                NB
              </span>
              <span className="text-base lg:text-lg xl:text-2xl font-black tracking-tight text-[#FF5500] flex items-center whitespace-nowrap">
                <span>NanjilBuilds</span>
                <span className="text-[#FF5500]">.in</span>
              </span>
            </Link>

            {/* Desktop Navigation Links */}
            <nav className="hidden xl:flex items-center gap-6 2xl:gap-8 text-xs 2xl:text-sm font-black uppercase tracking-wider text-black">
              {/* 2. Materials */}
              <Link
                href="/catalogue"
                className={`py-1 px-1 border-b-2 whitespace-nowrap transition ${
                  pathname.startsWith("/catalogue")
                    ? "border-[#FF5500] text-[#FF5500]"
                    : "border-transparent hover:border-black"
                }`}
              >
                Materials
              </Link>

              {/* 3. Services */}
              <Link
                href="/services"
                className={`py-1 px-1 border-b-2 whitespace-nowrap transition ${
                  pathname.startsWith("/services")
                    ? "border-[#FF5500] text-[#FF5500]"
                    : "border-transparent hover:border-black"
                }`}
              >
                Services
              </Link>

              {/* 4. Vendors */}
              <Link
                href="/vendors"
                className={`py-1 px-1 border-b-2 whitespace-nowrap transition ${
                  pathname.startsWith("/vendors")
                    ? "border-[#FF5500] text-[#FF5500]"
                    : "border-transparent hover:border-black"
                }`}
              >
                Vendors
              </Link>
            </nav>
          </div>

          {/* Right Action Block (Desktop) */}
          <div className="hidden xl:flex items-center gap-2.5 2xl:gap-3.5 shrink-0">
            {/* 5. Location Selector */}
            <button
              onClick={() => setLocationModalOpen(true)}
              suppressHydrationWarning
              className="inline-flex items-center gap-1.5 px-3 py-2 text-xs font-black uppercase tracking-wider bg-white text-black border-2 border-black shadow-[2px_2px_0px_#000] hover:bg-slate-50 hover:translate-x-[1px] hover:translate-y-[1px] hover:shadow-[1px_1px_0px_#000] transition whitespace-nowrap"
              title="Click to detect or change region"
            >
              <span className="text-sm">📍</span>
              <span className="max-w-[120px] 2xl:max-w-[140px] truncate" suppressHydrationWarning>{currentLocation.split(",")[0].trim()}</span>
              <span className="text-[10px]">▼</span>
            </button>

            {/* 6. Post Requirement (Protected Action) */}
            <button
              onClick={handlePostRequirementClick}
              className="inline-flex items-center justify-center px-3.5 2xl:px-4 py-2 text-xs font-black uppercase tracking-wider bg-[#FF5500] text-black border-2 border-black shadow-[2px_2px_0px_#000] hover:translate-x-[1px] hover:translate-y-[1px] hover:shadow-[1px_1px_0px_#000] active:translate-x-[2px] active:translate-y-[2px] active:shadow-none transition whitespace-nowrap"
            >
              + Post Requirement
            </button>

            {/* 7. Purchase Management (Protected Action - Distinct Solid Black) */}
            <button
              onClick={handlePurchaseManagementClick}
              className="inline-flex items-center justify-center px-3.5 2xl:px-4 py-2 text-xs font-black uppercase tracking-wider bg-black text-white border-2 border-black shadow-[2px_2px_0px_#000] hover:bg-neutral-900 hover:translate-x-[1px] hover:translate-y-[1px] hover:shadow-[1px_1px_0px_#000] active:translate-x-[2px] active:translate-y-[2px] active:shadow-none transition whitespace-nowrap"
            >
              📋 Purchase Management
            </button>

            {/* 8. Sign In / User Profile / Direct Sign Out */}
            {!isAuthLoading && (
              currentUser ? (
                <div className="flex items-center gap-1.5 2xl:gap-2">
                  <div className="relative">
                    <button
                      onClick={() => setUserMenuOpen(!userMenuOpen)}
                      className="inline-flex items-center gap-1.5 px-2.5 2xl:px-3 py-2 text-xs font-black uppercase bg-white text-black border-2 border-black shadow-[2px_2px_0px_#000] hover:bg-slate-50 transition whitespace-nowrap"
                    >
                      <span className="w-5 h-5 rounded-full bg-[#FF5500] text-black font-black flex items-center justify-center text-[10px] border border-black">
                        {currentUser.full_name ? currentUser.full_name.charAt(0).toUpperCase() : "U"}
                      </span>
                      <span className="max-w-[85px] 2xl:max-w-[120px] truncate">{currentUser.full_name || currentUser.email}</span>
                      <span className="text-[10px] bg-slate-200 px-1 py-0.5 border border-black font-black">
                        {currentUser.role === "admin" ? "ADMIN" : currentUser.org_type?.toUpperCase() || "USER"}
                      </span>
                    </button>

                    {userMenuOpen && (
                      <div className="absolute right-0 mt-2 w-64 bg-white border-4 border-black shadow-[6px_6px_0px_#000] py-2 z-50">
                        <div className="px-4 py-2 border-b-2 border-black text-xs">
                          <div className="font-black text-black truncate">{currentUser.full_name}</div>
                          <div className="text-[11px] font-bold text-slate-500 truncate">{currentUser.email}</div>
                          <div className="mt-1 inline-block text-[10px] font-black uppercase px-1.5 py-0.5 bg-[#FF5500] text-black border border-black">
                            {currentUser.role === "admin" ? "Platform Admin" : `${currentUser.org_type || "builder"} account`}
                          </div>
                        </div>

                        {currentUser.role === "admin" ? (
                          <>
                            <Link
                              href="/portal/admin"
                              onClick={() => setUserMenuOpen(false)}
                              className="block px-4 py-2 text-xs font-black text-black hover:bg-amber-100 border-b border-slate-200"
                            >
                              ⚙️ Platform Admin Console
                            </Link>
                            <Link
                              href="/portal/builder"
                              onClick={() => setUserMenuOpen(false)}
                              className="block px-4 py-2 text-xs font-black text-black hover:bg-[#FF5500]/20 border-b border-slate-200"
                            >
                              🏗️ Builder Procurement (Full Access)
                            </Link>
                            <Link
                              href="/portal/vendor"
                              onClick={() => setUserMenuOpen(false)}
                              className="block px-4 py-2 text-xs font-black text-black hover:bg-[#00E5FF]/20 border-b border-slate-200"
                            >
                              🚛 Supplier Quotation Portal (Full Access)
                            </Link>
                          </>
                        ) : currentUser.org_type === "vendor" ? (
                          <Link
                            href="/portal/vendor"
                            onClick={() => setUserMenuOpen(false)}
                            className="block px-4 py-2 text-xs font-black text-black hover:bg-[#00E5FF]/20 border-b border-slate-200"
                          >
                            🚛 Supplier Workspace
                          </Link>
                        ) : (
                          <Link
                            href="/portal/builder"
                            onClick={() => setUserMenuOpen(false)}
                            className="block px-4 py-2 text-xs font-black text-black hover:bg-[#FF5500]/20 border-b border-slate-200"
                          >
                            🏗️ Builder Procurement
                          </Link>
                        )}

                        <button
                          onClick={handleSignOut}
                          className="w-full text-left px-4 py-2 text-xs font-black text-rose-700 hover:bg-rose-50"
                        >
                          🚪 Sign Out
                        </button>
                      </div>
                    )}
                  </div>

                  {/* Direct visible Sign Out button replacing Sign In */}
                  <button
                    onClick={handleSignOut}
                    className="inline-flex items-center justify-center px-3 py-2 text-xs font-black uppercase tracking-wider bg-rose-50 text-rose-700 border-2 border-black shadow-[2px_2px_0px_#000] hover:bg-rose-600 hover:text-white hover:translate-x-[1px] hover:translate-y-[1px] hover:shadow-[1px_1px_0px_#000] active:translate-x-[2px] active:translate-y-[2px] active:shadow-none transition whitespace-nowrap"
                    title="Log Out of your account"
                  >
                    🚪 Sign Out
                  </button>
                </div>
              ) : (
                <button
                  onClick={openSignInModal}
                  className="inline-flex items-center justify-center px-4 2xl:px-5 py-2 text-xs font-black uppercase tracking-wider bg-white text-black border-2 border-black shadow-[2px_2px_0px_#000] hover:bg-black hover:text-white hover:translate-x-[1px] hover:translate-y-[1px] hover:shadow-[1px_1px_0px_#000] active:translate-x-[2px] active:translate-y-[2px] active:shadow-none transition whitespace-nowrap"
                >
                  Sign In
                </button>
              )
            )}
          </div>

          {/* Mobile Hamburger Button */}
          <div className="flex xl:hidden items-center gap-2">
            <button
              onClick={() => setLocationModalOpen(true)}
              suppressHydrationWarning
              className="px-2 py-1 text-[11px] font-black uppercase bg-white text-black border-2 border-black shadow-[1px_1px_0px_#000]"
            >
              📍 <span suppressHydrationWarning>{currentLocation.split(",")[0].trim()}</span>
            </button>

            <button
              onClick={() => setMobileMenuOpen(!mobileMenuOpen)}
              aria-label="Toggle navigation menu"
              className="w-10 h-10 flex items-center justify-center bg-white border-2 border-black font-black text-lg text-black shadow-[2px_2px_0px_#000]"
            >
              {mobileMenuOpen ? "✕" : "☰"}
            </button>
          </div>
        </div>

        {/* Mobile Dropdown Drawer */}
        {mobileMenuOpen && (
          <div className="xl:hidden border-t-2 border-black bg-white p-5 space-y-4 animate-in slide-in-from-top-2 duration-150">
            {/* Primary Nav Links */}
            <div className="grid grid-cols-3 gap-2 text-center text-xs font-black uppercase">
              <Link
                href="/catalogue"
                onClick={() => setMobileMenuOpen(false)}
                className="p-2 border-2 border-black bg-slate-50 hover:bg-[#FF5500] hover:text-black shadow-[2px_2px_0px_#000]"
              >
                Materials
              </Link>
              <Link
                href="/services"
                onClick={() => setMobileMenuOpen(false)}
                className="p-2 border-2 border-black bg-slate-50 hover:bg-[#FF5500] hover:text-black shadow-[2px_2px_0px_#000]"
              >
                Services
              </Link>
              <Link
                href="/vendors"
                onClick={() => setMobileMenuOpen(false)}
                className="p-2 border-2 border-black bg-slate-50 hover:bg-[#FF5500] hover:text-black shadow-[2px_2px_0px_#000]"
              >
                Vendors
              </Link>
            </div>

            {/* Location Bar Mobile */}
            <button
              onClick={() => {
                setMobileMenuOpen(false);
                setLocationModalOpen(true);
              }}
              className="w-full py-2 px-3 text-xs font-black uppercase bg-slate-100 border-2 border-black flex items-center justify-between shadow-[2px_2px_0px_#000]"
            >
              <span>📍 Region: {currentLocation}</span>
              <span className="text-[10px] underline">Change</span>
            </button>

            {/* Protected Actions Mobile */}
            <div className="space-y-2 pt-2 border-t-2 border-black">
              <button
                onClick={(e) => {
                  setMobileMenuOpen(false);
                  handlePostRequirementClick(e);
                }}
                className="w-full py-2.5 px-4 text-xs font-black uppercase tracking-wider bg-[#FF5500] text-black border-2 border-black shadow-[3px_3px_0px_#000]"
              >
                + Post Requirement
              </button>

              <button
                onClick={(e) => {
                  setMobileMenuOpen(false);
                  handlePurchaseManagementClick(e);
                }}
                className="w-full py-2.5 px-4 text-xs font-black uppercase tracking-wider bg-black text-white border-2 border-black shadow-[3px_3px_0px_#000]"
              >
                📋 Purchase Management
              </button>
            </div>

            {/* Sign In / Account Mobile */}
            <div className="pt-2 border-t-2 border-black">
              {currentUser ? (
                <div className="space-y-2">
                  <div className="p-2 bg-slate-100 border-2 border-black text-xs font-bold flex justify-between items-center">
                    <div>
                      <span className="font-black text-black">{currentUser.full_name}</span>
                      <span className="text-[10px] block text-slate-500">{currentUser.email}</span>
                    </div>
                    <span className="text-[10px] font-black uppercase px-1.5 py-0.5 bg-[#FF5500] text-black border border-black">
                      {currentUser.role === "admin" ? "ADMIN" : currentUser.org_type?.toUpperCase()}
                    </span>
                  </div>
                  <button
                    onClick={handleSignOut}
                    className="w-full py-2 text-xs font-black text-rose-700 border-2 border-black bg-rose-50"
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
                  className="w-full py-2.5 text-xs font-black uppercase tracking-wider bg-white text-black border-2 border-black shadow-[2px_2px_0px_#000]"
                >
                  Sign In (Builder / Vendor)
                </button>
              )}
            </div>
          </div>
        )}
      </header>

      {/* Location Modal */}
      <LocationModal
        isOpen={locationModalOpen}
        onClose={() => setLocationModalOpen(false)}
        currentLocation={currentLocation}
        onSelectLocation={handleSelectLocation}
      />

      {/* Sign In Selection Modal */}
      <SignInSelectionModal
        isOpen={signInModalOpen}
        onClose={() => setSignInModalOpen(false)}
        promptMessage={signInPrompt}
        nextPath={signInNextPath}
      />
    </>
  );
}
