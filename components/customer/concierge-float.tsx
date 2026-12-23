"use client";

import { useEffect, useRef, useState } from "react";
import { MessageCircle, X } from "lucide-react";
import ConciergePanel from "@/components/customer/concierge-panel";

/** Header button for the concierge. The conversation stays while the guest moves around the portal. */
export default function ConciergeFloat() {
  const [open, setOpen] = useState(false), [shell, setShell] = useState<Element | null>(null);
  const launcher = useRef<HTMLButtonElement>(null);
  useEffect(() => { const other = (event: KeyboardEvent) => { if (event.key === "Escape" && document.activeElement === launcher.current) setOpen(false); }; document.addEventListener("keydown", other); return () => document.removeEventListener("keydown", other); }, []);
  return <div className="concierge-float">
    <button type="button" ref={launcher} className="concierge-float-launcher" aria-expanded={open} aria-controls="concierge-panel" aria-label={open ? "Close concierge" : "Open concierge"}
      onClick={event => { setShell(event.currentTarget.closest(".customer-shell") ?? document.body); setOpen(value => !value); }}>
      {open ? <X size={18} aria-hidden="true" /> : <MessageCircle size={18} aria-hidden="true" />}<span>Concierge</span></button>
    {shell && <ConciergePanel host={shell} open={open} onClose={() => { setOpen(false); launcher.current?.focus(); }} />}
  </div>;
}
