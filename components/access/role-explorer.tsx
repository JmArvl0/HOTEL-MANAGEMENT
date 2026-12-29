"use client";

import { useState } from "react";
import { ArrowLeftRight, ArrowUpRight, BriefcaseBusiness, Brush, Check, ChevronRight, ConciergeBell, Crown,
  LockKeyhole, ReceiptText, Search, ShieldCheck, UserRound, Users, Wrench, X, type LucideIcon } from "lucide-react";
import { HavenSelect } from "@/components/ui/haven-select";
import { Modal } from "@/components/ui/Modal";
import { roleName, type AccessFilters } from "@/lib/access";
import "@/components/manager/staff-inbox.css";
import "@/components/manager/staff-task-dialog.css";
import "./role-explorer.css";

// Descriptions are context only. The fixed permissions come from the server catalogue.
const roleMeta: Record<string, { summary: string; Icon: LucideIcon }> = {
  owner: { summary: "Executive oversight and protected roles", Icon: Crown },
  admin: { summary: "Accounts, hotel setup and policies", Icon: ShieldCheck },
  manager: { summary: "Operations and approvals", Icon: BriefcaseBusiness },
  front_desk: { summary: "Reservations, arrivals and departures", Icon: ConciergeBell },
  housekeeping: { summary: "Room care and inspections", Icon: Brush },
  maintenance: { summary: "Work orders and repairs", Icon: Wrench },
  guest: { summary: "Personal stays and requests", Icon: UserRound },
  accounting: { summary: "Retired role. Manager and Owner now handle these duties. Finance handles refunds.", Icon: ReceiptText },
};

type Entry = [string, string[]];
export function normalizeRoleCapabilities(data: unknown): Entry[] {
  if (!data || typeof data !== "object" || Array.isArray(data)) return [];
  return Object.entries(data)
    .filter((entry): entry is Entry => Object.hasOwn(roleMeta, entry[0]) && Array.isArray(entry[1])
      && entry[1].every(value => typeof value === "string"))
    .map(([role, values]): Entry => [role, [...values].sort((a, b) => a.localeCompare(b))])
    .sort(([a], [b]) => a.localeCompare(b));
}

const option = ([value]: Entry) => ({ value, label: roleName(value) + (value === "accounting" ? " · Retired" : "") });

function Capabilities({ items }: { items: string[] }) {
  return <ul>{items.map(item => <li key={item}><Check size={16} aria-hidden />{item}</li>)}</ul>;
}

type Props = {
  data: unknown;
  principles?: string[];
  startRole?: string;
  openDirectory?: (filters: Partial<AccessFilters>) => void;
};

export function RolesView({ data, principles, startRole, openDirectory }: Props) {
  const catalogue = normalizeRoleCapabilities(data).sort(([a], [b]) => Number(a === "accounting") - Number(b === "accounting"));
  const initial = startRole && catalogue.some(([role]) => role === startRole) ? startRole : principles ? "owner" : "admin";
  const [selected, setSelected] = useState(initial);
  const [comparison, setComparison] = useState(initial === "admin" ? (principles ? "owner" : "manager") : "admin");
  const [query, setQuery] = useState("");
  const [authority, setAuthority] = useState(false);
  const current = catalogue.find(([role]) => role === selected) ?? catalogue[0];
  const others = catalogue.filter(entry => entry !== current);
  const other = others.find(([role]) => role === comparison) ?? others[0];
  const columns = other ? [current, other] : current ? [current] : [];
  const common = !other || columns.some(([role]) => role === "accounting") ? []
    : current[1].filter(item => other[1].includes(item));
  const terms = query.trim().toLowerCase().split(/\s+/);
  const matches = (text: string) => terms.every(term => text.toLowerCase().includes(term));
  const shared = common.filter(matches);
  const empty = !columns.some(([role, items]) => role !== "accounting" && items.some(matches));

  function selectRole(role: string) {
    if (role === other?.[0]) setComparison(current[0]);
    setSelected(role);
    setQuery("");
  }

  return <section className="si-workspace role-desk" aria-label="Role catalogue">
    <header className="si-title">
      <h1>Roles and permissions</h1>
      <div className="si-options">
        <span className="rx-read"><LockKeyhole size={14} aria-hidden />Read only</span>
        {!!principles?.length && <button className="si-button" onClick={() => setAuthority(true)}>Owner authority</button>}
      </div>
    </header>
    {!current ? <div className="si-box si-empty"><h3>Role catalogue unavailable</h3><p>Refresh to try again.</p></div> :
      <div className="rx-desk">
        <div className="si-box rx-roles" role="group" aria-label="Choose a role">
          {catalogue.map(entry => {
            const key = entry[0], { Icon } = roleMeta[key];
            return <button key={key} aria-pressed={current[0] === key} onClick={() => selectRole(key)}>
              <Icon size={18} aria-hidden /><span>{option(entry).label}</span><ChevronRight size={16} aria-hidden />
            </button>;
          })}
        </div>
        <div className="si-box">
          {other && <div className="rx-controls">
            <div className="rx-pickers">
              <HavenSelect ariaLabel="Selected role" value={current[0]} options={catalogue.map(option)} onChange={selectRole} />
              <button className="si-button" aria-label="Swap roles" title="Swap roles" onClick={() => selectRole(other[0])}>
                <ArrowLeftRight size={17} aria-hidden />
              </button>
              <HavenSelect ariaLabel="Compare with" value={other[0]} options={others.map(option)}
                onChange={role => { setComparison(role); setQuery(""); }} />
            </div>
            <div className="rx-find">
              <Search size={16} aria-hidden />
              <input type="search" aria-label="Find a capability" placeholder="Find a capability" value={query}
                onChange={event => setQuery(event.target.value)} />
              {query && <button aria-label="Clear search" onClick={() => setQuery("")}><X size={15} aria-hidden /></button>}
            </div>
          </div>}
          {query.trim() && empty && <p className="rx-empty" role="status">No matching capabilities</p>}
          <div className="rx-pair">
            {columns.map(([role, items]) => {
              const { Icon, summary } = roleMeta[role];
              const unique = items.filter(item => !common.includes(item) && matches(item));
              return <article key={role}>
                <h2><span><Icon size={18} aria-hidden /></span>{roleName(role)}</h2>
                <p>{summary}</p>
                {role !== "accounting" && (unique.length ? <Capabilities items={unique} /> :
                  !empty && <p>{query ? "No separate matches" : "No separate capabilities listed"}</p>)}
                {openDirectory && (!principles || role === "owner" || role === "admin") &&
                  <button className="si-link" aria-label={"View " + roleName(role) + " accounts"}
                    onClick={() => openDirectory({ role })}><Users size={15} aria-hidden />View accounts<ArrowUpRight size={15} aria-hidden /></button>}
              </article>;
            })}
          </div>
          {shared.length > 0 && <section className="rx-shared"><h3>Listed for both roles</h3><Capabilities items={shared} /></section>}
          <p className="rx-note">A missing entry doesn’t mean access is denied.</p>
        </div>
      </div>}
    {authority && principles && <Modal isOpen size="sm" title="Owner authority" onClose={() => setAuthority(false)}
      className="staff-task-dialog rx-modal" footer={<button className="btn btn-accent" onClick={() => setAuthority(false)}>Done</button>}>
      <div className="si-workspace role-desk">
        <ul>{principles.map(item => {
          const Icon = /^no\s/i.test(item) ? LockKeyhole : Check;
          return <li key={item}><Icon size={16} aria-hidden />{item}</li>;
        })}</ul>
      </div>
    </Modal>}
  </section>;
}
