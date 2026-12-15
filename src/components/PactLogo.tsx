import React from "react";

export function PactLogo({ size = 34 }: { size?: number }) {
  return (
    <div className="inline-flex items-center gap-2.5 select-none">
      <svg
        width={size}
        height={size}
        viewBox="0 0 36 36"
        fill="none"
        xmlns="http://www.w3.org/2000/svg"
        aria-hidden="true"
      >
        <rect
          x="2"
          y="2"
          width="32"
          height="32"
          rx="9"
          fill="var(--accent-soft)"
          stroke="var(--accent)"
          strokeWidth="2"
        />
        <rect x="8.5" y="9" width="7" height="7" rx="2" fill="var(--accent)" />
        <rect x="20.5" y="9" width="7" height="7" rx="2" fill="var(--text-primary)" fillOpacity="0.85" />
        <rect x="8.5" y="20" width="7" height="7" rx="2" fill="var(--text-primary)" fillOpacity="0.85" />
        <path
          d="M21.5 23.5L23.5 25.5L27 21"
          stroke="var(--accent)"
          strokeWidth="2.4"
          strokeLinecap="round"
          strokeLinejoin="round"
        />
      </svg>
      <div className="flex flex-col leading-none">
        <span className="font-display text-lg font-bold tracking-tight">PACT</span>
        <span className="text-[11px] font-medium" style={{ color: "var(--text-muted)" }}>
          Пакт • Пати-игры
        </span>
      </div>
    </div>
  );
}
