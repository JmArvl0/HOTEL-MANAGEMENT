"use client";

import { useLayoutEffect, useRef, type ReactNode } from "react";
import { Ban, Brush, CalendarClock, CircleCheck, CircleMinus, UserRound } from "lucide-react";
import type { RackBoardState, RackRoom } from "@/lib/room-rack";

const statuses = {
  available: ["Ready", CircleCheck],
  reserved: ["Reserved", CalendarClock],
  occupied: ["Occupied", UserRound],
  dirty: ["Turnover due", Brush],
  out_of_service: ["Out of service", Ban],
  inactive: ["Inactive", CircleMinus],
} as const;

export const housekeepingLabel = (state: string) => ({
  clean: "Clean", dirty: "Dirty", cleaning: "Cleaning in progress", inspection: "Inspection pending",
  reclean_required: "Reclean required",
} as Record<string, string>)[state] ?? "Condition unknown";

export const dirtyLabel = (room: RackRoom) => room.housekeeping === "reclean_required" ? "Needs cleaning" : statuses.dirty[0];

export function roomReason(room: RackRoom, blocked: boolean) {
  if (room.administratively_active === false) return "Inactive inventory";
  if (blocked || ["maintenance", "out_of_service"].includes(room.status))
    return blocked ? "Maintenance block" : room.status === "maintenance" ? "Maintenance" : "Out of service";
  if (room.status === "dirty" && room.housekeeping === "clean") return "Turnover pending";
  return room.housekeeping !== "clean" ? housekeepingLabel(room.housekeeping) : "";
}

export function RoomStatus({ state, room }: { state: RackBoardState; room: RackRoom }) {
  const status = room.administratively_active === false ? "inactive" : state;
  const [name, Icon] = statuses[status];
  const label = status === "dirty" ? dirtyLabel(room) : name;
  const badge = useRef<HTMLSpanElement>(null);
  const previous = useRef(status);
  useLayoutEffect(() => {
    if (previous.current !== status && !window.matchMedia?.("(prefers-reduced-motion: reduce)").matches)
      badge.current?.animate?.([{ opacity: .5 }, { opacity: 1 }], { duration: 180 });
    previous.current = status;
  }, [status]);
  return <span ref={badge} className="room-condition" data-state={status}><Icon size={14} aria-hidden="true" />{label}</span>;
}

/** A single, viewport-bounded popover. Native top layer escapes the timeline's scroll clip. */
export function RoomPopover({ anchor, label, children, onClose, interactive = true }: {
  anchor: HTMLElement; label: string; children: ReactNode; onClose: () => void; interactive?: boolean;
}) {
  const ref = useRef<HTMLDivElement>(null);
  const dismiss = useRef(onClose);
  useLayoutEffect(() => { dismiss.current = onClose; });
  useLayoutEffect(() => {
    const popup = ref.current!;
    popup.showPopover?.();
    const rect = anchor.getBoundingClientRect();
    const left = Math.max(8, Math.min(innerWidth - popup.offsetWidth - 12, rect.left));
    const top = rect.bottom + popup.offsetHeight + 10 > innerHeight ? rect.top - popup.offsetHeight - 4 : rect.bottom + 4;
    popup.style.left = left + "px";
    popup.style.top = Math.max(8, Math.min(top, innerHeight - popup.offsetHeight - 8)) + "px";
    const outside = (event: Event) => {
      if (event.target instanceof Node && !popup.contains(event.target) && !anchor.contains(event.target)) dismiss.current();
    };
    const escape = (event: KeyboardEvent) => {
      if (event.key !== "Escape") return;
      event.stopPropagation();
      dismiss.current();
      if (interactive) anchor.focus({ preventScroll: true });
    };
    const close = () => dismiss.current();
    const controller = new AbortController();
    const options = { capture: true, signal: controller.signal };
    document.addEventListener("pointerdown", outside, options);
    document.addEventListener("focusin", outside, options);
    document.addEventListener("keydown", escape, options);
    document.addEventListener("scroll", outside, options);
    window.addEventListener("resize", close, options);
    if (interactive) popup.querySelector("button")?.focus({ preventScroll: true });
    return () => { controller.abort(); popup.hidePopover?.(); };
  }, [anchor, interactive]);
  return <div ref={ref} popover={typeof HTMLElement.prototype.showPopover === "function" ? "manual" : undefined} className="room-popover" role={interactive ? "dialog" : "tooltip"}
    aria-label={label}>{children}</div>;
}
