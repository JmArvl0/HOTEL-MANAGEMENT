"use client";

import { useRef, useState } from "react";
import {
  Accessibility, ArrowRight, Ban, Check, ChevronDown, ChevronRight, Clock3, Crown, DoorOpen, Flag,
  HandHeart, LockKeyhole, Plus, RefreshCw, ShieldAlert, ShieldCheck, Trash2,
} from "lucide-react";
import { Modal } from "@/components/ui/Modal";
import { formatHotelDateTime, formatStayDate, HOTEL_TIME_ZONE } from "@/lib/format";
import type { GuestOperationalFlag, GuestOperationalFlags, ReservationDnrFlag } from "@/lib/guest-flags";
import type { RecordItem, Role } from "@/lib/types";
import { FlagChange, ManagementNote, expiryLabel, flagLabel, purposes, type Exception } from "./guest-flag-change";
import { useHotelResource } from "./hotel-operations-client";
import css from "./guest-flags.module.css";

const icons = { vip: Crown, security_alert: ShieldAlert, do_not_rent: Ban, special_handling: HandHeart, accessibility: Accessibility };
const shortDate = new Intl.DateTimeFormat("en-GB", { day: "numeric", month: "short", year: "numeric", timeZone: HOTEL_TIME_ZONE });
const stayLabel = (stay: RecordItem) => String(stay.confirmation_number || stay.id);
const stayStatus = (status: string) => ({ pending: "Pending", confirmed: "Confirmed", checked_in: "Checked in" })[status] || status.replaceAll("_", " ");

function KeySleeve({ type }: { type: GuestOperationalFlag["flagType"] }) {
  const Icon = icons[type];
  return <svg className={css.sleeve} viewBox="0 0 156 114" fill="none" aria-hidden>
    <g transform="rotate(10 103 57)">
      <rect x="61" y="15" width="76" height="88" rx="8" fill="#f2cf9a" stroke="#234846" strokeWidth="2" />
      <path d="M69 30h59M69 36h59M69 42h59M69 48h59M69 54h59M69 60h59M69 66h59M69 72h59M69 78h59" stroke="#bf945e" strokeWidth="1.5" />
    </g>
    <g transform="rotate(-10 79 58)">
      <rect x="24" y="19" width="102" height="72" rx="9" fill="#fff9ef" stroke="#153c3b" strokeWidth="2.1" />
      <path d="M25 36h100" stroke="#175951" strokeWidth="12" />
      <path d="M36 58h26M36 65h18M36 72h23" stroke="#356761" strokeWidth="3" strokeLinecap="round" />
      <rect x="76" y="50" width="37" height="31" rx="5" fill="var(--flag-tint)" />
      <Icon x="84" y="55" width="21" height="21" color="var(--flag-tone)" strokeWidth="2.1" />
    </g>
    <path d="M18 96H7M146 35h7M29 13l-5-7" stroke="#8da69d" strokeWidth="2" strokeLinecap="round" />
  </svg>;
}

function Refresh({ label, disabled, refresh }: { label: string; disabled: boolean; refresh: () => void }) {
  return <button className={css.iconButton} aria-label={label} title={label} type="button" disabled={disabled} onClick={refresh}>
    <RefreshCw size={16} aria-hidden />
  </button>;
}

type DnrProps = {
  reservationId: string; reference?: string; status?: string; restriction?: GuestOperationalFlag;
};

export function ReservationDnrOverridePanel(props: DnrProps) {
  return <DnrReview key={[props.reservationId, props.status, props.restriction?.id, props.restriction?.version].join("/")} {...props} />;
}

function DnrReview({ reservationId, reference = reservationId, status, restriction }: DnrProps) {
  const url = "/api/staff/reservations/" + encodeURIComponent(reservationId) + "/flag-overrides";
  const { data, error, loading, refresh } = useHotelResource<{ items: ReservationDnrFlag[] }>(url);
  const [selected, select] = useState<string>();
  const [change, edit] = useState<"approve" | Exception>();
  const [notice, say] = useState("");
  const rows = (data?.items ?? []).filter(row => !restriction ||
    (row.flagId === restriction.id && row.flagVersion === restriction.version));
  const row = rows.find(item => item.flagId === selected);
  const context = reference + (status ? " · " + stayStatus(status) : "");
  const allowed: Exception["purpose"][] = [];
  if (status === "checked_in" || status === "confirmed") allowed.push("check_in");
  if (status === "pending" || status === "confirmed") allowed.push("booking");
  const choices = allowed.filter(purpose => !row?.overrides.some(item => item.purpose === purpose));
  const reload = () => { say(""); void refresh(); };
  const feedback = <>
    {notice && <p className={css.notice} role="status">{notice}</p>}
    {error && <p className={css.error} role="alert">{error}</p>}
    {loading && <small role="status">Checking restrictions…</small>}
  </>;

  return <section className={css.surface + " " + css.bound} aria-label="Do Not Rent reservation review">
    <div className={css.spread}>
      {restriction ? <span className={css.meta}><DoorOpen aria-hidden size={16} />{context}</span>
        : <h3><ShieldCheck aria-hidden size={18} />Do Not Rent review</h3>}
      <Refresh label="Refresh flag review" disabled={loading} refresh={reload} />
    </div>
    {!row && feedback}
    {!loading && !error && rows.length === 0 &&
      <p>{restriction ? "This flag is unavailable for this stay. Refresh guest flags." : "No active Do Not Rent restrictions."}</p>}
    {rows.map(item => <div key={item.flagId} className={css.binding}>
      {!restriction && <strong>{item.guestName} · Do Not Rent</strong>}
      {!error && !loading && (item.overrides.length ? item.overrides.map(ex =>
        <p key={ex.id}>{purposes[ex.purpose]} exception · {expiryLabel(ex.expiresAt)}</p>) : <p>No active exception for this stay.</p>)}
      <button className={css.action} type="button" aria-haspopup="dialog" disabled={!!error || loading}
        onClick={() => { select(item.flagId); say(""); }}><ShieldCheck aria-hidden size={17} />Review exceptions</button>
    </div>)}
    {row && <Modal isOpen title="Do Not Rent review" description={row.guestName + " · " + context}
      onClose={() => select(undefined)} footer={<>
        <button type="button" className="btn btn-soft" onClick={() => select(undefined)}>Done</button>
        {choices.length > 0 && <button type="button" className="btn btn-accent" disabled={!!error || loading} onClick={() => edit("approve")}>
          <Plus size={16} aria-hidden />Add exception
        </button>}
      </>}>
      <div className={css.surface + " " + css.stack}>
        {feedback}
        {error && <button type="button" className="btn btn-soft" disabled={loading} onClick={reload}>Retry review</button>}
        <div><strong>Front Desk</strong><p>{row.instructions || "No instructions recorded."}</p></div>
        {row.restrictedNote && <ManagementNote note={row.restrictedNote} />}
        {!loading && !error && <div className={css.stack}>
          <strong>Active exceptions</strong>
          {row.overrides.length ? row.overrides.map(item => <div key={item.id} className={css.spread}>
            <div><strong>{purposes[item.purpose]}</strong><small>{expiryLabel(item.expiresAt)}</small></div>
            <button type="button" className="btn btn-soft" onClick={() => edit(item)}>Revoke</button>
          </div>) : <p>No active exceptions.</p>}
          {!allowed.length && <p>This reservation status doesn’t allow new exceptions.</p>}
        </div>}
      </div>
      {change && <FlagChange change={change === "approve" ? { kind: "approve", flag: row, choices } : { kind: "withdraw", item: change }}
        subject={row.guestName + " · " + context} url={url} close={() => edit(undefined)}
        saved={message => { edit(undefined); say(message); void refresh(); }} />}
    </Modal>}
  </section>;
}

type Props = {
  guestId: string; role: Role; guestName: string; stays: RecordItem[]; featuredId?: string;
  onChanged?: () => void; onViewReservation: (id: string) => void;
};

export default function GuestFlagsPanel({ guestId, guestName, role, stays, featuredId, onChanged, onViewReservation }: Props) {
  const url = "/api/staff/guests/" + encodeURIComponent(guestId) + "/flags";
  const { data, error, loading, refresh } = useHotelResource<GuestOperationalFlags>(url);
  const [selected, select] = useState<string>();
  const [stayId, chooseStay] = useState(featuredId);
  const [dialog, open] = useState<"add" | "detail" | "revoke" | "stay">();
  const [notice, say] = useState("");
  const inspector = useRef<HTMLDivElement>(null);
  const canManage = (role === "manager" || role === "owner") && data?.mayManage === true;
  const rows = data?.items ?? [];
  const current = rows.find(row => row.id === selected) ?? rows[0];
  const active = stays.filter(item => ["checked_in", "confirmed", "pending"].includes(String(item.status)));
  const stay = active.find(item => item.id === stayId) ?? active[0];
  const disabled = loading || !!error;
  const detail = current && <div className={css.detail} key={current.id} data-flag={current.flagType}>
    <div className={css.banner}>
      <div>
        <span className={css.badge}><Flag aria-hidden size={14} />Active flag</span>
        <h4>{flagLabel(current.flagType)}</h4>
        <span className={css.meta}><Clock3 aria-hidden size={15} />{expiryLabel(current.expiresAt)}</span>
      </div>
      <KeySleeve type={current.flagType} />
    </div>
    <div className={css.body}>
      <div><span className={css.eyebrow}>Front Desk</span><p>{current.instructions || "No instructions recorded."}</p></div>
      {canManage && current.restrictedNote && <ManagementNote note={current.restrictedNote} />}
      {current.flagType === "do_not_rent" && (canManage
        ? stay && !disabled ? <ReservationDnrOverridePanel reservationId={stay.id} reference={stayLabel(stay)}
          status={String(stay.status)} restriction={current} /> : !stay && <small>No active or upcoming reservation.</small>
        : <span className={css.meta}><LockKeyhole size={16} aria-hidden />Only a Manager or Owner can review exceptions.</span>)}
      {dialog === "detail" ? <div className={css.spread}>
        <small>Added {formatHotelDateTime(current.createdAt)} PHT</small>
        {canManage && <button type="button" className="btn btn-soft" disabled={disabled} onClick={() => open("revoke")}>
          <Trash2 aria-hidden size={16} />Revoke flag
        </button>}
      </div> : <button type="button" className={css.link} aria-haspopup="dialog" onClick={() => open("detail")}>
        Flag details<ArrowRight aria-hidden size={16} />
      </button>}
    </div>
  </div>;

  return <section className={css.surface + " " + css.desk} aria-label="Guest operational flags">
    <div className={css.spread}>
      <h3>Guest flags</h3>
      <div className={css.actions}>
        <Refresh label="Refresh flags" disabled={loading} refresh={() => { say(""); void refresh(); }} />
        {canManage && <button className={css.action} type="button" disabled={disabled} onClick={() => open("add")}>
          <Plus size={17} aria-hidden />Add flag
        </button>}
      </div>
    </div>
    {notice && <p role="status" className={css.notice}>{notice}</p>}
    {error && <div role="alert" className={css.error}>{error}
      <button type="button" className={css.link} disabled={loading} onClick={() => void refresh()}>Retry flags</button>
    </div>}
    {loading && <p role="status">Checking guest flags…</p>}
    {!disabled && !current && <div className={css.empty}><ShieldCheck size={22} aria-hidden />No active flags</div>}
    {!error && current && <div className={css.split}>
      <div className={css.inbox}>
        {stay && <button className={css.stay} type="button" aria-haspopup="dialog" onClick={() => open("stay")}>
          <DoorOpen size={18} aria-hidden /><span><strong>{stayLabel(stay)}</strong>
            <small>{stay.room_number && "Room " + stay.room_number + " · "}{stayStatus(String(stay.status))}</small>
          </span><ChevronDown size={16} aria-hidden />
        </button>}
        <span className={css.eyebrow}>Active flags</span>
        {rows.map(row => {
          const Icon = icons[row.flagType];
          return <button className={css.item} key={row.id} type="button" aria-pressed={row === current} data-flag={row.flagType}
            onClick={() => {
              select(row.id);
              if (row === current || (inspector.current && getComputedStyle(inspector.current).display === "none")) open("detail");
            }}>
            <span className={css.mark}><Icon size={19} aria-hidden /></span>
            <span><strong>{flagLabel(row.flagType)}</strong>
              <small>{row.expiresAt ? "Until " + shortDate.format(new Date(row.expiresAt)) : "No expiry"}</small>
            </span><ChevronRight size={16} aria-hidden />
          </button>;
        })}
      </div>
      <div className={css.inspector} ref={inspector}>{dialog !== "detail" && detail}</div>
    </div>}
    {dialog === "stay" && <Modal isOpen title="Select reservation" description={guestName} confirmDiscard={false}
      onClose={() => open(undefined)} footer={<>
        <button type="button" className="btn btn-soft" onClick={() => open(undefined)}>Done</button>
        {stay && <button type="button" className="btn btn-accent" onClick={() => { open(undefined); onViewReservation(stay.id); }}>Open booking</button>}
      </>}>
      <div className={css.surface + " " + css.stack}>
        {active.map(item => <button className={css.stay} key={item.id} type="button" aria-pressed={item === stay}
          onClick={() => { chooseStay(item.id); open(undefined); }}>
          <span><strong>{stayLabel(item)} · {stayStatus(String(item.status))}</strong>
            <small>{item.check_in && formatStayDate(String(item.check_in))}{item.room_number && " · Room " + item.room_number}</small>
          </span>{item === stay && <Check size={18} aria-hidden />}
        </button>)}
      </div>
    </Modal>}
    {dialog === "detail" && <Modal isOpen title="Flag details" description={guestName} onClose={() => open(undefined)}
      footer={<button type="button" className="btn btn-soft" onClick={() => open(undefined)}>Done</button>}>
      <div className={css.surface}>{detail}</div>
    </Modal>}
    {canManage && (dialog === "add" || (dialog === "revoke" && current)) &&
      <FlagChange change={dialog === "add" ? { kind: "add", inHouse: active.some(item => item.status === "checked_in") } : { kind: "revoke", flag: current }}
        subject={guestName} url={url} close={() => open(dialog === "add" ? undefined : "detail")}
        saved={(message, id) => { open(undefined); select(id); say(message); void refresh(); onChanged?.(); }} />}
  </section>;
}
