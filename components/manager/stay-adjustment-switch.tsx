"use client";

import { useState } from "react";
import { CalendarPlus, Clock3 } from "lucide-react";
import { ConfirmDialog } from "@/components/ui/Modal";
import { SlidingRail } from "@/components/ui/sliding-rail";
import "./stay-adjustment.css";

/** Only checked-in reservations can switch between a same-day change and extra nights. */
export function StayAdjustmentSwitch({ nights, dirty, onSwitch }: {
  nights: boolean;
  dirty: boolean;
  onSwitch: () => void;
}) {
  const [asking, ask] = useState(false);
  const switchForm = () => dirty ? ask(true) : onSwitch();
  return <>
    <SlidingRail className="stay-adjustment-switch" role="group" aria-label="Stay adjustment" active={nights ? "nights" : "late"}>
      <button type="button" aria-pressed={nights} onClick={nights ? undefined : switchForm}>
        <CalendarPlus size={17} aria-hidden/>Extra nights
      </button>
      <button type="button" aria-pressed={!nights} onClick={nights ? switchForm : undefined}>
        <Clock3 size={17} aria-hidden/>Late checkout
      </button>
    </SlidingRail>
    {asking && <ConfirmDialog isOpen title="Discard your changes?"
      message={nights ? "Switching to late checkout clears the extension details." : "Switching to extra nights clears the time and guest response."}
      confirmText="Discard and switch" cancelText="Keep editing" variant="danger"
      onClose={() => ask(false)} onConfirm={onSwitch}/>}
  </>;
}
