import { useEffect, useState, type ReactNode } from "react";
import { createRoot } from "react-dom/client";
import { installSampleApi } from "./api";
import "./shell.css";

const PAGES = [{ href: "./booking.html", label: "Guest booking" }, { href: "./manager.html", label: "Manager home" }, { href: "./forecasts.html", label: "Forecasts" }];

/** The strip above every preview page. Links and forms that leave the preview only explain themselves. */
function Shell({ current, children }: { current: string; children: ReactNode }) {
  const [note, setNote] = useState("");
  useEffect(() => {
    const click = (event: MouseEvent) => {
      const href = (event.target as Element).closest?.("a")?.getAttribute("href");
      if (!href || href.startsWith("./")) return;
      if (href.startsWith("#")) { event.preventDefault(); document.getElementById(href.slice(1))?.scrollIntoView(); return; }
      event.preventDefault();
      setNote("That page is not part of this preview.");
    };
    document.addEventListener("click", click);
    return () => document.removeEventListener("click", click);
  }, []);
  useEffect(() => {
    if (!note) return;
    const timer = setTimeout(() => setNote(""), 3000);
    return () => clearTimeout(timer);
  }, [note]);
  return <>
    <nav className="preview-strip" aria-label="Preview pages">
      <a href="./index.html">Start</a>
      {PAGES.map(page => <a key={page.href} href={page.href} aria-current={page.label === current ? "page" : undefined}>{page.label}</a>)}
      <span>Sample data only</span>
    </nav>
    {children}
    {note && <p className="preview-note" role="status">{note}</p>}
  </>;
}

export function mount(current: string, page: ReactNode) {
  installSampleApi();
  createRoot(document.getElementById("root")!).render(<Shell current={current}>{page}</Shell>);
}
