"use client";
import "./theme-toggle.css";
import { useId } from "react";
import { useTheme } from "@/lib/theme";

const rays: [number, number, number, number][] = [[12,1,12,3],[12,21,12,23],[4.22,4.22,5.64,5.64],[18.36,18.36,19.78,19.78],[1,12,3,12],[21,12,23,12],[4.22,19.78,5.64,18.36],[18.36,5.64,19.78,4.22]];

/** Sun in dark mode, moon in light mode — the icon shows what a click gives you. */
export function ThemeToggle({ className = "" }: { className?: string }) {
  const { theme, toggle } = useTheme();
  const maskId = useId();
  const showSun = theme === "dark";
  const label = `Switch to ${theme === "dark" ? "light" : "dark"} mode`;
  return (
    <button type="button" className={`icon-button theme-toggle theme-toggle-btn ${className}`} onClick={toggle} aria-label={label} title={label}>
      <svg className="theme-toggle-icon" viewBox="0 0 24 24" width="17" height="17" aria-hidden="true">
        <mask id={maskId}>
          <rect x="0" y="0" width="24" height="24" fill="#fff" />
          <circle className="tt-cut" r="7" cx={showSun ? 28 : 17} cy={showSun ? -4 : 7} fill="#000" />
        </mask>
        <circle className="tt-core" r={showSun ? 5 : 9} cx="12" cy="12" fill="currentColor" mask={`url(#${maskId})`} />
        <g className="tt-rays" opacity={showSun ? 1 : 0} stroke="currentColor" strokeWidth="2" strokeLinecap="round">
          {rays.map(([x1, y1, x2, y2]) => <line key={`${x1}${y1}`} x1={x1} y1={y1} x2={x2} y2={y2} />)}
        </g>
      </svg>
    </button>
  );
}
