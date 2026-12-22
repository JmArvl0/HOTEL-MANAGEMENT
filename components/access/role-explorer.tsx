"use client";

import { useState } from "react";
import { CircleDollarSign, ClipboardCheck, Crown, ShieldCheck, Sparkles, User, Users, Wrench, Check, ArrowLeftRight, LockKeyhole } from "lucide-react";
import { HavenSelect } from "@/components/ui/haven-select";
import { roleName } from "@/lib/access";
import "@/components/manager/staff-inbox.css";
import "./access.css";

// One-line framing per fixed role; the capability lists come from
// ROLE_CAPABILITIES server-side. Display only — permissions are never edited.
const ROLE_META: Record<string, { summary: string; Icon: React.ElementType }> = {
  owner: { summary: "Protected authority over the platform and its administrators", Icon: Crown },
  admin: { summary: "Governance of accounts, configuration, and policy", Icon: ShieldCheck },
  manager: { summary: "Operational oversight, approvals, and escalations", Icon: ClipboardCheck },
  front_desk: { summary: "Reservations, arrival, and departure coordination", Icon: Users },
  housekeeping: { summary: "Room care, inspection, and maintenance reporting", Icon: Sparkles },
  maintenance: { summary: "Work orders and technical serviceability", Icon: Wrench },
  accounting: { summary: "Retired role: duties moved to the Manager and Owner; refunds to Finance", Icon: CircleDollarSign },
  guest: { summary: "Self-service access to own reservations and requests", Icon: User },
};
export const normalizeRoleCapabilities = (data: unknown): [string, string[]][] => { if (!data || typeof data !== "object" || Array.isArray(data)) return []; return Object.entries(data).filter((entry): entry is [string, string[]] => Object.hasOwn(ROLE_META, entry[0]) && Array.isArray(entry[1]) && entry[1].every(value => typeof value === "string")).map(([role, values]) => [role, [...values].sort((a, b) => a.localeCompare(b))] as [string, string[]]).sort(([a], [b]) => a.localeCompare(b)) };

export function RolesView({ data, principles }: { data: unknown; principles?: string[] }) {
  const catalogue = normalizeRoleCapabilities(data);
  const [selected, setSelected] = useState(principles ? "owner" : "admin");
  const [comparison, setComparison] = useState(principles ? "admin" : "manager");
  const current = catalogue.find(([role]) => role === selected) ?? catalogue[0];
  const others = catalogue.filter(entry => entry !== current);
  const other = others.find(([role]) => role === comparison) ?? others[0];
  const columns = other ? [current, other] : [current];
  const common = !other || columns.some(([role]) => role === "accounting") ? []
    : current[1].filter(value => other[1].includes(value));
  function selectRole(role: string) {
    if (role === other?.[0]) setComparison(current[0]);
    setSelected(role);
  }
  return <section className="si-workspace ax" aria-label="Haven Access">
    <div className="si-title"><div><small>Haven Access</small><h1>Roles and permissions</h1></div>
      <span className="ax-locked"><LockKeyhole size={16} />Read-only catalogue</span>
    </div>
    {!current ? <div className="si-box si-empty"><h3>Role catalogue unavailable</h3><p>Refresh to try again.</p></div> :
      <section className="si-box si-body ax-explorer">
        <div className="ax-pair">
          {columns.map(([role], position) => {
            const label = position ? "Compare with" : "Selected role";
            return <div key={label}><small>{label}</small>
              <HavenSelect ariaLabel={label} value={role} onChange={position ? setComparison : selectRole}
                options={(position ? others : catalogue).map(([value]) => ({
                  value, label: roleName(value) + (value === "accounting" ? " · Retired" : ""),
                }))} />
            </div>;
          })}
          {other && <button type="button" className="si-button" onClick={() => selectRole(other[0])}
            aria-label="Swap roles" title="Swap roles"><ArrowLeftRight size={17} /></button>}
        </div>
        <div className="si-split ax-roles">
          {columns.map(([role, items]) => {
            const { Icon, summary } = ROLE_META[role];
            const retired = role === "accounting";
            const unique = items.filter(value => !common.includes(value));
            return <article key={role} className="ax-capabilities">
              <header><Icon aria-hidden size={20} /><h2>{roleName(role)}</h2></header>
              <p>{summary}</p>
              {!retired && <>
                <h3>{other ? "Listed for this role only" : "Listed capabilities"} · {unique.length}</h3>
                {unique.length ? <ul>{unique.map(value => <li key={value}><Check aria-hidden size={16} />{value}</li>)}</ul>
                  : <p>No separate capabilities listed.</p>}
              </>}
            </article>;
          })}
        </div>
        {common.length > 0 && <section className="ax-capabilities ax-shared">
          <h3>Listed for both roles · {common.length}</h3>
          <ul>{common.map(value => <li key={value}><Check aria-hidden size={16} />{value}</li>)}</ul>
        </section>}
        {principles?.length ? <section className="ax-capabilities ax-shared"><h3>Owner authority and limits</h3>
          <ul>{principles.map(value => <li key={value}>{value}</li>)}</ul></section> : null}
      </section>}
  </section>;
}
