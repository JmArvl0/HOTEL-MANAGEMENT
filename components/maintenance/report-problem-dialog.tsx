"use client";

import { useRef, useState, type FormEvent } from "react";
import { Modal } from "@/components/ui/Modal";
import { SideTicket } from "@/components/ui/modal-parts";
import { fetchPublic, readResponse } from "@/lib/client-errors";
import { userMessage } from "@/lib/errors";
import { namesRoom } from "@/lib/repairs";
import type { Role } from "@/lib/types";
import "@/components/manager/staff-task-dialog.css";
import "@/components/admin/haven-governance.css";
import "@/components/catalog/haven-services.css";
import "./haven-repairs.css";

const KINDS = [["Plumbing", "Water"], ["Electrical", "Lights or power"], ["Air conditioning", "Aircon"], ["General", "Something else"]] as const;
const LEVELS = [["low", "Low"], ["normal", "Normal"], ["high", "High"], ["urgent", "Urgent"], ["critical", "Critical"]] as const;

/** Reports a problem in a room or in another place, such as the lobby. Only a room report can block a room. */
export function ReportProblemDialog({ role, start = "room", onClose, onSaved }: { role: Role; start?: "room" | "place"; onClose: () => void; onSaved: (place: string) => void }) {
  const [where, setWhere] = useState<"room" | "place">(start), [room, setRoom] = useState(""), [place, setPlace] = useState("");
  const [text, setText] = useState(""), [kind, setKind] = useState("General"), [level, setLevel] = useState("normal");
  const [tried, setTried] = useState(false), [busy, setBusy] = useState(false), [error, setError] = useState("");
  const form = useRef<HTMLFormElement>(null);
  // Trying the same report again reuses its key, so an unclear first try is never saved twice.
  const sent = useRef({ answer: "", key: "" });
  const inRoom = where === "room", number = room.trim().replace(/^room\s+/i, ""), name = place.trim();
  const badWhere = inRoom ? number ? "" : "Enter the room number." : !name ? "Enter the name of the place." : namesRoom(name) ? "This is a room. Choose A room above, so it can be blocked if needed." : "";
  const badText = text.trim().length < 3 ? "Write what is wrong first." : "";
  // Maintenance grades its own work in five steps. Everyone else says how soon it is needed.
  const levels = role === "maintenance" ? LEVELS : LEVELS.slice(1, 4);

  async function submit(event: FormEvent) {
    event.preventDefault(); setTried(true);
    if (busy) return;
    if (badWhere || badText) { form.current?.querySelector<HTMLElement>(badWhere ? "#rp-where" : "#rp-text")?.focus(); return; }
    const report = { targetType: inRoom ? "room" : "facility", roomId: inRoom ? number : null, targetLabel: inRoom ? number : name, description: text.trim(), category: kind, priority: level };
    const answer = JSON.stringify(report);
    if (sent.current.answer !== answer) sent.current = { answer, key: crypto.randomUUID() };
    setBusy(true); setError("");
    try {
      const response = await fetchPublic("/api/maintenance/orders", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ ...report, idempotencyKey: sent.current.key }) });
      const body = await readResponse(response);
      if (!response.ok) throw new Error(body.error);
      onSaved(inRoom ? `Room ${number}` : name);
    } catch (problem) { setError(userMessage(problem, "Not sent. Your report is kept here, so try again.")); setBusy(false); }
  }
  const pick = (label: string, choices: readonly (readonly [string, string])[], value: string, set: (value: string) => void) => <fieldset className="hs-field hr-pick" disabled={busy}><legend>{label}</legend><div>{choices.map(([key, title]) =>
    <label key={key}><input type="radio" name={`rp-${label}`} checked={value === key} onChange={() => set(key)} />{title}</label>)}</div></fieldset>;

  return <Modal isOpen onClose={() => { if (!busy) onClose(); }} title="Report a problem" className="staff-task-dialog ax-dialog hs-dialog"
    aside={<>
      <h3>What Maintenance will see</h3>
      <SideTicket to="Maintenance" level={levels.find(([key]) => key === level)?.[1] ?? level} tone={["urgent", "critical"].includes(level) ? "bad" : level === "high" ? "warn" : "ok"}
        text={text.trim()} empty="Write what is wrong" from={(inRoom ? number && `Room ${number}` : name) || "No place yet"} />
      <p role="status" data-tone={["high", "urgent", "critical"].includes(level) ? "warn" : undefined}>{!["high", "urgent", "critical"].includes(level) ? inRoom ? "The room is not blocked." : "It joins the Maintenance list." : inRoom ? "The room is blocked right away, until Maintenance fixes it or says it can be used." : "Maintenance sees this as serious. It does not block any room."}</p>
    </>}
    footer={<div className="staff-task-actions">
    <button type="button" className="btn btn-soft" disabled={busy} onClick={onClose}>Cancel</button><button type="submit" form="rp-form" className="btn btn-accent" disabled={busy}>{busy ? "Sending…" : "Send to Maintenance"}</button></div>}>
    <form id="rp-form" ref={form} className="hs-form hr-form" noValidate onSubmit={event => void submit(event)}>
      {pick("Where is it?", [["room", "A room"], ["place", "Another place"]], where, value => { setWhere(value as "room" | "place"); setTried(false); setError(""); })}
      <label className="hs-field">{inRoom ? "Room number" : "Name of the place"}
        <input id="rp-where" value={inRoom ? room : place} maxLength={inRoom ? 40 : 120} placeholder={inRoom ? "Example: 305" : "Example: Lobby"} autoComplete="off" disabled={busy} aria-invalid={tried && Boolean(badWhere) || undefined} aria-describedby="rp-where-error" onChange={event => (inRoom ? setRoom : setPlace)(event.target.value)} />
        {tried && badWhere && <span id="rp-where-error" role="alert">{badWhere}</span>}</label>
      <label className="hs-field">What is wrong?
        <textarea id="rp-text" rows={3} maxLength={1000} placeholder={inRoom ? "Example: bathroom light does not turn on" : "Example: water on the floor near the entrance"} value={text} disabled={busy} aria-invalid={tried && Boolean(badText) || undefined} aria-describedby="rp-text-error" onChange={event => setText(event.target.value)} />
        {tried && badText && <span id="rp-text-error" role="alert">{badText}</span>}</label>
      {pick("What kind?", KINDS, kind, setKind)}
      {pick("Priority", levels, level, setLevel)}
      {error && <p className="hs-note hr-error" role="alert">{error}</p>}
    </form></Modal>;
}
