"use client";

import { useId, useRef, useState, type FormEvent } from "react";
import { Check, ChevronRight } from "lucide-react";
import { DeskSheet } from "@/components/front-desk/desk-finance";
import { ServiceArt } from "@/components/shared/service-art";
import { fetchPublic, readResponse } from "@/lib/client-errors";
import { ERROR_COPY, userMessage } from "@/lib/errors";
import { servicePriority } from "@/lib/service-priority";
import { display } from "@/lib/request-workspace";
import type { RecordItem } from "@/lib/types";
import { useHotelResource } from "./hotel-operations-client";
import styles from "./staff-booking-dialog.module.css";
import "./guest-requests.css";

const teams = { front_desk: "Front Desk", housekeeping: "Housekeeping", maintenance: "Maintenance" };

function Stay({ item }: { item: RecordItem }) {
  return <span className="rq-stay">
    <strong>{item.room_number ? "Room " + item.room_number : "Room unassigned"} · {item.guest_name || "Guest"}</strong>
    <small>{[item.confirmation_number, item.check_in, item.status === "checked_in" ? "In house" : "Confirmed"].filter(Boolean).join(" · ")}</small>
  </span>;
}

/** Both the reservation detail and the queue send through the Front Desk workflow. */
export function RequestIntake({ preset, onClose, onSuccess }: {
  preset?: RecordItem;
  onClose: () => void;
  onSuccess: (department: string, id: string) => void;
}) {
  const id = useId();
  const feed = useHotelResource<RecordItem[]>(preset ? null : "/api/resources/reservations");
  const [stay, choose] = useState(preset);
  const [query, search] = useState("");
  const [team, route] = useState<keyof typeof teams>("front_desk");
  const [description, describe] = useState("");
  const [review, preview] = useState(false);
  const [discard, confirm] = useState(false);
  const [error, warn] = useState("");
  const [busy, save] = useState(false);
  const sending = useRef(false);
  const input = useRef<HTMLTextAreaElement>(null);
  const details = description.trim();
  const rating = servicePriority(details, team);
  const matching = stay ? [] : (feed.data ?? []).filter(row =>
    (row.status === "confirmed" || row.status === "checked_in") &&
    [row.guest_name, row.room_number, row.confirmation_number].join(" ").toLowerCase().includes(query.trim().toLowerCase()));
  const close = () => {
    if (sending.current) return;
    if (details && !discard) confirm(true);
    else onClose();
  };
  async function submit(event: FormEvent) {
    event.preventDefault();
    if (!stay || discard || sending.current) return;
    if (details.length < 3) {
      warn("Describe the request in at least 3 characters.");
      input.current?.focus();
      return;
    }
    if (!review) { preview(true); return; }
    sending.current = true;
    save(true);
    warn("");
    try {
      const res = await fetchPublic("/api/front-desk/reservations/" + encodeURIComponent(stay.id) + "/requests", {
        method: "POST", headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ department: team, description: details }),
      });
      const body = await readResponse(res);
      if (!res.ok || !body.data?.id) throw new Error(res.ok || body.outcome === "unknown" ? ERROR_COPY.unknown : body.error || "Unable to route request.");
      onSuccess(team, String(body.data.id));
    } catch (cause) {
      warn(userMessage(cause, "Unable to route request."));
    } finally {
      sending.current = false;
      save(false);
    }
  }

  return <DeskSheet title={review ? "Review request" : "New request"} busy={busy}
    className={styles.dialog + " " + styles.editor + " rq-sheet"} onClose={() => discard ? confirm(false) : close()} confirmDiscard={false}
    footer={<div className={styles.footer}>
      {discard && <span className={styles.discardPrompt} role="alert">Discard this request?</span>}
      <div className={styles.footerActions}>
        {discard ? <>
          <button type="button" className={styles.back} onClick={() => confirm(false)}>Keep editing</button>
          <button type="button" className={styles.discard} onClick={onClose}>Discard</button>
        </> : <>
          <button type="button" className={styles.back} disabled={busy} onClick={review ? () => { preview(false); warn(""); } : close}>{review ? "Edit" : "Cancel"}</button>
          {stay && <button className="btn desk-primary" disabled={busy} type="submit" form={id}>
            {busy ? "Sending…" : review ? "Send to " + teams[team] : "Review request"}
          </button>}
        </>}
      </div>
    </div>}>
    <form className={styles.form + " rq-intake"} onSubmit={submit} id={id}>
      {!stay ? <>
        <label className={styles.field}>Find a stay
          <input type="search" placeholder="Guest, room or booking reference" value={query} onChange={e => search(e.target.value)} />
        </label>
        {feed.error ? <div role="alert">{feed.error} <button type="button" className={styles.link} onClick={() => void feed.refresh()}>Retry</button></div>
          : feed.loading ? <p role="status">Loading stays…</p>
          : !matching.length ? <p role="status">No confirmed or in-house stays found.</p>
          : <div className="rq-matches">{matching.slice(0, 30).map(item =>
              <button key={item.id} type="button" onClick={() => choose(item)}><Stay item={item} /><ChevronRight size={16} /></button>)}
              {matching.length > 30 && <p>Search to narrow the list.</p>}
            </div>}
      </> : <>
        <div className="rq-between"><Stay item={stay} />
          {!preset && !review && <button type="button" className={styles.link} onClick={() => { choose(undefined); warn(""); }}>Change</button>}
        </div>
        {review ? <div className="rq-dispatch">
          <ServiceArt kind={details} />
          <div><strong>{teams[team]}</strong><p>{details}</p></div>
        </div> : <>
          <label className={styles.field}>Send to
            <select value={team} onChange={e => route(e.target.value as keyof typeof teams)}>
              {Object.entries(teams).map(([value, label]) => <option key={value} value={value}>{label}</option>)}
            </select>
          </label>
          <label className={styles.field}>What does the guest need?
            <textarea ref={input} rows={4} maxLength={1000} aria-required="true" value={description}
              onChange={e => { describe(e.target.value); warn(""); }} />
          </label>
        </>}
        {details.length >= 3 && <div className="rq-rating" role="status" data-alert={rating.priority !== "normal"}>
          <strong><Check size={15} /> {display(rating.priority)} priority</strong>
          <span>{rating.reason}</span>
        </div>}
        {error && <p role="alert">{error}</p>}
      </>}
    </form>
  </DeskSheet>;
}
