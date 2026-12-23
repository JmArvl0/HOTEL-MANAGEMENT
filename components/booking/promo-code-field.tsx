"use client";

import { useEffect, useRef, useState } from "react";
import { BadgePercent, ChevronDown, Loader2 } from "lucide-react";
import { fetchPublic, readResponse } from "@/lib/client-errors";
import { userMessage } from "@/lib/errors";
import { formatPeso } from "@/lib/format";
import { promoReason, promoReasonMessage, type AppliedPromo } from "@/lib/promo-codes";
import "./promo-code-field.css";

const ERROR_ID = "booking-field-promoCode-error";

/**
 * Optional promo code for the stay on screen. The server checks the code and gives the
 * saving; this only shows it. The room hold checks the code again and freezes the price.
 */
export function PromoCodeField({ stay, applied, totalBefore, error, draftCode, disabled, onChange, onError, onEdit }: {
  /** One room type, or each room's type when several rooms are booked together. */
  stay: { roomType?: string; roomTypes?: string[]; checkIn: string; checkOut: string; holdToken?: string };
  applied: AppliedPromo | null;
  totalBefore: number;
  error?: string;
  /** A code typed before the form was restored. It is checked again. */
  draftCode?: string;
  disabled?: boolean;
  onChange: (promo: AppliedPromo | null) => void;
  onError: (message: string) => void;
  onEdit: () => void;
}) {
  const [open, setOpen] = useState(Boolean(applied || draftCode));
  const [code, setCode] = useState(applied?.code ?? draftCode ?? "");
  const [checking, setChecking] = useState(Boolean(draftCode) && !applied);
  const inputRef = useRef<HTMLInputElement>(null);
  const removeRef = useRef<HTMLButtonElement>(null);
  const focusNext = useRef<"input" | "remove" | null>(null);

  useEffect(() => {
    const target = focusNext.current === "input" ? inputRef.current : focusNext.current === "remove" ? removeRef.current : null;
    focusNext.current = null;
    target?.focus();
  }, [open, applied]);

  async function check(value: string, focus = true) {
    const fallback = "We couldn't check this code. Please try again.";
    let message = fallback;
    try {
      const response = await fetchPublic("/api/booking/promo-code", { method: "POST", headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ ...stay, code: value }) });
      const body = await readResponse(response);
      if (response.ok && body.data) return onChange(body.data as AppliedPromo);
      const reason = promoReason(String(body.code));
      message = reason ? promoReasonMessage(reason, body.detail) : userMessage(body.error, fallback);
    } catch { /* The fallback message covers a broken response. */ }
    finally { setChecking(false); }
    focusNext.current = null;
    onError(message);
    if (focus) inputRef.current?.focus();
  }

  const restored = useRef(false);
  useEffect(() => {
    if (!draftCode || applied || restored.current) return;
    restored.current = true;
    void check(draftCode, false);
  });

  function apply() {
    if (checking) return;
    const value = code.trim().toUpperCase();
    if (!value) { onError("Enter a promo code."); inputRef.current?.focus(); return; }
    setCode(value); onError(""); setChecking(true);
    focusNext.current = "remove";
    void check(value);
  }

  return <div className="promo-code">
    {applied ? <div className="promo-code-applied">
      <BadgePercent size={20} aria-hidden="true" />
      <div>
        <strong>{applied.code}</strong>
        <span>{applied.offer} {applied.position ? `room ${applied.position}, where it saves the most` : "the room charge"}</span>
      </div>
      <button ref={removeRef} type="button" className="promo-code-remove" disabled={disabled}
        onClick={() => { focusNext.current = "input"; setCode(""); onChange(null); onEdit(); }}>
        Remove{" "}<span className="sr-only">promo code {applied.code}</span>
      </button>
      <input type="hidden" name="promoCode" value={applied.code} />
    </div> : !open ? <button type="button" className="promo-code-toggle" aria-expanded={false}
      onClick={() => { focusNext.current = "input"; setOpen(true); }}>
      <BadgePercent size={18} aria-hidden="true" /> Have a promo code? <ChevronDown size={18} aria-hidden="true" />
    </button> : <div className="promo-code-entry">
      <label htmlFor="booking-promo-code">Promo code <small>Optional</small></label>
      <div>
        <input ref={inputRef} id="booking-promo-code" name="promoCode" value={code} maxLength={20} readOnly={checking}
          autoCapitalize="characters" autoComplete="off" autoCorrect="off" spellCheck={false} enterKeyHint="done"
          aria-invalid={Boolean(error) || undefined} aria-describedby={error ? ERROR_ID : undefined}
          onChange={event => { setCode(event.target.value.toUpperCase()); if (error) onError(""); }}
          onKeyDown={event => { if (event.key === "Enter") { event.preventDefault(); apply(); } }} />
        <button type="button" className="btn btn-soft" onClick={apply} disabled={checking || disabled} aria-busy={checking || undefined}>
          {checking ? <><Loader2 className="spin" size={16} aria-hidden="true" /> Checking</> : "Apply"}
        </button>
      </div>
    </div>}
    <div aria-live="polite">
      {applied && <p className="promo-code-saving">You save <strong>{formatPeso(applied.discount)}</strong>. Stay total <s><span className="sr-only">was </span>{formatPeso(totalBefore)}</s> <strong><span className="sr-only">now </span>{formatPeso(totalBefore - applied.discount)}</strong></p>}
      {!applied && error && <small className="form-field-error" id={ERROR_ID}>{error}</small>}
    </div>
  </div>;
}
