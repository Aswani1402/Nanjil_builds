import React from "react";

interface LogoProps {
  showTagline?: boolean;
  size?: "sm" | "md" | "lg";
  variant?: "onDark" | "onLight";
}

type MarkVariant = "onDark" | "onLight";

/**
 * NanjilBuilds brand mark: a cream construction hard hat on an orange tile,
 * based on the official Nanjil Builds logo lockup.
 */
export function NanjilBuildsMark({
  size = 40,
  variant = "onLight",
}: {
  size?: number;
  variant?: MarkVariant;
}) {
  const tile = "#C8641E";
  const helmet = "#FEF7EC";
  const ring = variant === "onDark" ? "#FEF7EC" : "#2C2624";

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
      {/* Brand tile with a thin lockup-style ring */}
      <rect x="0.75" y="0.75" width="46.5" height="46.5" fill={tile} stroke={ring} strokeWidth="1.5" />
      {/* Hard hat brim + extended front bill */}
      <path
        d="M8 32.5h25.5l5.2-2.1c1.9-.8 3.6.2 3.6 2.1 0 1.7-1.5 2.7-3.4 2.9L33.5 36H9.5C8.1 36 7.2 35 7.4 33.7c.1-.7.3-1.1.6-1.2Z"
        fill={helmet}
      />
      {/* Helmet dome */}
      <path d="M12.5 32.5C12.5 22 17.4 15.5 24 15.5S35.5 22 35.5 32.5Z" fill={helmet} />
      {/* Structural ribs (tile-colored cut-outs) */}
      <path d="M23.4 16.2C21.6 21 20.4 26.4 19.8 32.2" stroke={tile} strokeWidth="1.7" strokeLinecap="round" fill="none" />
      <path d="M26.4 16.4C29 21.4 30.6 26.6 31.2 32.2" stroke={tile} strokeWidth="1.7" strokeLinecap="round" fill="none" />
      {/* Side vent cut */}
      <rect x="33.4" y="27.4" width="2.2" height="3.2" rx="1" fill={tile} />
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
            Connect &bull; Construct &bull; Grow
          </span>
        )}
      </span>
    </span>
  );
}
