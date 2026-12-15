"use client";

import { ChevronDown } from "lucide-react";
import { useId, useState, type ReactNode } from "react";

export function FooterGroup({ title, children }: { title: string; children: ReactNode }) {
  const id = useId();
  const [open, setOpen] = useState(false);
  return <div className="hf-group">
    <h2>{title}</h2>
    <button type="button" aria-controls={id} aria-expanded={open} onClick={() => setOpen(value => !value)}>
      {title}<ChevronDown size={18} aria-hidden="true" />
    </button>
    <div className="hf-links" id={id}>{children}</div>
  </div>;
}
