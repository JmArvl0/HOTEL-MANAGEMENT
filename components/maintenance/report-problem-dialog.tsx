"use client";

import { useRef, useState, type FormEvent } from "react";
import { Modal } from "@/components/ui/Modal";
import { RepairFields, repairPayload, type RepairDraft } from "./repair-fields";
import { assess } from "@/lib/repair-priority";
import { fetchPublic, readResponse } from "@/lib/client-errors";
import { userMessage } from "@/lib/errors";
import { namesRoom } from "@/lib/repairs";
import type { Role } from "@/lib/types";
import "@/components/manager/staff-task-dialog.css";
import "@/components/admin/haven-governance.css";
import "@/components/catalog/haven-services.css";
import "./haven-repairs.css";

const KINDS = [["Plumbing", "Water"], ["Electrical", "Lights or power"], ["Air conditioning", "Aircon"], ["General", "Something else"]] as const;
export type TaskReport = {category: string; description: string; priority: string; idempotencyKey: string; equipment:string; flags:string[]; photo?:string};
type Props = {
  role: Role; start?: "room" | "place"; onClose: () => void;
  onSaved?: (place: string,warning?:string) => void;
  lockedRoom?: string; title?:string; submitLabel?:string;
  onReport?: (report:TaskReport) => Promise<void> | void;
};

export function ReportProblemDialog({ role, start = "room", onClose, onSaved, lockedRoom, onReport, title="Report a problem", submitLabel="Send to Maintenance" }:Props) {
  const [draft,setDraft]=useState<RepairDraft>({});
  const [where, setWhere] = useState<"room" | "place">(start), [room, setRoom] = useState(lockedRoom ?? ""), [place, setPlace] = useState("");
  const [text, setText] = useState(""), [kind, setKind] = useState("General");
  const [tried, setTried] = useState(false), [busy, setBusy] = useState(false), [error, setError] = useState("");
  const form = useRef<HTMLFormElement>(null);
  // Trying the same report again reuses its key, so an unclear first try is never saved twice.
  const sent = useRef({ answer: "", key: "" });
  const inRoom = where === "room", number = room.trim().replace(/^room\s+/i, ""), name = place.trim();
  const badWhere = inRoom ? number ? "" : "Enter the room number." : !name ? "Enter the name of the place." : namesRoom(name) ? "This is a room. Choose A room above, so it can be blocked if needed." : "";
  const badText = text.trim().length < 3 ? "Write what is wrong first." : "";
  async function submit(event: FormEvent) {
    event.preventDefault(); setTried(true);
    if (busy || draft.busy) return;
    if (badWhere || badText) { form.current?.querySelector<HTMLElement>(badWhere ? "#rp-where" : "#rp-text")?.focus(); return; }
    const info=repairPayload(draft,text.trim(),kind);
    const level=assess({issue:text.trim(),key:info.equipment,flags:info.flags,role,inRoom}).priority;
    const report = { ...info, targetType: inRoom ? "room" : "facility", roomId: inRoom ? number : null, targetLabel: inRoom ? number : name, description: text.trim(), category: kind, priority: level };
    const answer = JSON.stringify(report);
    if (sent.current.answer !== answer) sent.current = { answer, key: crypto.randomUUID() };
    setBusy(true); setError("");
    try {
      if(onReport) {
        await onReport({...info,category:kind,description:text.trim(),priority:level,idempotencyKey:sent.current.key});
        return;
      }
      const response = await fetchPublic("/api/maintenance/orders", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ ...report, idempotencyKey: sent.current.key }) });
      const body = await readResponse(response);
      if (!response.ok) throw new Error(body.error);
      const saved=inRoom ? `Room ${number}` : name;
      if(typeof body.warning==="string") onSaved?.(saved,body.warning);
      else onSaved?.(saved);
    } catch (problem) { setError(userMessage(problem, "Not sent. Your report is kept here, so try again.")); setBusy(false); }
  }
  const pick = (label: string, choices: readonly (readonly [string, string])[], value: string, set: (value: string) => void) => <fieldset className="hs-field hr-pick" disabled={busy}><legend>{label}</legend><div>{choices.map(([key, title]) =>
    <label key={key}><input type="radio" name={`rp-${label}`} checked={value === key} onChange={() => set(key)} />{title}</label>)}</div></fieldset>;

  return <Modal isOpen onClose={() => { if (!busy) onClose(); }} title={title} description={lockedRoom ? `Room ${lockedRoom}` : undefined} className="staff-task-dialog ax-dialog hs-dialog rp-report"
    footer={<div className="staff-task-actions">
    <button type="button" className="btn btn-soft" disabled={busy} onClick={onClose}>Cancel</button><button type="submit" form="rp-form" className="btn btn-accent" disabled={busy||draft.busy}>{busy ? "Sending…" : submitLabel}</button></div>}>
    <form id="rp-form" ref={form} className="hs-form hr-form" noValidate onSubmit={event => void submit(event)}>
      {!lockedRoom && <>{pick("Where is it?", [["room", "A room"], ["place", "Another place"]], where, value => { setWhere(value as "room" | "place"); setTried(false); setError(""); })}
      <label className="hs-field">{inRoom ? "Room number" : "Name of the place"}
        <input id="rp-where" value={inRoom ? room : place} maxLength={inRoom ? 40 : 120} placeholder={inRoom ? "Example: 305" : "Example: Lobby"} autoComplete="off" disabled={busy} aria-invalid={tried && Boolean(badWhere) || undefined} aria-describedby="rp-where-error" onChange={event => (inRoom ? setRoom : setPlace)(event.target.value)} />
        {tried && badWhere && <span id="rp-where-error" role="alert">{badWhere}</span>}</label>
      </>}
      <RepairFields draft={draft} setDraft={setDraft} issue={text} setIssue={setText} role={role} inRoom={inRoom} setCategory={setKind} disabled={busy}>
      <label className="hs-field">What is wrong?
        <textarea id="rp-text" rows={2} maxLength={1000} placeholder={inRoom ? "Example: bathroom light does not turn on" : "Example: water on the floor near the entrance"} value={text} disabled={busy} aria-invalid={tried && Boolean(badText) || undefined} aria-describedby="rp-text-error" onChange={event => setText(event.target.value)} />
        {tried && badText && <span id="rp-text-error" role="alert">{badText}</span>}</label>
      </RepairFields>
      <details className="rp-category"><summary>Category · {KINDS.find(([k])=>k===kind)?.[1] || kind}</summary>
        {pick("What kind?", KINDS, kind, setKind)}
      </details>
      {error && <p className="hs-note hr-error" role="alert">{error}</p>}
    </form></Modal>;
}
