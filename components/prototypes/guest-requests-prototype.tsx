"use client";

// Design review only. All requests and transitions live in local component state.
import { useRef, useState } from "react";
import { AlertCircle, ArrowLeft, BedDouble, Check, CheckCheck, ChevronRight, ClipboardList, Clock3, LayoutDashboard, Moon, Package, RotateCcw, Search, Sun } from "lucide-react";
import { HavenFilterBadges } from "@/components/ui/haven-data-controls";
import { TablePagination, useTablePagination } from "@/components/ui/table-pagination";
import "./guest-requests-prototype.css";

type Role = "front_desk" | "manager" | "housekeeping" | "maintenance";
type Approval = "pending" | "approved" | "rejected";
type WorkStatus = "open" | "in_progress" | "completed" | "cancelled";
type RequestItem = { id: string; name: string; department: "front_desk" | "housekeeping" | "maintenance"; status: WorkStatus; stockId?: string };
type Submission = { id: string; guest: string; booking: string; room: string | null; age: string; submitted: string; approval: Approval; items: RequestItem[]; note?: string };
type StockItem = { id: string; request: string; inventory: string; quantity: number; reorderPoint: number; unit: string };
type Queue = "review" | "service" | "done" | "all";

const stockSamples: StockItem[] = [
  { id: "towels", request: "Extra bath towels", inventory: "Bath towels", quantity: 18, reorderPoint: 10, unit: "towels" },
  { id: "water", request: "Bottled water", inventory: "Bottled water", quantity: 6, reorderPoint: 12, unit: "bottles" },
  { id: "pillows", request: "Extra pillows", inventory: "Pillows", quantity: 12, reorderPoint: 6, unit: "pillows" },
  { id: "toiletries", request: "Toiletries kit", inventory: "Toiletries kits", quantity: 0, reorderPoint: 8, unit: "kits" },
  { id: "crib", request: "Baby crib", inventory: "Baby cribs", quantity: 2, reorderPoint: 3, unit: "cribs" },
];
const stockState = (item: StockItem): "out" | "low" | "healthy" => item.quantity === 0 ? "out" : item.quantity <= item.reorderPoint ? "low" : "healthy";
const stockStateNames = { out: "Out of stock", low: "Low stock", healthy: "In stock" };

const samples: Submission[] = [
  { id: "GR-2048", guest: "Elena Cruz", booking: "HV-10482", room: "312", age: "4 Dec · 09:42", submitted: "4 Dec 2026 · 9:42 AM", approval: "pending", items: [
    { id: "1", name: "Extra bath towels", department: "housekeeping", status: "open", stockId: "towels" },
    { id: "2", name: "Bottled water", department: "housekeeping", status: "open", stockId: "water" },
    { id: "3", name: "Air-conditioning check", department: "maintenance", status: "open" },
  ] },
  { id: "GR-2052", guest: "Amara Tan", booking: "HV-10518", room: null, age: "4 Dec · 11:34", submitted: "4 Dec 2026 · 11:34 AM", approval: "pending", items: [
    { id: "4", name: "Quiet room preference", department: "front_desk", status: "open" },
    { id: "5", name: "Extra pillows", department: "housekeeping", status: "open", stockId: "pillows" },
    { id: "11", name: "Toiletries kit", department: "housekeeping", status: "open", stockId: "toiletries" },
  ] },
  { id: "GR-2039", guest: "David Lim", booking: "HV-10501", room: "508", age: "4 Dec · 09:01", submitted: "4 Dec 2026 · 9:01 AM", approval: "approved", items: [
    { id: "6", name: "Extra bath towels", department: "housekeeping", status: "in_progress", stockId: "towels" },
    { id: "7", name: "Luggage assistance", department: "front_desk", status: "completed" },
  ] },
  { id: "GR-2034", guest: "Noah Reyes", booking: "HV-10526", room: "420", age: "4 Dec · 08:05", submitted: "4 Dec 2026 · 8:05 AM", approval: "approved", items: [
    { id: "8", name: "Extra pillows", department: "housekeeping", status: "open", stockId: "pillows" },
  ] },
  { id: "GR-2018", guest: "Isabel Flores", booking: "HV-10532", room: "211", age: "3 Dec · 16:21", submitted: "3 Dec 2026 · 4:21 PM", approval: "approved", items: [
    { id: "9", name: "Extra bath towels", department: "housekeeping", status: "completed", stockId: "towels" },
  ] },
  { id: "GR-2007", guest: "Gabriel Chua", booking: "HV-10541", room: "603", age: "3 Dec · 13:10", submitted: "3 Dec 2026 · 1:10 PM", approval: "rejected", note: "The requested item is unavailable today. Front Desk will contact you about alternatives.", items: [
    { id: "10", name: "Special amenity", department: "front_desk", status: "cancelled" },
  ] },
];

const roleNames: Record<Role, string> = { front_desk: "Front Desk", manager: "Manager", housekeeping: "Housekeeping", maintenance: "Maintenance" };
const departmentNames: Record<RequestItem["department"], string> = { front_desk: "Front Desk", housekeeping: "Housekeeping", maintenance: "Maintenance" };
const statusNames: Record<WorkStatus, string> = { open: "Not started", in_progress: "In progress", completed: "Completed", cancelled: "Cancelled" };
const isOpenWork = (submission: Submission) => submission.approval === "approved" && submission.items.some(item => item.status === "open" || item.status === "in_progress");
const isDone = (submission: Submission) => submission.approval === "rejected" || submission.approval === "approved" && submission.items.every(item => item.status === "completed");
const belongsToRole = (submission: Submission, role: Role) => role !== "housekeeping" && role !== "maintenance" || submission.approval === "approved" && submission.items.some(item => item.department === role);
const inQueue = (submission: Submission, queue: Queue) => queue === "all" || queue === "review" && submission.approval === "pending" || queue === "service" && isOpenWork(submission) || queue === "done" && isDone(submission);
const progress = (submission: Submission) => `${submission.items.filter(item => item.status === "completed").length}/${submission.items.length} done`;
const submissionTone = (submission: Submission) => submission.approval === "pending" ? "pending" : submission.approval === "rejected" ? "rejected" : isDone(submission) ? "done" : "service";
const submissionLabel = (submission: Submission) => submission.approval === "pending" ? "Needs review" : submission.approval === "rejected" ? "Declined" : isDone(submission) ? "Fulfilled" : "In service";

export default function GuestRequestsPrototype() {
  const [role, setRole] = useState<Role>("front_desk");
  const [theme, setTheme] = useState<"light" | "dark">("light");
  const [submissions, setSubmissions] = useState(samples);
  const [stock, setStock] = useState(stockSamples);
  const [queue, setQueue] = useState<Queue>("all");
  const [search, setSearch] = useState("");
  const [selectedId, setSelectedId] = useState("");
  const [detailOpen, setDetailOpen] = useState(false);
  const [decision, setDecision] = useState<"approve" | "reject" | null>(null);
  const [reason, setReason] = useState("");
  const [notice, setNotice] = useState("");
  const returnToRowId = useRef<string | null>(null);
  const detailHeading = useRef<HTMLHeadingElement | null>(null);

  const scoped = submissions.filter(item => belongsToRole(item, role));
  const stockById = new Map(stock.map(item => [item.id, item]));
  const stockAttention = stock.filter(item => stockState(item) !== "healthy").length;
  const visible = scoped.filter(item => inQueue(item, queue) && `${item.guest} ${item.booking} ${item.id} ${item.room ?? ""} ${item.items.map(request => request.name).join(" ")}`.toLowerCase().includes(search.trim().toLowerCase()));
  const page = useTablePagination(visible, 4);
  const selected = visible.find(item => item.id === selectedId);
  const counts: Record<Queue, number> = { review: scoped.filter(item => inQueue(item, "review")).length, service: scoped.filter(item => inQueue(item, "service")).length, done: scoped.filter(item => inQueue(item, "done")).length, all: scoped.length };
  const queueChoices: { key: Queue; name: string; hint: string }[] = [
    { key: "review", name: "Needs review", hint: "Front Desk decision" },
    { key: "service", name: "In service", hint: "Approved, work open" },
    { key: "done", name: "Resolved", hint: "Completed or declined" },
    { key: "all", name: "All", hint: "Every submission" },
  ];
  const nextItem = selected?.items.find(item => item.status === "open" || item.status === "in_progress");
  const unavailableItem = selected?.items.find(item => item.status !== "completed" && item.stockId && stockById.get(item.stockId)?.quantity === 0);
  const selectedState = selected?.approval === "pending" ? "Awaiting decision" : selected?.approval === "rejected" ? "Declined" : selected && isDone(selected) ? "Fulfilled" : "In service";
  const nextTitle = !selected ? "Choose a submission" : selected.approval === "pending" ? role === "front_desk" ? "Review the whole submission" : "Awaiting Front Desk review" : selected.approval === "rejected" ? "Submission declined" : unavailableItem ? `Restore stock for ${unavailableItem.name}` : nextItem ? `${departmentNames[nextItem.department]} owns the next step` : "All requested work is complete";
  const nextDescription = !selected ? "Select a guest to see their requests." : selected.approval === "pending" ? `One decision applies to every item in this submission. Approval routes each item to its department.${unavailableItem ? ` ${unavailableItem.name} is currently out of stock.` : ""}` : selected.approval === "rejected" ? selected.note ?? "The guest has been notified." : unavailableItem ? "This item cannot be completed until stock is restored. Other approved work can continue." : nextItem ? `${nextItem.name} is ${statusNames[nextItem.status].toLowerCase()}. Approval is complete; fulfillment is recorded separately.` : "Every approved item has been marked complete by its department.";

  function chooseQueue(value: Queue) { setQueue(value); page.setPage(1); setSelectedId(""); setDetailOpen(false); setDecision(null); }
  function chooseRole(value: Role) { setRole(value); chooseQueue("all"); }
  function selectSubmission(item: Submission) {
    returnToRowId.current = item.id; setSelectedId(item.id); setDetailOpen(true); setDecision(null);
    requestAnimationFrame(() => detailHeading.current?.focus({ preventScroll: true }));
  }
  function closeDetail() { setDetailOpen(false); requestAnimationFrame(() => document.getElementById(`grp-prototype-row-${returnToRowId.current}`)?.focus()); }
  function reset() { setSubmissions(samples); setStock(stockSamples); setRole("front_desk"); setQueue("all"); page.setPage(1); setSearch(""); setSelectedId(""); setDetailOpen(false); setDecision(null); setReason(""); setNotice("Sample requests and stock reset."); }
  function decide(approval: "approved" | "rejected") {
    if (!selected || approval === "rejected" && !reason.trim()) return;
    setSubmissions(current => current.map(item => item.id === selected.id ? { ...item, approval, note: approval === "rejected" ? reason.trim() : undefined, items: approval === "rejected" ? item.items.map(request => ({ ...request, status: "cancelled" as const })) : item.items } : item));
    setNotice(`${selected.id} ${approval === "approved" ? "approved" : "declined"} in this preview only.`);
    setDecision(null); setReason(""); setQueue(approval === "approved" ? "service" : "done"); setSelectedId(selected.id);
  }
  function updateItem(id: string, status: WorkStatus) {
    if (!selected) return;
    const request = selected.items.find(item => item.id === id);
    const linkedStock = request?.stockId ? stockById.get(request.stockId) : undefined;
    if (status === "completed" && linkedStock?.quantity === 0) {
      setNotice(`${request?.name} is out of stock. Restore stock before completing this item.`);
      return;
    }
    setSubmissions(current => current.map(item => item.id === selected.id ? { ...item, items: item.items.map(request => request.id === id ? { ...request, status } : request) } : item));
    if (status === "completed" && linkedStock) setStock(current => current.map(item => item.id === linkedStock.id ? { ...item, quantity: item.quantity - 1 } : item));
    if (status === "completed" && selected.items.every(item => item.id === id || item.status === "completed")) {
      setQueue("done");
      setSelectedId(selected.id);
    }
    setNotice(`${selected.id} work updated in this preview only.`);
  }

  const stockGroups = [
    { title: "Needs attention", items: stock.filter(item => stockState(item) !== "healthy") },
    { title: "Available", items: stock.filter(item => stockState(item) === "healthy") },
  ];

  return <div className={`grp-prototype-shell ${theme === "light" ? "theme-light" : "theme-dark"}`}>
    <aside className="grp-prototype-nav" aria-label="Preview navigation">
      <div className="grp-prototype-brand"><span>H</span><div><strong>HAVEN</strong><small>HOTEL MANAGEMENT</small></div></div>
      <p>OPERATIONS</p>
      <div><LayoutDashboard size={17} aria-hidden="true" /> Dashboard</div>
      <div><BedDouble size={17} aria-hidden="true" /> Rooms</div>
      <div className="active"><ClipboardList size={17} aria-hidden="true" /> Guest requests</div>
      <div><Package size={17} aria-hidden="true" /> Inventory</div>
      <small className="grp-prototype-nav-note">Staff workspace preview</small>
    </aside>
    <main className="grp-prototype-main">
      <header className="grp-prototype-topbar">
        <div><small>Hotel operations</small><strong>Guest requests</strong></div>
        <div className="grp-prototype-top-actions">
          <label>View as <select value={role} onChange={event => chooseRole(event.target.value as Role)}>{(Object.keys(roleNames) as Role[]).map(value => <option key={value} value={value}>{roleNames[value]}</option>)}</select></label>
          <button type="button" onClick={() => setTheme(theme === "light" ? "dark" : "light")} aria-label={`Switch to ${theme === "light" ? "dark" : "light"} theme`}>{theme === "light" ? <Moon size={18} aria-hidden="true" /> : <Sun size={18} aria-hidden="true" />}</button>
        </div>
      </header>
      <div className="grp-prototype-content">
        <div className="grp-prototype-preview"><span>Design preview · sample data</span><button type="button" onClick={reset}><RotateCcw size={15} aria-hidden="true" /> Reset sample</button></div>
        {notice && <div className="grp-prototype-notice" role="status">{notice}<button type="button" onClick={() => setNotice("")}>Dismiss</button></div>}
        <header className="grp-prototype-heading"><div><h1>Guest requests</h1><p>Review guest submissions and follow work through to completion.</p></div><span>{counts.review} awaiting review</span></header>
        <section className="grp-prototype-queues" aria-label="Request summary">
          {queueChoices.map(choice => <article key={choice.key}><span>{choice.name}</span><strong>{counts[choice.key]}</strong><small>{choice.hint}</small></article>)}
        </section>
        <div className="grp-prototype-workspace" data-detail-open={detailOpen && Boolean(selected)}>
          <div className="grp-prototype-swap">
            <section className="grp-prototype-panel grp-prototype-list" aria-labelledby="grp-prototype-list-heading">
              <header className="grp-prototype-panel-head"><div><h2 id="grp-prototype-list-heading">Request Queue</h2><p>{visible.length} of {scoped.length} submissions</p></div><ClipboardList size={19} aria-hidden="true" /></header>
              <div className="grp-prototype-toolbar">
                <label className="grp-prototype-search"><Search size={17} aria-hidden="true" /><span className="grp-prototype-sr-only">Search guest requests</span><input type="search" value={search} onChange={event => { setSearch(event.target.value); page.setPage(1); setSelectedId(""); setDetailOpen(false); }} placeholder="Search guest, booking, room or request" /></label>
                <div className="grp-prototype-filters"><HavenFilterBadges label="Filter guest requests" value={queue} onChange={value => chooseQueue(value as Queue)} options={[queueChoices[3], ...queueChoices.slice(0, 3)].map(choice => ({ value: choice.key, label: choice.name, count: counts[choice.key] }))} /></div>
              </div>
              <div className="grp-prototype-table-head" aria-hidden="true"><span>Guest / stay</span><span>Requested service</span><span>Status</span></div>
              <div className="grp-prototype-rows">{visible.length ? page.rows.map(item => <button id={`grp-prototype-row-${item.id}`} key={item.id} type="button" className="grp-prototype-row" onClick={() => selectSubmission(item)}>
                <span className="grp-prototype-row-guest"><strong>{item.guest}</strong><small>{item.room ? `Room ${item.room}` : "Room unassigned"} · {item.booking}</small></span>
                <span className="grp-prototype-row-request"><strong>{item.items[0].name}{item.items.length > 1 ? ` + ${item.items.length - 1} more` : ""}</strong><small>{item.id} · {item.items.length} {item.items.length === 1 ? "item" : "items"}</small></span>
                <span className="grp-prototype-row-status"><span className="grp-prototype-state" data-state={submissionTone(item)}>{submissionLabel(item)}</span><small>{item.age}{item.approval === "approved" ? ` · ${progress(item)}` : ""}</small></span>
                <ChevronRight className="grp-prototype-row-arrow" size={17} aria-hidden="true" />
              </button>) : <div className="grp-prototype-empty"><Search size={22} aria-hidden="true" /><h3>No matching submissions</h3><p>Try another search or status filter.</p><button type="button" onClick={() => { setSearch(""); chooseQueue("all"); }}>Clear filters</button></div>}</div>
              <footer><TablePagination {...page} onPageChange={page.setPage} noun="submissions" /></footer>
            </section>
            <section className="grp-prototype-panel grp-prototype-detail" aria-label="Submission detail">{selected && <>
              <header className="grp-prototype-detail-head">
                <button type="button" className="grp-prototype-back" onClick={closeDetail}><ArrowLeft size={16} aria-hidden="true" /> All requests</button>
                <div className="grp-prototype-detail-reference"><span>REQUEST {selected.id}</span><span className="grp-prototype-state" data-state={submissionTone(selected)}>{selectedState}</span></div>
                <h2 tabIndex={-1} ref={detailHeading}>{selected.guest}</h2>
                <dl className="grp-prototype-detail-meta"><div><dt>Reservation</dt><dd>{selected.booking}</dd></div><div><dt>Room</dt><dd>{selected.room ?? "Not assigned"}</dd></div><div><dt>Submitted</dt><dd>{selected.submitted}</dd></div></dl>
              </header>
              <div className="grp-prototype-detail-body">
                <section className="grp-prototype-next"><div className="grp-prototype-next-icon">{selected.approval === "pending" ? <AlertCircle size={18} aria-hidden="true" /> : isDone(selected) ? <CheckCheck size={18} aria-hidden="true" /> : <Clock3 size={18} aria-hidden="true" />}</div><div><span>NEXT STEP</span><h3>{nextTitle}</h3><p>{nextDescription}</p></div></section>
                <section className="grp-prototype-section"><div className="grp-prototype-section-head"><h3>Requested services</h3><span>{selected.items.length} {selected.items.length === 1 ? "item" : "items"}</span></div><ul className="grp-prototype-items">{selected.items.map(item => { const linkedStock = item.stockId ? stockById.get(item.stockId) : undefined; return <li key={item.id}>
                  <div className="grp-prototype-item-main"><strong>{item.name}</strong><span>{departmentNames[item.department]}</span>{linkedStock && selected.approval !== "rejected" && <small><Package size={13} aria-hidden="true" /> {linkedStock.quantity} {linkedStock.unit} on hand · {stockStateNames[stockState(linkedStock)]}</small>}</div>
                  <div className="grp-prototype-item-actions"><span className="grp-prototype-state" data-state={item.status === "completed" ? "done" : item.status === "cancelled" ? "rejected" : item.status === "in_progress" ? "service" : "pending"}>{statusNames[item.status]}</span>{selected.approval === "approved" && role === item.department && item.status === "open" && <button type="button" onClick={() => updateItem(item.id, "in_progress")}>Start</button>}{selected.approval === "approved" && role === item.department && (item.status === "open" || item.status === "in_progress") && <button type="button" className="primary" disabled={linkedStock?.quantity === 0} title={linkedStock?.quantity === 0 ? "Restore stock before completing" : undefined} onClick={() => updateItem(item.id, "completed")}>Complete</button>}</div>
                </li>; })}</ul></section>
                {selected.approval === "approved" && <section className="grp-prototype-progress"><div><h3>Fulfillment</h3><span>{progress(selected)}</span></div><div className="grp-prototype-progress-track" role="progressbar" aria-label="Approved items completed" aria-valuenow={selected.items.filter(item => item.status === "completed").length} aria-valuemin={0} aria-valuemax={selected.items.length}><span style={{ width: `${100 * selected.items.filter(item => item.status === "completed").length / selected.items.length}%` }} /></div><p>Each department records completion for its own items.</p></section>}
                {selected.approval === "rejected" && selected.note && <section className="grp-prototype-decline-note"><h3>Reason shared with guest</h3><p>{selected.note}</p></section>}
                {decision && <section className="grp-prototype-decision" aria-label={decision === "approve" ? "Confirm approval" : "Decline reason"}><h3>{decision === "approve" ? "Approve the full submission?" : "Decline the full submission"}</h3><p>{decision === "approve" ? `All ${selected.items.length} items will route to their departments.` : "All items will be cancelled. The guest will see your reason."}</p>{decision === "reject" && <label>Reason for the guest<textarea value={reason} onChange={event => setReason(event.target.value)} rows={3} placeholder="Explain why this submission cannot be fulfilled" /></label>}<div><button type="button" onClick={() => setDecision(null)}>Cancel</button><button type="button" className="primary" disabled={decision === "reject" && !reason.trim()} onClick={() => decide(decision === "approve" ? "approved" : "rejected")}>{decision === "approve" ? "Confirm approval" : "Confirm decline"}</button></div></section>}
              </div>
              <footer className="grp-prototype-detail-footer"><span>Sample submission</span>{role === "front_desk" && selected.approval === "pending" && !decision && <div><button type="button" onClick={() => setDecision("reject")}>Decline</button><button type="button" className="primary" onClick={() => setDecision("approve")}><Check size={16} aria-hidden="true" /> Approve submission</button></div>}</footer>
            </>}</section>
          </div>
          <aside id="grp-prototype-stock" className="grp-prototype-panel grp-prototype-stock" aria-labelledby="grp-prototype-stock-heading">
            <header className="grp-prototype-panel-head"><div><h2 id="grp-prototype-stock-heading">Requestable inventory</h2><p>{stock.length} stock-linked request types</p></div><Package size={19} aria-hidden="true" /></header>
            <div className="grp-prototype-stock-summary"><strong>{stockAttention} below reorder point</strong><p>Availability is based on current on-hand quantity.</p></div>
            <div className="grp-prototype-stock-list">{stockGroups.map(group => <section key={group.title} className="grp-prototype-stock-group"><header><h3>{group.title}</h3><span>{group.items.length}</span></header>{group.items.map(item => <div key={item.id} className="grp-prototype-stock-row" data-related={detailOpen && selected?.items.some(request => request.stockId === item.id)}>
              <div className="grp-prototype-stock-row-title"><strong>{item.request}</strong><span className="grp-prototype-stock-status" data-state={stockState(item)}>{stockStateNames[stockState(item)]}</span></div>
              <small>{item.inventory}{detailOpen && selected?.items.some(request => request.stockId === item.id) ? " · In this request" : ""}</small>
              <p><b>{item.quantity}</b> {item.unit} on hand <span>· Reorder at {item.reorderPoint}</span></p>
            </div>)}</section>)}</div>
            <footer>Staff view · stock changes when linked work is completed.</footer>
          </aside>
        </div>
      </div>
    </main>
  </div>;
}
