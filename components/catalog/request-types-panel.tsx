"use client";

import { useEffect, useRef, useState, type DragEvent, type KeyboardEvent } from "react";
import { ArrowDown, ArrowDownWideNarrow, ArrowRight, ArrowUp, Baby, Bed, CalendarPlus, Check, ChevronRight, Clock, ConciergeBell, DoorOpen,
  Droplets, GripVertical, Layers, Package, Plus, RefreshCw, Sparkles, Trash2, Wrench, type LucideIcon } from "lucide-react";
import { HavenSearchInput, HavenSkeletonCard } from "@/components/ui/haven-data-controls";
import { Modal } from "@/components/ui/Modal";
import { ModalRows } from "@/components/ui/modal-parts";
import { ToastStack, useToasts } from "@/components/ui/toast-stack";
import { useRecords } from "@/components/ui/use-records";
import { fetchPublic, readResponse } from "@/lib/client-errors";
import { userMessage } from "@/lib/errors";
import { isNewService, labelProblem, newServiceId, serviceChanges, serviceDepartments,
  type GuestServicesSnapshot, type ServiceDepartment, type ServiceDraft } from "@/lib/guest-services";
import "@/components/manager/staff-inbox.css";
import "@/components/manager/staff-task-dialog.css";
import "@/components/access/access.css";
import "@/components/admin/haven-governance.css";
import "./haven-services.css";

const url = "/api/catalog/request-types";
const departmentIcons: Record<ServiceDepartment, LucideIcon> = { housekeeping: Sparkles, front_desk: ConciergeBell, maintenance: Wrench };
const departmentKeys = Object.keys(serviceDepartments) as ServiceDepartment[];
const serviceIcons: Record<string, LucideIcon> = { extra_towels: Layers, extra_pillows: Bed, toiletries: Droplets, baby_crib: Baby,
  room_change: DoorOpen, stay_extension: CalendarPlus, late_check_out: Clock };
const views = ["Services", "Guest view"];
const undoToast = "haven-services-undo";
const plural = (count: number, noun: string) => `${count} ${noun}${count === 1 ? "" : "s"}`;
const toDraft = ({ id, label, department, active, inventory_item_id, pre_arrival_requestable }: ServiceDraft): ServiceDraft =>
  ({ id, label, department, active, inventory_item_id, pre_arrival_requestable });
const nameOf = (row: ServiceDraft) => row.label.trim() || "New service";

// Unpublished edits survive a visit to another section. A reload clears them, after the browser asks.
let parked: { version: string; draft: ServiceDraft[] } | undefined;

/** Haven Services: what guests can ask for, who handles it and in what order. Guests see nothing until it is published. */
export default function RequestTypesPanel() {
  const [revision, setRevision] = useState(0);
  const [base, setBase] = useState<GuestServicesSnapshot>();
  const [draft, setDraft] = useState<ServiceDraft[]>([]);
  const [view, setView] = useState(0);
  const [show, setShow] = useState<"" | "hidden" | ServiceDepartment>("");
  const [search, setSearch] = useState("");
  const [editing, setEditing] = useState("");
  const [review, setReview] = useState(false);
  const [problem, setProblem] = useState("");
  const [failure, setFailure] = useState<{ message: string; stale: boolean }>();
  const [busy, setBusy] = useState(false);
  const [cleared, setCleared] = useState(false);
  const [undoable, setUndoable] = useState<ServiceDraft[]>();
  const [held, setHeld] = useState("");
  const [over, setOver] = useState("");
  const nameField = useRef<HTMLInputElement>(null);
  const heading = useRef<HTMLHeadingElement>(null);
  const feedback = useToasts();
  const records = useRecords<GuestServicesSnapshot>(url, revision);
  if (records.data && records.data !== base) {
    setBase(records.data);
    setCleared(!!parked && parked.version !== records.data.version);
    setDraft(parked?.version === records.data.version ? parked.draft : records.data.services.map(toDraft));
  }

  const saved = base?.services ?? [];
  const stockItem = (id: string | null) => base?.stock?.find(item => item.id === id);
  const changes = serviceChanges(saved, draft, id => stockItem(id)?.name ?? "Linked item");
  const dirty = !!base && changes.length > 0;
  const version = base?.version;
  useEffect(() => { if (version) parked = dirty ? { version, draft } : undefined; }, [dirty, version, draft]);
  useEffect(() => {
    if (!dirty) return;
    const warn = (event: BeforeUnloadEvent) => { event.preventDefault(); event.returnValue = true; };
    window.addEventListener("beforeunload", warn);
    return () => window.removeEventListener("beforeunload", warn);
  }, [dirty]);

  const { push, dismiss } = feedback;
  useEffect(() => { if (undoable && draft !== undoable) dismiss(undoToast); }, [draft, undoable, dismiss]);

  const title = <div><small>Guest services</small><h1>Haven Services</h1>
    <p className="gv-muted">{base ? "What guests can ask for, and who handles it" : records.failed ? "The last check did not finish" : "Loading services…"}</p></div>;
  if (!base) return <section className="si-workspace gv hs" aria-label="Haven Services"><header className="si-title">{title}</header>
    {records.failed ? <div className="si-box si-empty" role="alert"><h3>Services could not be loaded</h3>
      <p>Guests still see the last published list. Nothing was changed.</p>
      <button className="si-button primary gv-retry" onClick={records.retry}><RefreshCw size={15} aria-hidden />Try again</button></div>
      : <div role="status" aria-label="Loading services"><HavenSkeletonCard hasHeader /></div>}
  </section>;

  const live = draft.filter(row => row.active);
  const source = (id: string) => saved.find(row => row.id === id);
  const askedOf = (row: ServiceDraft) => isNewService(row.id) ? 0 : source(row.id)?.asked ?? null;
  const iconOf = (row: ServiceDraft) => serviceIcons[source(row.id)?.value ?? ""] ?? departmentIcons[row.department];
  const atBooking = (row: ServiceDraft) => row.active && row.pre_arrival_requestable && !!row.inventory_item_id;
  const inStock = (row: ServiceDraft) => (stockItem(row.inventory_item_id)?.quantity ?? 0) > 0;
  const isOut = (row: ServiceDraft) => atBooking(row) && !!base.stock && !inStock(row);
  const booking = draft.filter(row => atBooking(row) && inStock(row));
  const offered = (row: ServiceDraft) => !row.active ? "Hidden" : isOut(row) ? "No stock for booking" : !atBooking(row) ? "Stay only"
    : base.stock ? "Stay and booking" : "Stay, booking not checked";
  const canCount = saved.every(row => row.asked !== null);
  const mostAsked = [...live].sort((a, b) => (askedOf(b) ?? 0) - (askedOf(a) ?? 0));
  const inAskedOrder = mostAsked.every((row, index) => row === live[index]);
  const topAsked = Math.max(1, ...draft.map(row => askedOf(row) ?? 0));
  // Older services were saved without a place, which puts them above everything else.
  const unplaced = live.length > 1 && source(live[0].id)?.sort_order === 0 && saved[0].id === live[0].id ? [live[0]] : [];
  const alerts = [
    ...draft.filter(isOut).map(row => ({ row, tone: "red", icon: Package, title: `${nameOf(row)} is out of stock`, hint: "Guests cannot choose it at booking" })),
    ...unplaced.map(row => ({ row, tone: "amber", icon: ArrowDown, title: `${nameOf(row)} shows first to guests`, hint: "It was added without a place in the list" })),
  ];
  const text = search.trim().toLowerCase();
  const visible = draft.filter(row => (!show || (show === "hidden" ? !row.active : row.active && row.department === show))
    && (!text || `${row.label} ${serviceDepartments[row.department]}`.toLowerCase().includes(text)));
  const canDrag = !show && !text;
  const service = draft.find(row => row.id === editing);

  // Undo belongs to one step. The effect above withdraws it after any later edit, so it can never erase newer work.
  function step(next: ServiceDraft[], message: string) {
    const before = draft;
    dismiss(undoToast);
    setDraft(next); setUndoable(next);
    push({ id: undoToast, title: message, tone: "info", actionLabel: "Undo", onAction: () => setDraft(before) });
  }
  const edit = (id: string, next: Partial<ServiceDraft>) => { setProblem(""); setDraft(list => list.map(row => row.id === id ? { ...row, ...next } : row)); };
  const place = (id: string, target: string) => setDraft(list => {
    const next = [...list], [row] = next.splice(next.findIndex(item => item.id === id), 1);
    next.splice(list.findIndex(item => item.id === target), 0, row);
    return next;
  });
  function open(id: string) { setProblem(""); setEditing(id); }
  function closeEdit() {
    // A service that was never named was never really added.
    if (service && isNewService(service.id) && !service.label.trim()) setDraft(list => list.filter(row => row !== service));
    setEditing(""); setProblem("");
  }
  function add() {
    const row: ServiceDraft = { id: newServiceId(), label: "", department: "front_desk", active: true, inventory_item_id: null, pre_arrival_requestable: false };
    setDraft(list => { const last = list.findLastIndex(item => item.active) + 1; return [...list.slice(0, last), row, ...list.slice(last)]; });
    setView(0); setShow(""); setSearch(""); open(row.id);
  }
  function remove(id: string) {
    setEditing("");
    window.setTimeout(() => heading.current?.focus(), 0);
    step(draft.filter(row => row.id !== id), "Deleted from the draft. Publish to finish.");
  }
  function discard() {
    setFailure(undefined);
    window.setTimeout(() => heading.current?.focus(), 0);
    step(saved.map(toDraft), "Changes discarded");
  }
  function startReview() {
    const wrong = labelProblem(draft);
    if (wrong) { setEditing(wrong.id); setProblem(wrong.message); return; }
    setFailure(undefined); setReview(true);
  }
  function loadLatest() { parked = undefined; setReview(false); setFailure(undefined); setBase(undefined); setRevision(value => value + 1); }
  async function publish() {
    if (busy) return;
    setBusy(true); setFailure(undefined);
    try {
      const response = await fetchPublic(url, { method: "PUT", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ version, services: draft,
        deleted: saved.filter(row => !draft.some(item => item.id === row.id)).map(row => row.id) }) });
      const body = await readResponse(response);
      if (!response.ok) {
        const unknown = body.outcome === "unknown";
        setFailure({ stale: unknown || response.status === 409, message: unknown ? "We could not confirm that this was published. Load the latest list to check."
          : userMessage(body.error, "The services could not be published.") });
        return;
      }
      const left = body.data?.undeleted ?? 0;
      loadLatest();
      if (left) push({ title: `Published. ${plural(left, "deleted service")} could not be removed and stayed hidden.`, tone: "warning", duration: 0 });
      else push({ title: "Published. Guests see the new list.", tone: "success" });
    } catch (error) {
      setFailure({ stale: true, message: userMessage(error, "We could not confirm that this was published. Load the latest list to check.") });
    } finally { setBusy(false); }
  }

  function tabKey(event: KeyboardEvent) {
    const next = { ArrowRight: 1 - view, ArrowLeft: 1 - view, Home: 0, End: 1 }[event.key];
    if (next === undefined) return;
    event.preventDefault(); setView(next); document.getElementById(`hs-tab-${next}`)?.focus();
  }
  const drag = (row: ServiceDraft) => canDrag && row.active ? {
    draggable: true,
    onDragStart: (event: DragEvent) => { setHeld(row.id); event.dataTransfer.effectAllowed = "move"; event.dataTransfer.setData("text/plain", nameOf(row)); },
    onDragOver: (event: DragEvent) => { if (!held) return; event.preventDefault(); setOver(row.id === held ? "" : row.id); },
    onDrop: (event: DragEvent) => { if (!held) return; event.preventDefault(); if (row.id !== held) place(held, row.id); setHeld(""); setOver(""); },
    onDragEnd: () => { setHeld(""); setOver(""); },
  } : {};
  const line = (row: ServiceDraft) => {
    const Icon = iconOf(row), position = live.indexOf(row) + 1, asked = askedOf(row);
    const edge = over !== row.id ? undefined : draft.findIndex(item => item.id === held) > draft.indexOf(row) ? "above" : "below";
    return <li key={row.id} className="hs-row" data-hidden={!row.active || undefined} data-held={held === row.id || undefined} data-drop={edge} {...drag(row)}>
      <span className="hs-grip" aria-hidden="true">{canDrag && row.active && <GripVertical size={16} />}</span>
      <button onClick={() => open(row.id)}>
        <span className="hs-place">{position > 0 && <><span className="sr-only">Place </span>{position}</>}</span>
        <span className="gv-chip" data-tone={row.active ? "blue" : undefined}><Icon size={21} aria-hidden /></span>
        <span className="gv-name"><strong>{nameOf(row)}</strong><small>{serviceDepartments[row.department]}</small></span>
        <span className="hs-offer" data-out={isOut(row) || undefined}>{isOut(row) && <Package size={16} aria-hidden />}{offered(row)}</span>
        <span className="hs-asked">{asked === null ? <small>Not counted</small> : <><b>{asked}</b><small> asked<span className="sr-only"> in 30 days</span></small>
          <i aria-hidden="true"><i style={{ width: `${asked / topAsked * 100}%` }} /></i></>}</span>
        <span className="hs-edit" aria-hidden="true">Edit</span>
      </button></li>;
  };
  const shown = visible.filter(row => row.active), hidden = visible.filter(row => !row.active);
  const count = (key: typeof show) => key === "hidden" ? draft.length - live.length : key ? live.filter(row => row.department === key).length : draft.length;

  const services = <>
    {cleared && <div className="si-box hs-cleared" role="status"><p><strong>Your unpublished changes were cleared</strong> Someone else changed this list while you were away.</p>
      <button className="si-button" onClick={() => setCleared(false)}>Got it</button></div>}
    <section className="gv-hero hs-hero" aria-labelledby="hs-now"><div><h2 id="hs-now">Offered now</h2>
      <p className="gv-total">{live.length}<span>{live.length === 1 ? "service" : "services"} during a stay</span></p></div>
      <dl><div><dt>At booking</dt><dd>{base.stock ? booking.length + base.alwaysAtBooking.length : "Not checked"}</dd></div>
        <div><dt>Hidden</dt><dd>{draft.length - live.length}</dd></div></dl></section>
    {alerts.length > 0 && <section className="hs-alerts" aria-label="Review first">{alerts.slice(0, 4).map(({ row, tone, icon: Icon, title: name, hint }) =>
      <button key={tone + row.id} className="si-box" onClick={() => open(row.id)}><span className="gv-chip" data-tone={tone}><Icon size={19} aria-hidden /></span>
        <span className="gv-name"><strong>{name}</strong><small>{hint}</small></span><span className="hs-go"><span>Review</span><ChevronRight size={16} aria-hidden /></span></button>)}
      {alerts.length > 4 && <p className="gv-muted">{plural(alerts.length - 4, "more service")} to review in the list below</p>}</section>}
    <div className="hs-tools"><div className="gv-pills" role="group" aria-label="Show only">{(["", ...departmentKeys, "hidden"] as const).map(key =>
      <button key={key} aria-pressed={show === key} onClick={() => setShow(key)}>{!key ? "All" : key === "hidden" ? "Hidden" : serviceDepartments[key]}<b>{count(key)}</b></button>)}</div>
      <HavenSearchInput value={search} onValueChange={setSearch} label="Find a service" placeholder="Find a service" /></div>
    <section className="si-box hs-list" aria-labelledby="hs-order"><header><div><h2 id="hs-order" ref={heading} tabIndex={-1}>Guest order</h2>
      <p className="gv-muted">Guests see the services from top to bottom</p></div>
      {canCount && live.length > 1 && <button className="si-button" disabled={inAskedOrder} onClick={() => step([...mostAsked, ...draft.filter(row => !row.active)], "Most asked first. Not published yet.")}>
        {inAskedOrder ? <Check size={16} aria-hidden /> : <ArrowDownWideNarrow size={16} aria-hidden />}{inAskedOrder ? "Most asked first" : "Put most asked first"}</button>}</header>
      {visible.length > 0 && <div className="hs-cols" aria-hidden="true"><span>Service</span><span>Offered</span><span>Asked in 30 days</span></div>}
      {shown.length > 0 && <ol>{shown.map(line)}</ol>}
      {hidden.length > 0 && <><h3>Hidden from guests</h3><ul>{hidden.map(line)}</ul></>}
      {!visible.length && <div className="si-empty"><h3>{draft.length ? "Nothing matches" : "No services yet"}</h3><p>{draft.length ? "Try another name or filter." : "Guests see the standard list until you publish one."}</p>
        {draft.length > 0 && <button className="si-button gv-retry" onClick={() => { setSearch(""); setShow(""); }}>Clear filters</button>}</div>}
    </section></>;

  const phone = (name: string, note: string, prompt: string, rows: string[]) => <section aria-label={name}><header><h2>{name}</h2><p className="gv-muted">{note}</p></header>
    <div className="hs-phone"><strong>{prompt}</strong><ul>{rows.map((label, index) => <li key={index}><i aria-hidden="true" />{label}</li>)}</ul></div></section>;
  const guest = <div className="hs-guest">
    {phone("During a stay", `${plural(live.length, "service")} in the Requests page`, "Make a request", live.map(nameOf))}
    {phone("At booking", base.stock ? `${plural(booking.length, "item")} in stock, plus ${base.alwaysAtBooking.length} always offered` : "Stock was not checked, so linked items are not shown",
      "What can we prepare before you arrive?", [...booking.map(nameOf), ...base.alwaysAtBooking])}</div>;

  const position = service ? live.indexOf(service) : -1;
  const lastOne = !!service?.active && live.length === 1;
  const linked = service && stockItem(service.inventory_item_id);
  return <section className="si-workspace gv hs" aria-label="Haven Services">
    <header className="si-title">{title}<div className="si-options"><div className="hs-tabs" role="tablist" aria-label="View">{views.map((name, index) =>
      <button key={name} role="tab" id={`hs-tab-${index}`} aria-controls="hs-panel" aria-selected={view === index} tabIndex={view === index ? 0 : -1} onClick={() => setView(index)} onKeyDown={tabKey}>{name}</button>)}</div>
      <button className="si-button primary" onClick={add}><Plus size={16} aria-hidden />Add service</button></div></header>
    <div className="hs-panel" id="hs-panel" role="tabpanel" aria-labelledby={`hs-tab-${view}`}>{view ? guest : services}</div>
    {dirty && <div className="hs-bar" role="region" aria-label="Unpublished changes"><p><strong>{plural(changes.length, "change")} not published</strong>
      <small>{changes.slice(0, 2).map(change => change.what).join(", ")}{changes.length > 2 && ` and ${changes.length - 2} more`}</small></p>
      <button className="si-button" onClick={discard}>Discard</button><button className="si-button primary" onClick={startReview}>Review and publish</button></div>}
    <ToastStack controller={feedback} />

    {service && <Modal isOpen onClose={closeEdit} title={nameOf(service)} description={offered(service)} className="staff-task-dialog ax-dialog hs-dialog"
      aside={<><h3>What guests see</h3><p className="modal-aside-value modal-aside-name">{nameOf(service)}</p>
        <ModalRows rows={[["During a stay", service.active ? "Shown" : "Hidden"], ["At booking", !atBooking(service) ? "Not shown" : isOut(service) ? "No stock" : "Shown"], ["Handled by", serviceDepartments[service.department]], linked && ["In stock", String(linked.quantity)]]} />
        <p>Guests see changes after you publish.</p></>}
      initialFocusRef={problem || isNewService(service.id) ? nameField : undefined} footer={<div className="staff-task-actions"><button className="btn btn-accent" onClick={closeEdit}>Done</button></div>}>
      <div className="hs-form">
        {isOut(service) && <p className="hs-note"><strong>{linked ? `${linked.name}: 0 in stock.` : "The linked stock item was not found."}</strong> {linked ? "It returns to booking by itself after stock is added." : "Choose another item below."}</p>}
        <label className="hs-field">Name guests see<input ref={nameField} value={service.label} maxLength={60} placeholder="Extra blankets" aria-invalid={!!problem || undefined}
          aria-describedby={problem ? "hs-problem" : undefined} onChange={event => edit(service.id, { label: event.target.value })} />{problem && <span id="hs-problem" role="alert">{problem}</span>}</label>
        <fieldset className="hs-field"><legend>Who handles it</legend><div>{departmentKeys.map(key => { const Icon = departmentIcons[key]; return <label key={key}>
          <input type="radio" name="hs-department" checked={service.department === key} onChange={() => edit(service.id, { department: key })} /><Icon size={17} aria-hidden />{serviceDepartments[key]}</label>; })}</div></fieldset>
        <label className="hs-switch"><span>During a stay<small>{lastOne ? "At least one service must stay offered" : "Shown in the guest Requests page"}</small></span>
          <input type="checkbox" role="switch" checked={service.active} disabled={lastOne} onChange={event => edit(service.id, { active: event.target.checked })} /></label>
        {base.canConfigureBooking && base.stock ? <>
          <label className="hs-field">Stock item<select value={service.inventory_item_id ?? ""} onChange={event => edit(service.id, { inventory_item_id: event.target.value || null, ...(event.target.value ? {} : { pre_arrival_requestable: false }) })}>
            <option value="">No stock item, this is a service</option>
            {service.inventory_item_id && !linked && <option value={service.inventory_item_id}>Linked item not found</option>}
            {base.stock.map(item => <option key={item.id} value={item.id} disabled={draft.some(row => row !== service && row.inventory_item_id === item.id)}>{item.name} ({item.quantity} in stock)</option>)}</select></label>
          <label className="hs-switch"><span>At booking<small>{!service.inventory_item_id ? "Choose a stock item first" : !service.active ? "Offer it during a stay first" : "Shown only while the item is in stock"}</small></span>
            <input type="checkbox" role="switch" checked={atBooking(service)} disabled={!service.inventory_item_id || !service.active} onChange={event => edit(service.id, { pre_arrival_requestable: event.target.checked })} /></label>
        </> : <p className="hs-note">{base.canConfigureBooking ? "Stock could not be read, so booking settings cannot be changed right now." : "Only a Manager can change the stock item and booking settings."}</p>}
        {service.active ? <div className="hs-switch"><span>Place in the list<small aria-live="polite">{position + 1} of {live.length}</small></span><span className="hs-move">
          <button className="btn btn-soft" aria-label="Move up" disabled={position === 0} onClick={() => place(service.id, live[position - 1].id)}><ArrowUp size={17} aria-hidden /></button>
          <button className="btn btn-soft" aria-label="Move down" disabled={position === live.length - 1} onClick={() => place(service.id, live[position + 1].id)}><ArrowDown size={17} aria-hidden /></button></span></div>
          : <div className="hs-switch"><span>Delete this service<small>Past requests keep their history</small></span><button className="btn btn-soft hs-delete" onClick={() => remove(service.id)}><Trash2 size={16} aria-hidden />Delete</button></div>}
      </div></Modal>}

    {review && <Modal isOpen onClose={() => { if (!busy) setReview(false); }} title={`Review ${plural(changes.length, "change")}`} description="Guests see these after you publish" className="staff-task-dialog ax-dialog hs-dialog"
      footer={<div className="staff-task-actions"><button className="btn btn-soft" disabled={busy} onClick={() => setReview(false)}>Back to edit</button>
        {failure?.stale ? <button className="btn btn-accent" onClick={loadLatest}>Load the latest list</button>
          : <button className="btn btn-accent" disabled={busy} onClick={publish}>{busy ? "Publishing…" : "Publish to guests"}</button>}</div>}>
      <div className="hs-form">{failure && <p className="hs-note" role="alert"><strong>{failure.message}</strong>{failure.stale && " Loading it clears the changes below."}</p>}
        <ul className="hs-diff">{changes.map(change => <li key={change.what}><strong>{change.title}</strong><span><small>Now</small>{change.from}</span>
          <ArrowRight size={16} aria-hidden /><b><small>After</small>{change.to}</b></li>)}</ul></div></Modal>}
  </section>;
}
