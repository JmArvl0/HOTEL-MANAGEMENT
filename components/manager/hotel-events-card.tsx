"use client";

import { useRef, useState, type FormEvent } from "react";
import { CalendarPlus, Pencil, Trash2 } from "lucide-react";
import { Modal } from "@/components/ui";
import { FormFieldError, focusFirstFormError, formFieldProps, type FormFieldErrors } from "@/components/ui/form-field-errors";
import { EVENT_TYPE_LABELS, EVENT_TYPES, type EventType, type HotelEvent } from "@/lib/analytics/events";
import { fetchPublic, readResponse } from "@/lib/client-errors";
import { userMessage } from "@/lib/errors";
import { ForecastCard, forecastPeriod } from "./forecast-workspace";
import type { HotelEventList } from "./use-hotel-events";
import styles from "./forecast-workspace.module.css";

const UPCOMING = 5;
type Draft = Omit<HotelEvent, "id" | "note"> & { id: string | null; note: string };
const year = (date: string) => date.slice(0, 4);

function EventForm({ draft, onDone, onCancel }: { draft: Draft; onDone: (message: string) => void; onCancel: () => void }) {
  const [value, setValue] = useState(draft);
  const [errors, setErrors] = useState<FormFieldErrors>({});
  const [message, setMessage] = useState("");
  const [saving, setSaving] = useState(false);
  const formRef = useRef<HTMLFormElement>(null);
  const set = (next: Partial<Draft>) => {
    setValue(current => ({ ...current, ...next }));
    setErrors(current => Object.fromEntries(Object.entries(current).filter(([field]) => !(field in next))));
  };

  async function save(event: FormEvent) {
    event.preventDefault();
    if (saving) return;
    const found: FormFieldErrors = {};
    if (value.name.trim().length < 2) found.name = "Enter a name.";
    if (!value.startDate) found.startDate = "Choose the first day.";
    if (!value.endDate) found.endDate = "Choose the last day.";
    else if (value.startDate && value.endDate < value.startDate) found.endDate = "The last day can’t be before the first day.";
    setErrors(found);
    setMessage("");
    if (Object.keys(found).length) {
      if (formRef.current) focusFirstFormError(formRef.current, found);
      return;
    }
    setSaving(true);
    try {
      const { id, ...body } = value;
      const response = await fetchPublic(id ? `/api/analytics/events/${id}` : "/api/analytics/events", {
        method: id ? "PATCH" : "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(body)
      });
      const result = await readResponse(response);
      if (response.ok) { onDone(`${value.name.trim()} was saved.`); return; }
      setErrors(result?.fieldErrors ?? result?.fields ?? {});
      setMessage(userMessage(result?.message ?? result?.error, "Unable to save this entry."));
    } catch (caught) {
      setMessage(userMessage(caught, "Unable to save this entry."));
    }
    setSaving(false);
  }

  return <form ref={formRef} className={styles.eventForm} onSubmit={save} noValidate>
    <h3>{draft.id ? "Edit entry" : "Add a holiday or event"}</h3>
    <label className="form-field"><span className="form-label">Name</span>
      <input className="form-input" name="name" maxLength={80} value={value.name} onChange={event => set({ name: event.target.value })} {...formFieldProps(errors, "name", "hotel-event")} autoFocus />
      <FormFieldError errors={errors} field="name" prefix="hotel-event" />
    </label>
    <label className="form-field"><span className="form-label">Type</span>
      <select className="form-input" name="type" value={value.type} onChange={event => set({ type: event.target.value as EventType })}>
        {EVENT_TYPES.map(type => <option key={type} value={type}>{EVENT_TYPE_LABELS[type]}</option>)}
      </select>
    </label>
    <div className={styles.eventDates}>
      <label className="form-field"><span className="form-label">First day</span>
        <input className="form-input" type="date" name="startDate" value={value.startDate} {...formFieldProps(errors, "startDate", "hotel-event")}
          onChange={event => set({ startDate: event.target.value, ...((!value.endDate || value.endDate === value.startDate) && { endDate: event.target.value }) })} />
        <FormFieldError errors={errors} field="startDate" prefix="hotel-event" />
      </label>
      <label className="form-field"><span className="form-label">Last day</span>
        <input className="form-input" type="date" name="endDate" min={value.startDate || undefined} value={value.endDate} {...formFieldProps(errors, "endDate", "hotel-event")}
          onChange={event => set({ endDate: event.target.value })} />
        <FormFieldError errors={errors} field="endDate" prefix="hotel-event" />
      </label>
    </div>
    <label className={styles.eventCheck}>
      <input type="checkbox" checked={value.confirmed} onChange={event => set({ confirmed: event.target.checked })} />
      <span>The date is official<small>Unofficial dates are shown but never change the forecast.</small></span>
    </label>
    <label className="form-field"><span className="form-label">Note (optional)</span>
      <input className="form-input" name="note" maxLength={200} value={value.note} onChange={event => set({ note: event.target.value })} />
    </label>
    {message && <p className="form-error" role="alert">{message}</p>}
    <div className={styles.eventActions}>
      <button type="button" className="btn btn-soft" onClick={onCancel} disabled={saving}>Cancel</button>
      <button type="submit" className="btn btn-accent" disabled={saving}>{saving ? "Saving…" : "Save"}</button>
    </div>
  </form>;
}

function EventsDialog({ list, today, onClose, onChanged }: { list: HotelEventList; today: string; onClose: () => void; onChanged: () => void }) {
  const [draft, setDraft] = useState<Draft | null>(null);
  const [removing, setRemoving] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [notice, setNotice] = useState<{ text: string; error: boolean } | null>(null);
  const [past, setPast] = useState(false);
  const shown = list.events.filter(event => past ? event.endDate < today : event.endDate >= today);

  function changed(text: string) {
    setDraft(null);
    setRemoving(null);
    setNotice({ text, error: false });
    onChanged();
  }

  async function remove(event: HotelEvent) {
    setBusy(true);
    try {
      const response = await fetchPublic(`/api/analytics/events/${event.id}`, { method: "DELETE" });
      const body = await readResponse(response);
      if (response.ok) changed(`${event.name} was removed.`);
      else setNotice({ text: userMessage(body?.message ?? body?.error, "Unable to remove this entry."), error: true });
    } catch (caught) {
      setNotice({ text: userMessage(caught, "Unable to remove this entry."), error: true });
    }
    setBusy(false);
  }

  return <Modal isOpen onClose={onClose} title="Holidays and events" description="These dates are marked on the occupancy forecast." size="md">
    {draft ? <EventForm draft={draft} onDone={changed} onCancel={() => setDraft(null)} /> : <div className={styles.eventManager}>
      {notice && <p className={notice.error ? "form-error" : styles.eventNotice} role={notice.error ? "alert" : "status"}>{notice.text}</p>}
      <div className={styles.eventToolbar}>
        <div role="group" aria-label="Which dates to show">
          <button type="button" className="btn btn-soft" aria-pressed={!past} onClick={() => setPast(false)}>Upcoming</button>
          <button type="button" className="btn btn-soft" aria-pressed={past} onClick={() => setPast(true)}>Past</button>
        </div>
        <button type="button" className="btn btn-accent" onClick={() => {
          setNotice(null);
          setDraft({ id: null, name: "", type: "local_event", startDate: "", endDate: "", confirmed: true, note: "" });
        }}><CalendarPlus size={16} aria-hidden="true" /> Add</button>
      </div>
      {shown.length === 0 && <p>{past ? "No past dates on the list." : "No upcoming dates on the list."}</p>}
      <ul>{shown.map(event => {
        const period = forecastPeriod(event.startDate, event.endDate);
        return <li key={event.id}>
          <div>
            <strong>{event.name}</strong>
            <span>{period}, {year(event.startDate)} · {EVENT_TYPE_LABELS[event.type]}</span>
            {!event.confirmed && <span className={styles.eventTag}>To confirm</span>}
            {event.note && <small>{event.note}</small>}
          </div>
          {removing === event.id ? <div className={styles.eventButtons}>
            <button type="button" className="btn btn-soft" onClick={() => setRemoving(null)} disabled={busy}>Keep</button>
            <button type="button" className="btn btn-accent danger-action" onClick={() => void remove(event)} disabled={busy}>{busy ? "Removing…" : "Remove"}</button>
          </div> : <div className={styles.eventButtons}>
            <button type="button" className="btn btn-soft" aria-label={`Edit ${event.name}, ${period}`} onClick={() => { setNotice(null); setDraft({ ...event, note: event.note ?? "" }); }}><Pencil size={16} aria-hidden="true" /></button>
            <button type="button" className="btn btn-soft" aria-label={`Remove ${event.name}, ${period}`} onClick={() => setRemoving(event.id)}><Trash2 size={16} aria-hidden="true" /></button>
          </div>}
        </li>;
      })}</ul>
    </div>}
  </Modal>;
}

export default function HotelEventsCard({ list, today, onChanged }: { list: HotelEventList; today: string; onChanged: () => void }) {
  const [open, setOpen] = useState(false);
  const upcoming = list.events.filter(event => event.endDate >= today).slice(0, UPCOMING);
  return <ForecastCard title="Holidays and events" description="Dates when demand may be higher.">
    {list.loading ? <p className={styles.description} role="status">Loading dates…</p>
      : list.failed ? <p className={styles.description}>The list is unavailable right now. The forecast still works.</p>
        : upcoming.length === 0 ? <p className={styles.description}>No upcoming dates on the list.</p>
          : <dl className={styles.facts}>{upcoming.map(event => <div key={event.id}>
            <dt>{event.name}{!event.confirmed && <> <span className={styles.eventTag}>To confirm</span></>}</dt>
            <dd>{forecastPeriod(event.startDate, event.endDate)}</dd>
          </div>)}</dl>}
    {!list.loading && !list.failed && <button type="button" className={styles.textButton} onClick={() => setOpen(true)}><Pencil size={15} aria-hidden="true" /> Edit holidays and events</button>}
    {open && <EventsDialog list={list} today={today} onClose={() => setOpen(false)} onChanged={onChanged} />}
  </ForecastCard>;
}
