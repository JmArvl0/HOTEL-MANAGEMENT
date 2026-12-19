"use client";

import { useEffect, useId, useRef, useState } from "react";
import { MessageCircle, Sparkles, X } from "lucide-react";
import GuestAiConciergePanel from "@/components/customer/guest-ai-concierge-panel";

/**
 * Header concierge. Mounted once in CustomerShell so it
 * follows the guest across every module. Opening mounts a fresh
 * GuestAiConciergePanel; closing unmounts it, resetting the thread.
 */
export default function ConciergeFloat() {
  const [open, setOpen] = useState(false);
  const launcherRef = useRef<HTMLButtonElement>(null);
  const widget = useRef<HTMLDivElement>(null);
  const panelId = useId();

  useEffect(() => {
    if (!open) return;
    widget.current?.querySelector<HTMLElement>("input, textarea")?.focus({ preventScroll: true });
    const outside = (event: Event) => {
      if (!widget.current?.contains(event.target as Node)) setOpen(false);
    };
    const onKey = (event: KeyboardEvent) => {
      if (event.key === "Escape") {
        setOpen(false);
        launcherRef.current?.focus();
      }
    };
    document.addEventListener("keydown", onKey);
    document.addEventListener("pointerdown", outside);
    document.addEventListener("focusin", outside);
    return () => {
      document.removeEventListener("keydown", onKey);
      document.removeEventListener("pointerdown", outside);
      document.removeEventListener("focusin", outside);
    };
  }, [open]);

  return (
    <div className="concierge-float" ref={widget}>
      {open && (
        <section aria-label="HAVEN virtual concierge" aria-modal="false" className="concierge-float-card" id={panelId} role="dialog">
          <header className="concierge-float-head">
            <span className="concierge-float-title">
              <Sparkles size={16} aria-hidden="true" />
              <strong>Ask HAVEN</strong>
            </span>
            <span className="concierge-float-actions">
              <button
                type="button"
                className="concierge-close-btn"
                aria-label="Close chat panel"
                onClick={() => { setOpen(false); launcherRef.current?.focus(); }}
              >
                <X size={16} aria-hidden="true" />
              </button>
            </span>
          </header>
          <div className="concierge-float-body">
            <GuestAiConciergePanel />
          </div>
        </section>
      )}
      <button
        type="button"
        ref={launcherRef}
        className="concierge-float-launcher"
        aria-controls={panelId}
        aria-expanded={open}
        aria-label={open ? "Close concierge chat" : "Chat with HAVEN concierge"}
        onClick={() => setOpen((value) => !value)}
      >
        {open ? <X size={18} aria-hidden="true" /> : <MessageCircle size={18} aria-hidden="true" />}
        <span>Concierge</span>
      </button>
    </div>
  );
}
