import { BedDouble, Coffee, Footprints, Plus } from "lucide-react";
import type { CommandItem } from "@/components/ui/command-palette";
import { formatStayRange, friendlyStatus } from "@/lib/customer";
import { formatPeso, formatStayDate } from "@/lib/format";
import { fetchPublic, readResponse } from "@/lib/client-errors";
import type { FrontDeskToday } from "@/lib/front-desk-today";
import type { DashboardData } from "@/lib/types";
import type { FrontDeskTodayActions } from "./front-desk-today-panel";

export type DeskSnapshot = { today?: FrontDeskToday; stale?: boolean };
export type DeskControls = DeskSnapshot & {
  name: string;
  refresh: () => Promise<void>;
  search: () => void;
  actions: Required<FrontDeskTodayActions>;
};

export async function readDeskToday(): Promise<FrontDeskToday | undefined> {
  try {
    const response = await fetchPublic("/api/front-desk/today", { cache: "no-store" });
    if (!response.ok) return;
    const body = await readResponse(response);
    if (body.data?.money === true) return body.data;
  } catch {
    // The overview remains usable when the detailed shift feed is offline.
  }
}

type StayResult = Omit<CommandItem, "onSelect"> & { stayId: string };

export function deskCommands(today: FrontDeskToday | undefined, recent: DashboardData["recentReservations"],
  create: () => void, walkIn: () => void, breakfast: () => void) {
  const items: (CommandItem | StayResult)[] = [
    { id: "desk-walk-in", category: "Actions", label: "Walk-in", keywords: ["walk in", "tonight"], icon: Footprints,
      hint: "Find a room for tonight", details: { rows: [["Check-in", today ? formatStayDate(today.today) : "Today"], ["Source", "Walk-in"]] }, onSelect: walkIn },
    { id: "desk-new", category: "Actions", label: "New booking", keywords: ["reservation"], icon: Plus,
      hint: "Compare rooms and rates", details: { rows: [["Check-in", "Choose dates"], ["Source", "Front Desk"]] }, onSelect: create },
    { id: "desk-breakfast", category: "Actions", label: "Breakfast service", icon: Coffee,
      hint: "Check a dated pass", keywords: ["meal", "redeem"], details: { rows: [["Check by", "Code or pass image"], ["Servings", "Confirm before recording"]] }, onSelect: breakfast },
  ];
  const seen = new Set<string>();
  const owes = (balance: number | null): [string, string][] => balance == null ? [] : [["Balance due", formatPeso(Math.max(0, balance))]];
  const room = (number: unknown): [string, string][] => number ? [["Room", String(number)]] : [];
  const stays: { id: string; guestName: string; reference: string; roomNumber?: unknown; details: NonNullable<CommandItem["details"]> }[] = [
    ...(today?.arrivals ?? []).map(stay => ({ ...stay, details: { status: "Arrives today", rows: [
      ...room(stay.roomNumber ?? "Not assigned yet"), ["Room type", stay.roomType], ...owes(stay.balance)] as [string, string][] } })),
    ...(today?.departures ?? []).map(stay => ({ ...stay, details: { status: stay.overdue ? "Checkout is overdue" : "Checks out today", rows: [...room(stay.roomNumber), ...owes(stay.balance)] } })),
    ...(today?.inHouse ?? []).map(stay => ({ ...stay, details: { status: "In house", rows: room(stay.roomNumber) } })),
    ...recent.map(row => ({ id: row.id, guestName: String(row.guest_name || "Guest"),
      reference: String(row.confirmation_number || row.id), roomNumber: row.room_number,
      details: { status: row.status ? friendlyStatus(String(row.status)) : undefined, rows: [
        ...room(row.room_number), ...(row.check_in && row.check_out ? [["Stay", formatStayRange(String(row.check_in).slice(0, 10), String(row.check_out).slice(0, 10))]] : [])] as [string, string][] } }))];
  for (const stay of stays) {
    if (seen.has(stay.id)) continue;
    seen.add(stay.id);
    items.push({
      id: "stay-" + stay.id, category: "Reservations", label: stay.guestName,
      hint: [stay.reference, stay.roomNumber && "Room " + stay.roomNumber].filter(Boolean).join(" · "),
      icon: BedDouble, keywords: [stay.id], stayId: stay.id,
      details: { ...stay.details, rows: [["Booking", stay.reference], ...stay.details.rows] },
    });
  }
  return items;
}
