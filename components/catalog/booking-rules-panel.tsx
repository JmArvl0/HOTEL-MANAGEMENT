"use client";

import { useState } from "react";
import PromoCodesPanel from "@/components/catalog/promo-codes-panel";
import StayRulesPanel from "@/components/catalog/stay-rules-panel";
import type { Role } from "@/lib/types";

const VIEWS = [["promos", "Promo codes", PromoCodesPanel], ["stays", "Stay rules", StayRulesPanel]] as const;

/** One menu item for what the Manager sets and the Owner approves for online bookings. */
export default function BookingRulesPanel({ role }: { role: Role }) {
  const [view, setView] = useState<string>("promos");
  const Panel = VIEWS.find(([id]) => id === view)![2];
  return <div className="workspace-body-inner approval-workspace">
    <div className="approval-tabs" role="group" aria-label="Online booking rules">
      {VIEWS.map(([id, label]) => <button key={id} type="button" aria-pressed={view === id} onClick={() => setView(id)}>{label}</button>)}
    </div>
    <Panel role={role} />
  </div>;
}
