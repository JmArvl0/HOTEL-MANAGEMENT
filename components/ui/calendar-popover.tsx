"use client";

import { useLayoutEffect, useRef, type ReactNode } from "react";
import { createPortal } from "react-dom";

// Keep the calendar inside the owning dialog's focus boundary, above its scrolling body.
export function CalendarPopover({ anchor, label, onDismiss, children, className = "", keyboard }: {
  anchor: HTMLElement; label: string; onDismiss: () => void; children: ReactNode; className?: string; keyboard?: boolean;
}) {
  const panel = useRef<HTMLDivElement>(null);
  const dismiss = useRef(onDismiss);
  useLayoutEffect(() => { dismiss.current = onDismiss; });
  useLayoutEffect(() => {
    const popup = panel.current!;
    const viewport = window.visualViewport;
    let frame = 0;
    function position() {
      frame = 0;
      if (!anchor.isConnected || anchor.matches(":disabled, input[readonly]")) return dismiss.current();
      const rect = anchor.getBoundingClientRect();
      const left = (viewport?.offsetLeft ?? 0) + 8;
      const top = (viewport?.offsetTop ?? 0) + 8;
      const width = Math.min(viewport?.width ?? innerWidth, document.documentElement.clientWidth || innerWidth);
      const right = left + width - 16;
      const bottom = top + (viewport?.height ?? innerHeight) - 16;
      if (rect.height && (rect.bottom < top || rect.top > bottom)) return dismiss.current();
      popup.style.maxWidth = Math.max(0, right - left) + "px";
      popup.style.maxHeight = Math.max(0, bottom - top) + "px";
      const height = popup.offsetHeight;
      const below = rect.bottom + 6;
      const y = below + height > bottom && rect.top - top > bottom - rect.bottom ? rect.top - height - 6 : below;
      // Align the trailing edges near a scrollbar instead of covering the page gutter.
      const x = rect.left + popup.offsetWidth > right ? rect.right - popup.offsetWidth : rect.left;
      popup.style.left = Math.max(left, Math.min(x, right - popup.offsetWidth)) + "px";
      popup.style.top = Math.max(top, Math.min(y, bottom - height)) + "px";
    }
    function schedule(event?: Event) {
      if (!frame && event?.target !== popup) frame = requestAnimationFrame(position);
    }
    function outside(event: Event) {
      const node = event.target as Node;
      if (!popup.contains(node) && !anchor.contains(node)) dismiss.current();
    }
    function escape(event: KeyboardEvent) {
      if (event.key !== "Escape") return;
      event.preventDefault();
      event.stopPropagation();
      dismiss.current();
      anchor.focus({ preventScroll: true });
    }

    popup.showPopover?.();
    position();
    if (keyboard) {
      const day = popup.querySelector<HTMLButtonElement>('button[tabindex="0"], .hc-choices button[aria-pressed=true]:enabled');
      (day ?? popup.querySelector("button"))?.focus({ preventScroll: true });
    }
    const observer = typeof ResizeObserver !== "undefined" ? new ResizeObserver(() => schedule()) : null;
    observer?.observe(anchor);
    observer?.observe(popup);
    document.addEventListener("pointerdown", outside, true);
    document.addEventListener("focusin", outside, true);
    document.addEventListener("keydown", escape, true);
    window.addEventListener("scroll", schedule, true);
    window.addEventListener("resize", schedule);
    viewport?.addEventListener("resize", schedule);
    viewport?.addEventListener("scroll", schedule);
    return () => {
      cancelAnimationFrame(frame);
      observer?.disconnect();
      document.removeEventListener("pointerdown", outside, true);
      document.removeEventListener("focusin", outside, true);
      document.removeEventListener("keydown", escape, true);
      window.removeEventListener("scroll", schedule, true);
      window.removeEventListener("resize", schedule);
      viewport?.removeEventListener("resize", schedule);
      viewport?.removeEventListener("scroll", schedule);
    };
  }, [anchor, keyboard]);

  return createPortal(<div ref={panel} className={"hc-popover " + className} role="dialog" aria-label={label}
    popover={typeof HTMLElement.prototype.showPopover === "function" ? "manual" : undefined}>{children}</div>, anchor.closest('dialog, [role="dialog"]') || document.body);
}
