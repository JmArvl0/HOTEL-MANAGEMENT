"use client";

import { useState } from "react";
import { BadgePercent, CalendarRange } from "lucide-react";
import PromoCodesPanel from "./promo-codes-panel";
import StayRulesPanel from "./stay-rules-panel";
import type { Role } from "@/lib/types";

const VIEWS = [["promos", "Promo codes", PromoCodesPanel, BadgePercent], ["stays", "Stay rules", StayRulesPanel, CalendarRange]] as const;

/** Keep the calendar date when switching from offers to arrival restrictions. */
export default function BookingRulesPanel({ role }: { role: Role }) {
  const [view, setView] = useState<string>("promos");
  const [calendar, setCalendar] = useState(false);
  const [day, setDay] = useState("");
  const Panel = VIEWS.find(([id]) => id === view)![2];
  const tabs = <div className="br-switch" role="group" aria-label="Online booking rules">
    {VIEWS.map(([id, label, , Icon]) => <button key={id} type="button" aria-pressed={view === id} onClick={() => setView(id)}>
      <Icon size={17} aria-hidden="true" />{label}
    </button>)}
  </div>;
  return <div className="workspace-body-inner">
    <Panel key={role} role={role} navigation={{ tabs, calendar, setCalendar, day, setDay }} />
  </div>;
}
