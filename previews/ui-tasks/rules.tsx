import "./staff-styles";
import { useState } from "react";
import BookingRulesPanel from "@/components/catalog/booking-rules-panel";
import { mount } from "./shell";

const ROLES = ["manager", "owner"] as const;

/** The real Promos & Stay Rules screen, with a switch between the two people who use it. */
function RulesPreview() {
  const [role, setRole] = useState<(typeof ROLES)[number]>("manager");
  return <div className="app-shell preview-rules"><main className="workspace">
    <div className="preview-role" role="group" aria-label="View as">
      <span>View as</span>
      {ROLES.map(name => <button key={name} type="button" aria-pressed={role === name} onClick={() => setRole(name)}>{name === "owner" ? "Owner" : "Manager"}</button>)}
    </div>
    <div className="workspace-body"><BookingRulesPanel key={role} role={role} /></div>
  </main></div>;
}

mount(<RulesPreview />);
