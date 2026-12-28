import {
  Archive, ArrowRight, ArrowUpRight, Check, ChevronRight, ClipboardList, Clock3, FileCheck2, Hand, History,
  KeyRound, MapPin, PackageCheck, ScanSearch, ShieldCheck, UserRound,
} from "lucide-react";
import { foundReference, type FoundItem } from "@/lib/operations";
import type { Role } from "@/lib/types";
import { FoundArt, foundCategory, foundChoices } from "./found-art";

const dateFormat = new Intl.DateTimeFormat("en-PH", {
  timeZone: "Asia/Manila", year: "numeric", month: "short", day: "numeric", hour: "numeric", minute: "2-digit",
});
const dayFormat = new Intl.DateTimeFormat("en-PH", { timeZone: "Asia/Manila", month: "short", day: "numeric" });
export const stamp = (value: string) => dateFormat.format(new Date(value));

const states = {
  found: ["Found", ScanSearch, "amber", "Housekeeping secures the item before a claim can be filed."],
  secured: ["Secured", ShieldCheck, "blue", "Front Desk can record a claim."],
  claim_pending: ["Open claim", ClipboardList, "amber", "Manager review required before release."],
  release_authorized: ["Ready for release", KeyRound, "green", "Front Desk verifies identity before handing over the item."],
  released: ["Released", PackageCheck, "green", "Item returned to the verified claimant."],
  disposed: ["Disposed", Archive, "neutral", "Disposition recorded by the Manager."],
} as const;
const stateFor = (status: string) => states[status as keyof typeof states] ?? [status, Archive, "neutral", ""];
export const actionLabels = {
  secure: "Secure item", claim: "Record claim", reject_claim: "Decline claim", authorize_release: "Authorize release",
  release: "Release item", dispose: "Record disposition", take_custody: "Take custody",
};
export type ItemAction = keyof typeof actionLabels;

function decisions(role: Role, status: string): ItemAction[] {
  if (role === "housekeeping" && status === "found") return ["secure"];
  if (role === "front_desk" && status === "secured") return ["claim"];
  if (role === "front_desk" && status === "release_authorized") return ["release"];
  if (role === "manager" && status === "claim_pending") return ["reject_claim", "authorize_release"];
  if (role === "manager" && status === "secured") return ["dispose"];
  return [];
}

function Status({ status }: { status: string }) {
  const [label, Icon, tone] = stateFor(status);
  return <span className="lf-status" data-tone={tone}><Icon size={14} aria-hidden />{label}</span>;
}

function Progress({ status }: { status: string }) {
  const finished = ["found", "secured", "claim_pending", "release_authorized", "released"].indexOf(status);
  if (finished < 0) return null;
  return <ol className="lf-progress" aria-label="Release readiness">
    {["Secure", "Claim", "Review", "Release"].map((step, i) =>
      <li key={step} data-stage={i < finished ? "done" : i === finished ? "next" : "pending"} aria-current={i === finished ? "step" : undefined}>
        <span aria-hidden>{i < finished ? <Check size={13} strokeWidth={3} /> : <i />}</span>
        {i < finished ? ["Secured", "Claim filed", "Approved", "Released"][i] : step}
      </li>)}
  </ol>;
}

export function ItemTag({ item }: { item: FoundItem }) {
  return <div className="lf-item-tag">
    <FoundArt description={item.description} />
    <div><strong>{item.description}</strong><small>{foundReference(item.id)} · {item.storage_location || item.found_location}</small></div>
  </div>;
}

export function ClaimNote({ item, role }: { item: FoundItem; role: Role }) {
  if (role === "housekeeping" || !item.claimant_note) return null;
  return <div className="lf-evidence"><FileCheck2 size={18} aria-hidden /><div>
    <small>Claim note</small><p>{item.claimant_note}</p>
  </div></div>;
}

export function ItemButton({ item, gallery, current, select }: {
  item: FoundItem; gallery?: boolean; current?: boolean; select: () => void;
}) {
  const category = foundCategory(item.description);
  return <button type="button" className={gallery ? "lf-tile" : "lf-row"} onClick={select}
    aria-current={current || undefined} aria-haspopup={gallery ? "dialog" : undefined}>
    <span className="lf-art" data-kind={category}>
      <FoundArt category={category} description={item.description} />
      {gallery && <><small>{foundReference(item.id)}</small><ArrowUpRight size={16} aria-hidden /></>}
    </span>
    <span className="lf-caption">
      <strong>{item.description}</strong>
      <small>{gallery && <MapPin size={14} aria-hidden />}{item.found_location} · {dayFormat.format(new Date(item.found_at))}</small>
    </span>
    <Status status={item.status} />
    {!gallery && <ChevronRight size={16} aria-hidden />}
  </button>;
}

export function ItemDetail({ item, role, busy, open }: {
  item: FoundItem; role: Role; busy: boolean; open: (action: ItemAction | "history") => void;
}) {
  const { status, description } = item;
  const closed = status === "disposed" || status === "released";
  const actions = decisions(role, status);
  const category = foundCategory(description);
  const long = description.length > 62;
  return <section className="lf-detail" aria-label="Item detail">
    <div className="lf-cover">
      <div className="lf-label"><Status status={status} /><small>{foundReference(item.id)}</small></div>
      <h2 tabIndex={-1}>{long ? category === "generic" ? "Found item" : foundChoices[category] : description}</h2>
      {long && <p>{description}</p>}
      <FoundArt category={category} description={description} className="lf-hero-art" />
    </div>
    <div className="lf-when">
      <span><MapPin size={16} aria-hidden />{item.found_location}</span>
      <time dateTime={item.found_at}><Clock3 size={15} aria-hidden />{stamp(item.found_at)}</time>
    </div>
    <div className="lf-hold">
      {item.storage_location && <div><small><Archive size={15} aria-hidden />{closed ? "Last storage" : "Storage"}</small><strong>{item.storage_location}</strong></div>}
      <div><small><UserRound size={15} aria-hidden />{closed ? "Last custodian" : "Custodian"}</small><strong>{item.custodian_name || "Staff member"}</strong></div>
      {["secured", "claim_pending", "release_authorized"].includes(status) &&
        <button type="button" className="lf-button" aria-haspopup="dialog" disabled={busy} onClick={() => open("take_custody")}>
          <Hand size={16} aria-hidden />Take custody
        </button>}
    </div>
    <Progress status={status} />
    <ClaimNote item={item} role={role} />
    {(!actions.length || status === "release_authorized" || status === "secured" && role === "manager") &&
      <p className="lf-help"><ShieldCheck size={17} aria-hidden />{stateFor(status)[3]}</p>}
    <div className="lf-actions">
      <button className="lf-link" type="button" aria-haspopup="dialog" onClick={() => open("history")}><History size={17} aria-hidden />Custody history</button>
      {actions.map(action => <button key={action} type="button" className="lf-button" disabled={busy} aria-haspopup="dialog"
        data-tone={action === "reject_claim" ? "decline" : action === "dispose" ? "secondary" : "primary"} onClick={() => open(action)}>
        {actionLabels[action]}{action !== "reject_claim" && <ArrowRight size={16} aria-hidden />}
      </button>)}
    </div>
  </section>;
}
