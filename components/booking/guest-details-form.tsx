"use client";
import { fetchPublic, readResponse } from "@/lib/client-errors";

import { userMessage } from "@/lib/errors";
import { FormFieldError, focusFirstFormError, formFieldProps, type FormFieldErrors } from "@/components/ui/form-field-errors";
import { MobileNumberField, type MobileNumberDraft } from "@/components/ui/mobile-number-field";
import { useEffect, useRef, useState, type ComponentProps, type FormEvent, type ReactNode } from "react";
import { useRouter } from "next/navigation";
import { ArrowRight, Car, ChevronDown, Coffee, ConciergeBell } from "lucide-react";
import { preArrivalServices, type PreArrivalOptions } from "@/lib/inventory-request-options";
import { HavenErrorAlert } from "@/components/ui/haven-data-controls";
import type { BreakfastChoice } from "@/lib/breakfast";
import { formatPeso } from "@/lib/format";
import type { TransportationPreferences } from "@/lib/transportation-display";
import { FleetRideOptions } from "@/components/customer/fleet-ride-options";
import { RideLocationField } from "@/components/customer/ride-location-field";
import { RideScheduleField } from "@/components/customer/ride-schedule-field";
import { editableFleetRideNotes, readFleetOptions, vehicleSeatOptions } from "@/lib/fleet-pickup-input";
import { BookingEstimate, BookingPass } from "@/components/booking/booking-pass";
import { ChoiceCard } from "@/components/booking/choice-card";
import { formatArrival, quickArrivals } from "@/lib/arrival-time-options";
import "./guest-details-form.css";
import { GroupStaySummary } from "@/components/booking/group-stay-summary";
import { groupEstimate, guestCount, nightCount, sumPesos, type GroupRoom } from "@/lib/group-booking";
import { PromoCodeField } from "@/components/booking/promo-code-field";
import { promoLines, promoReason, promoReasonMessage, type AppliedPromo } from "@/lib/promo-codes";
import { publicDepositEstimate } from "@/lib/public-booking-information";
import type { DepositPolicy } from "@/lib/booking";
import { BookingProgress } from "@/components/booking/booking-progress";
import { EmailCodeStep, type EmailCode } from "@/components/booking/email-code-step";
import { LeaveBookingDialog } from "./leave-booking-dialog";
import { BOOKING_LEAVE_EVENT, leaveBooking } from "@/lib/booking-leave";
import { discardGuestDetailsDraft, guestDetailsEntry, readGuestDetailsDraft, saveGuestDetailsDraft, type GuestDetailsDraft } from "@/lib/guest-details-draft";

const stillValid = (expiresAt: string) => Date.parse(expiresAt) > Date.now();

/** The chosen room, as the page priced it. */
type StaySummary = Pick<ComponentProps<typeof BookingPass>, "id" | "roomType" | "roomNumber" | "checkIn" | "checkOut" | "guests" | "nights" | "photos"> & {
  rate: number | null; rateVaries?: boolean; total: number; deposit?: number; remainingBalance?: number;
};

type Props = { verifyEmail?: boolean; draftScope?: string; draftExpiresAt?: string | null; roomId?: string; holdToken?: string; holdExpiresAt?: string; roomType: string; checkIn: string; checkOut: string; guests: number; checkInFrom: string; defaults: Record<string, string>; initialRequests?: string[]; initialArrival?: string; initialTransport?: TransportationPreferences | null; preArrival?: PreArrivalOptions; breakfast?: BreakfastChoice | null; initialBreakfast?: boolean; initialPromo?: AppliedPromo | null; depositPolicy?: DepositPolicy; intro?: ReactNode; summary?: StaySummary;
  changeStayHref?: string;
  /** A code from a booking whose rooms changed. It is checked again. */
  recheckPromo?: string;
  /** Several rooms booked together, instead of the one room above. */
  group?: { rooms: GroupRoom[]; promoPosition?: number; summary: Omit<ComponentProps<typeof GroupStaySummary>, "total" | "depositDue" | "remainingBalance"> } };

const SERVICE_OPTIONS = [
  { value: "PICKUP", label: "Pickup to the hotel" },
  { value: "DROPOFF", label: "Hotel drop-off" },
  { value: "ROUND_TRIP", label: "Round trip" },
] as const;

export function GuestDetailsForm(props: Props) {
  const [draft, setDraft] = useState<GuestDetailsDraft>();
  const edited = useRef(false);
  const { draftScope, draftExpiresAt } = props;
  useEffect(() => {
    if (!draftScope) return;
    if (draftExpiresAt && Date.parse(draftExpiresAt) <= Date.now()) {
      discardGuestDetailsDraft(guestDetailsEntry());
      return;
    }
    const saved = readGuestDetailsDraft(draftScope);
    if (!saved) return;
    const frame = requestAnimationFrame(() => {
      if (!edited.current) setDraft(saved);
    });
    return () => cancelAnimationFrame(frame);
  }, [draftScope, draftExpiresAt]);
  return <GuestDetailsFields key={draft ? "restored" : "initial"} {...props} draft={draft} onEdit={() => { edited.current = true; }} />;
}

function GuestDetailsFields({ verifyEmail = false, draftScope, draft, onEdit, roomId, holdToken, holdExpiresAt, roomType, checkIn, checkOut, guests, checkInFrom, defaults, initialRequests = [], initialArrival = "", initialTransport = null, preArrival, breakfast, initialBreakfast, initialPromo = null, depositPolicy, intro, summary, changeStayHref, recheckPromo, group }: Props & { draft?: GuestDetailsDraft; onEdit: () => void }) {
  const router = useRouter(); const [error, setError] = useState(""); const [loading, setLoading] = useState(false);
  const [fields, setFields] = useState<FormFieldErrors>({});
  const values = draft?.values;
  const [noArrival, setNoArrival] = useState(values ? values.noArrival === "yes" : Boolean(holdToken && !initialArrival)); // A hold without a time was saved as "I don't know".
  const [dirty, setDirty] = useState(Boolean(draft));
  const formRef = useRef<HTMLFormElement>(null);
  const requestsRef = useRef<HTMLDetailsElement>(null);
  // The Review page links directly to the note and the request checklist.
  useEffect(() => {
    const reveal = () => {
      const details = requestsRef.current;
      if (!details || !["#guest-note", "#guest-requests"].includes(window.location.hash)) return;
      details.open = true;
      const target = details.querySelector<HTMLElement>(window.location.hash === "#guest-note" ? "#guest-note" : "summary");
      target?.focus({ preventScroll: true });
      target?.scrollIntoView?.({ block: "center" });
    };
    reveal();
    window.addEventListener("hashchange", reveal);
    return () => window.removeEventListener("hashchange", reveal);
  }, []);
  // What the booking card beside the form shows while the guest types.
  const [live, setLive] = useState({ firstName: values?.firstName ?? defaults.firstName ?? "", lastName: values?.lastName ?? defaults.lastName ?? "", expectedArrival: values?.expectedArrival ?? initialArrival });
  const arrivalRef = useRef<HTMLInputElement>(null);
  const arrivalChoices = quickArrivals(checkInFrom);
  const mobileDraft = useRef(draft?.mobile);
  const pending = useRef(false);
  const attempt = useRef<{ body: string; id: string } | undefined>(undefined);
  // Booking without an account: the form stays mounted behind the code step, so going back keeps it.
  const [emailCode, setEmailCode] = useState<EmailCode>();
  const [codeStep, setCodeStep] = useState(false);
  const [emailVerified, setEmailVerified] = useState(!verifyEmail);
  const checkedDetails = useRef<Record<string, unknown>>({});
  const errorRef = useRef<HTMLDivElement>(null);
  const prefix = "booking-field";
  const fieldProps = (field: string) => formFieldProps(fields, field, prefix);
  const fieldError = (field: string) => <FormFieldError errors={fields} field={field} prefix={prefix} />;
  const [withBreakfast, setWithBreakfast] = useState(breakfast?.mode === "included" || (values?.breakfast ? values.breakfast === "with" : Boolean(initialBreakfast)));
  const selectedBreakfast = withBreakfast ? breakfast : null;
  // A restored draft keeps the code from its hold; any other typed code is checked again.
  const keepsPromo = !draft || values?.promoCode === initialPromo?.code;
  const [promo, setPromo] = useState<AppliedPromo | null>(keepsPromo && initialPromo ? { ...initialPromo, position: group?.promoPosition } : null);
  const groupPrice = group && depositPolicy ? groupEstimate(group.summary.rooms.map(room => room.total), depositPolicy, promo) : null;
  const roomTotal = group ? sumPesos(group.summary.rooms.map(room => room.total)) : summary?.total ?? breakfast?.roomTotal ?? 0;
  // The room hold sets the real total and deposit. These figures only show what to expect.
  const price = (total: number, deposit: number, balance: number) => {
    if (!promo || !depositPolicy) return { total, deposit, balance };
    const reduced = total - promo.discount;
    const due = publicDepositEstimate(reduced, depositPolicy) ?? 0;
    return { total: reduced, deposit: due, balance: reduced - due };
  };
  const breakfastPrice = breakfast && (withBreakfast ? price(breakfast.total, breakfast.deposit, breakfast.balance) : price(breakfast.roomTotal, breakfast.roomDeposit, breakfast.roomBalance));
  const setPromoError = (message: string) => setFields(current => message ? { ...current, promoCode: message }
    : Object.fromEntries(Object.entries(current).filter(([key]) => key !== "promoCode")));
  const [leaving, setLeaving] = useState<{ go: () => void } | null>(null);
  const agreed = useRef(false);
  useEffect(() => {
    if (!dirty) return;
    const warn = (event: BeforeUnloadEvent) => { if (agreed.current) return; event.preventDefault(); event.returnValue = true; };
    const confirmLeave = (event: Event) => {
      event.preventDefault();
      setLeaving({ go: (event as CustomEvent<() => void>).detail });
    };
    const beforeLink = (event: MouseEvent) => {
      if (event.button !== 0 || event.metaKey || event.ctrlKey || event.shiftKey || event.altKey) return;
      const link = event.target instanceof Element ? event.target.closest("a[href]") : null;
      if (!(link instanceof HTMLAnchorElement) || (link.target && link.target !== "_self") ||
          link.hasAttribute("download") || link.hasAttribute("data-booking-keep-form")) return;
      const destination = new URL(link.href);
      if (destination.origin !== window.location.origin ||
          destination.pathname + destination.search === window.location.pathname + window.location.search) return;
      event.preventDefault();
      event.stopPropagation();
      leaveBooking(() => router.push(destination.pathname + destination.search + destination.hash));
    };
    window.addEventListener("beforeunload", warn);
    window.addEventListener(BOOKING_LEAVE_EVENT, confirmLeave);
    document.addEventListener("click", beforeLink, true);
    return () => {
      window.removeEventListener("beforeunload", warn);
      window.removeEventListener(BOOKING_LEAVE_EVENT, confirmLeave);
      document.removeEventListener("click", beforeLink, true);
    };
  }, [dirty, router]);
  // Amenities come from live Manager-linked inventory (server-supplied); services stay
  // structured constants. No hardcoded amenity fallback ever renders here.
  const amenities = preArrival?.amenities ?? [];
  const services = preArrival?.services ?? preArrivalServices();
  // The booking stores the ride and sharing permission until payment confirms the stay.
  const [needRide, setNeedRide] = useState(values?.needRide ? values.needRide === "yes" : Boolean(initialTransport));
  const [serviceType, setServiceType] = useState(values?.serviceType ?? initialTransport?.serviceType ?? "PICKUP");
  const requestOptions = draft?.requestOptions ?? initialRequests;
  const fleetOptions = draft ? {
    ridePreferences: draft.ridePreferences,
    sharingEnabled: Boolean(values?.sharingEnabled),
    vehicleSeats: vehicleSeatOptions.find(seats => String(seats) === values?.vehicleSeats),
    luggageCount: values?.luggageCount ? Number(values.luggageCount) : undefined,
  } : initialTransport?.fleetOptions;

  function recordEdit() {
    onEdit();
    setDirty(true);
    if (!draftScope || !formRef.current) return;
    const entry = guestDetailsEntry(true);
    const formElement = formRef.current;
    if (!entry) return;
    // Capture conditional controls after their change handlers update the form.
    queueMicrotask(() => {
      if (formElement.isConnected && entry === guestDetailsEntry()) {
        saveGuestDetailsDraft(entry, draftScope, formElement, mobileDraft.current);
      }
    });
  }
  function clearFieldError(name: string) {
    if (!fields[name]) return;
    setFields(current => Object.fromEntries(Object.entries(current).filter(([key]) => key !== name)));
    if (Object.keys(fields).length === 1 && error === "Please check the highlighted details.") setError("");
  }
  function chooseArrival(time: string) {
    if (arrivalRef.current) arrivalRef.current.value = time;
    setNoArrival(false);
    setLive(current => ({ ...current, expectedArrival: time }));
    clearFieldError("expectedArrival");
    recordEdit();
  }
  function updateMobile(value: MobileNumberDraft) {
    mobileDraft.current = value;
    recordEdit();
  }

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (pending.current) return;
    const formElement = event.currentTarget;
    const form = new FormData(formElement);
    setError(""); setFields({});
    if (!noArrival && !form.get("expectedArrival")) {
      const errors = { expectedArrival: "Choose an arrival time or select that you do not know it yet." };
      setFields(errors); setError("Please check the highlighted details."); focusFirstFormError(formElement, errors); return;
    }
    const field = (key: string) => String(form.get(key) ?? "");
    if (!promo && field("promoCode").trim()) {
      const errors = { promoCode: "Apply this code or clear it to continue." };
      setFields(errors); setError("Please check the highlighted details."); focusFirstFormError(formElement, errors); return;
    }
    const payload: Record<string, unknown> = {
      ...(group ? { rooms: group.rooms } : { roomId, roomType: field("roomType"), guests: Number(field("guests")),
        breakfastOfferId: withBreakfast ? breakfast?.id : undefined }),
      holdToken, checkIn: field("checkIn"), checkOut: field("checkOut"),
      promoCode: promo?.code,
      firstName: field("firstName"), lastName: field("lastName"),
      email: field("email"), mobile: field("mobile"), address: field("address"), nationality: field("nationality"),
      expectedArrival: field("expectedArrival"),
      // Checkboxes repeat names; collect them explicitly instead of FormData's last-value-wins.
      requestOptions: form.getAll("requestOption").map(String),
      specialRequests: field("specialRequests"),
      ...(needRide ? { transportationPreferences: {
        serviceType,
        ...(serviceType === "PICKUP" || serviceType === "ROUND_TRIP" ? { pickupLocation: field("pickupLocation").trim() } : {}),
        ...(serviceType === "DROPOFF" ? { dropoffLocation: field("dropoffLocation").trim() } : {}),
        ...(serviceType === "ROUND_TRIP" ? { returnLocation: field("returnLocation").trim(), returnDate: field("returnDate"), returnTime: field("returnTime") } : {}),
        pickupDate: field("pickupDate"), pickupTime: field("pickupTime"),
        passengerCount: Number(field("passengerCount")),
        specialInstructions: field("rideNote").trim() || undefined,
        fleetOptions: readFleetOptions(form),
      } } : {}),
    };
    if (emailVerified) return placeHold(formElement, payload);
    checkedDetails.current = payload;
    const sentCode = emailCode && emailCode.email === String(payload.email).trim().toLowerCase() && stillValid(emailCode.expiresAt);
    if (sentCode) { setCodeStep(true); return; }
    pending.current = true; setLoading(true);
    const result = await sendCode();
    pending.current = false; setLoading(false);
    if (result.verified) { setEmailVerified(true); return placeHold(formElement, payload); }
    if (!result.error) { setCodeStep(true); return; }
    setFields(result.fields ?? {});
    setError(result.error);
    focusFirstFormError(formElement, result.fields ?? {});
  }

  async function sendCode(): Promise<{ error?: string; fields?: FormFieldErrors; verified?: boolean }> {
    const fallback = "We couldn't send the code. Check your email address and try again.";
    try {
      const response = await fetchPublic("/api/booking/email-code", { method: "POST", headers: { "Content-Type": "application/json" },
        body: JSON.stringify(checkedDetails.current) });
      const body = await readResponse(response);
      if (!response.ok) {
        const issues = body.fields && typeof body.fields === "object" ? body.fields as FormFieldErrors : {};
        return { fields: issues, error: Object.keys(issues).length ? "Please check the highlighted details." : userMessage(body.error, fallback) };
      }
      if (body.verified) return { verified: true };
      if (typeof body.challengeId !== "string") return { error: fallback };
      setEmailCode({ email: String(checkedDetails.current.email).trim().toLowerCase(), challengeId: body.challengeId,
        expiresAt: body.expiresAt, resendAvailableAt: body.resendAvailableAt });
      return {};
    } catch { return { error: fallback }; }
  }

  async function confirmCode(code: string) {
    const { firstName, lastName, mobile } = checkedDetails.current;
    const fallback = "We couldn't check the code. Try again.";
    try {
      const response = await fetchPublic("/api/booking/email-code/verify", { method: "POST", headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ challengeId: emailCode?.challengeId, code, firstName, lastName, mobile }) });
      const body = await readResponse(response);
      if (!response.ok) {
        // A used-up code can't be entered again, so the next request must send a new one.
        if (body.code === "CODE_SPENT" || body.code === "EMAIL_REFUSED") setEmailCode(current => current && { ...current, expiresAt: new Date(0).toISOString(), resendAvailableAt: new Date(0).toISOString() });
        return userMessage(body.error, fallback);
      }
    } catch { return fallback; }
    setEmailVerified(true);
    if (formRef.current && !await placeHold(formRef.current, checkedDetails.current)) {
      setCodeStep(false);
      requestAnimationFrame(() => { if (!formRef.current?.contains(document.activeElement)) errorRef.current?.focus(); });
    }
  }

  async function placeHold(formElement: HTMLFormElement, payload: Record<string, unknown>): Promise<boolean> {
    const entry = guestDetailsEntry();
    pending.current = true; setLoading(true);
    try {
      const bodyKey = JSON.stringify(payload);
      let storedKey: string | undefined;
      if (globalThis.crypto.subtle) {
        const hash = await globalThis.crypto.subtle.digest("SHA-256", new TextEncoder().encode(bodyKey));
        storedKey = "haven-hold:" + Array.from(new Uint8Array(hash), part => part.toString(16).padStart(2, "0")).join("");
      }
      let storedId: string | null = null;
      try { if (storedKey) storedId = sessionStorage.getItem(storedKey); } catch { /* Private browsing can disable storage. */ }
      const attemptId = attempt.current?.body === bodyKey ? attempt.current.id : storedId ?? crypto.randomUUID();
      attempt.current = { body: bodyKey, id: attemptId };
      try { if (storedKey) sessionStorage.setItem(storedKey, attemptId); } catch { /* In-memory retry remains available. */ }
      const response = await fetchPublic("/api/booking/holds", { method: "POST", headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ ...payload, attemptId }) });
      const body = await readResponse(response);
      if (!response.ok) {
        const refused = promoReason(String(body.code));
        if (refused) setPromo(null);
        const issues: FormFieldErrors = refused ? { promoCode: promoReasonMessage(refused) }
          : body.fields && typeof body.fields === "object" ? body.fields as FormFieldErrors : {};
        setFields(issues);
        setError(Object.keys(issues).length ? "Please check the highlighted details." : userMessage(body.error, "We couldn't confirm your room hold. Try again with the same details to check this booking attempt."));
        focusFirstFormError(formElement, issues);
        if (body.code === "HOLD_ATTEMPT_EXPIRED" || body.code === "RETRY_PAYLOAD_CONFLICT") {
          attempt.current = undefined;
          try { if (storedKey) sessionStorage.removeItem(storedKey); } catch { /* In-memory retry remains available. */ }
        }
        return false;
      }
      if (typeof body.token !== "string") throw new Error("Missing hold");
      try { if (storedKey) sessionStorage.removeItem(storedKey); } catch { /* The booking succeeded. */ }
      discardGuestDetailsDraft(entry);
      setDirty(false);
      if (formElement.isConnected) router.push(`/booking/review/${body.token}`);
      return true;
    } catch { setError("We couldn't confirm your room hold. Try again with the same details to check this booking attempt."); return false; }
    finally { pending.current = false; setLoading(false); }
  }
  const form = <form ref={formRef} className="booking-form-card" hidden={codeStep} onSubmit={submit} onChange={event => {
    const input = event.target;
    if (!(input instanceof HTMLInputElement || input instanceof HTMLSelectElement || input instanceof HTMLTextAreaElement)) return;
    if (input.name) recordEdit();
    if (input.name in live) setLive(current => ({ ...current, [input.name]: input.value }));
    clearFieldError(input.dataset.errorField ?? input.name);
  }}>
    {draft && <p role="status">Draft restored. Review your details before continuing.</p>}
    <input type="hidden" name="roomType" value={roomType}/><input type="hidden" name="checkIn" value={checkIn}/><input type="hidden" name="checkOut" value={checkOut}/><input type="hidden" name="guests" value={guests}/>
    <div className="booking-form-grid" role="group" aria-label="Guest contact">
      <label>First name<input id="guest-name" name="firstName" defaultValue={values?.firstName ?? defaults.firstName} autoComplete="given-name" required maxLength={80} {...fieldProps("firstName")} />{fieldError("firstName")}</label>
      <label>Last name<input name="lastName" defaultValue={values?.lastName ?? defaults.lastName} autoComplete="family-name" required maxLength={80} {...fieldProps("lastName")} />{fieldError("lastName")}</label>
      <label>Email<input id="guest-email" name="email" type="email" defaultValue={values?.email ?? defaults.email} autoComplete="email" required maxLength={200} {...fieldProps("email")} />{fieldError("email")}</label>
      <div id="guest-mobile"><MobileNumberField name="mobile" defaultValue={defaults.mobile} draft={draft?.mobile} onDraftChange={updateMobile} error={fields.mobile} errorId="booking-field-mobile-error" /></div>
      <label>Address<input id="guest-address" name="address" defaultValue={values?.address ?? defaults.address} autoComplete="street-address" required maxLength={300} {...fieldProps("address")} />{fieldError("address")}</label>
      <label>Nationality (optional)<input name="nationality" defaultValue={values?.nationality ?? defaults.nationality} maxLength={80} {...fieldProps("nationality")} />{fieldError("nationality")}</label>
    </div>
    <section className="guest-arrival" aria-labelledby="arrival-title">
      <h2 id="arrival-title">When will you arrive?</h2>
      <div className="arrival-field">
      {arrivalChoices.length > 0 && <div className="guest-times" role="group" aria-label="Common arrival times">
        {arrivalChoices.map(time => <button key={time} type="button" aria-pressed={!noArrival && live.expectedArrival === time} onClick={() => chooseArrival(time)}>{formatArrival(time)}</button>)}
      </div>}
        <label className="guest-visually-hidden" htmlFor="expected-arrival">Expected arrival</label>
        <input ref={arrivalRef} id="expected-arrival" name="expectedArrival" type="time" required={!noArrival} disabled={noArrival}
          defaultValue={values?.expectedArrival ?? initialArrival} aria-invalid={Boolean(fields.expectedArrival) || undefined}
          aria-describedby={fields.expectedArrival ? "booking-field-expectedArrival-error arrival-note" : "arrival-note"} />
        {fieldError("expectedArrival")}
        <label className="request-option"><input type="checkbox" name="noArrival" value="yes" checked={noArrival} onChange={event => { setNoArrival(event.target.checked); clearFieldError("expectedArrival"); }} />I don’t know my arrival time yet</label>
        <small id="arrival-note" className="arrival-note">Standard check-in starts at {checkInFrom}. Front Desk can confirm an earlier arrival when the room is ready.</small>
      </div>
    </section>
    {breakfast && <fieldset className="breakfast-choice">
      <legend><Coffee size={19} aria-hidden="true" />Breakfast</legend>
      {breakfast.mode === "optional" && <div className="bk-choices">
        <ChoiceCard name="breakfast" value="without" title="Room only" hint="No extra charge" checked={!withBreakfast} onChoose={() => setWithBreakfast(false)} />
        <ChoiceCard name="breakfast" value="with" title="Room with breakfast" hint={`${guestCount(breakfast.guests)}, ${breakfast.mornings} ${breakfast.mornings === 1 ? "morning" : "mornings"}, +${formatPeso(breakfast.price)}`}
          checked={withBreakfast} onChoose={() => setWithBreakfast(true)} />
      </div>}
      <div aria-live="polite">
        {withBreakfast && <p>{breakfast.mode === "included" && <>Included for {guestCount(breakfast.guests)}, {breakfast.mornings} {breakfast.mornings === 1 ? "morning" : "mornings"}. </>}{breakfast.venue} · {breakfast.start}–{breakfast.end} hotel time.</p>}
        {breakfastPrice && !summary && <p><strong>Estimated total {formatPeso(breakfastPrice.total)}</strong> · Deposit {formatPeso(breakfastPrice.deposit)} · Balance {formatPeso(breakfastPrice.balance)}</p>}
      </div>
    </fieldset>}
    <fieldset className="booking-ride-choice" id="booking-transportation">
      <legend><Car size={19} aria-hidden="true" />Transportation</legend>
      <div className="bk-choices">
        <ChoiceCard name="needRide" value="no" title="I will get there myself" hint="You can add a ride later" checked={!needRide} onChoose={() => setNeedRide(false)} />
        <ChoiceCard name="needRide" value="yes" title="Arrange a ride" hint="Fare confirmed separately" checked={needRide} onChoose={() => setNeedRide(true)} />
      </div>
      <div hidden={!needRide}>
        <p>Once your stay is confirmed, we’ll share your name, mobile number and trip details with Fleet. The fare will appear on your folio.</p>
        <fieldset disabled={!needRide} className="booking-form-grid transport-ride-fields" aria-label="Ride details">
          <label className="wide">Service type<select name="serviceType" value={serviceType} onChange={(e) => setServiceType(e.target.value)}>{SERVICE_OPTIONS.map((option) => <option value={option.value} key={option.value}>{option.label}</option>)}</select></label>
          {(serviceType === "PICKUP" || serviceType === "ROUND_TRIP") && <RideLocationField wide name="pickupLocation"
            label={serviceType === "ROUND_TRIP" ? "Arrival pickup location" : "Pickup location"} placeholder="e.g. NAIA Terminal 3, Pasay City"
            defaultValue={values?.pickupLocation ?? initialTransport?.pickupLocation} fields={fields} prefix={prefix} />}
          {serviceType === "DROPOFF" && <RideLocationField wide name="dropoffLocation" label="Destination"
            placeholder="e.g. NAIA Terminal 3, Pasay City" defaultValue={values?.dropoffLocation ?? initialTransport?.dropoffLocation} fields={fields} prefix={prefix} />}
          <RideScheduleField key={serviceType === "DROPOFF" ? "departure" : "arrival"} label="Pickup date" name="pickupDate" type="date"
            min={checkIn} max={checkOut} defaultValue={(values?.serviceType === serviceType ? values.pickupDate : undefined) ?? (initialTransport?.serviceType === serviceType ? initialTransport.pickupDate : serviceType === "DROPOFF" ? checkOut : checkIn)}
            fields={fields} prefix={prefix} />
          <RideScheduleField label="Pickup time" name="pickupTime" type="time" defaultValue={values?.pickupTime ?? initialTransport?.pickupTime ?? ""}
            fields={fields} prefix={prefix} hint="Manila time" />
          {serviceType === "ROUND_TRIP" && (<>
            <RideLocationField wide name="returnLocation" label="Departure destination" placeholder="e.g. NAIA Terminal 1, Pasay City"
              defaultValue={values?.returnLocation ?? initialTransport?.returnLocation} fields={fields} prefix={prefix} />
            <RideScheduleField label="Return date" name="returnDate" type="date" min={checkIn} max={checkOut}
              defaultValue={values?.returnDate ?? initialTransport?.returnDate ?? checkOut} fields={fields} prefix={prefix} />
            <RideScheduleField label="Return time" name="returnTime" type="time" defaultValue={values?.returnTime ?? initialTransport?.returnTime ?? ""}
              fields={fields} prefix={prefix} hint="Manila time" />
          </>)}
          <label>Passengers<input name="passengerCount" type="number" min={1} max={20} defaultValue={values?.passengerCount ?? initialTransport?.passengerCount ?? (guests > 20 ? 20 : guests)} required {...fieldProps("passengerCount")} />{fieldError("passengerCount")}</label>
          <label className="wide">Ride notes (optional)<textarea name="rideNote" rows={2} maxLength={500} placeholder="Flight, terminal or bags"
            defaultValue={values?.rideNote ?? editableFleetRideNotes(initialTransport?.specialInstructions, initialTransport?.fleetOptions?.vehicleSeats) ?? ""}
            {...fieldProps("specialInstructions")} />{fieldError("specialInstructions")}</label>
          <FleetRideOptions fields={fields} prefix={prefix} saved={fleetOptions} />
        </fieldset>
      </div>
    </fieldset>
    <details ref={requestsRef} id="guest-requests" className="booking-optional" open={requestOptions.length > 0 || Boolean(values?.specialRequests ?? defaults.specialRequests)}>
      <summary><ConciergeBell size={19} aria-hidden="true" />Room preferences & requests (optional)<ChevronDown size={18} aria-hidden="true" /></summary>
      <div className="booking-form-options">
      <small>Choose up to 12 items or requests. We’ll forward them when your stay is confirmed.</small>
      {fieldError("requestOptions")}
      <p className="request-options-subhead">Amenities &amp; items</p>
      {amenities.length ? (
        <div className="request-options-list">{amenities.map((option) => <label className="request-option" key={option.value}><input type="checkbox" name="requestOption" data-error-field="requestOptions" aria-invalid={Boolean(fields.requestOptions) || undefined} aria-describedby={fields.requestOptions ? "booking-field-requestOptions-error" : undefined} value={option.value} defaultChecked={requestOptions.includes(option.value)}/><span>{option.label}</span></label>)}</div>
      ) : (
        <p className="request-options-unavailable">Request items are temporarily unavailable.</p>
      )}
      <p className="request-options-subhead">Special requests</p>
      <div className="request-options-list">{services.map((option) => <label className="request-option" key={option.value}><input type="checkbox" name="requestOption" data-error-field="requestOptions" aria-invalid={Boolean(fields.requestOptions) || undefined} aria-describedby={fields.requestOptions ? "booking-field-requestOptions-error" : undefined} value={option.value} defaultChecked={requestOptions.includes(option.value)}/><span>{option.label}</span></label>)}</div>
      <label className="booking-form-other"><span>Note for the Front Desk</span><textarea id="guest-note" name="specialRequests" defaultValue={values?.specialRequests ?? defaults.specialRequests} maxLength={1000} rows={3} {...fieldProps("specialRequests")} />{fieldError("specialRequests")}</label>
    </div></details>
    {depositPolicy && <PromoCodeField stay={{ ...(group ? { roomTypes: group.rooms.map(room => room.roomType) } : { roomType }), checkIn, checkOut, holdToken }} applied={promo} totalBefore={selectedBreakfast?.total ?? roomTotal}
      error={fields.promoCode} draftCode={keepsPromo ? recheckPromo : values?.promoCode} disabled={loading}
      onChange={setPromo} onError={setPromoError} onEdit={recordEdit} />}
    {error && <div ref={errorRef} tabIndex={-1}><HavenErrorAlert title="Booking needs attention" body={error} variant="customer" /></div>}<button className="btn btn-accent" disabled={loading}>{verifyEmail && !emailVerified ? loading ? "Sending your code…" : "Email me a code" : loading ? group ? "Securing your rooms…" : "Securing your room…" : "Review booking"}<ArrowRight size={17}/></button>
  </form>;
  const steps = <>
    {form}
    {leaving && <LeaveBookingDialog roomType={roomType} checkIn={checkIn} checkOut={checkOut} holdExpiresAt={holdExpiresAt} onStay={() => setLeaving(null)}
      onLeave={() => { agreed.current = true; discardGuestDetailsDraft(guestDetailsEntry()); setLeaving(null); leaving.go(); }} />}
    {codeStep && emailCode && <EmailCodeStep code={emailCode} onConfirm={confirmCode} onResend={async () => (await sendCode()).error}
      confirmLabel={group ? "Confirm and hold rooms" : "Confirm and hold room"}
      confirmingLabel={group ? "Holding your rooms…" : "Holding your room…"}
      onBack={() => {
        setCodeStep(false);
        requestAnimationFrame(() => formRef.current?.querySelector<HTMLInputElement>("#guest-email")?.focus());
      }} />}
  </>;
  if (!summary && !group) return steps;
  const stayPrice = summary && (breakfastPrice ?? price(summary.total, summary.deposit ?? 0, summary.remainingBalance ?? 0));
  return <>
    <BookingProgress current={codeStep ? "Verify email" : "Guest details"} verifyEmail={verifyEmail} />
    {group && groupPrice && <BookingEstimate total={groupPrice.total} deposit={groupPrice.deposit} changeStayHref={changeStayHref}>
      <GroupStaySummary {...group.summary} total={groupPrice.total}
      rooms={group.summary.rooms.map((room, index) => promo?.position === index + 1
        ? { ...room, total: sumPesos([room.total, -promo.discount]), deposit: groupPrice.deposits[index], lines: [...room.lines ?? [], { label: `Promo ${promo.code}`, amount: -promo.discount }] } : room)}
      depositDue={{ label: "Estimated deposit", amount: groupPrice.deposit }} remainingBalance={groupPrice.balance} />
    </BookingEstimate>}
    {summary && stayPrice && <BookingEstimate total={stayPrice.total} deposit={summary.deposit == null ? undefined : stayPrice.deposit} changeStayHref={changeStayHref}>
      <BookingPass id={summary.id} roomType={summary.roomType} roomNumber={summary.roomNumber} photos={summary.photos}
      checkIn={summary.checkIn} checkOut={summary.checkOut} nights={summary.nights} guests={summary.guests}
      name={`${live.firstName} ${live.lastName}`.trim()} arrival={noArrival ? "" : live.expectedArrival} ride={needRide}
      lines={[...(promo ? promoLines(promo, summary.total) : [{ label: `Room, ${nightCount(summary.nights)}`, amount: summary.total }]),
        ...(selectedBreakfast ? [{ label: "Breakfast", amount: selectedBreakfast.price }] : [])]}
      note={summary.rate == null ? undefined : `${summary.rateVaries ? "From " : ""}${formatPeso(summary.rate)} a night`}
      total={stayPrice.total} payToday={summary.deposit == null ? undefined : stayPrice.deposit} payLater={summary.remainingBalance == null ? undefined : stayPrice.balance} />
    </BookingEstimate>}
    <div className="guest-fields">
      <div className="guest-intro" hidden={codeStep}>{intro}</div>
      {steps}
    </div>
  </>;
}
