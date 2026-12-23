"use client";

import { useRef, useState } from "react";
import { ChevronRight, RefreshCw, Unlink } from "lucide-react";
import { AskDialog, AskForm } from "@/components/haven-ai/ask-dialog";
import { dayOf, FigureDialog, NOT_CHECKED, shown, timeOf, WHEN } from "@/components/haven-ai/figure-dialog";
import { useAsk, useRead, useSuggestions } from "@/components/haven-ai/use-haven-ai";
import { canOpenSection, NAV_ITEMS, type Section } from "@/config/role-navigation";
import { buildFigures, chooseLead, PLACE_SECTION, type Figure, type Forecasts, type Overview, type Place, type When } from "@/lib/ai/hotel-figures";
import { shiftDate } from "@/lib/analytics/types";
import "@/components/manager/staff-inbox.css";
import "@/components/manager/staff-task-dialog.css";
import "@/components/access/access.css";
import "@/components/admin/haven-governance.css";
import "@/components/catalog/haven-services.css";
import "@/components/maintenance/haven-repairs.css";
import "@/components/folios/haven-folios.css";
import "./haven-ai.css";

const QUESTIONS = ["What should we prepare for tomorrow?", "What is open right now?", "Will any supplies run out?", "How full are we tomorrow?"];
/** The page a suggestion may open, and the live figure to show beside it. Any other tag opens nothing. */
const QUEUE_FIGURE: Record<string, string> = { housekeeping_tasks: "cleaning", maintenance_orders: "repairs", inventory: "supplies", guest_requests: "requests", transportation: "rides", approvals: "approvals" };
const KEYS: [string, string][] = [["bad", "Act now"], ["warn", "Decide or plan"], ["plan", "Forecast"], ["ok", "On record"]];
const placeName = (place: Place) => NAV_ITEMS.find(item => item.section === PLACE_SECTION[place])!.label;
const day = (date: string, weekday = true) => new Date(`${date}T00:00:00Z`).toLocaleDateString("en-US", { ...(weekday && { weekday: "short" }), month: "short", day: "numeric", timeZone: "UTC" });
const listed = (names: string[]) => new Intl.ListFormat("en").format(names.map((name, index) => index ? name.toLowerCase() : name));

function Tile({ figure, onOpen }: { figure: Figure; onOpen: () => void }) {
  const reading = figure.state === "read" ? figure.reading : undefined, say = reading?.say ?? (figure.state === "failed" ? NOT_CHECKED : "Checking");
  return <button type="button" data-key={reading?.tone ?? (figure.state === "failed" ? "gone" : "ok")} data-figure={figure.id} aria-label={[figure.label, ...(reading && reading.value !== null ? [shown(reading.value)] : []), say, ...(figure.forecast && reading ? ["forecast"] : [])].join(", ")} onClick={onOpen}>
    <b data-long={reading && shown(reading.value).length > 3 || undefined}>{reading ? shown(reading.value) : figure.state === "failed" && <Unlink size={20} aria-hidden />}</b><span>{figure.label}{figure.forecast && reading?.tone === "warn" && ", forecast"}</span><strong>{say}</strong></button>;
}

/** HAVEN AI: live figures by day, AI suggestions beside them, and questions. Everything here only reads. */
export default function HavenAi({ allowed, onOpen }: { allowed: readonly Section[]; onOpen: (place: Place) => void }) {
  const [revision, setRevision] = useState(0);
  const overview = useRead<Overview>("/api/staff/command-center", revision), forecasts = useRead<Forecasts>("/api/analytics/insights", revision);
  const suggestions = useSuggestions(), ask = useAsk();
  const [view, setView] = useState<{ kind: "ask" } | { kind: "figure"; id: string; fromAsk?: boolean }>();
  const opener = useRef<HTMLElement>(null);

  const busy = overview.busy || forecasts.busy, figures = buildFigures(overview.read, forecasts.read), lead = chooseLead(figures);
  const failed = figures.filter(figure => figure.state === "failed"), loading = figures.some(figure => figure.state === "loading");
  const oldest = figures.flatMap(figure => figure.state === "read" ? [figure.reading.at] : []).sort()[0];
  const again = () => setRevision(n => n + 1);
  // The only way out of this page. A page this role cannot open gets no button.
  const openPlace = (place: Place) => canOpenSection(allowed, PLACE_SECTION[place]) ? { name: placeName(place), go: () => onOpen(place) } : undefined;
  function show(next: NonNullable<typeof view>) { if (!view) opener.current = document.activeElement as HTMLElement; setView(next); }
  const showFigure = (id: string, fromAsk?: boolean) => () => show({ kind: "figure", id, fromAsk });
  const send = (question: string) => { if (ask.ask(question)) show({ kind: "ask" }); };

  const today = overview.read?.data?.today ?? forecasts.read?.data?.occupancy.today;
  const dates: Record<When, string> = { now: "Live records", today: today ? day(today) : "", tomorrow: today ? day(shiftDate(today, 1)) : "", soon: today ? `${day(today, false)} to ${day(shiftDate(today, 2), false)}` : "" };
  const checked = busy ? "Checking the hotel's records" : !failed.length ? `Everything checked at ${timeOf(oldest)}` : failed.length === figures.length ? "No figure could be checked" : `${failed.length === 1 ? failed[0].label : `${failed.length} figures`} could not be checked. The rest was checked at ${timeOf(oldest)}.`;
  const goLead = lead.kind === "act" ? openPlace(lead.figure.place) : undefined;
  const refresh = <button type="button" className="si-button" disabled={busy} onClick={again}><RefreshCw size={15} aria-hidden />Check again</button>;
  const { saved } = suggestions, figure = view?.kind === "figure" ? figures.find(({ id }) => id === view.id) : undefined;

  return <section className="si-workspace gv hs hr hf ha" aria-label="HAVEN AI">
    <header className="si-title"><div><h1>HAVEN AI</h1><p className="gv-muted" role="status">{checked}</p></div><div className="si-options">{refresh}</div></header>
    <div className="hs-panel">
      <section className="gv-hero hr-hero" aria-label="Look at this first" data-clear={lead.kind === "clear" || lead.kind === "loading" || undefined}>
        {lead.kind === "act" ? <><span className="hr-room" aria-hidden="true">{shown(lead.count)}</span><div><p className="hr-headline">{lead.headline}</p><p>{lead.detail}{lead.missed.length > 0 && ` ${listed(lead.missed)} could not be checked, so look there too.`}</p></div>
          {goLead && <button type="button" className="si-button" onClick={goLead.go}>Open {goLead.name}</button>}</>
          : lead.kind === "unsure" ? <><span className="hr-room" aria-hidden="true"><Unlink size={28} /></span><div><p className="hr-headline">{lead.all ? "The hotel's figures could not be checked" : `${listed(lead.missed)} could not be checked`}</p><p>{lead.all ? "This does not mean all is clear. Try again, or open each page yourself." : "Nothing else needs action right now. Look there yourself, or try again."}</p></div>{refresh}</>
            : <div><p className="hr-headline">{lead.kind === "clear" ? "Nothing needs action right now" : "Checking what needs action"}</p><p>{lead.kind === "clear" ? lead.detail : "This takes a moment."}</p></div>}
      </section>

      <section className="si-box hr-map hf-map" aria-label="The hotel by day" aria-busy={loading}><header><h2>The hotel by day</h2><p className="gv-muted">Open any figure to see where it comes from</p></header>
        <ul>{(Object.keys(WHEN) as When[]).map(when => <li key={when}><div className="hr-floor"><strong>{WHEN[when]}</strong><small>{dates[when]}</small></div>
          <div className="hf-tiles">{figures.filter(item => item.when === when).map(item => <Tile key={item.id} figure={item} onOpen={showFigure(item.id)} />)}</div></li>)}</ul>
        <ul className="hr-key" aria-label="Colors">{[...KEYS, ...(failed.length ? [["gone", NOT_CHECKED]] : [])].map(([key, name]) => <li key={key} data-key={key}>{name}</li>)}</ul></section>

      <section className="si-box hs-list hr-list" aria-label="Suggestions from AI"><header><div><h2>Suggestions from AI</h2><p className="gv-muted" role="status">{suggestions.busy ? "Writing suggestions" : saved ? `Written at ${timeOf(saved.at)} on ${dayOf(saved.at)} from the figures at that time` : "Not available"}</p></div>
        {saved && <button type="button" className="si-button" disabled={suggestions.busy} onClick={suggestions.write}>Write again</button>}</header>
        {suggestions.problem && !suggestions.busy && <div className="ha-off" role="alert"><p><strong>{saved ? "New suggestions could not be written." : "Suggestions could not be written."}</strong> {suggestions.problem} The figures above do not need AI.</p>{!saved && <button type="button" className="si-button" onClick={suggestions.write}>Try again</button>}</div>}
        {saved && <><ol>{saved.brief.priority_actions.map((action, index) => {
          const beside = figures.find(({ id }) => id === QUEUE_FIGURE[action.queue ?? ""]), place = beside && openPlace(beside.place);
          return <li key={index} className="hr-row"><span className="hr-place" aria-hidden="true">{index + 1}</span><div className="gv-name"><strong>{action.action}</strong><small>{action.rationale}</small></div>
            {beside && <button type="button" className="ha-now" onClick={showFigure(beside.id)}>Now: {beside.state === "read" ? beside.reading.now : beside.state === "failed" ? "could not be checked" : "checking"}<ChevronRight size={15} aria-hidden /></button>}
            {place && <button type="button" className="si-button" onClick={place.go}>Open {place.name}</button>}</li>; })}</ol>
          <details className="ha-note"><summary>Read the full note</summary><p>{saved.brief.summary}</p>
            {saved.brief.warnings.length > 0 && <><h3>Watch for</h3><ul>{saved.brief.warnings.map((warning, index) => <li key={index}>{warning}</li>)}</ul></>}
            {saved.brief.prediction_explanations.length > 0 && <><h3>About the forecasts</h3><ul>{saved.brief.prediction_explanations.map((note, index) => <li key={index}><b>{note.label}:</b> {note.text}</li>)}</ul></>}</details></>}
        {!saved && suggestions.busy && <p className="ha-off gv-muted">This can take a few seconds. The figures above are ready to use.</p>}</section>

      <section className="si-box ha-card" aria-label="Ask HAVEN"><AskForm id="ai-question" ask={ask} send={send} />
        <div className="ha-chips">{QUESTIONS.map(question => <button type="button" key={question} disabled={Boolean(ask.pending)} onClick={() => send(question)}>{question}</button>)}</div>
        <footer><p className="gv-muted">Suggestions and answers are written by AI, which cannot change anything. Verify important decisions using HAVEN records.</p>{(ask.answers.length > 0 || ask.pending) && <button type="button" className="si-button" onClick={() => show({ kind: "ask" })}>{ask.answers.length ? `See ${ask.answers.length === 1 ? "your answer" : `${ask.answers.length} answers`}` : "See your question"}</button>}</footer></section>
    </div>
    {view?.kind === "ask" && <AskDialog ask={ask} opener={opener} openFigure={id => showFigure(id, true)()} onClose={() => setView(undefined)} />}
    {figure && <FigureDialog figure={figure} busy={busy} retry={again} open={openPlace(figure.place)} back={view?.kind === "figure" && view.fromAsk ? () => setView({ kind: "ask" }) : undefined} opener={opener} onClose={() => setView(undefined)} />}
  </section>;
}
