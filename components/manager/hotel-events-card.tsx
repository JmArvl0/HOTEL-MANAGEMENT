"use client";

import { useId, useRef, useState, type FormEvent } from "react";
import { CalendarPlus, Pencil, Trash2 } from "lucide-react";
import { Modal } from "@/components/ui";
import { CompactCalendar } from "@/components/ui/compact-calendar";
import { ModalNote, SideTicket } from "@/components/ui/modal-parts";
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
const shortMonth = new Intl.DateTimeFormat("en-PH", { month: "short", timeZone: "UTC" });

function EventForm({ id: formId, value, onChange, onDone, onBusy }: { id: string; value: Draft; onChange: (next: Partial<Draft>) => void; onBusy: (busy: boolean) => void; onDone: (message: string) => void }) {
  const [errors, setErrors] = useState<FormFieldErrors>({});
  const [message, setMessage] = useState("");
  const [saving, setSaving] = useState(false);
  const formRef = useRef<HTMLFormElement>(null);
  const set = (next: Partial<Draft>) => {
    onChange(next);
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
    onBusy(true);
    try {
      const { id, ...body } = value;
      const response = await fetchPublic(id ? `/api/analytics/events/${id}` : "/api/analytics/events", {
        method: id ? "PATCH" : "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(body)
      });
      const result = await readResponse(response);
      if (response.ok) { onBusy(false); onDone(`${value.name.trim()} was saved.`); return; }
      setErrors(result?.fieldErrors ?? result?.fields ?? {});
      setMessage(userMessage(result?.message ?? result?.error, "Unable to save this entry."));
    } catch (caught) {
      setMessage(userMessage(caught, "Unable to save this entry."));
    }
    setSaving(false);
    onBusy(false);
  }

  return <form id={formId} ref={formRef} className={styles.eventForm} onSubmit={save} noValidate>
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
  </form>;
}

function EventsDialog({ list, today, onClose, onChanged }: { list: HotelEventList; today: string; onClose: () => void; onChanged: () => void }) {
  const [draft, setDraft] = useState<Draft | null>(null);
  const [removing, setRemoving] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [notice, setNotice] = useState<{ text: string; error: boolean } | null>(null);
  const [saving, setSaving] = useState(false);
  const formId = useId();
  const next = list.events.filter(event => event.endDate >= today).sort((a, b) => a.startDate.localeCompare(b.startDate))[0];
  const [month, setMonth] = useState((next && next.startDate > today ? next.startDate : today).slice(0, 7));
  /** A day with more than one entry. The list shows only that day until the month changes. */
  const [day, setDay] = useState("");
  const on = (date: string) => list.events.filter(event => event.startDate <= date && event.endDate >= date);
  const shown = (day ? on(day) : list.events.filter(event => event.startDate.slice(0, 7) <= month && event.endDate.slice(0, 7) >= month))
    .sort((a, b) => a.startDate.localeCompare(b.startDate));

  const edit = (event: HotelEvent) => { setNotice(null); setDraft({ ...event, note: event.note ?? "" }); };
  const add = (date = "") => { setNotice(null); setDraft({ id: null, name: "", type: "local_event", startDate: date, endDate: date, confirmed: true, note: "" }); };
  function pick(date: string) {
    const found = on(date);
    if (found.length > 1) setDay(date); else if (found.length) edit(found[0]); else add(date);
  }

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

  return <Modal isOpen onClose={onClose} title={!draft ? "Holidays and events" : draft.id ? "Edit entry" : "Add a holiday or event"}
    description={draft ? undefined : "Tap a day to add or edit. These dates are marked on the occupancy forecast."}
    aside={draft && <>
      <h3>On the occupancy forecast</h3>
      <SideTicket to={EVENT_TYPE_LABELS[draft.type]} level={draft.confirmed ? "Official" : "To confirm"} tone={draft.confirmed ? "ok" : "warn"} text={draft.name} empty="The name shows here"
        from={draft.startDate && draft.endDate >= draft.startDate ? `${forecastPeriod(draft.startDate, draft.endDate)}, ${year(draft.startDate)}` : "Choose the days"} />
      <p>{draft.confirmed ? "These days can change the forecast." : "Shown to staff, but it does not change the forecast."}</p>
    </>}
    footer={draft ? <div className="btn-row">
      <button type="button" className="btn btn-soft" onClick={() => setDraft(null)} disabled={saving}>Cancel</button>
      <button type="submit" form={formId} className="btn btn-accent" disabled={saving}>{saving ? "Saving…" : "Save"}</button>
    </div> : <button type="button" className="btn btn-accent" onClick={() => add()}><CalendarPlus size={16} aria-hidden="true" /> Add a date</button>}>
    {draft ? <EventForm id={formId} value={draft} onChange={next => setDraft(current => current && { ...current, ...next })} onDone={changed} onBusy={setSaving} /> : <div className={styles.eventManager}>
      {notice && <ModalNote tone={notice.error ? "bad" : "ok"} role={notice.error ? "alert" : "status"}>{notice.text}</ModalNote>}
      <div className={styles.eventMonth}>
        <CompactCalendar month={month} onMonth={value => { setMonth(value); setDay(""); }} onPick={pick} start={day} end="" today={today}
          nightInfo={date => {
            const found = on(date);
            return { full: false, label: found.map(event => `, ${event.name}`).join(""),
              text: found.length > 0 && <i data-unconfirmed={found.every(event => !event.confirmed) || undefined} /> };
          }} />
      </div>
      {day && <button type="button" className={styles.textButton} onClick={() => setDay("")}>Show the whole month</button>}
      {shown.length === 0 && <p className={styles.eventEmpty}>No dates this month. {next && next.startDate.slice(0, 7) !== month
        && <button type="button" className={styles.textButton} onClick={() => setMonth(next.startDate.slice(0, 7))}>Next: {next.name}, {forecastPeriod(next.startDate, next.endDate)}</button>}</p>}
      <ul>{shown.map(event => {
        const period = forecastPeriod(event.startDate, event.endDate);
        return <li key={event.id}>
          <div className={styles.eventDay} aria-hidden="true"><small>{shortMonth.format(Date.parse(event.startDate))}</small><b>{Number(event.startDate.slice(8))}</b></div>
          <div className={styles.eventInfo}>
            <strong>{event.name}</strong>
            <span>{period}, {year(event.startDate)} · {EVENT_TYPE_LABELS[event.type]}</span>
            {!event.confirmed && <span className={styles.eventTag}>To confirm</span>}
            {event.note && <small>{event.note}</small>}
          </div>
          {removing === event.id ? <div className={styles.eventButtons}>
            <button type="button" className="btn btn-soft" onClick={() => setRemoving(null)} disabled={busy}>Keep</button>
            <button type="button" className="btn btn-accent danger-action" onClick={() => void remove(event)} disabled={busy}>{busy ? "Removing…" : "Remove"}</button>
          </div> : <div className={styles.eventButtons}>
            <button type="button" className="btn btn-soft" aria-label={`Edit ${event.name}, ${period}`} onClick={() => edit(event)}><Pencil size={16} aria-hidden="true" /></button>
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
