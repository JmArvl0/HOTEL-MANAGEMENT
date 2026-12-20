import { useEffect, useState, type ReactNode } from "react";
import { createRoot } from "react-dom/client";
import { installSampleApi } from "./api";
import "./shell.css";

/** Links that leave the previewed page only explain themselves. */
function Shell({ children }: { children: ReactNode }) {
  const [note, setNote] = useState("");
  useEffect(() => {
    const click = (event: MouseEvent) => {
      const href = (event.target as Element).closest?.("a")?.getAttribute("href");
      if (!href) return;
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
    {children}
    {note && <p className="preview-note" role="status">{note}</p>}
  </>;
}

export function mount(page: ReactNode) {
  installSampleApi();
  createRoot(document.getElementById("root")!).render(<Shell>{page}</Shell>);
}
