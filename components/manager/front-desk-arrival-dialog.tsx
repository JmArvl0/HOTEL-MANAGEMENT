"use client";
import { EarlyDelay } from "@/components/front-desk/early-delay";
import { fetchPublic, readResponse } from "@/lib/client-errors";

import { userMessage } from "@/lib/errors";
// One active stay. The server rechecks the selected room and every gate at confirmation.
import { useCallback, useEffect, useRef, useState, type ReactNode } from "react";
import Image from "next/image";
import { ArrowRight, BedDouble, CheckCircle2, ChevronLeft, ChevronRight, CircleAlert, ClipboardCheck, Clock3, IdCard, Info, LogIn, RefreshCw, ShieldCheck, Wallet } from "lucide-react";
import { roomPhotosFor, roomPhotoNeedsDirectUrl } from "@/lib/room-images";
import { FolioSummary, deskMoney, folioAmount } from "@/components/front-desk/desk-finance";
import { formatStayDate } from "@/lib/format";
import "./front-desk-arrival.css";
import PaymentCollectionDialog from "@/components/manager/payment-collection-dialog";
import { Modal } from "@/components/ui/Modal";
import { HavenErrorAlert } from "@/components/ui/haven-error-alert";
import ReservationPartyPanel from "./reservation-party-panel";
import { HavenSelect } from "@/components/ui/haven-select";
import type { RecordItem } from "@/lib/types";
import type { AskFormOptions, AskFormData } from "@/components/ui/action-dialogs";
import { ROOM_TYPE_CHANGE_REASONS, roomTypeChangeResponsibility, roomTypeChangeReasonLabel, financialDifference, type RoomTypeChangeFinancials } from "@/lib/room-type-change-reasons";
import { arrivalReadinessAction, readinessLabels, type Readiness } from "@/lib/hotel-operations";

type EligibleRoom = { id: string; number: string; floor?: unknown; type: string; housekeeping?: string; readyNow?: boolean };
const waitingLabel = (room: EligibleRoom) => room.housekeeping === "dirty" ? "Needs cleaning" : "Not ready yet";
type AlternativeRoomType = { roomTypeId: string; roomTypeName: string; eligibleRoomCount: number };
type Detail = { reservation: RecordItem; invoice: RecordItem | null };

// Rate differences can be negative even though folio balances cannot.
const moneyExact = (v: unknown) => Number(v) < 0 ? `−${deskMoney(-Number(v))}` : deskMoney(v);
const stayDate = (value: unknown) => {
  const date = String(value ?? "").slice(0, 10);
  return Number.isFinite(Date.parse(date + "T00:00:00Z")) ? formatStayDate(date) : "Date unavailable";
};
const human = (v: unknown) => String(v ?? "").replaceAll("_", " ");
const DAY = 86400000;
const nightsBetween = (a: unknown, b: unknown) => { const from = Date.parse(String(a ?? "").slice(0, 10)); const to = Date.parse(String(b ?? "").slice(0, 10)); return Number.isFinite(from) && Number.isFinite(to) ? Math.max(0, Math.round((to - from) / DAY)) : 0; };
const round2 = (n: number) => Math.round(n * 100) / 100;

function CheckRow({ icon, label, detail, onClick, amount, expanded, disabled, status }: {
  icon: ReactNode;
  label: string;
  detail: string;
  onClick: () => void;
  amount?: string;
  expanded?: boolean;
  disabled: boolean;
  status?: "done" | "attention";
}) {
  return <button className="arrival-row" type="button" data-status={status}
    aria-expanded={expanded} disabled={disabled} onClick={onClick}>
    <span className="arrival-icon" aria-hidden="true">{icon}</span>
    <span><b>{label}</b><small>{detail}</small></span>
    {amount && <strong>{amount}</strong>}
    {status === "done" && <CheckCircle2 size={17} aria-hidden="true" />}
    <ChevronRight size={16} aria-hidden="true" />
  </button>;
}

function RoomPhoto({ name, photos, onDetails }: { name: string; photos: unknown; onDetails: () => void }) {
  const managed = Array.isArray(photos) ? photos.filter((url): url is string => typeof url === "string" && !!url.trim()) : [];
  const [failed, setFailed] = useState<string[]>([]);
  const original = managed[0];
  const illustrative = !original || failed.includes(original);
  const src = illustrative ? roomPhotosFor(undefined, name, { localSamples: true })[0] : original;
  if (!src || failed.includes(src)) return null;
  return <button type="button" className="arrival-photo" aria-label="View room type details" onClick={onDetails}>
    <Image src={src} fill sizes="(max-width: 780px) 92vw, 540px" alt=""
      unoptimized={illustrative || roomPhotoNeedsDirectUrl(src)} onError={() => setFailed(previous => [...previous, src])} />
    <span><BedDouble size={16}/>{illustrative ? "Illustrative photo" : "Room type"}</span>
  </button>;
}

function RoomChoices({ rooms, selected, preferredRoom, reservation, busy, roomIssue, onSelect }: {
  rooms: EligibleRoom[];
  selected: string;
  preferredRoom: string;
  roomIssue?: string;
  reservation: RecordItem;
  busy: boolean;
  onSelect: (room: string) => void;
}) {
  const readyRooms = rooms.filter(room => room.readyNow !== false);
  const waiting = rooms.filter(room => room.readyNow === false);
  const [expanded, setExpanded] = useState(false);
  const showWaiting = expanded || !readyRooms.length || waiting.some(room => room.number === selected);
  const renderRoom = (room: EligibleRoom) => {
    const assigned = room.id === reservation.room_id || room.number === reservation.room_number;
    const preferred = room.number === preferredRoom;
    const blocked = Boolean(selected === room.number && roomIssue);
    const ready = !blocked && room.readyNow !== false;
    return <label key={room.id || room.number} className="arrival-choice" data-ready={ready}>
      <input type="radio" name="arrival-room" value={room.number} checked={selected === room.number}
        onChange={event => onSelect(event.target.value)} disabled={busy} />
      <span className="arrival-choice-name">
        <strong>Room {human(room.number)}</strong>
        {(assigned || preferred) && <em>{assigned ? "Assigned room" : "Suggested room"}</em>}
        <small>{human(room.type)}{room.floor != null ? ` · Floor ${human(room.floor)}` : ""}</small>
      </span>
      <span className="arrival-availability" data-wait={!ready}>
        {ready ? <CheckCircle2 size={14} /> : <Clock3 size={14} />}
        {blocked && room.readyNow !== false ? "Recheck room" : room.readyNow === false ? waitingLabel(room) : "Ready"}
      </span>
    </label>;
  };
  return (
    <div className="arrival-choices" role="radiogroup" aria-label="Eligible rooms" aria-busy={busy}>
      {readyRooms.map(renderRoom)}
      {waiting.length > 0 && <>
        <button className="arrival-other" type="button" aria-expanded={showWaiting}
          disabled={busy || !readyRooms.length || waiting.some(room => room.number === selected)}
          onClick={() => setExpanded(!expanded)}>
          <Clock3 size={16} aria-hidden="true" /> Awaiting room care ({waiting.length}) <ChevronRight size={16} aria-hidden="true" />
        </button>
        {showWaiting && waiting.map(renderRoom)}
      </>}
    </div>
  );
}

// The parent caches open details (0 register, 1 folio, 2 split, 3 review), room
// selection and exception mode per stay. Fresh server checks run on every open.
export type ArrivalProgress = { step: number; selected: string; exceptionMode: string | null };

export default function FrontDeskArrivalDialog({ reservationId, guestName, justCreated, queue, tools, exceptionType, resume, onProgress, onClose, onCheckedIn }: {
  reservationId: string;
  guestName: string;
  justCreated?: boolean;
  queue?: ReactNode;
  tools?: ReactNode;
  exceptionType?: string | null;
  askForm: (options: AskFormOptions) => Promise<AskFormData | null>;
  resume?: ArrivalProgress | null;
  onProgress?: (progress: ArrivalProgress) => void;
  onClose: () => void;
  onCheckedIn: () => void;
}) {
  const [detail, setDetail] = useState<Detail | null>(null);
  const [step, setStep] = useState(2);
  const [sheet, setSheet] = useState<"identity" | "stay" | "room" | null>(null);
  const [idChecked, setIdChecked] = useState(false);
  const [rooms, setRooms] = useState<EligibleRoom[]>([]);
  const [exceptionMode, setExceptionMode] = useState<string | null>(exceptionType ?? null);
  const [exceptionFinancials, setExceptionFinancials] = useState<RoomTypeChangeFinancials | null>(null);
  const [approvedException, setApprovedException] = useState<{ type: string; id: string; financials: RoomTypeChangeFinancials | null; guestAcceptedAt: string | null } | null>(null);
  const [selected, setSelected] = useState<string>("");
  const [preferredRoom, setPreferredRoom] = useState("");
  const [roomsRevision, setRoomsRevision] = useState(0);
  const [error, setError] = useState("");
  const [roomHoldMessage, setRoomHoldMessage] = useState("");
  const [notice, setNotice] = useState("");
  const [paymentOpen, setPaymentOpen] = useState(false);
  const [editState, setEditState] = useState<"idle" | "editing" | "saving">("idle");
  const [confirmExit, setConfirmExit] = useState(false);
  const editing = editState !== "idle";
  const [busy, setBusy] = useState(false);
  const [assessment, setAssessment] = useState<{ candidate: string; data: Readiness } | null>(null);
  const assessmentSequence = useRef(0);
  // Alternative-assignment exception state: every option comes from the server's
  // eligible-inventory endpoint — never free text, never client-side availability.
  const [alternatives, setAlternatives] = useState<AlternativeRoomType[]>([]);
  const [reservedRoomTypeId, setReservedRoomTypeId] = useState("");
  const [targetTypeId, setTargetTypeId] = useState("");
  const [targetRooms, setTargetRooms] = useState<EligibleRoom[]>([]);
  const [targetRoomsLoading, setTargetRoomsLoading] = useState(false);
  const [requestedRoomId, setRequestedRoomId] = useState("");
  const [requestedReasonCode, setRequestedReasonCode] = useState("");
  const [requestedReason, setRequestedReason] = useState("");
  const [targetRate, setTargetRate] = useState<number | null>(null);
  const [targetNightlyRates, setTargetNightlyRates] = useState<{ night: string; rate: number }[]>([]);
  const [exceptionStatus, setExceptionStatus] = useState<"" | "pending" | "rejected">("");
  // Voluntary reassignment while reserved-type rooms remain: the form is reachable
  // through this toggle (guest-requested reasons are legitimate upgrades).
  const [showAlternativeForm, setShowAlternativeForm] = useState(false);
  const loadingRef = useRef(false);
  const [roomsLoading, setRoomsLoading] = useState(false);
  const panel = useRef<HTMLDivElement>(null);
  const register = useRef<HTMLDivElement>(null);
  const [refreshing, setRefreshing] = useState(false);
  // Mount-time capture of the resume payload: the parent keys this dialog per open,
  // so the ref is read exactly once per open and later prop changes are ignored.
  const resumeRef = useRef(resume);

  const reservation = detail?.reservation ?? null;
  const invoice = detail?.invoice ?? null;

  // Policy drives whether valid-ID verification is required at check-in
  // (mirrors the server's default of required when the snapshot is absent).
  const policy = reservation && typeof reservation.operational_policy_snapshot === "object" && reservation.operational_policy_snapshot ? (reservation.operational_policy_snapshot as Record<string, unknown>) : null;
  const idRequired = typeof policy?.validIdRequired === "boolean" ? policy.validIdRequired : true;
  const identityReady = reservation ? String(reservation.identity_status) === "verified" || !idRequired : false;
  const websiteDepositRequired = reservation ? String(reservation.source).toLowerCase() === "website" && Number(reservation.deposit_required || 0) > 0 : false;
  const depositReady = reservation ? !websiteDepositRequired || ["partial", "paid", "credit"].includes(String(reservation.payment_status)) : false;
  const balance = folioAmount(invoice?.balance);
  const financialReady = balance !== null && balance <= 0 && depositReady;
  const nights = reservation ? nightsBetween(reservation.check_in, reservation.check_out) : 0;
  const paid = invoice ? Number(invoice.paid ?? 0) : Number(reservation?.deposit || 0);
  // Server-stamped financials for the active exception (approved callout or exception
  // mode); display only — the RPCs re-derive and consume the stamp server-side.
  const exceptionFinancialsActive = exceptionMode ? (exceptionFinancials ?? approvedException?.financials ?? null) : null;
  const exceptionDiff = financialDifference(exceptionFinancialsActive);
  const exceptionResponsibility = exceptionFinancialsActive?.responsibility ?? null;

  const refreshAssessment = useCallback(async (candidate = "") => {
    const sequence = ++assessmentSequence.current;
    const query = candidate ? `?roomId=${encodeURIComponent(candidate)}` : "";
    const response = await fetchPublic(`/api/staff/reservations/${encodeURIComponent(reservationId)}/readiness${query}`, { cache: "no-store" });
    const result = response.ok ? (await readResponse(response)).data as Readiness | undefined : undefined;
    const valid = result && Array.isArray(result.checkIn) ? result : null;
    if (sequence === assessmentSequence.current) {
      setAssessment(valid ? { candidate, data: valid } : null);
      setRefreshing(false);
    }
    return valid;
  }, [reservationId]);

  const fetchDetail = useCallback(async (initial = false, candidate = "", afterPayment = false) => {
    setBusy(true); setError("");
    try {
      const assessmentRequest = refreshAssessment(candidate);
      const res = await fetchPublic(`/api/staff/reservations/${reservationId}`, { cache: "no-store" });
      const body = await readResponse(res).catch(() => ({}));
      if (!res.ok || body.data?.reservation?.id !== reservationId) {
        // Keep the mounted register, never the previous balance, on refresh failure.
        setDetail(current => initial || !current ? null : { ...current, invoice: null });
        if (afterPayment) throw new Error("Folio refresh failed");
        setError(userMessage(body.error, "Unable to load the reservation."));
        return;
      }
      const result = await assessmentRequest;
      if (initial && resumeRef.current?.step === 3 && result) {
        const blocker = arrivalReadinessAction(result.checkIn).step;
        if (blocker < 2) setStep(blocker);
      }
      setDetail(body.data as Detail);
      return folioAmount(body.data.invoice?.balance);
    } finally { setBusy(false); }
  }, [refreshAssessment, reservationId]);

  // Returns the mapped rooms so the caller can validate a resumed selection.
  const loadRooms = useCallback(async (mode: string | null): Promise<EligibleRoom[]> => {
    const q = mode ? `?exceptionType=${encodeURIComponent(mode)}` : "";
    const res = await fetchPublic(`/api/front-desk/reservations/${reservationId}/eligible-rooms${q}`, { cache: "no-store" });
    const body = await readResponse(res).catch(() => ({}));
    if (!res.ok) { setError(userMessage(body.error, "Unable to load eligible rooms.")); setRooms([]); setAlternatives([]); return []; }
    let mapped = ((body.data ?? []) as EligibleRoom[]).map((room) => ({ ...room, number: String(room.number) }));
    if (!mode) {
      // Arrival planning: full-date eligible rooms, best match first (includes rooms that
      // will be cleaned before arrival). Falls back to the ready-now list when unavailable.
      const arrivalRes = await fetchPublic(`/api/front-desk/reservations/${reservationId}/arrival-rooms`, { cache: "no-store" });
      const arrivalBody = await readResponse(arrivalRes).catch(() => ({}));
      if (arrivalRes.ok && Array.isArray(arrivalBody.data) && arrivalBody.data.length > 0) {
        mapped = (arrivalBody.data as EligibleRoom[]).map((room) => ({ ...room, number: String(room.number) }));
      }
    }
    if (mode && !body.exceptionApproved) {
      setError(`The approved room-type exception for ${human(mode)} is no longer valid.`);
      setRooms([]);
      setSelected("");
      setExceptionMode(null);
      setExceptionFinancials(null);
      setApprovedException(null);
      return [];
    }
    setRooms(mapped);
    setAlternatives(((body.alternativeRoomTypes ?? []) as AlternativeRoomType[]));
    setReservedRoomTypeId(String(body.reservedRoomTypeId ?? ""));
    setExceptionFinancials(mode ? (body.financials ?? null) as RoomTypeChangeFinancials | null : null);
    return mapped;
  }, [reservationId]);

  const checkApprovals = useCallback(async () => {
    const res = await fetchPublic("/api/manager/approvals", { cache: "no-store" });
    if (!res.ok) return;
    const body = await readResponse(res).catch(() => ({}));
    const rows = (body.data ?? []) as (RecordItem & { requested_action?: Record<string, unknown> | null })[];
    const latest = rows
      .filter((row) => String(row.reservation_id) === reservationId && row.request_type === "room_type_exception")
      .sort((a, b) => String(b.requested_at ?? "").localeCompare(String(a.requested_at ?? "")))[0];
    if (!latest) { setApprovedException(null); return; }
    if (latest.status === "approved" && latest.execution_status === "awaiting_execution") {
      const action = (latest.requested_action ?? {}) as Record<string, unknown>;
      const target = String(action.roomType || "");
      if (target) { setApprovedException({ type: target, id: String(latest.id), financials: (action.financials ?? null) as RoomTypeChangeFinancials | null, guestAcceptedAt: latest.guest_accepted_at ? String(latest.guest_accepted_at) : null }); setExceptionStatus(""); }
    } else {
      setApprovedException(null);
      setExceptionStatus(latest.status === "pending" ? "pending" : latest.status === "rejected" ? "rejected" : "");
    }
  }, [reservationId]);

  // Load the eligible physical rooms of one alternative room type (server-filtered).
  // A 409 means the inventory shifted while the dialog was open — clear the stale
  // selection and reload both availability lists.
  const loadTargetRooms = useCallback(async (roomTypeId: string) => {
    setRequestedRoomId(""); setTargetRooms([]); setTargetRoomsLoading(true); setError("");
    try {
      const res = await fetchPublic(`/api/front-desk/reservations/${reservationId}/eligible-rooms?roomTypeId=${encodeURIComponent(roomTypeId)}`, { cache: "no-store" });
      const body = await readResponse(res).catch(() => ({}));
      if (!res.ok) {
        setTargetTypeId("");
        setError(userMessage(body.error, "Room inventory changed. Please refresh and choose again."));
        await loadRooms(null);
        await checkApprovals();
        return;
      }
      setTargetRooms(((body.data ?? []) as EligibleRoom[]).map((room) => ({ ...room, number: String(room.number) })));
      setTargetRate(body.typeRate === null || body.typeRate === undefined ? null : Number(body.typeRate));
      setTargetNightlyRates(((body.nightlyRates ?? []) as { night: string; rate: number }[]).map((night) => ({ night: String(night.night), rate: Number(night.rate) })));
    } finally { setTargetRoomsLoading(false); }
  }, [reservationId, loadRooms, checkApprovals]);

  const selectTargetType = (value: string) => {
    setTargetTypeId(value);
    setRequestedRoomId(""); setTargetRooms([]);
    if (value) void loadTargetRooms(value); else { setTargetRate(null); setTargetNightlyRates([]); }
  };
  const clearAlternativeSelection = () => { setTargetTypeId(""); setTargetRooms([]); setRequestedRoomId(""); setTargetRate(null); setTargetNightlyRates([]); };

  // Keep the selected room scoped to the active stay. Never reuse cached readiness.
  useEffect(() => {
    const saved = resumeRef.current;
    setStep(saved?.step ?? 2); setRooms([]);
    setRoomHoldMessage("");
    setExceptionMode(saved ? saved.exceptionMode : exceptionType ?? null);
    setExceptionFinancials(null); setApprovedException(null); setSelected(saved?.selected ?? ""); setError(""); setNotice("");
    setAlternatives([]); setTargetTypeId(""); setTargetRooms([]); setRequestedRoomId(""); setRequestedReasonCode(""); setRequestedReason(""); setTargetRate(null); setTargetNightlyRates([]); setExceptionStatus(""); setShowAlternativeForm(false);
    setPreferredRoom("");
    void fetchDetail(true);
    void checkApprovals();
  }, [exceptionType, fetchDetail, checkApprovals]);

  // The split loads inventory immediately, independently of the expanded detail.
  useEffect(() => {
    const saved = resumeRef.current;
    if (!reservation || reservation.status !== 'confirmed' || loadingRef.current) return;
    resumeRef.current = null; // one-shot: only the first load after (re)open restores
    loadingRef.current = true;
    setRoomsLoading(true);
    (async () => {
      const loaded = await loadRooms(exceptionMode);
      if (!exceptionMode) await checkApprovals();
      const assigned = loaded.find(room => room.id === reservation.room_id || room.number === reservation.room_number);
      setPreferredRoom(assigned?.number ?? (!exceptionMode && !reservation.room_id ? loaded.find(room => room.readyNow !== false)?.number ?? "" : ""));
      const restored = saved?.selected && loaded.some(room => room.number === saved.selected) ? saved.selected : assigned?.number;
      setSelected(current => loaded.some(room => room.number === current) ? current : restored ?? "");
      if (saved?.step === 3 && !restored) setStep(current => current === 3 ? 2 : current);
    })().finally(() => { loadingRef.current = false; setRoomsLoading(false); });
  }, [exceptionMode, reservation, loadRooms, checkApprovals, roomsRevision]);

  // Report progress for close/reopen and guest switching.
  // The transient mount-time report (pre-restore values) is harmless: resume is read
  // through the mount-time ref only, and this converges to the true state in-mount.
  useEffect(() => { onProgress?.({ step, selected, exceptionMode }); }, [step, selected, exceptionMode, onProgress]);

  useEffect(() => {
    if (selected) void refreshAssessment(selected);
  }, [selected, roomsRevision, refreshAssessment]);

  useEffect(() => {
    const body = panel.current?.closest(".modal-body");
    if (body) body.scrollTop = 0;
    const target = step === 3 ? ".arrival-review-title" : step === 2 ? ".arrival-guest-name" : ".arrival-row[aria-expanded=true]";
    panel.current?.querySelector<HTMLElement>(target)?.focus({ preventScroll: true });
  }, [step]);

  // Escape / overlay / close-button all route through the shared Modal — this
  // guard keeps a posting step from dismissing the wizard.
  const guardedClose = () => {
    if (busy || editState === "saving") return;
    if (editing && reservation?.status === "confirmed") { setConfirmExit(true); return; }
    onClose();
  };

  const handleEditState = useCallback((state: "idle" | "editing" | "saving") => {
    setEditState(state);
    if (state === "idle") setConfirmExit(false);
  }, []);

  if (!reservation) {
    return (
      <Modal
        isOpen
        className="front-desk-arrival-dialog"
        onClose={guardedClose}
        title={`Check in ${human(guestName)}`}
        description={error ? "Reservation unavailable" : "Loading reservation details…"}
        size="xl"
      >
        <div className="arrival-empty">
          {error ? <><p className="arrival-error" role="alert">{error}</p>
            <button className="btn btn-soft" onClick={() => void fetchDetail(true)} disabled={busy}><RefreshCw size={15} /> Retry</button></>
            : <p role="status">Checking guest, payment and room requirements…</p>}
        </div>
      </Modal>
    );
  }

  const notConfirmed = String(reservation.status) !== "confirmed";
  const candidateAssessment = assessment?.candidate === selected ? assessment.data : null;
  const checking = refreshing || Boolean(selected && assessment && assessment.candidate !== selected);
  const recheck = () => {
    setRefreshing(true);
    void refreshAssessment(selected);
  };
  const knownBlockers = assessment?.data.checkIn ?? [];
  const firstIssue = (index: number) => knownBlockers.find(code => arrivalReadinessAction([code]).step === index);
  const guestIssue = firstIssue(0);
  const paymentIssue = firstIssue(1);
  const roomIssue = candidateAssessment?.checkIn.find(code => arrivalReadinessAction([code]).step === 2);
  const labelIssue = (code: string) => readinessLabels[code] ?? human(code.toLowerCase());
  const chosenRoom = rooms.find(room => room.number === selected);
  const selectedRoomIsEligible = Boolean(selected && chosenRoom);
  const stepOk = (index: number) => index === 0 ? identityReady && !guestIssue && !editing
    : index === 1 ? financialReady && !paymentIssue
    : index === 2 ? selectedRoomIsEligible && !roomIssue && chosenRoom?.readyNow !== false : false;
  const guestListIssue = knownBlockers.find(code => arrivalReadinessAction([code]).step === 0 && !code.startsWith("IDENTITY"));
  const idIssue = knownBlockers.find(code => code.startsWith("IDENTITY"));
  const balanceLabel = balance === null ? "Balance unavailable" : balance > 0 ? "Balance due" : paymentIssue
    ? labelIssue(paymentIssue) : depositReady ? "Settled" : "Deposit pending";
  const needsAcceptance = exceptionResponsibility === "guest" && exceptionDiff > 0 && !approvedException?.guestAcceptedAt;
  const showIdentity = () => { setIdChecked(false); setSheet("identity"); };

  const doVerify = async () => {
    setBusy(true); setError("");
    try {
      const res = await fetchPublic(`/api/front-desk/reservations/${reservationId}/identity`, { method: "POST" });
      const body = await readResponse(res).catch(() => ({}));
      if (!res.ok) { setSheet(null); setError(userMessage(body.error, "Identity verification is not permitted for this reservation.")); return; }
      setSheet(null);
      setNotice("Guest identity verified.");
      await fetchDetail(false, selected);
    } finally { setBusy(false); }
  };

  const goTo = (index: number) => {
    setError("");
    setNotice("");
    setRoomHoldMessage("");
    setStep(index);
  };

  const sendExceptionRequest = async () => {
    const alternative = alternatives.find((type) => type.roomTypeId === targetTypeId);
    const room = targetRooms.find((item) => item.id === requestedRoomId);
    if (!alternative || !room) { setError("Choose a target room type and one of its eligible physical rooms."); return; }
    if (!requestedReasonCode) { setError("Choose the reason for the room-type change."); return; }
    if (requestedReason.trim().length < 3) { setError("Explain why the exception is required."); return; }
    setBusy(true); setError("");
    try {
      const res = await fetchPublic("/api/manager/approvals", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ type: "room_type_exception", relatedEntityType: "reservation", relatedEntityId: reservationId, reservationId, department: "front_desk", severity: "normal", reason: requestedReason.trim(), requestedAction: { reasonCode: requestedReasonCode, roomType: alternative.roomTypeName, requestedRoomTypeId: alternative.roomTypeId, requestedRoomId: room.id, requestedRoomNumber: String(room.number), originalRoomTypeId: reservedRoomTypeId, originalRoomType: reservation?.room_type ?? "" } }) });
      const body = await readResponse(res).catch(() => ({}));
      if (!res.ok) { setError(userMessage(body.error, "Unable to request the Manager exception.")); return; }
      setExceptionStatus("pending"); clearAlternativeSelection(); setRequestedReason(""); setRequestedReasonCode(""); setShowAlternativeForm(false);
    } finally { setBusy(false); }
  };

  // Record the guest's acceptance of a guest-pays difference. The RPC (not this
  // dialog) posts the upgrade charge to the folio and stamps the acceptance —
  // check-in cannot finalize without it.
  const doRecordAcceptance = async () => {
    if (!approvedException) return;
    setBusy(true); setError("");
    try {
      const res = await fetchPublic(`/api/manager/approvals/${approvedException.id}/record-acceptance`, { method: "POST" });
      const body = await readResponse(res).catch(() => ({}));
      if (!res.ok) { setError(userMessage(body.error, "Unable to record guest acceptance.")); return; }
      setNotice("Guest acceptance recorded — the upgrade charge is now on the folio.");
      await checkApprovals();
      await fetchDetail(false, selected);
    } finally { setBusy(false); }
  };

  const doCheckIn = async () => {
    setBusy(true); setError("");
    try {
      const res = await fetchPublic("/api/front-desk/check-in", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ reservationId, room: selected }) });
      if (res.ok) { onCheckedIn(); return; }
      const body = await readResponse(res).catch(() => ({}));
      if (body.code === "ROOM_HELD_FOR_GUEST") {
        setRooms(previous => previous.filter(room => room.number !== selected));
        setSelected("");
        setStep(2);
        setRoomHoldMessage(userMessage(body.error, "Unable to complete check-in."));
        return;
      }
      const task = arrivalReadinessAction(typeof body.code === "string" ? [body.code] : []);
      if (task.step < 3) {
        if (task.step === 2) setSelected("");
        setStep(task.step);
      }
      setError(userMessage(body.error, "Unable to complete check-in."));
    } finally { setBusy(false); }
  };

  const firstIncomplete = [0, 1, 2].find(index => !stepOk(index));
  const clearToConfirm = !needsAcceptance && !checking && !roomsLoading && candidateAssessment?.checkIn.length === 0 && firstIncomplete === undefined;
  const stay = `${stayDate(reservation.check_in)} – ${stayDate(reservation.check_out)}`;
  const name = human(reservation.guest_name || guestName);
  const initials = name.trim().split(/\s+/).slice(0, 2).map(part => part[0]).join("").toUpperCase();
  const reference = human(reservation.confirmation_number || reservation.id);
  const assigned = chosenRoom && (chosenRoom.id === reservation.room_id || selected === reservation.room_number);
  const roomLabel = human(exceptionMode || reservation.room_type);
  const guestCount = reservation.guests == null ? "" : ` · ${human(reservation.guests)} guest${Number(reservation.guests) === 1 ? "" : "s"}`;
  const eligibleLabel = exceptionMode ? `rooms of the approved type ${human(exceptionMode)}` : `rooms of the reserved type ${human(reservation.room_type)}`;

  // When an exception is already approved, the request form exists only for asking
  // for a DIFFERENT type — the approved one is filtered out so staff can't send a
  // duplicate approval request for what a Manager already granted.
  const approvedTypeName = approvedException && !exceptionMode ? human(approvedException.type) : "";
  const requestableAlternatives = approvedTypeName ? alternatives.filter((type) => type.roomTypeName !== approvedTypeName) : alternatives;

  // Controlled exception form: every select is fed by the server's eligible-inventory
  // lists or the shared reason allowlist — the reserved type, inactive types, types
  // with zero eligible rooms, and unknown reason codes never appear as options.
  const exceptionForm = (
    <div className="arrival-exception-request">
      <b>Alternative room assignment</b>
      {approvedTypeName && <small className="arrival-exception-hint">Need a different room type than the approved {approvedTypeName}? Request another exception below.</small>}
      <div className="arrival-field haven-field"><span>Target room type</span>
        <HavenSelect value={targetTypeId} onChange={selectTargetType} ariaLabel="Target room type" disabled={busy || targetRoomsLoading} placeholder="Select an available room type" options={requestableAlternatives.map((type) => ({ value: type.roomTypeId, label: `${type.roomTypeName} — ${type.eligibleRoomCount} room${type.eligibleRoomCount === 1 ? "" : "s"} available` }))} />
      </div>
      {targetTypeId && (
        <div className="arrival-field haven-field"><span>Physical room</span>
          {targetRoomsLoading ? <small>Loading eligible rooms…</small> : targetRooms.length === 0 ? <small>No eligible rooms of that type are available right now.</small> : (
            <HavenSelect value={requestedRoomId} onChange={setRequestedRoomId} ariaLabel="Physical room" disabled={busy} placeholder="Select a physical room" options={targetRooms.map((room) => ({ value: room.id, label: `Room ${human(room.number)}${room.floor !== undefined && room.floor !== null ? ` · Floor ${human(room.floor)}` : ""}` }))} />
          )}
        </div>
      )}
      {requestedReasonCode && roomTypeChangeResponsibility(requestedReasonCode) === "hotel" && rooms.length > 0 && (
        <small className="arrival-exception-hint warn">Reserved-type rooms are still available — a hotel-caused reason will be rejected as unnecessary. Pick a reserved-type room, or choose a guest-requested reason if the guest wants the change.</small>
      )}
      {requestedReasonCode && reservation && (() => {
        // Per-night resolver rates when the server sent them; base-rate fallback
        // otherwise. Preview only — the exception RPC stamps the real financials.
        const rates = targetNightlyRates.map((night) => night.rate);
        const uniform = rates.length > 0 && rates.every((rate) => rate === rates[0]);
        const roomCharge = rates.length > 0
          ? round2(rates.reduce((sum, rate) => sum + rate, 0))
          : targetRate !== null ? round2(Number(targetRate) * nights) : null;
        if (roomCharge === null) return null;
        // A promo code keeps the discount agreed at booking.
        const discount = Number(reservation.discount_amount || 0);
        const previewTotal = round2(Math.max(0, roomCharge - discount));
        const previewDiff = round2(previewTotal - Number(reservation.total || 0));
        const payer = roomTypeChangeResponsibility(requestedReasonCode);
        return (
          <small className="arrival-exception-hint">
            {uniform
              ? <>Target rate {moneyExact(rates[0])} × {nights} night{nights === 1 ? "" : "s"} = {moneyExact(roomCharge)}</>
              : <>{nights} night{nights === 1 ? "" : "s"}{rates.length ? ` at varying rates (${moneyExact(Math.min(...rates))}–${moneyExact(Math.max(...rates))})` : ""} = {moneyExact(roomCharge)}</>}{discount > 0 && <>, {moneyExact(previewTotal)} after the promo discount</>}{" "}
            vs the agreed total {moneyExact(reservation.total)} —{" "}
            {payer === "hotel"
              ? previewDiff > 0 ? `the hotel absorbs ${moneyExact(previewDiff)}. The guest keeps the agreed price.` : "no guest charge. The guest keeps the agreed price."
              : previewDiff > 0 ? `the guest pays ${moneyExact(previewDiff)} on acceptance.` : "no additional guest charge."}
            {" "}Estimate only.
          </small>
        );
      })()}
      <div className="arrival-field haven-field"><span>Reason for the change</span>
        <HavenSelect value={requestedReasonCode} onChange={setRequestedReasonCode} ariaLabel="Reason for the change" disabled={busy} placeholder="Select a reason" groups={[{ label: "Hotel-caused — the hotel absorbs the difference", options: ROOM_TYPE_CHANGE_REASONS.filter((reason) => reason.responsibility === "hotel").map((reason) => ({ value: reason.code, label: reason.label })) }, { label: "Guest-requested — the guest pays the difference", options: ROOM_TYPE_CHANGE_REASONS.filter((reason) => reason.responsibility === "guest").map((reason) => ({ value: reason.code, label: reason.label })) }]} />
      </div>
      <label className="arrival-field">Why is the exception required?<textarea rows={3} value={requestedReason} onChange={(event) => setRequestedReason(event.target.value)} placeholder="Explain why the guest must be reassigned to another room type." /></label>
      <div className="arrival-actions">
        <button className="btn btn-soft" disabled={busy} onClick={() => { clearAlternativeSelection(); setRequestedReason(""); setRequestedReasonCode(""); setShowAlternativeForm(false); }}>Cancel</button>
        <button className="btn btn-accent" disabled={busy || !targetTypeId || !requestedRoomId || !requestedReasonCode || requestedReason.trim().length < 3} onClick={sendExceptionRequest}>Request Manager approval</button>
      </div>
    </div>
  );

  const draft = Boolean(requestedReason || requestedRoomId || targetTypeId || requestedReasonCode);
  const locked = busy || editState === "saving";
  const showInformation = sheet === "stay" || sheet === "room";
  const primaryAction = () => {
    if (editing) {
      return step === 0 ? <button className="btn desk-primary" disabled={locked}
        onClick={() => register.current?.querySelector<HTMLElement>(".rd-party-inline-form input, .hotel-ops-age-form input, .rd-party-edit-actions button")?.focus()}>
        Review edits
      </button> : <button className="btn desk-primary" disabled={locked} onClick={() => goTo(0)}>Review guest edits</button>;
    }
    if (step === 3) {
      const fix = needsAcceptance ? 2 : firstIncomplete;
      if (fix !== undefined) {
        return <button className="btn desk-primary" onClick={() => goTo(fix)} disabled={busy || roomsLoading}>
          {["Review guest & ID", "Review payment", needsAcceptance ? "Review upgrade" : "Choose a room"][fix]} <ChevronRight size={16} />
        </button>;
      }
      return <button className="btn desk-primary" onClick={doCheckIn} disabled={busy || !clearToConfirm}>
        <ClipboardCheck size={16} /> {busy ? "Checking in…" : "Confirm check-in"}
      </button>;
    }
    if (guestListIssue) {
      return <button className="btn desk-primary" disabled={busy || refreshing} onClick={() => {
        if (step !== 0) goTo(0);
        else register.current?.querySelector<HTMLElement>("button:not(:disabled)")?.focus();
      }}>Review registration <ArrowRight size={17}/></button>;
    }
    if (!identityReady || idIssue) {
      return <button className="btn desk-primary" onClick={showIdentity} disabled={busy}>Verify ID <ArrowRight size={17}/></button>;
    }
    if (needsAcceptance && approvedException) {
      return <button className="btn desk-primary" disabled={busy || roomsLoading} onClick={doRecordAcceptance}>Record guest acceptance of {moneyExact(exceptionDiff)}</button>;
    }
    if (balance !== null && balance > 0) {
      return <button className="btn desk-primary" onClick={() => setPaymentOpen(true)} disabled={busy}>Collect {deskMoney(balance)} <ArrowRight size={17}/></button>;
    }
    if (!financialReady || paymentIssue) {
      return <button className="btn desk-primary" onClick={() => void fetchDetail(false, selected)} disabled={busy}><RefreshCw size={16} /> Refresh folio</button>;
    }
    return <button className="btn desk-primary" onClick={() => goTo(3)} disabled={busy || roomsLoading || checking || !stepOk(2)}>
      Review &amp; check in <ArrowRight size={17}/>
    </button>;
  };

  return (
    <>
    {paymentOpen && <PaymentCollectionDialog reservation={reservation} role="front_desk" suggestedAmount={balance ?? undefined} onClose={() => setPaymentOpen(false)} onSaved={() => fetchDetail(false, selected, true)} />}
    <Modal
      isOpen={!paymentOpen}
      confirmDiscard={!editing && draft}
      unsaved={draft}
      className="front-desk-arrival-dialog reservation-detail-modal"
      onClose={guardedClose}
      title="Check-in"
      headerBrand={<>
        <span className="arrival-symbol"><LogIn size={21} aria-hidden /></span>
        <div className="arrival-tools" inert={locked || editing || draft}>
          <span className="arrival-reference">{reference}</span>{queue}{tools}
        </div>
      </>}
      size="xl"
      footer={!notConfirmed && (
        <div className="arrival-controls">
          {roomHoldMessage && <HavenErrorAlert title={roomHoldMessage} />}
          {step !== 3 && selected && !roomsLoading && (roomIssue || chosenRoom?.readyNow === false) &&
            <div className="arrival-blocker" role="status">
              <Clock3 size={16} aria-hidden="true" />
              Room {selected} · {roomIssue ? labelIssue(roomIssue) : chosenRoom && waitingLabel(chosenRoom)}. Choose another room or refresh.
            </div>}
          {editing && <div className="arrival-blocker" role="status"><CircleAlert size={16} aria-hidden="true" />
            {editState === "saving" ? "Saving guest changes…" : confirmExit ? "Unsaved changes. Save your edits or discard and close." : "Save or cancel guest edits to continue."}
          </div>}
          {editing && confirmExit ? <div className="arrival-actions-row">
            <button type="button" className="btn btn-soft" disabled={locked} onClick={onClose}>Discard and close</button>
            <button type="button" className="btn desk-primary" onClick={() => { setConfirmExit(false); goTo(0); }}>Return to edits</button>
          </div> : <div className="arrival-actions-row">
            {step === 3
              ? <button className="btn btn-soft" onClick={() => goTo(2)} disabled={busy}><ChevronLeft size={16} /> Back</button>
              : <div className="arrival-selection" role="status">
                  <span>{selectedRoomIsEligible ? `${assigned ? "Assigned" : "Selected"} · Room ${selected}` : reservation.room_number ? `Assigned · Room ${human(reservation.room_number)}` : "Choose a ready room"}</span>
                  <b>{roomLabel}</b>
                </div>}
            {primaryAction()}
          </div>}
        </div>
      )}
    >
      {notConfirmed ? <p className="arrival-error" role="alert">This reservation is no longer confirmed and cannot be checked in.</p> : (
      <div className="arrival-workspace" ref={panel}>
        <div className="arrival-task">
          {justCreated && <div role="status" className="desk-success"><CheckCircle2 size={19} aria-hidden="true" /> Walk-in created</div>}
          {error && <p className="arrival-error" role="alert">{error}</p>}
          {notice && !error && <p role="status" className="arrival-notice">{notice}</p>}
          <div className="arrival-person">
            <span className="arrival-avatar" aria-hidden="true">{initials}</span>
            <div><h3 className="arrival-guest-name" tabIndex={-1}>{name}</h3><p>{stay}{guestCount}</p></div>
            <button type="button" className="arrival-info" aria-label="Stay details" onClick={() => setSheet("stay")}><Info size={18}/></button>
          </div>
          {Boolean(reservation.special_requests) && <p className="arrival-notes"><strong>Stay notes</strong> {String(reservation.special_requests)}</p>}
          <div role="group" aria-label="Arrival checklist" className="arrival-list">
            <CheckRow icon={<ClipboardCheck size={20}/>} label="Registration" disabled={locked}
              detail={editing ? "Unsaved changes" : guestListIssue ? labelIssue(guestListIssue) : assessment ? "Guest checks complete" : "Review staying guests"}
              status={editing || guestListIssue ? "attention" : assessment ? "done" : undefined}
              expanded={step === 0} onClick={() => goTo(step === 0 ? 2 : 0)} />
            {(step === 0 || editing) && <div className="arrival-section arrival-register" ref={register} hidden={step !== 0}>
              <ReservationPartyPanel key={reservationId} reservationId={reservationId} editable variant="review"
                onChanged={recheck} onEditState={handleEditState} />
            </div>}
            <CheckRow icon={<IdCard size={20}/>} label="On-site ID" disabled={locked}
              detail={idIssue ? labelIssue(idIssue) : reservation.identity_status === "verified" ? "Verified in person" : idRequired ? "Check the original ID" : "Optional for this stay"}
              status={idIssue || !identityReady ? "attention" : reservation.identity_status === "verified" ? "done" : undefined}
              onClick={showIdentity}/>
            <CheckRow icon={<Clock3 size={20}/>} label="Arrival time" disabled={locked}
              detail={reservation.expected_arrival ? human(reservation.expected_arrival) : "See stay details"} onClick={() => setSheet("stay")}/>
            <CheckRow icon={<Wallet size={20}/>} label="Guest folio" detail={balanceLabel}
              amount={balance && balance > 0 ? moneyExact(balance) : undefined} disabled={locked}
              status={financialReady && !paymentIssue ? "done" : undefined} expanded={step === 1} onClick={() => goTo(step === 1 ? 2 : 1)}/>
            {step === 1 && <div className="arrival-section arrival-finance">
              <FolioSummary invoice={invoice} reservation={reservation} />
              {approvedException?.guestAcceptedAt && approvedException.financials?.responsibility === "guest" && financialDifference(approvedException.financials) > 0 &&
                <p className="arrival-notes">Upgrade charge of {moneyExact(financialDifference(approvedException.financials))} included in the folio total.</p>}
              {websiteDepositRequired && !depositReady && <p className="arrival-notice warn">Check the required website deposit in Payment history.</p>}
              {balance === null && <p className="arrival-notes">Refresh the folio before collecting payment.</p>}
              {(editing || !identityReady || guestListIssue) && <button className="btn btn-soft" onClick={() => void fetchDetail(false, selected)} disabled={busy}><RefreshCw size={15} /> Refresh folio</button>}
            </div>}
          </div>
        </div>
        <div className="arrival-task arrival-inventory">
          {step !== 3 && (
            <section className="arrival-section">
              <div className="arrival-heading">
                <h3>{roomLabel}</h3>
                <button className="btn btn-soft" title="Refresh eligible rooms" aria-label="Refresh eligible rooms" disabled={busy || roomsLoading || targetRoomsLoading} onClick={() => {
                  clearAlternativeSelection();
                  setRoomHoldMessage("");
                  setError("");
                  setRoomsRevision(value => value + 1);
                }}><RefreshCw size={16} aria-hidden="true" /></button>
              </div>
              {roomsLoading && <p className="arrival-notes" role="status">Checking room availability…</p>}
              {!!rooms.length && <RoomPhoto key={roomLabel} name={roomLabel} photos={exceptionMode ? undefined : reservation.photo_urls} onDetails={() => setSheet("room")}/>}
              {approvedException && !exceptionMode && (
                <div className="arrival-approval" role="status">
                  <div className="arrival-approval-body">
                    <p className="arrival-approval-title"><CheckCircle2 size={14} aria-hidden="true" /> Room-type exception approved</p>
                    <p className="arrival-approval-detail"><b>{human(approvedException.type)}</b> is available as an alternative.</p>
                    {approvedException.financials && (() => {
                      const fin = approvedException.financials;
                      const diff = financialDifference(fin);
                      return (
                        <>
                          <p className="arrival-approval-detail">
                            {roomTypeChangeReasonLabel(fin.reasonCode ?? "")} —{" "}
                            {fin.responsibility === "hotel"
                              ? diff > 0
                                ? <>the hotel absorbs <b>{moneyExact(diff)}</b>; the guest keeps the agreed total of <b>{moneyExact(fin.originalTotal)}</b>.</>
                                : <>the guest keeps the agreed total of <b>{moneyExact(fin.originalTotal)}</b> (rate difference {moneyExact(diff)} — no automatic refund applies).</>
                              : diff > 0
                                ? <>the guest pays <b>{moneyExact(diff)}</b> on top of the agreed total of {moneyExact(fin.originalTotal)} (new total <b>{moneyExact(fin.targetTotal)}</b>).</>
                                : <>no additional guest charge (new total {moneyExact(fin.targetTotal)}).</>}
                          </p>
                          {fin.responsibility === "guest" && diff > 0 && (
                            approvedException.guestAcceptedAt
                              ? <p className="arrival-approval-detail">Guest acceptance recorded — the {moneyExact(diff)} upgrade charge is on the folio.</p>
                              : <div className="arrival-actions"><button className="btn btn-soft" disabled={busy || editing} onClick={doRecordAcceptance}>Record guest acceptance of {moneyExact(diff)}</button></div>
                          )}
                        </>
                      );
                    })()}
                  </div>
                  <button className="btn btn-accent arrival-approval-cta" disabled={busy || roomsLoading || editing} onClick={() => { setError(""); setExceptionMode(approvedException.type); }}>Load {human(approvedException.type)} rooms</button>
                </div>
              )}
              {exceptionMode && (
                <div className="arrival-notice approved">
                  <CheckCircle2 size={13} aria-hidden="true" /> Approved exception active — checking in to <b>{human(exceptionMode)}</b>{" "}
                  {exceptionResponsibility === "hotel"
                    ? "keeps the agreed price. The hotel covers the difference."
                    : exceptionDiff > 0
                      ? `adds a ${moneyExact(exceptionDiff)} guest charge (${approvedException?.guestAcceptedAt ? "acceptance recorded" : "guest acceptance required"}).`
                      : "keeps the original agreed total."}{" "}

                  <button className="table-action" disabled={busy || roomsLoading} onClick={() => { setError(""); setExceptionMode(null); }}>Use reserved-type rooms instead</button>
                </div>
              )}

              {rooms.length > 0 && (
                <RoomChoices rooms={rooms} selected={selected} preferredRoom={preferredRoom}
                  reservation={reservation} busy={busy || roomsLoading} roomIssue={roomIssue} onSelect={room => { setSelected(room); setRoomHoldMessage(""); }} />
              )}

              {!exceptionMode && rooms.length > 0 && exceptionStatus === "pending" && <p className="arrival-notice">Room-type exception requested. Refresh rooms after approval.</p>}
              {!exceptionMode && rooms.length > 0 && exceptionStatus !== "pending" && requestableAlternatives.length > 0 && (showAlternativeForm ? exceptionForm : (
                // Reserved-type rooms exist, but a guest-requested upgrade is a legitimate
                // exception — the server gates decide (hotel-caused reasons are rejected
                // as unnecessary while reserved-type rooms remain).
                <button className="btn btn-soft" disabled={busy || editing} onClick={() => { setError(""); setShowAlternativeForm(true); }}>Change room type</button>
              ))}

              {rooms.length === 0 && !busy && !roomsLoading && (!error || requestableAlternatives.length > 0) && (
                <div className="arrival-empty">
                  <p>No eligible {eligibleLabel} are available right now.</p>
                  {!exceptionMode && (
                    exceptionStatus === "pending" ? (
                      <p className="arrival-notice">Room-type exception requested. Once a Manager approves it, refresh to load the approved type&apos;s rooms.</p>
                    ) : exceptionStatus === "rejected" ? (
                      <>
                        <p className="arrival-notice warn">Manager declined the change. Choose another room or refresh availability.</p>
                        {exceptionForm}
                      </>
                    ) : requestableAlternatives.length === 0 ? (
                      // With an approved exception, the callout above is the path
                      // forward — only announce "no alternatives" when nothing was approved.
                      approvedTypeName ? null : <p className="arrival-notice">No alternative room types currently have eligible rooms. Use Refresh eligible rooms to re-check inventory.</p>
                    ) : (
                      exceptionForm
                    )
                  )}
                  {exceptionMode && <button className="btn btn-soft" disabled={busy} onClick={() => { setError(""); setExceptionMode(null); }}>Try reserved-type rooms instead</button>}
                </div>
              )}
            </section>
          )}
          {step === 3 && (
            <section className="arrival-section arrival-review-pane">
              <h3 className="arrival-review-title" tabIndex={-1}>Review and check in</h3>
              <section className="arrival-assessment" aria-label="Arrival readiness"
                data-clear={clearToConfirm}>
                <div role="status">
                  {checking || roomsLoading ? <strong>Checking arrival requirements…</strong>
                    : !selectedRoomIsEligible ? <strong>Choose an eligible room first.</strong>
                    : !candidateAssessment ? <strong>Readiness unavailable. Refresh to check again.</strong>
                    : candidateAssessment.checkIn.length || firstIncomplete !== undefined ? <>
                      <strong><CircleAlert size={17} /> Review required</strong>
                      {candidateAssessment.checkIn.length > 0
                        ? <ul>{candidateAssessment.checkIn.map(code => <li key={code}>{labelIssue(code)}</li>)}</ul>
                        : firstIncomplete !== undefined && <p>{firstIncomplete === 1 ? balanceLabel : firstIncomplete === 2 ? "Review room readiness" : "Review guest and ID"}</p>}
                    </> : <strong><CheckCircle2 size={17} /> Ready for check-in</strong>}
                </div>
                <button type="button" className="btn btn-soft" disabled={busy || checking || roomsLoading} onClick={recheck}>
                  <RefreshCw size={15} /> Refresh readiness
                </button>
              </section>
              <EarlyDelay reservationId={reservationId} />
              <dl className="arrival-review">
                <div><dt>Guest <button type="button" disabled={busy} onClick={() => goTo(0)}>Edit guest</button></dt><dd>{human(reservation.guest_name)}{guestCount}</dd></div>
                <div><dt>Room <button type="button" disabled={busy} onClick={() => goTo(2)}>Edit room</button></dt><dd>{selectedRoomIsEligible ? `Room ${human(selected)}` : "Not selected"}</dd></div>
                <div><dt>Room type</dt><dd>{exceptionMode ? `${human(reservation.room_type)} → ${human(exceptionMode)}` : human(reservation.room_type)}</dd></div>
                <div><dt>Stay</dt><dd>{stay} ({nights} night{nights === 1 ? "" : "s"})</dd></div>
                <div><dt>Folio balance <button type="button" disabled={busy} onClick={() => goTo(1)}>Edit payment</button></dt>
                  <dd>{balance === null ? "Unavailable" : deskMoney(balance)}{invoice && !exceptionMode && <small>Applied payments · {deskMoney(invoice.paid)}</small>}</dd></div>
                {String(reservation.expected_arrival ?? "").trim() !== "" && <div><dt>Expected arrival</dt><dd>{human(reservation.expected_arrival)} · check-in opens at this time once the room is ready, subject to early arrival approval</dd></div>}
                {exceptionMode && exceptionFinancialsActive && <>
                  {exceptionResponsibility === "hotel"
                    ? <>
                        <div><dt>Stay total (unchanged)</dt><dd>{moneyExact(exceptionFinancialsActive.originalTotal)} — the guest keeps the agreed price</dd></div>
                        {exceptionDiff !== 0 && <div><dt>{exceptionDiff > 0 ? "Hotel absorbs" : "Rate difference (no refund applies)"}</dt><dd>{moneyExact(exceptionDiff)}</dd></div>}
                      </>
                    : <>
                        <div><dt>Stay total</dt><dd>{moneyExact(exceptionFinancialsActive.targetTotal)}{exceptionFinancialsActive.targetRate != null ? ` (${moneyExact(exceptionFinancialsActive.targetRate)} × ${human(exceptionFinancialsActive.nights)} night${Number(exceptionFinancialsActive.nights) === 1 ? "" : "s"})` : ` · ${human(exceptionFinancialsActive.nights)} night${Number(exceptionFinancialsActive.nights) === 1 ? "" : "s"} at varying rates`}</dd></div>
                        <div><dt>{exceptionDiff > 0 ? "Upgrade difference (guest pays)" : "Rate difference (no refund applies)"}</dt><dd>{moneyExact(exceptionDiff)}</dd></div>
                      </>}
                  <div><dt>Net paid toward folio</dt><dd>{moneyExact(paid)}</dd></div>
                </>}
              </dl>
              {exceptionMode && exceptionFinancialsActive && exceptionResponsibility === "guest" && exceptionDiff > 0 && !approvedException?.guestAcceptedAt && (
                <p className="arrival-notice warn">Guest acceptance of the {moneyExact(exceptionDiff)} difference must be recorded before check-in can complete.</p>
              )}
              {exceptionMode && exceptionFinancialsActive && (() => {
                const effectiveTotal = exceptionResponsibility === "guest" && exceptionDiff > 0 ? Number(exceptionFinancialsActive.targetTotal) : Number(exceptionFinancialsActive.originalTotal ?? reservation.total);
                return paid >= effectiveTotal
                  ? <p className="arrival-notice">Stay total covered.</p>
                  : <p className="arrival-notice warn">The stay total {moneyExact(effectiveTotal)} exceeds the {moneyExact(paid)} already paid. Collect {moneyExact(effectiveTotal - paid)} first, then return here.</p>;
              })()}
            </section>
          )}
        </div>
      </div>)}
    </Modal>
    {sheet === "identity" && <Modal isOpen size="sm" className="front-desk-arrival-dialog arrival-sheet"
      title="On-site ID check" description={name} confirmDiscard={false}
      onClose={() => { if (!busy) setSheet(null); }}
      footer={<div className="arrival-actions-row">
        <button className="btn btn-soft" onClick={() => setSheet(null)} disabled={busy}>Close</button>
        {(reservation.identity_status !== "verified" || idIssue) && <button className="btn desk-primary" disabled={!idChecked || busy} onClick={doVerify}>
          <ShieldCheck size={17}/> Verify ID
        </button>}
      </div>}>
      {reservation.identity_status === "verified" && !idIssue
        ? <p className="arrival-notice">On-site ID verified.</p>
        : <>
          <p>Match the name and photo on the original ID to the guest at the desk.</p>
          {!idRequired && <p className="arrival-notes">This check is optional for this stay.</p>}
          <label className="arrival-id-check"><input type="checkbox" checked={idChecked} onChange={event => setIdChecked(event.target.checked)} disabled={busy}/>I checked {name}’s ID in person.</label>
        </>}
      <p className="arrival-notes">Verify each staying guest separately in Registration.</p>
    </Modal>}
    {showInformation && <Modal isOpen size="md" className="front-desk-arrival-dialog arrival-sheet"
      title={sheet === "stay" ? "Stay details" : "Room type details"} description={name} onClose={() => setSheet(null)}
      footer={<button className="btn desk-primary" onClick={() => setSheet(null)}>Done</button>}>
      <dl className="arrival-review">
        <div><dt>Reservation</dt><dd>{reference}</dd></div>
        <div><dt>Room type</dt><dd>{roomLabel}</dd></div>
        {Boolean(reservation.room_number) && <div><dt>Assigned</dt><dd>Room {human(reservation.room_number)}</dd></div>}
        {chosenRoom && <div><dt>Selected</dt><dd>Room {selected}{chosenRoom.floor != null && ` · Floor ${human(chosenRoom.floor)}`}</dd></div>}
        <div><dt>Stay</dt><dd>{stay} · {nights} night{nights === 1 ? "" : "s"}{guestCount}</dd></div>
        <div><dt>Expected arrival</dt><dd>{reservation.expected_arrival ? human(reservation.expected_arrival) : "Not provided"}</dd></div>
        {Boolean(reservation.special_requests) && <div><dt>Stay notes</dt><dd>{String(reservation.special_requests)}</dd></div>}
      </dl>
    </Modal>}
    </>
  );
}
