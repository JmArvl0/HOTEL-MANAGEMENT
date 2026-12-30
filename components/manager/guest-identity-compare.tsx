"use client";

import { useState } from "react";
import {
  ArrowLeftRight, Check, ChevronRight, CircleDashed, EyeOff, KeyRound, ListFilter,
  LockKeyhole, Mail, Merge, Phone, ShieldCheck, UserRoundCheck,
} from "lucide-react";
import { Modal } from "@/components/ui/Modal";
import { HavenSearchInput } from "@/components/ui/haven-data-controls";
import { ProfilePhoto } from "@/components/ui/profile-photo";
import { SlidingRail } from "@/components/ui/sliding-rail";
import { userMessage } from "@/lib/errors";
import type { DuplicateCandidate } from "@/lib/guest-duplicates";
import { guestMergeFields, type GuestMergeField, type GuestMergePreview } from "@/lib/guest-merge";
import { hotelRequest } from "./hotel-operations-client";

export const fieldLabels: Record<GuestMergeField, string> = {
  name: "Display name", first_name: "First name", last_name: "Last name", email: "Email",
  phone: "Phone", nationality: "Nationality", address: "Address", preferences: "Preferences",
  special_requests: "Special handling notes",
};
export const decisions = { needs_identity_review: "Needs identity review", do_not_merge: "Keep separate", dismissed: "Dismissed" };
const status = (key: string | null) => key ? decisions[key as keyof typeof decisions] ?? key.replaceAll("_", " ") : "Awaiting review";
const complete = (pair: DuplicateCandidate) => pair.decision === "do_not_merge" || pair.decision === "dismissed";
export const showValue = (value: string | null) => value?.trim() || "Not provided";
export type MergeIDs = { sourceId: string; survivorId: string };
// Keep profiles on the same side from comparison through confirmation.
export const sides = ["survivor", "source"] as const;
export const sideLabels = { source: "Joining record", survivor: "Record kept" };

export async function loadPreview(ids: MergeIDs) {
  const result = await hotelRequest<GuestMergePreview>("/api/staff/guests/merge/preview", ids);
  if (result?.source?.id !== ids.sourceId || result.survivor?.id !== ids.survivorId ||
      !result.referenceCounts || !result.activeFlags || !Array.isArray(result.blockingReasons) ||
      !guestMergeFields.every(field => result.fields?.[field])) {
    throw new Error("The comparison is incomplete. Refresh the guest records.");
  }
  return result;
}

export function People({ guests, labels }: { guests: DuplicateCandidate["guests"]; labels?: string[] }) {
  return <div className="gi-people">{guests.map((guest, i) => <div key={guest.id}>
    <ProfilePhoto guestId={guest.id} size={40}/>
    <div>{labels && <small>{labels[i]}</small>}<strong>{guest.name}</strong><small>{guest.id}</small></div>
  </div>)}</div>;
}

function Signal({ pair }: { pair: DuplicateCandidate }) {
  const icon = pair.reason.toLowerCase();
  const Icon = icon.includes("phone") ? Phone : icon.includes("email") ? Mail : KeyRound;
  return <span className="gi-signal"><Icon size={17} aria-hidden/><span>{pair.reason}<small>{pair.evidence}</small></span></span>;
}

function Status({ pair }: { pair: DuplicateCandidate }) {
  const Icon = complete(pair) ? ShieldCheck : pair.decision ? UserRoundCheck : CircleDashed;
  return <span className="gi-state" data-state={complete(pair) ? "done" : pair.decision ? "attention" : ""}>
    <Icon size={15} aria-hidden/>{status(pair.decision)}
  </span>;
}

export function Evidence({ pair }: { pair: DuplicateCandidate }) {
  return <div className="gi-facts">
    <Signal pair={pair}/>
    <Status pair={pair}/>
    {pair.protected && <span className="gi-lock"><LockKeyhole size={15} aria-hidden/>Login ownership is protected</span>}
  </div>;
}

export function LinkedRecords({ data }: { data: GuestMergePreview }) {
  return <details className="gi-links">
    <summary>Linked records and flags</summary>
    {data.reviewDecision && <p>Previous review · {status(data.reviewDecision)}</p>}
    {sides.map(side => {
      const counts = Object.entries(data.referenceCounts).filter(([, row]) => row[side] > 0)
        .map(([name, row]) => name.replaceAll("_", " ") + " · " + row[side]);
      return <div key={side}>
        <strong>{data[side].name} · {data[side].id}</strong>
        <p>{data.activeFlags[side]} active {data.activeFlags[side] === 1 ? "flag" : "flags"} · {counts.join(" · ") || "No linked records"}</p>
      </div>;
    })}
    <small>Flags retain their IDs and apply through the surviving profile.</small>
  </details>;
}

function Differences({ data }: { data: GuestMergePreview }) {
  const [all, show] = useState(false);
  const differences = guestMergeFields.filter(field => data.fields[field].source !== data.fields[field].survivor);
  return <>
    <div className="gi-fields">
      <div className="gi-flex">
        <strong>{differences.length} {differences.length === 1 ? "difference" : "differences"}</strong>
        <button className="gi-link" type="button" aria-pressed={all} onClick={() => show(!all)}>
          <ListFilter size={16} aria-hidden/>{all ? "Differences only" : "All fields"}
        </button>
      </div>
      {(all ? guestMergeFields : differences).map(field => {
        const diff = differences.includes(field);
        const Icon = diff ? ArrowLeftRight : Check;
        return <div role="group" className="gi-line" key={field} aria-label={fieldLabels[field]}>
          <span className="gi-caption">{fieldLabels[field]}</span>
          <span>{showValue(data.fields[field].survivor)}</span><span>{showValue(data.fields[field].source)}</span>
          <span className="gi-same" data-different={diff}><Icon size={15} aria-hidden/>{diff ? "Different" : "Same"}</span>
        </div>;
      })}
    </div>
    <LinkedRecords data={data}/>
  </>;
}

export function Comparison({ pair, review, merge }: {
  pair: DuplicateCandidate;
  review: () => void;
  merge: (ids: MergeIDs, data: GuestMergePreview | null) => void;
}) {
  // Only fetch detailed fields after a request for this specific pair.
  // Changing pair or refreshing the queue unmounts the entire comparison.
  const [data, display] = useState<GuestMergePreview | null>(null);
  const [error, fail] = useState("");
  const [busy, pending] = useState(false);
  const ids = { sourceId: pair.guests[1].id, survivorId: pair.guests[0].id };
  async function compare() {
    if (busy) return;
    if (data) { display(null); return; }
    pending(true);
    fail("");
    try {
      display(await loadPreview(ids));
    } catch (e) {
      fail(userMessage(e, "Unable to load this comparison."));
    } finally {
      pending(false);
    }
  }
  return <div className="gi-comparison">
    <Evidence pair={pair}/>
    <People guests={data ? [data.survivor, data.source] : pair.guests}/>
    <div className="gi-flex gi-privacy">
      <span>{data ? "Profile details" : "Contact details hidden"}</span>
      <button className="gi-link" type="button" disabled={busy} aria-expanded={!!data} onClick={() => void compare()}>
        {data ? <EyeOff size={16} aria-hidden/> : <ArrowLeftRight size={16} aria-hidden/>}
        {busy ? "Comparing…" : data ? "Hide details" : error ? "Try again" : "Compare fields"}
      </button>
    </div>
    {error && <p role="alert">{error}</p>}
    {data && <Differences data={data}/>}
    <div className="gi-foot">
      <small>Guests can share contact details. Verify their identity before merging.</small>
      <div className="gi-actions">
        <button className="gi-btn" type="button" disabled={busy} onClick={() => merge(ids, data)}>
          <Merge size={17} aria-hidden/>Preview merge
        </button>
        <button className="gi-btn gi-primary" type="button" disabled={busy} onClick={review}>
          <UserRoundCheck size={17} aria-hidden/>Review pair
        </button>
      </div>
    </div>
  </div>;
}

export function ChoosePair({ items, select, close }: {
  items: DuplicateCandidate[]; select: (key: string) => void; close: () => void;
}) {
  const [filter, set] = useState("All");
  const [query, search] = useState("");
  const term = query.trim().toLowerCase();
  const matches = items.filter(pair => (filter === "All" || (filter === "Reviewed") === complete(pair)) &&
    [pair.reason, pair.evidence, ...pair.guests.flatMap(g => [g.name, g.id])].some(x => x.toLowerCase().includes(term)));
  return <Modal isOpen className="staff-task-dialog gi-dialog" title="Choose pair" size="lg" onClose={close} confirmDiscard={false}>
    <div className="gi-stack">
      <div className="gi-flex gi-tools">
        <SlidingRail role="group" active={filter} aria-label="Review status">
          {["All", "Open", "Reviewed"].map(label => <button key={label} type="button" aria-pressed={filter === label}
            onClick={() => set(label)}>{label}</button>)}
        </SlidingRail>
        <HavenSearchInput label="Search pairs" placeholder="Name, guest ID or match" value={query} onValueChange={search} debounceMs={150}/>
      </div>
      {["Needs attention", "Reviewed"].map((group, i) => {
        const rows = matches.filter(pair => complete(pair) === !!i);
        return rows.length > 0 && <section className="gi-list" key={group}><h3>{group}</h3>
          {rows.map(pair => <button key={pair.pairKey} className="gi-row" type="button" onClick={() => select(pair.pairKey)}>
            <Signal pair={pair}/>
            <span className="gi-row-names">{pair.guests.map(g => <span key={g.id}>{g.name}<small>{g.id}</small></span>)}</span>
            <Status pair={pair}/><ChevronRight size={17} aria-hidden/>
          </button>)}
        </section>;
      })}
      {!matches.length && <div className="gi-empty"><p role="status">No matching pairs</p>
        <button className="gi-btn" type="button" onClick={() => { search(""); set("All"); }}>Clear filters</button>
      </div>}
    </div>
  </Modal>;
}
