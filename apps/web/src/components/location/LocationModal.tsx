"use client";

import React, { useState, useEffect } from "react";

interface LocationModalProps {
  isOpen: boolean;
  onClose: () => void;
  currentLocation: string;
  onSelectLocation: (loc: string) => void;
}

const KANYAKUMARI_LOCALITIES = [
  "Nagercoil (District HQ)",
  "Kanyakumari",
  "Thuckalay & Padmanabhapuram",
  "Marthandam & Kuzhithurai",
  "Colachel Port",
  "Karungal & Painkulam",
  "Thingalnagar (Monday Market)",
  "Boothapandy & Thovalai",
  "Aralvaimozhy (Windmill Hub)",
  "Agastheeswaram",
  "Kottaram & Anjugramam",
  "Kulasekharam & Pechiparai",
  "Asaripallam",
  "Vadasery",
  "Kottar",
  "Eraniel & Villukuri",
];

const NEIGHBOURING_REGIONS = [
  "Tirunelveli District",
  "Tenkasi District",
  "Thiruvananthapuram (Kerala Border)",
];

export default function LocationModal({
  isOpen,
  onClose,
  currentLocation,
  onSelectLocation,
}: LocationModalProps) {
  const [search, setSearch] = useState("");
  const [isDetecting, setIsDetecting] = useState(false);
  const [gpsError, setGpsError] = useState<string | null>(null);

  if (!isOpen) return null;

  const handleGpsDetect = () => {
    setGpsError(null);
    if (!navigator.geolocation) {
      setGpsError("GPS Geolocation is not supported by your browser.");
      return;
    }

    setIsDetecting(true);
    navigator.geolocation.getCurrentPosition(
      (pos) => {
        setIsDetecting(false);
        const { latitude, longitude } = pos.coords;
        // In Kanyakumari district bounds: ~8.08N - 8.55N, ~77.1E - 77.6E
        if (latitude >= 8.0 && latitude <= 8.6 && longitude >= 77.0 && longitude <= 77.7) {
          const detected = "Nagercoil (District HQ)";
          onSelectLocation(detected);
          onClose();
        } else {
          onSelectLocation(`GPS: ${latitude.toFixed(2)}°N, ${longitude.toFixed(2)}°E`);
          onClose();
        }
      },
      (err) => {
        setIsDetecting(false);
        if (err.code === err.PERMISSION_DENIED) {
          setGpsError("Location permission was denied. Please select your town manually below.");
        } else {
          setGpsError("GPS signal could not be acquired. Please choose from the list below.");
        }
      },
      { timeout: 10000, enableHighAccuracy: true }
    );
  };

  const filteredLocalities = KANYAKUMARI_LOCALITIES.filter((l) =>
    l.toLowerCase().includes(search.toLowerCase())
  );

  return (
    <div className="fixed inset-0 z-[100] flex items-center justify-center p-4 bg-[#2C2624]/60  animate-in fade-in duration-150">
      <div 
        className="relative w-full max-w-lg bg-white border-4 border-[#2C2624] shadow-[8px_8px_0px_#2C2624] p-6 max-h-[90vh] flex flex-col"
        onClick={(e) => e.stopPropagation()}
      >
        {/* Header */}
        <div className="flex items-start justify-between pb-4 border-b-2 border-[#2C2624] mb-4">
          <div>
            <div className="inline-block bg-[#B94D24] text-white px-2 py-0.5 text-xs font-black uppercase tracking-wider border border-[#2C2624] mb-1">
              REGION & LOCALITY
            </div>
            <h2 className="text-xl font-black uppercase tracking-tight text-[#2C2624]">
              Select Your Location
            </h2>
            <p className="text-xs font-bold text-[#2C2624]">
              Default: <span className="text-[#2C2624] font-black">Kanyakumari, Tamil Nadu, India</span>
            </p>
          </div>
          <button
            onClick={onClose}
            aria-label="Close location selector"
            className="w-8 h-8 flex items-center justify-center bg-white border-2 border-[#2C2624] font-black text-[#2C2624] hover:bg-[#2C2624] hover:text-white transition shadow-[2px_2px_0px_#2C2624]"
          >
            ✕
          </button>
        </div>

        {/* Current & GPS Trigger */}
        <div className="space-y-3 mb-4">
          <div className="p-3 bg-[#FEF7EC] border-2 border-[#2C2624] flex items-center justify-between">
            <span className="text-xs font-bold text-[#2C2624]">Active Location:</span>
            <span className="text-xs font-black text-[#2C2624] bg-white px-2 py-1 border border-[#2C2624] shadow-[1px_1px_0px_#2C2624]">
              📍 {currentLocation || "Kanyakumari, Tamil Nadu"}
            </span>
          </div>

          <button
            onClick={handleGpsDetect}
            disabled={isDetecting}
            className="w-full py-2.5 px-4 bg-[#FFE1C3] hover:bg-[#FFE1C3] text-[#2C2624] font-black text-xs uppercase tracking-wider border-2 border-[#2C2624] shadow-[3px_3px_0px_#2C2624] active:translate-x-[1px] active:translate-y-[1px] active:shadow-none transition flex items-center justify-center gap-2"
          >
            {isDetecting ? (
              <span>Detecting GPS Coordinates...</span>
            ) : (
              <>
                <span>🎯</span>
                <span>Detect via GPS (Consent Required)</span>
              </>
            )}
          </button>

          {gpsError && (
            <div className="p-2.5 bg-[#B94D24] border-2 border-[#2C2624] text-[#7D301A] text-xs font-bold">
              ⚠️ {gpsError}
            </div>
          )}
        </div>

        {/* Search Input */}
        <div className="mb-3">
          <input
            type="text"
            placeholder="Search Kanyakumari town or locality..."
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            className="w-full p-2.5 text-xs font-bold border-2 border-[#2C2624] focus:outline-none focus:ring-2 focus:ring-[#B94D24] shadow-[2px_2px_0px_#2C2624]"
          />
        </div>

        {/* Localities List */}
        <div className="flex-1 overflow-y-auto space-y-4 pr-1">
          <div>
            <div className="text-[10px] font-black uppercase tracking-widest text-[#2C2624] mb-2">
              KANYAKUMARI DISTRICT LOCALITIES ({filteredLocalities.length})
            </div>
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
              {filteredLocalities.map((loc) => (
                <button
                  key={loc}
                  onClick={() => {
                    onSelectLocation(loc);
                    onClose();
                  }}
                  className={`text-left p-2.5 text-xs font-black border-2 border-[#2C2624] transition ${
                    currentLocation === loc
                      ? "bg-[#B94D24] text-white shadow-[2px_2px_0px_#2C2624]"
                      : "bg-white text-[#2C2624] hover:bg-[#FEF7EC] shadow-[2px_2px_0px_#2C2624]"
                  }`}
                >
                  {loc}
                </button>
              ))}
            </div>
          </div>

          <div>
            <div className="text-[10px] font-black uppercase tracking-widest text-[#2C2624] mb-2">
              NEIGHBOURING REGIONS (SOUTHERN TAMIL NADU & KERALA)
            </div>
            <div className="grid grid-cols-1 gap-1.5">
              {NEIGHBOURING_REGIONS.map((loc) => (
                <button
                  key={loc}
                  onClick={() => {
                    onSelectLocation(loc);
                    onClose();
                  }}
                  className={`text-left p-2 text-xs font-bold border border-[#2C2624] ${
                    currentLocation === loc
                      ? "bg-[#FFE1C3] text-[#2C2624] font-black"
                      : "bg-[#FEF7EC] text-[#2C2624] hover:bg-[#FEF7EC]"
                  }`}
                >
                  {loc}
                </button>
              ))}
            </div>
          </div>
        </div>

        {/* Footer Note */}
        <div className="pt-3 border-t-2 border-[#2C2624] text-[11px] font-bold text-[#2C2624] text-center mt-3">
          No continuous tracking. GPS is only queried on your explicit request.
        </div>
      </div>
    </div>
  );
}
