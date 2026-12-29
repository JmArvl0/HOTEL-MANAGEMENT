"use client";

import { useCallback, useState } from "react";
import {
  AlertTriangle, ArrowRight, CarFront, CheckCircle2, ChevronRight, Clock3, FlaskConical, Info, Loader2,
  Network, Package, Radio, RefreshCw, SendHorizontal, Users, Utensils, WalletCards, Wrench,
} from "lucide-react";
import { SlidingRail } from "@/components/ui/sliding-rail";
import { HavenEmptyState, HavenErrorAlert, HavenSearchInput } from "@/components/ui/haven-data-controls";
import { Modal } from "@/components/ui/Modal";
import { TablePagination, useTablePagination } from "@/components/ui/table-pagination";
import { ToastStack, useToasts } from "@/components/ui/toast-stack";
import { useInitialLoad } from "@/hooks/use-initial-load";
import { fetchPublic, readResponse } from "@/lib/client-errors";
import { userMessage } from "@/lib/errors";
import { formatHotelDateTime } from "@/lib/format";
import {
  countStatus, PARTNER_LABELS, problemText, readableName, STATUS_LABELS,
  type DeliveryMode, type IntegrationPartner, type OutboxOverview, type OutboxStatus, type ParkedMessage,
} from "@/lib/integration-outbox-rules";
import { IntegrationMessage } from "./integration-status-message";
import "@/components/manager/staff-inbox.css";
import "./integration-status-panel.css";

type Loaded = { canSkip: boolean; live: OutboxOverview; mock: OutboxOverview };
type Partner = OutboxOverview["partners"][number];
const icons = { finance: WalletCards, workforce: Users, fleet: CarFront, restaurant: Utensils, inventory: Package, facilities: Wrench };
const views = [["live", "Live", Radio], ["mock", "Test", FlaskConical]] as const;
const LOAD_FAILED = "The integration status could not be loaded. Try again shortly.";

function PartnerIcon({ partner }: { partner: IntegrationPartner }) {
  const Icon = icons[partner];
  return <span className="ic-icon"><Icon size={18} aria-hidden /></span>;
}

// A previous delivery isn't evidence that the partner is online now.
const order: OutboxStatus[] = ["dead", "failed", "pending", "delivering", "delivered", "skipped", "superseded", "withdrawn"];
function Summary({ item, view }: { item: Partner; view: DeliveryMode }) {
  const { partner, counts } = item;
  const keys = order.filter(status => counts[status]);
  const offline = partner === "finance" && view === "live";
  const status = offline ? undefined : keys[0];
  const Icon = offline ? Info : status === "dead" || status === "failed" ? AlertTriangle :
    status === "delivered" ? CheckCircle2 : status === "pending" || status === "delivering" ? Clock3 : Info;
  return <>
    <span className="ic-state" data-status={status}><Icon size={14} aria-hidden />
      {offline ? "Not connected" : status ? STATUS_LABELS[status] : "No messages"}</span>
    <span className="ic-counts">
      <span className="ic-meter" aria-hidden>{keys.map(key =>
        <i key={key} data-status={key} style={{ flexGrow: counts[key] }} />)}</span>
      {keys.map(key => <span className="ic-count" key={key}>
        <i aria-hidden data-status={key} />{STATUS_LABELS[key]}<b>{counts[key]}</b>
      </span>)}
    </span>
  </>;
}

function PartnerDialog({ initial, overview, view, onClose, onReview }: {
  initial: Partner; overview: OutboxOverview; view: DeliveryMode; onClose: () => void; onReview: (message: ParkedMessage) => void;
}) {
  const [selection, setSelection] = useState(initial.partner);
  const item = overview.partners.find(row => row.partner === selection) ?? initial;
  const { partner, last } = item;
  // The overview lists only the oldest 100. Never send a reviewer to a different partner.
  const first = overview.parked.find(message => message.partner === partner);
  return <Modal isOpen title="Partner messages" onClose={onClose} confirmDiscard={false} className="ic-dialog"
    footer={<><button className="btn btn-soft" onClick={onClose}>Done</button>
      {first && <button className="btn btn-accent" onClick={() => onReview(first)}>Review message <ArrowRight size={17} aria-hidden /></button>}</>}>
    <div className="ic-stack">
      <label className="modal-field">Partner<select value={partner} onChange={e => setSelection(e.target.value as IntegrationPartner)}>
        {overview.partners.map(row => <option key={row.partner} value={row.partner}>{PARTNER_LABELS[row.partner]}</option>)}
      </select></label>
      <div className="ic-line"><strong>{view === "live" ? "Live" : "Test"} messages</strong><PartnerIcon partner={partner} /></div>
      <Summary item={item} view={view} />
      {partner === "finance" && view === "live" && <p>Finance is not connected yet. Its messages wait here.</p>}
      {!first && !!item.counts.dead && <p>This partner’s messages are outside the current review list.</p>}
      <div className="ic-latest"><strong>Latest message</strong><p>{readableName(last.eventType)}</p>
        <p className="ic-muted">{STATUS_LABELS[last.status]} · {formatHotelDateTime(last.createdAt)}</p></div>
    </div>
  </Modal>;
}

export default function IntegrationStatusPanel() {
  const toasts = useToasts();
  const [loaded, setLoaded] = useState<Loaded | null>(null);
  const [error, setError] = useState("");
  const [changed, setChanged] = useState("");
  const [loading, setLoading] = useState(false);
  const [checked, setChecked] = useState("");
  const [view, setView] = useState<DeliveryMode>("live");
  const [partner, setPartner] = useState<Partner>();
  const [selected, setSelected] = useState<ParkedMessage>();
  const [query, setQuery] = useState("");

  const load = useCallback(async (signal?: AbortSignal) => {
    try {
      const response = await fetchPublic("/api/admin/integration-outbox", { cache: "no-store", signal });
      const body = await readResponse(response);
      if (signal?.aborted) return;
      if (!response.ok || !body.data?.live || !body.data?.mock) { setError(userMessage(body.error, LOAD_FAILED)); return; }
      setLoaded(body.data as Loaded);
      setChecked(formatHotelDateTime(new Date()));
      setError("");
    } catch { if (!signal?.aborted) setError(LOAD_FAILED); }
  }, []);
  useInitialLoad(load);
  const refresh = async () => { setLoading(true); await load(); setLoading(false); };

  const overview = loaded?.[view];
  const parkedTotal = overview ? countStatus(overview, "dead") : 0;
  const term = query.trim().toLowerCase();
  const matches = overview?.parked.filter(m => !term || [PARTNER_LABELS[m.partner], readableName(m.eventType),
    m.eventType, m.source.id, m.eventId, problemText(m.lastError)].some(value => value.toLowerCase().includes(term))) ?? [];
  const page = useTablePagination(matches, 5);
  function search(text: string) {
    setQuery(text);
    page.setPage(1);
  }
  function review(message: ParkedMessage) {
    setChanged("");
    setPartner(undefined);
    setSelected(message);
  }
  function close(reload: boolean) {
    setSelected(undefined);
    if (reload) void refresh();
  }

  return <section className="si-workspace ic" aria-label="Integration status">
    <h1 className="sr-only">Integration status</h1>
    {error && loaded && <HavenErrorAlert title="This list may be out of date" body={error} />}
    {changed && <HavenErrorAlert title="This message needs another look" body={changed} dismissible onDismiss={() => setChanged("")} />}
    {!loaded && error ? <HavenErrorAlert title="Integration status unavailable" body={error}
      action={<button type="button" className="si-button" onClick={() => void refresh()} disabled={loading}>Try again</button>} />
    : !loaded || !overview ? <div className="si-box si-empty" role="status"><Loader2 className="spin" aria-hidden /><h2>Loading integration status…</h2></div>
    : <>
      <div className="ic-line">
        <SlidingRail active={view} role="group" aria-label="Message type" scrollControls>
          {views.map(([id, label, Icon]) => <button key={id} type="button" aria-label={label + " messages"}
            aria-pressed={view === id} onClick={() => { if (view !== id) { setView(id); setChanged(""); search(""); } }}>
            <Icon size={16} aria-hidden />{label}</button>)}
        </SlidingRail>
        <div className="si-options">
          <span className="ic-muted">{error ? "Last checked" : "Checked"} {checked}</span>
          {!!overview.partners.length && <button className="si-button" type="button" onClick={() => setPartner(overview.partners[0])} disabled={loading}>
            <Network size={16} aria-hidden />All partners</button>}
          <button className="si-button" type="button" onClick={() => void refresh()} disabled={loading} aria-label="Refresh" title="Refresh">
            <RefreshCw size={16} aria-hidden className={loading ? "spin" : ""} /></button>
        </div>
      </div>
      {view === "mock" && <p className="ic-note"><FlaskConical size={17} aria-hidden />Test messages stay separate and never reach a partner.</p>}
      {!overview.partners.length
        ? <div className="si-box"><HavenEmptyState icon={<SendHorizontal />} title={view === "live" ? "No messages yet" : "No test messages"}
          body="Messages appear here when Haven prepares one." /></div>
        : <section className="ic-board" aria-label="Partner delivery">
          {overview.partners.map(item => <button key={item.partner} type="button" className="si-box ic-tile" onClick={() => setPartner(item)}
            disabled={loading} aria-haspopup="dialog">
            <span className="ic-line"><PartnerIcon partner={item.partner} /><strong>{PARTNER_LABELS[item.partner]}</strong><ChevronRight size={17} aria-hidden /></span>
            <Summary item={item} view={view} />
          </button>)}
        </section>}

      <section className="si-box" aria-labelledby="integration-status-review">
        <div className="si-heading"><div><h2 id="integration-status-review">Needs review</h2>
          {parkedTotal > overview.parked.length && <small>Showing the oldest {overview.parked.length} of {parkedTotal}. Search covers this list.</small>}</div>
          {(overview.parked.length > 0 || query) && <HavenSearchInput label="Search messages" value={query} onValueChange={search}
            placeholder="Find a message" debounceMs={0} />}</div>
        {!matches.length
          ? term ? <div className="si-empty"><h3>No matching messages</h3><button className="si-button" onClick={() => search("")}>Clear search</button></div>
            : <HavenEmptyState icon={<CheckCircle2 />} title="Nothing needs review" body="A message appears here when delivery stops." />
          : <>
            <ul className="ic-register">{page.rows.map(m => <li key={m.id}>
              <button type="button" className="ic-entry" aria-haspopup="dialog" disabled={loading} onClick={() => review(m)}
                aria-label={`Review ${PARTNER_LABELS[m.partner]}: ${readableName(m.eventType)}, ${formatHotelDateTime(m.parkedAt)}`}
                aria-describedby={`ic-problem-${m.id}${m.heldBack ? " ic-waiting-" + m.id : ""}`}>
                <span className="ic-row-id"><PartnerIcon partner={m.partner} /><span><b>{readableName(m.eventType)}</b>
                  <span className="ic-muted">{PARTNER_LABELS[m.partner]} · {formatHotelDateTime(m.parkedAt)}</span></span></span>
                <span id={"ic-problem-" + m.id} className="ic-muted">{problemText(m.lastError)}</span>
                {m.heldBack > 0 ? <span id={"ic-waiting-" + m.id} className="ic-state" data-status="dead"><AlertTriangle size={14} aria-hidden />{m.heldBack} waiting</span> : <span />}
                <span className="ic-open">Review <ArrowRight size={16} aria-hidden /></span>
              </button>
            </li>)}</ul>
            {page.pageCount > 1 && <TablePagination {...page} onPageChange={page.setPage} noun="messages" />}
          </>}
      </section>
      {partner && <PartnerDialog initial={partner} view={view} overview={overview} onClose={() => setPartner(undefined)} onReview={review} />}
      {selected && <IntegrationMessage message={selected} view={view} canSkip={loaded.canSkip} stale={!!error} onClose={close}
        onDone={title => { toasts.push({ title, tone: "success" }); close(true); }}
        onChanged={message => { setChanged(message); close(true); }} />}
    </>}
    <ToastStack controller={toasts} />
  </section>;
}
