import React from "react";

interface LogoProps {
  showTagline?: boolean;
  size?: "sm" | "md" | "lg";
  variant?: "onDark" | "onLight";
}

type MarkVariant = "onDark" | "onLight";

/**
 * NanjilBuilds structural "N" mark, recolored to the Task 19 identity.
 * Its geometry is unchanged; only the supplied palette is applied.
 */
export function NanjilBuildsMark({
  size = 40,
  variant = "onLight",
}: {
  size?: number;
  variant?: MarkVariant;
}) {
  const ink = variant === "onDark" ? "#FEF7EC" : "#2C2624";

  return (
    <svg
      width={size}
      height={size}
      viewBox="0 0 48 48"
      fill="none"
      xmlns="http://www.w3.org/2000/svg"
      aria-hidden="true"
      className="shrink-0"
    >
      <rect x="2" y="40" width="44" height="5" fill={ink} />
      <rect x="4.5" y="12" width="10" height="28" fill="#7D301A" stroke={ink} strokeWidth="2.5" />
      <rect x="33.5" y="4" width="10" height="36" fill="#7D301A" stroke={ink} strokeWidth="2.5" />
      <path
        d="M14.5 12H23L43.5 33V40H35L14.5 18.5V12Z"
        fill="#B94D24"
        stroke={ink}
        strokeWidth="2.5"
        strokeLinejoin="miter"
      />
      <rect x="8" y="17" width="3" height="5" fill={ink} />
      <rect x="8" y="26" width="3" height="5" fill={ink} />
      <rect x="37" y="10" width="3" height="5" fill={ink} />
      <path d="M4.5 12V7H38.5V12H4.5Z" fill={ink} />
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
    <span className="inline-flex items-center gap-2.5 select-none">
      <NanjilBuildsMark size={iconSize} variant={variant} />
      <span className="flex flex-col leading-none">
        <span className={`${titleClass} ${wordColor} whitespace-nowrap uppercase`}>
          NanjilBuilds<span className={tldColor}>.in</span>
        </span>
        {showTagline && (
          <span className={`text-[9px] font-bold tracking-[0.18em] uppercase mt-1.5 ${tagColor}`}>
            Build &bull; Source &bull; Manage
          </span>
        )}
      </span>
    </span>
  );
}
