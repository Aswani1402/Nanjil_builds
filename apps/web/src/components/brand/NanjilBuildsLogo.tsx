import React from "react";

interface LogoProps {
  showTagline?: boolean;
  size?: "sm" | "md" | "lg";
  variant?: "onDark" | "onLight";
}

export function NanjilBuildsMark({ size = 36 }: { size?: number }) {
  return (
    <svg
      width={size}
      height={size}
      viewBox="0 0 64 64"
      fill="none"
      xmlns="http://www.w3.org/2000/svg"
      aria-hidden="true"
      className="shrink-0"
    >
      <rect width="64" height="64" rx="10" fill="#B94E24" />
      <rect x="3" y="3" width="58" height="58" rx="8" stroke="#EFA36B" strokeWidth="2.5" />
      {/* Architectural Geometric N Monogram */}
      <path d="M16 47V18L25.5 14V47H16Z" fill="#FDE7D2" />
      <path d="M25.5 14L40.5 39V47L25.5 23.5V14Z" fill="#EFA36B" />
      <path d="M38.5 47V16L48 20V47H38.5Z" fill="#FFFFFF" />
      <rect x="13" y="47" width="38" height="4" rx="1.5" fill="#FDE7D2" />
    </svg>
  );
}

export default function NanjilBuildsLogo({
  showTagline = true,
  size = "md",
  variant = "onDark",
}: LogoProps) {
  const iconSize = size === "sm" ? 30 : size === "lg" ? 44 : 36;
  const titleClass =
    size === "sm"
      ? "text-base font-bold tracking-tight"
      : size === "lg"
      ? "text-2xl font-bold tracking-tight"
      : "text-lg xl:text-xl font-bold tracking-tight";
  const wordColor = variant === "onDark" ? "text-white" : "text-[#292522]";
  const tldColor = variant === "onDark" ? "text-[#FDE7D2]" : "text-[#B94E24]";
  const tagColor = variant === "onDark" ? "text-[#FDE7D2]/90" : "text-[#292522]/70";

  return (
    <span className="inline-flex items-center gap-2.5 select-none">
      <NanjilBuildsMark size={iconSize} />
      <span className="flex flex-col leading-none">
        <span className={`${titleClass} ${wordColor} whitespace-nowrap`}>
          NanjilBuilds<span className={tldColor}>.in</span>
        </span>
        {showTagline && (
          <span className={`text-[10px] font-semibold tracking-widest uppercase mt-1 ${tagColor}`}>
            Build &bull; Source &bull; Manage
          </span>
        )}
      </span>
    </span>
  );
}
