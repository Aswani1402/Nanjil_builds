import React from "react";

interface LogoProps {
  showTagline?: boolean;
  size?: "sm" | "md" | "lg";
  variant?: "onDark" | "onLight";
}

type MarkVariant = "onDark" | "onLight";

/**
 * NanjilBuilds construction mark: two terracotta piers and a burnt-orange
 * diagonal brace form an "N" over a charcoal foundation beam.
 */
export function NanjilBuildsMark({
  size = 40,
  variant = "onLight",
}: {
  size?: number;
  variant?: MarkVariant;
}) {
  const ink = variant === "onDark" ? "#FEF7EC" : "#2C2624";
  const pier = "#7D301A";
  const brace = "#B94D24";

  return (
    <svg
      width={size}
      height={size}
      viewBox="0 0 48 48"
      fill="none"
      xmlns="http://www.w3.org/2000/svg"
      aria-hidden="true"
      focusable="false"
      className="shrink-0"
    >
      {/* Foundation beam */}
      <rect x="3" y="41" width="42" height="4" fill={ink} />
      {/* Left pier */}
      <rect x="5" y="12" width="9" height="29" fill={pier} stroke={ink} strokeWidth="2.5" />
      {/* Right pier */}
      <rect x="34" y="5" width="9" height="36" fill={pier} stroke={ink} strokeWidth="2.5" />
      {/* Diagonal brace forming the N */}
      <path
        d="M14 12h8l21 21v8h-8L14 20v-8Z"
        fill={brace}
        stroke={ink}
        strokeWidth="2.5"
        strokeLinejoin="miter"
      />
      {/* Window slots */}
      <rect x="8" y="18" width="3" height="5" fill={ink} />
      <rect x="8" y="27" width="3" height="5" fill={ink} />
      <rect x="37" y="11" width="3" height="5" fill={ink} />
      {/* Roof cap */}
      <path d="M5 12V7h38v5H5Z" fill={ink} />
    </svg>
  );
}

export default function NanjilBuildsLogo({
  showTagline = true,
  size = "md",
  variant = "onLight",
}: LogoProps) {
  const iconSize = size === "sm" ? 30 : size === "lg" ? 46 : 38;
  const titleClass =
    size === "sm"
      ? "text-base font-black tracking-tight"
      : size === "lg"
      ? "text-2xl font-black tracking-tight"
      : "text-lg xl:text-xl font-black tracking-tight";
  const wordColor = variant === "onDark" ? "text-[#FEF7EC]" : "text-[#2C2624]";
  const tldColor = variant === "onDark" ? "text-[#FFE1C3]" : "text-[#B94D24]";
  const tagColor = variant === "onDark" ? "text-[#FEF7EC]/70" : "text-[#2C2624]/60";

  return (
    <span className="inline-flex min-w-0 items-center gap-2.5 select-none">
      <NanjilBuildsMark size={iconSize} variant={variant} />
      <span className="flex min-w-0 flex-col leading-none">
        <span className={`${titleClass} ${wordColor} whitespace-nowrap uppercase`}>
          NanjilBuilds<span className={tldColor}>.in</span>
        </span>
        {showTagline && (
          <span className={`mt-1.5 text-[9px] font-bold uppercase tracking-[0.18em] ${tagColor}`}>
            Build &bull; Source &bull; Manage
          </span>
        )}
      </span>
    </span>
  );
}
