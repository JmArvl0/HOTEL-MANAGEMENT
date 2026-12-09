"use client";

import { useEffect, useId, useRef, useState, type CSSProperties, type KeyboardEvent as ReactKeyboardEvent } from "react";
import { AlertCircle, ArrowRight, Clock3, Database, MessageCircle, Sparkles, UserRoundCheck, X } from "lucide-react";
import { placementForRole } from "@/lib/ai/placement-policy";
import type { Role } from "@/lib/types";
import "./placement-preview-drawer.css";
import { useAiTogglePosition } from "./use-ai-toggle-position";

type Fact = { id: string; label: string; display: string; basis: "FACT" | "PREDICTION"; source: string; asOf: string; note?: string };
type PlacementData = { role?: Role; module: string; purpose: string; description: string; facts: Fact[]; factIds?: string[]; state: "current" | "stale" | "absent" | "unavailable"; recommendation: string | null; analyzedAt?: string | null; persistence?: "database" | "demo-process" };
type TabId = "recommendation" | "why" | "ask";
type ViewState = PlacementData["state"] | "loading";
const TABS: { id: TabId; label: string }[] = [{ id: "recommendation", label: "Recommendation" }, { id: "why", label: "Why this?" }, { id: "ask", label: "Ask AI" }];
const VIEW_LABELS: Record<ViewState, string> = { loading: "Loading", current: "Current", stale: "Needs review", absent: "No recommendation yet", unavailable: "Unavailable" };
const ROLE_NAMES: Partial<Record<Role, string>> = { front_desk: "Front Desk", housekeeping: "Housekeeping", maintenance: "Maintenance", accounting: "Accounting", manager: "Manager", owner: "Owner", admin: "System Administrator" };

function SummaryPeek({ role, module, state, recommendation, factsCount, analyzedAt, open, onOpen }: { role: Role; module: string; state: ViewState; recommendation: string | null | undefined; factsCount: number; analyzedAt?: string | null; open: boolean; onOpen: () => void }) {
  const [dismissed, setDismissed] = useState(false);
  if (open || dismissed) return null;
  const hasRecommendation = Boolean(recommendation);
  const headline = recommendation || (state === "loading" ? "Checking guidance" : state === "unavailable" ? "Guidance is unavailable" : state === "stale" ? "Earlier analysis is outdated" : "No recommendation yet");
  const supportingText = state === "loading" ? "Checking available HAVEN facts and stored guidance." : state === "unavailable" ? factsCount ? "Open the module record to review current facts." : "Open HAVEN AI to check the module record." : state === "stale" ? "Check current HAVEN records before acting." : state === "absent" ? "Open HAVEN AI to review facts or ask a question." : null;
  const factSummary = state === "loading" ? "Checking HAVEN facts" : state === "unavailable" && !factsCount ? "HAVEN facts unavailable" : `${factsCount} HAVEN ${factsCount === 1 ? "fact" : "facts"} available`;
  const analyzedSummary = analyzedAt ? `Analyzed ${new Date(analyzedAt).toLocaleString()}` : hasRecommendation ? "Analysis time unavailable" : "No analysis yet";
  return <section className="haven-ai-placement-peek haven-ai-placement-peek--live" aria-label="HAVEN AI summary" data-state={state}>
    <div className="haven-ai-peek-title">
      <div className="haven-ai-peek-brand"><Sparkles size={22} aria-hidden="true" /><div className="haven-ai-peek-brand-copy"><strong>HAVEN AI</strong><small>{ROLE_NAMES[role] ?? role} · {module}</small></div></div>
      <button type="button" className="haven-ai-placement-peek-close" aria-label="Dismiss HAVEN AI summary for this module" onClick={() => setDismissed(true)}><X size={19} aria-hidden="true" /></button>
    </div>
    <div className="haven-ai-peek-body">
      <span className="haven-ai-peek-status">{state === "current" ? "Guidance ready" : VIEW_LABELS[state]}</span>
      <div className="haven-ai-peek-message"><strong>{headline}</strong>{supportingText&&<p>{supportingText}</p>}</div>
      <div className="haven-ai-peek-meta"><span><Database size={16} aria-hidden="true" />{factSummary}</span><span><Clock3 size={16} aria-hidden="true" />{analyzedSummary}</span></div>
    </div>
    <button type="button" className="haven-ai-peek-action" onClick={onOpen}>{hasRecommendation ? "Open recommendation" : "Open guidance details"}<ArrowRight size={17} aria-hidden="true" /></button>
  </section>;
}

export default function HavenAiDrawer({ role, module, open: controlledOpen, onOpenChange }: { role: Role; module: string; open?: boolean; onOpenChange?: (open: boolean) => void }) {
  const placement = placementForRole(role, module);
  const [headerBottom, setHeaderBottom] = useState(60);
  const [data, setData] = useState<PlacementData | null>(null);
  const [internalOpen, setInternalOpen] = useState(false);
  const open = controlledOpen ?? internalOpen;
  const [activeTab, setActiveTab] = useState<TabId>("recommendation");
  const [question, setQuestion] = useState("");
  const [answer, setAnswer] = useState("");
  const [busy, setBusy] = useState(false);
  const [errorState, setErrorState] = useState<{ key: string; message: string } | null>(null);
  const panelId = useId();
  const { toggleRef, top: toggleTop, consumeDragClick, ...dragHandlers } = useAiTogglePosition(Boolean(placement));
  const closeRef = useRef<HTMLButtonElement>(null);
  const tabRefs = useRef<(HTMLButtonElement | null)[]>([]);
  const panelRefs = useRef<(HTMLDivElement | null)[]>([]);

  useEffect(() => {
    if (!placement) return;
    const key = `${role}:${module}`;
    let controller: AbortController | null = null;
    const load = () => {
      controller?.abort();
      controller = new AbortController();
      const signal = controller.signal;
      void fetch(`/api/ai/placement?module=${encodeURIComponent(module)}`, { cache: "no-store", signal })
        .then(async (response) => {
          if (!response.ok) throw new Error("Guidance is unavailable for this account.");
          return (await response.json()).data as PlacementData;
        })
        .then((value) => { if (!signal.aborted) { setData({ ...value, role }); setErrorState(null); } })
        .catch(() => { if (!signal.aborted) { setData(null); setErrorState({ key, message: "Current guidance could not be loaded. Hotel modules remain available." }); } });
    };
    load();
    const interval = window.setInterval(() => { if (document.visibilityState !== "hidden") load(); }, 60_000);
    window.addEventListener("focus", load);
    return () => { controller?.abort(); window.clearInterval(interval); window.removeEventListener("focus", load); };
  }, [role, module, placement]);

  useEffect(() => {
    if (!placement) return;
    const header = document.querySelector<HTMLElement>(".app-shell .app-header");
    if (!header) return;
    const update = () => setHeaderBottom(Math.max(0, Math.round(header.getBoundingClientRect().bottom)));
    const frame = window.requestAnimationFrame(update);
    const observer = typeof ResizeObserver === "undefined" ? null : new ResizeObserver(update);
    observer?.observe(header);
    window.addEventListener("resize", update);
    return () => { window.cancelAnimationFrame(frame); observer?.disconnect(); window.removeEventListener("resize", update); };
  }, [placement]);

  useEffect(() => {
    if (!open) return;
    closeRef.current?.focus();
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key === "Escape") { if (onOpenChange) onOpenChange(false); else setInternalOpen(false); toggleRef.current?.focus(); }
    };
    document.addEventListener("keydown", onKeyDown);
    return () => document.removeEventListener("keydown", onKeyDown);
  }, [open, onOpenChange, toggleRef]);

  if (!placement) return null;
  const currentData = data?.module === module && data?.role === role ? data : null;
  const loadError = errorState?.key === `${role}:${module}` ? errorState.message : "";
  const state: ViewState = currentData?.state ?? (loadError ? "unavailable" : "loading");
  const purpose = currentData?.purpose ?? placement.purpose;
  const description = currentData?.description ?? placement.description;
  const facts = currentData?.facts ?? [];
  const supportingFacts = state === "current" ? facts.filter((fact) => currentData?.factIds?.includes(fact.id)) : [];
  const recommendation = state === "current" || state === "stale" ? currentData?.recommendation?.trim() : null;
  const displayState: ViewState = state === "current" && !recommendation ? "absent" : state;

  function changeOpen(next: boolean) { if (onOpenChange) onOpenChange(next); else setInternalOpen(next); }
  function closePanel() { changeOpen(false); toggleRef.current?.focus(); }
  function selectTab(tab: TabId, focus = false) {
    setActiveTab(tab);
    const index = TABS.findIndex((item) => item.id === tab);
    if (panelRefs.current[index]) panelRefs.current[index]!.scrollTop = 0;
    if (focus) tabRefs.current[index]?.focus();
  }
  function onTabKeyDown(event: ReactKeyboardEvent<HTMLButtonElement>, index: number) {
    const next = event.key === "ArrowRight" ? (index + 1) % TABS.length : event.key === "ArrowLeft" ? (index + TABS.length - 1) % TABS.length : event.key === "Home" ? 0 : event.key === "End" ? TABS.length - 1 : -1;
    if (next < 0) return;
    event.preventDefault();
    selectTab(TABS[next].id, true);
  }
  async function ask() {
    if (busy || !question.trim()) return;
    setBusy(true); setAnswer("");
    try {
      const response = await fetch("/api/ai/placement", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ module, question: question.trim() }) });
      const body = await response.json();
      setAnswer(response.ok ? String(body.data?.answer ?? "No answer was returned.") : String(body.error ?? "HAVEN AI is unavailable."));
    } catch { setAnswer("HAVEN AI is unavailable. Check the hotel records directly."); }
    finally { setBusy(false); }
  }

  return <div className="haven-ai-placement-preview" data-open={open} style={{ "--haven-ai-header-bottom": `${headerBottom}px`, ...(toggleTop === null ? {} : { "--haven-ai-toggle-top": `${toggleTop}px` }) } as CSSProperties}>
    {!(role === "admin" && module === "Dashboard") && <SummaryPeek key={`${role}:${module}`} role={role} module={module} state={displayState} recommendation={recommendation} factsCount={facts.length} analyzedAt={currentData?.analyzedAt} open={open} onOpen={() => { selectTab("recommendation"); changeOpen(true); }} />}
    <span id={`${panelId}-drag-help`} className="haven-ai-placement-drag-help">Drag vertically to move this button. Arrow keys also reposition it.</span>
    <button ref={toggleRef} type="button" className="haven-ai-placement-toggle" aria-label={open ? "Close HAVEN AI" : "Open HAVEN AI"} aria-describedby={`${panelId}-drag-help`} aria-controls={panelId} aria-expanded={open} {...dragHandlers} onClick={() => { if (consumeDragClick()) return; if (open) closePanel(); else changeOpen(true); }}><Sparkles size={18} aria-hidden="true" /><span>AI</span></button>
    {open && <aside id={panelId} className="haven-ai-placement-panel" role="dialog" aria-modal="false" aria-labelledby={`${panelId}-title`}>
      <header className="haven-ai-placement-header"><div><span className="haven-ai-placement-eyebrow">Hotel assistance</span><h2 id={`${panelId}-title`}>HAVEN AI</h2><p>{ROLE_NAMES[role] ?? role} · {module}</p></div><button ref={closeRef} type="button" className="haven-ai-placement-icon-button" aria-label="Close HAVEN AI" onClick={closePanel}><X size={18} aria-hidden="true" /></button></header>
      <div className="haven-ai-live-tabs" role="tablist" aria-label="HAVEN AI functions">
        {TABS.map((tab, index) => <button key={tab.id} ref={(node) => { tabRefs.current[index] = node; }} type="button" role="tab" id={`${panelId}-${tab.id}-tab`} aria-controls={`${panelId}-${tab.id}-panel`} aria-selected={activeTab === tab.id} tabIndex={activeTab === tab.id ? 0 : -1} onClick={() => selectTab(tab.id)} onKeyDown={(event) => onTabKeyDown(event, index)}>{tab.label}</button>)}
      </div>
      <div ref={(node) => { panelRefs.current[0] = node; }} id={`${panelId}-recommendation-panel`} className="haven-ai-placement-scroll haven-ai-live-tab-panel" role="tabpanel" aria-labelledby={`${panelId}-recommendation-tab`} tabIndex={0} hidden={activeTab !== "recommendation"}>
        <section className="haven-ai-live-brief" aria-label="AI recommendation">
          <div className="haven-ai-placement-block-head"><span className="haven-ai-placement-eyebrow">AI recommendation</span><span className={`haven-ai-placement-state haven-ai-placement-state-${displayState}`}>{VIEW_LABELS[displayState]}</span></div>
          <div className="haven-ai-live-status" data-state={displayState}>{displayState === "stale" || displayState === "unavailable" ? <AlertCircle size={20} aria-hidden="true" /> : <Sparkles size={20} aria-hidden="true" />}<div><small>Guidance status</small><strong>{VIEW_LABELS[displayState]}</strong></div></div>
          <h3>{recommendation ? state === "stale" ? "Older recommendation" : "Recommended action" : state === "loading" ? "Loading guidance" : "No recommendation yet"}</h3>
          {recommendation ? <p className="haven-ai-live-guidance">{recommendation}</p> : <p className="haven-ai-live-empty">{state === "loading" ? "Checking the available HAVEN facts and stored guidance." : state === "unavailable" ? "AI guidance is unavailable. Check the module record." : state === "stale" ? "Earlier analysis is outdated. Check current HAVEN records while guidance refreshes." : "No AI recommendation is stored for this module yet. Opening this page does not generate one."}</p>}
          {state === "stale" && <p className="haven-ai-live-caution">A source changed. Review current HAVEN facts before relying on older guidance.</p>}
          {loadError && <p className="haven-ai-live-caution">{loadError}</p>}
          {recommendation && <p className="haven-ai-placement-source">Analyzed {currentData?.analyzedAt ? new Date(currentData.analyzedAt).toLocaleString() : "previously"}</p>}
          {currentData?.persistence === "demo-process" && <p className="haven-ai-placement-source">Demo guidance is held in this server process and may reset.</p>}
        </section>
        <div className="haven-ai-live-path" role="group" aria-label="Guidance path">
          <div><Database size={17} aria-hidden="true" /><strong>HAVEN facts</strong><span>{facts.length} available</span></div>
          <div data-state={displayState}><Sparkles size={17} aria-hidden="true" /><strong>AI guidance</strong><span>{VIEW_LABELS[displayState]}</span></div>
          <div><UserRoundCheck size={17} aria-hidden="true" /><strong>Staff review</strong><span>In the module</span></div>
        </div>
        <section className="haven-ai-live-situation" aria-labelledby={`${panelId}-situation-title`}>
          <div className="haven-ai-live-section-head"><h3 id={`${panelId}-situation-title`}>Current HAVEN facts</h3><span>{facts.length} available</span></div>
          {facts.length ? <ul className="haven-ai-live-fact-preview">{facts.slice(0, 2).map((fact) => <li key={fact.id}><span>{fact.label}</span><strong>{fact.display}</strong></li>)}</ul> : <p className="haven-ai-live-no-facts">No scoped facts are available for this module. Open its records for the current state.</p>}
          <button type="button" className="haven-ai-live-text-button" onClick={() => selectTab("why", true)}>{recommendation ? "See why this guidance appears" : "Review available facts"} <span aria-hidden="true">→</span></button>
        </section>
      </div>
      <div ref={(node) => { panelRefs.current[1] = node; }} id={`${panelId}-why-panel`} className="haven-ai-placement-scroll haven-ai-live-tab-panel" role="tabpanel" aria-labelledby={`${panelId}-why-tab`} tabIndex={0} hidden={activeTab !== "why"}>
        <div className="haven-ai-live-intro"><h3>Why this?</h3><p>{recommendation ? "Review the scoped HAVEN facts available alongside this guidance. Confirm the underlying records before acting." : "There is no stored recommendation to explain yet. These are the facts available to this assistant."}</p></div>
        {supportingFacts.length > 0 && <section className="haven-ai-live-fact-details" aria-label="Facts supporting this recommendation"><div className="haven-ai-live-section-head"><h4>Supporting HAVEN facts</h4><span>{supportingFacts.length} used</span></div><ul>{supportingFacts.map((fact) => <li key={fact.id}><strong>{fact.label}</strong><span>{fact.display}</span><small>{fact.basis} · {fact.source}</small></li>)}</ul></section>}
        <section className="haven-ai-live-fact-details" aria-label="Current hotel facts">
          <div className="haven-ai-live-section-head"><h4>HAVEN facts</h4><span>{facts.length} available</span></div>
          {facts.length ? <ul>{facts.map((fact) => <li key={fact.id}><strong>{fact.label}</strong><span>{fact.display}</span><small>{fact.basis} · {fact.source}{fact.asOf ? ` · ${new Date(fact.asOf).toLocaleString()}` : ""}</small>{fact.note && <p>{fact.note}</p>}</li>)}</ul> : <p className="haven-ai-live-no-facts">No scoped facts are available for this module. Open its records for the current state.</p>}
        </section>
        <details className="haven-ai-placement-purpose"><summary>About this module’s AI help</summary><h4>{purpose}</h4><p>{description}</p></details>
      </div>
      <div ref={(node) => { panelRefs.current[2] = node; }} id={`${panelId}-ask-panel`} className="haven-ai-placement-scroll haven-ai-live-tab-panel" role="tabpanel" aria-labelledby={`${panelId}-ask-tab`} tabIndex={0} hidden={activeTab !== "ask"}>
        <div className="haven-ai-live-intro"><h3>Ask HAVEN AI</h3><p>Ask about this hotel task. HAVEN AI answers only after you send a question.</p></div>
        <div className="haven-ai-live-ask-context"><span className="haven-ai-placement-eyebrow">Current context</span><strong>{ROLE_NAMES[role] ?? role} · {module}</strong><p>{purpose}</p><small>Stored guidance: {VIEW_LABELS[displayState]}</small></div>
        <div className="haven-ai-placement-ask haven-ai-live-ask"><label htmlFor={`${panelId}-question`}>Question about this module</label><textarea id={`${panelId}-question`} value={question} onChange={(event) => setQuestion(event.target.value)} rows={4} maxLength={600} placeholder="What should I check for this hotel task? Do not include personal details." /><div className="haven-ai-live-prompts"><button type="button" onClick={() => setQuestion("What should I check next?")}>Next step</button><button type="button" onClick={() => setQuestion("What do the current HAVEN facts mean?")}>Explain facts</button></div><button type="button" className="haven-ai-placement-submit" onClick={() => void ask()} disabled={busy || !question.trim()}><MessageCircle size={16} aria-hidden="true" />{busy ? "Asking…" : "Send question"}</button>{answer && <p className="haven-ai-placement-answer" role="status">{answer}</p>}</div>
      </div>
      <p className="haven-ai-live-footer">AI guidance · Verify decisions in HAVEN. This assistant cannot approve or change records.</p>
    </aside>}
  </div>;
}
