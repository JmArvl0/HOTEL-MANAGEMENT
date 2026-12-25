"use client";

import { SideTicket } from "@/components/ui/modal-parts";
import { useCallback, useEffect, useMemo, useState } from "react";
import { Archive, Check, ChevronDown, History, Inbox, KeyRound, MapPin, Package, PackageCheck, RefreshCw, ShieldCheck, SlidersHorizontal, UserRound } from "lucide-react";
import { useActionDialogs } from "@/components/ui/action-dialogs";
import { HavenSearchInput } from "@/components/ui/haven-data-controls";
import { HavenSelect } from "@/components/ui/haven-select";
import { StatusBadge } from "@/components/ui/StatusBadge";
import { ModuleSummaryCards } from "./module-summary-cards";
import { InboxEntry, StaffInbox } from "./staff-inbox";
import { fetchPublic, readResponse } from "@/lib/client-errors";
import { ERROR_COPY, userMessage } from "@/lib/errors";
import { foundMetrics, foundReference, manilaDateKey, manilaInputToIso, type FoundEvent, type FoundItem } from "@/lib/operations";
import type { Role } from "@/lib/types";
import "./lost-found.css";

const MANILA = "Asia/Manila";
const format = new Intl.DateTimeFormat("en-PH", {
  timeZone: MANILA, year: "numeric", month: "short", day: "numeric", hour: "numeric", minute: "2-digit",
});
const stamp = (value: string) => format.format(new Date(value));
const itemLabel = (item: FoundItem) => `${item.description} · ${foundReference(item.id)}`;
const humanize = (value: string) => value.replaceAll("_", " ").replace(/\b\w/g, (character) => character.toUpperCase());

const STATUS_META: Record<string, { label: string; badge: string }> = {
  found: { label: "Found", badge: "submitted" },
  secured: { label: "In custody", badge: "info" },
  claim_pending: { label: "Open claim", badge: "pending" },
  release_authorized: { label: "Ready for release", badge: "approved" },
  released: { label: "Released", badge: "completed" },
  disposed: { label: "Disposed", badge: "disabled" },
};
const metaFor = (status: string) => STATUS_META[status] ?? { label: humanize(status), badge: "info" };

const ACTION_LABEL: Record<string, string> = {
  found: "Found item recorded",
  secure: "Item secured",
  claim: "Claim recorded",
  authorize_release: "Release authorized",
  reject_claim: "Claim declined",
  release: "Item released",
  dispose: "Item disposed",
  take_custody: "Custody acknowledged",
};

type QueueFilter = "all" | "in_custody" | "found" | "secured" | "claim_pending" | "release_authorized" | "released" | "disposed";
type DateFilter = "all" | "today" | "7d" | "30d";

const STATUS_OPTIONS = [
  { value: "all", label: "All statuses" },
  { value: "in_custody", label: "In custody" },
  { value: "found", label: "Found" },
  { value: "secured", label: "Secured" },
  { value: "claim_pending", label: "Open claim" },
  { value: "release_authorized", label: "Ready for release" },
  { value: "released", label: "Released" },
  { value: "disposed", label: "Disposed" },
];
const DATE_OPTIONS = [
  { value: "all", label: "Any date" },
  { value: "today", label: "Today" },
  { value: "7d", label: "Last 7 days" },
  { value: "30d", label: "Last 30 days" },
];

function matchesQueue(status: string, queue: QueueFilter) {
  if (queue === "all") return true;
  if (queue === "in_custody") return status === "found" || status === "secured";
  return status === queue;
}

function readiness(item: FoundItem) {
  return [
    { label: "Secured", done: item.status !== "found" && Boolean(item.storage_location) },
    { label: "Claim filed", done: ["claim_pending", "release_authorized", "released"].includes(item.status) },
    { label: "Authorized", done: ["release_authorized", "released"].includes(item.status) },
    { label: "Released", done: item.status === "released" },
  ];
}

type DetailAction = { label: string; action: string; tone: "primary" | "secondary" | "danger" };

function actionsFor(role: Role, item: FoundItem): DetailAction[] {
  const actions: DetailAction[] = [];
  if (role === "housekeeping" && item.status === "found") actions.push({ label: "Secure item", action: "secure", tone: "primary" });
  if (role === "front_desk" && item.status === "secured") actions.push({ label: "Record claim", action: "claim", tone: "primary" });
  if (role === "manager" && item.status === "claim_pending") {
    actions.push({ label: "Authorize release", action: "authorize_release", tone: "primary" });
    actions.push({ label: "Decline claim", action: "reject_claim", tone: "danger" });
  }
  if (role === "front_desk" && item.status === "release_authorized") actions.push({ label: "Release item", action: "release", tone: "primary" });
  if (role === "manager" && item.status === "secured") actions.push({ label: "Record disposition", action: "dispose", tone: "secondary" });
  if (["secured", "claim_pending", "release_authorized"].includes(item.status)) actions.push({ label: "Take custody", action: "take_custody", tone: "secondary" });
  return actions;
}

const instructions: Record<string, string> = {
  found: "Housekeeping needs to secure this item",
  secured: "Front Desk can record a claim",
  claim_pending: "Manager review needed",
  release_authorized: "Verify identity before handover",
  released: "Handover complete",
  disposed: "Disposition recorded",
};

export default function LostFoundPanel({ role }: { role: Role }) {
  const [data, setData] = useState<{ items: FoundItem[]; events: FoundEvent[] } | null>(null);
  const [error, setError] = useState("");
  const [message, setMessage] = useState("");
  const [busy, setBusy] = useState(false);
  const [queue, setQueue] = useState<QueueFilter>("all");
  const [location, setLocation] = useState("all");
  const [date, setDate] = useState<DateFilter>("all");
  const [search, setSearch] = useState("");
  const [now] = useState(() => Date.now());
  const [filtersOpen, setFiltersOpen] = useState(false);
  const dialogs = useActionDialogs();

  const load = useCallback(async (signal?: AbortSignal) => {
    try {
      const response = await fetchPublic("/api/staff/lost-found", { cache: "no-store", signal });
      const body = await readResponse(response);
      if (!response.ok) throw new Error(body.message ?? body.error);
      setData(body.data);
      setError("");
    } catch (caught) {
      if (!signal?.aborted) setError(userMessage(caught, "Unable to load. Try again."));
    }
  }, []);

  useEffect(() => {
    const controller = new AbortController();
    queueMicrotask(() => { if (!controller.signal.aborted) void load(controller.signal); });
    return () => controller.abort();
  }, [load]);

  async function save(payload: Record<string, unknown>) {
    setBusy(true); setError(""); setMessage("");
    try {
      const response = await fetchPublic("/api/staff/lost-found", {
        method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(payload),
      });
      const body = await readResponse(response);
      if (!response.ok) throw new Error(body.message ?? body.error);
      setMessage("Item history updated.");
      await load();
    } catch (caught) {
      setError(userMessage(caught, ERROR_COPY.unknown));
    } finally {
      setBusy(false);
    }
  }

  async function record() {
    const value = await dialogs.askForm({
      title: "What did you find?",
      description: "Leave out ID numbers, card numbers and guest contact details.",
      fields: [
        { key: "description", label: "The item", type: "textarea", required: true },
        { key: "location", label: "Where was it?", type: "text", required: true },
        { key: "foundAt", label: "When? (Manila time)", type: "datetime-local", required: true },
      ],
      submitText: "Save item",
      aside: values => <><h3>The item tag</h3><SideTicket to="Lost and found" text={String(values.description)} empty="The item shows here as you type." from={[values.location, String(values.foundAt).replace("T", " ")].filter(Boolean).join(" · ") || "No place or time yet"} /></>,
    });
    if (!value) return;
    try {
      await save({ ...value, action: "record", id: crypto.randomUUID(), foundAt: manilaInputToIso(String(value.foundAt)) });
    } catch (caught) {
      setError(userMessage(caught, "Check the found time."));
    }
  }

  async function act(item: FoundItem, action: string) {
    const titles: Record<string, string> = {
      secure: "Secure item", claim: "Record claim", authorize_release: "Authorize release", reject_claim: "Decline claim",
      release: "Release to verified claimant", dispose: "Authorize disposition", take_custody: "Acknowledge physical custody",
    };
    if (action === "release" || action === "dispose") {
      const release = action === "release";
      const confirmation = await dialogs.askForm({
        title: titles[action],
        fields: [
          {
            key: "note", label: "Your note", type: "textarea", required: true,
            validation: value => {
              const length = String(value).trim().length;
              return length >= 3 && length <= 500 ? null : "Enter a note of 3 to 500 characters.";
            },
          },
          {
            key: "verified", type: "checkbox", required: true,
            label: release
              ? "I verified the claimant's identity and am handing over the item."
              : "I checked the hotel's retention policy and have authority to dispose of this item.",
            validation: value => value === true ? null : "Confirm before continuing.",
          },
        ],
        submitText: release ? "Confirm release" : "Confirm disposition",
        aside: values => <><h3>The item tag</h3><SideTicket to="Lost and found" level={release ? "Will be given out" : "Will be disposed"} tone="warn" text={item.description} empty="No description" from={String(values.note).trim() || undefined} /></>,
      });
      if (confirmation?.verified !== true) return;
      await save({ action, id: item.id, version: item.version, note: confirmation.note, identityVerified: true });
      return;
    }
    const note = await dialogs.askPrompt({
      title: titles[action],
      message: action === "secure"
        ? "Enter the secure storage location."
        : action === "take_custody"
          ? "Confirm that you physically hold the item. Record its storage location and the staff member who handed it over."
          : action === "claim"
            ? "Record the claim verification reference. Do not enter ID numbers or payment details."
            : "Record the verification, approval or disposition reason. This history is retained.",
      label: "Your note", multiline: true, rows: 3, required: true, submitText: titles[action],
      aside: value => <><h3>The item tag</h3><SideTicket to="Lost and found" text={item.description} empty="No description" from={value.trim() || undefined} /></>,
    });
    if (!note) return;
    await save({ action, id: item.id, version: item.version, note });
  }

  const items = useMemo(() => data?.items ?? [], [data]);
  const metrics = useMemo(() => foundMetrics(items), [items]);

  const locationOptions = useMemo(() => {
    const locations = [...new Set(items.map((item) => item.found_location).filter(Boolean))].sort((a, b) => a.localeCompare(b));
    return [{ value: "all", label: "All locations" }, ...locations.map((value) => ({ value, label: value }))];
  }, [items]);

  const rows = useMemo(() => {
    const term = search.trim().toLowerCase();
    return items.filter((item) => {
      if (!matchesQueue(item.status, queue)) return false;
      if (location !== "all" && item.found_location !== location) return false;
      if (date !== "all") {
        const found = Date.parse(item.found_at);
        if (date === "today") {
          if (manilaDateKey(item.found_at) !== manilaDateKey(new Date(now))) return false;
        } else if (found < now - (date === "7d" ? 7 : 30) * 86_400_000) return false;
      }
      if (term) {
        const claimNote = role === "housekeeping" ? null : item.claimant_note;
        const haystack = [item.description, foundReference(item.id), item.found_location, item.custodian_name, item.storage_location, claimNote].join(" ").toLowerCase();
        if (!haystack.includes(term)) return false;
      }
      return true;
    }).sort((left, right) => Date.parse(right.found_at) - Date.parse(left.found_at));
  }, [items, queue, location, date, search, now, role]);

  const filtered = Boolean(search || location !== "all" || date !== "all" || queue !== "all");
  function clear() {
    setSearch(""); setLocation("all"); setDate("all"); setQueue("all"); setMessage("");
  }

  function startClaim() {
    if (!items.some(item => item.status === "secured")) {
      setMessage("No secured items are ready for a claim.");
      return;
    }
    clear();
    setQueue("secured");
    setMessage("Select a secured item to record its claim.");
  }

  return <section className="lost-found si-workspace">
    {dialogs.view}
    <header className="si-title">
      <div><small>Hotel operations</small><h1>Lost &amp; Found</h1></div>
      <div className="lf-tools">
        <button className="si-button" type="button" aria-label="Refresh items" disabled={busy} onClick={() => void load()}><RefreshCw size={16} /></button>
        {role === "housekeeping" && <button type="button" className="si-button primary" disabled={busy || !data} onClick={() => void record()}>Record found item</button>}
        {role === "front_desk" && <button type="button" className="si-button" disabled={busy || !data} onClick={startClaim}>Find secured items</button>}
      </div>
    </header>
    {(error || message) && <p className="lf-feedback" role={error ? "alert" : "status"}>
      {error || message}
      {error && <button type="button" className="si-link" onClick={() => void load()}>Retry</button>}
    </p>}

    {data && <ModuleSummaryCards layout="workload" ariaLabel="Lost and found summary" activeQueue={queue}
      onSelect={value => { setMessage(""); setQueue(value === queue ? "all" : value as QueueFilter); }} cards={[
        { queue: "claim_pending", label: "Open claims", value: metrics.openClaims, hint: "Awaiting manager review", icon: ShieldCheck, tone: "attention" },
        { queue: "release_authorized", label: "Ready for release", value: metrics.readyForRelease, hint: "Verify identity at handover", icon: KeyRound, tone: "done" },
        { queue: "in_custody", label: "In custody", value: metrics.inCustody, hint: "Found or secured", icon: Archive, tone: "active" },
        { queue: "all", label: "All items", value: items.length, hint: `${metrics.released} released`, icon: PackageCheck, tone: "today" },
      ]} />}
    <div className="si-tools">
      <HavenSearchInput value={search} onValueChange={setSearch} label="Search items" placeholder="Item, location or reference" debounceMs={0} />
      <HavenSelect value={queue} onChange={value => { setQueue(value as QueueFilter); setMessage(""); }} options={STATUS_OPTIONS} ariaLabel="Status" />
      <button type="button" className="si-button" aria-expanded={filtersOpen} onClick={() => setFiltersOpen(!filtersOpen)}>
        <SlidersHorizontal size={15} /> Filters{(date !== "all" || location !== "all") && " (active)"}
      </button>
      {filtered && <button className="si-link" onClick={clear}>Clear filters</button>}
      {data && <span className="si-result">{rows.length} of {items.length} items</span>}
      {filtersOpen && <div className="si-options">
        <HavenSelect value={location} onChange={setLocation} options={locationOptions} ariaLabel="Location" />
        <HavenSelect value={date} onChange={value => setDate(value as DateFilter)} options={DATE_OPTIONS} ariaLabel="Found date" />
      </div>}
    </div>
    {!data && !error && <div className="si-box si-empty" role="status">Loading item register…</div>}
    {data && !rows.length && <div className="si-box si-empty">
      <h3>{filtered ? "No matching items" : "No items reported"}</h3>
      <p>{filtered ? "Try another search or clear the filters." : "New reports will appear here."}</p>
    </div>}
    <StaffInbox rows={rows} title="Item inbox" icon={Inbox} hint="Newest first" noun="items" name="item" label={itemLabel}
      renderEntry={(item, selected, select) => {
        const meta = metaFor(item.status);
        return <InboxEntry selected={selected} onSelect={select} icon={<Package aria-hidden="true" />}
          label={`Open ${item.description}`} title={item.description} subtitle={`${item.found_location} · ${foundReference(item.id)}`}
          status={<StatusBadge status={meta.badge} label={meta.label} showIcon={false} size="sm" />} />;
      }}>
      {item => <ItemDetail item={item} role={role} busy={busy} events={data?.events ?? []} act={act} />}
    </StaffInbox>
    <small className="si-result lf-limit">Counts and search cover the latest 100 reports.</small>
  </section>;
}

function ItemDetail({ item, events, role, busy, act }: {
  item: FoundItem;
  events: FoundEvent[];
  role: Role;
  busy: boolean;
  act: (item: FoundItem, action: string) => Promise<void>;
}) {
  const meta = metaFor(item.status);
  const history = useMemo(() => events.filter(entry => entry.item_id === item.id)
    .sort((a, b) => Date.parse(b.created_at) - Date.parse(a.created_at)), [events, item.id]);
  const actions = actionsFor(role, item);
  const take = actions.find(action => action.action === "take_custody");
  const decisions = actions.filter(action => action !== take);
  return <section className="si-box si-body" aria-label="Item detail">
    <header className="si-record">
      <div><small>{foundReference(item.id)} · Found {stamp(item.found_at)}</small><h2 tabIndex={-1}>{item.description}</h2></div>
      <StatusBadge status={meta.badge} label={meta.label} size="sm" />
    </header>
    <dl className="si-facts">
      <div><dt><MapPin size={14} />Found at</dt><dd>{item.found_location}</dd></div>
      <div><dt><Archive size={14} />Storage</dt><dd>{item.storage_location ?? "Not secured yet"}</dd></div>
      <div><dt><UserRound size={14} />Custodian</dt><dd>{item.custodian_name ?? "Staff member"}</dd></div>
    </dl>
    {item.status !== "disposed" && <ol className="lf-steps" aria-label="Release readiness">
      {readiness(item).map((step, index) => <li key={step.label} data-done={step.done}>
        <span aria-hidden="true">{step.done ? <Check size={12} /> : index + 1}</span>
        {step.label}<span className="sr-only">{step.done ? " recorded" : " pending"}</span>
      </li>)}
    </ol>}
    <section className="si-prompt">
      <h3><ShieldCheck size={17} />{instructions[item.status] ?? meta.label}</h3>
      {role !== "housekeeping" && item.claimant_note && <p>{item.claimant_note}</p>}
      {decisions.length > 0 && <>
        <p>Include a note for the custody history.</p>
        <div className="si-actions">{decisions.map(action => <button key={action.action} type="button"
          className={`si-button ${action.tone}`} disabled={busy} onClick={() => void act(item, action.action)}>{action.label}</button>)}</div>
      </>}
    </section>
    <div className="lf-history-head">
      <h3><History size={17} />Chain of custody</h3>
      {take && <button type="button" className="si-link" disabled={busy} onClick={() => void act(item, take.action)}>{take.label}</button>}
    </div>
    {history.length ? <ol className="lf-history" aria-label="Chain of custody">
      {history.map(event => <li key={event.id}>
        <details><summary>
          <span><strong>{ACTION_LABEL[event.action] ?? humanize(event.action)}</strong><small>{event.actor_name ?? "Staff member"}</small></span>
          <time dateTime={event.created_at}>{stamp(event.created_at)}</time><ChevronDown size={15} />
        </summary><p>{event.note}</p></details>
      </li>)}
    </ol> : <p>No custody events recorded yet.</p>}
  </section>;
}
