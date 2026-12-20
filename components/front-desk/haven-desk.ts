import { BedDouble, Coffee, Footprints, Plus } from "lucide-react";
import type { CommandItem } from "@/components/ui/command-palette";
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
    { id: "desk-new", category: "Actions", label: "New booking", keywords: ["reservation"], icon: Plus, onSelect: create },
    { id: "desk-walk-in", category: "Actions", label: "Walk-in", keywords: ["walk in"], icon: Footprints, onSelect: walkIn },
    { id: "desk-breakfast", category: "Actions", label: "Breakfast service", icon: Coffee, onSelect: breakfast },
  ];
  const seen = new Set<string>();
  const stays = [...(today?.arrivals ?? []), ...(today?.departures ?? []), ...(today?.inHouse ?? []),
    ...recent.map(row => ({ id: row.id, guestName: String(row.guest_name || "Guest"),
      reference: String(row.confirmation_number || row.id), roomNumber: row.room_number }))];
  for (const stay of stays) {
    if (seen.has(stay.id)) continue;
    seen.add(stay.id);
    items.push({
      id: "stay-" + stay.id, category: "Reservations", label: stay.guestName,
      hint: [stay.reference, stay.roomNumber && "Room " + stay.roomNumber].filter(Boolean).join(" · "),
      icon: BedDouble, keywords: [stay.id], stayId: stay.id,
    });
  }
  return items;
}
