"use client";

import { useHydrated } from "@/hooks/use-hydrated";
import { useState } from "react";
import { CheckCircle2, KeyRound } from "lucide-react";
import { CreatePasswordForm } from "@/components/account/create-password";

/** After a booking, offers a password to a guest who has none (`email` is null once they have one).
 * "Maybe later" is remembered for this booking. */
type Props = { reservationId: string; email: string | null };

export function GuestAccountCard(props: Props) {
  const hydrated = useHydrated();
  return hydrated ? <BookingOffer key={props.reservationId} {...props} /> : null;
}

function BookingOffer({ reservationId, email }: Props) {
  const key = `haven-password-later:${reservationId}`;
  const [view, setView] = useState<"hidden" | "offer" | "form" | "created" | "later">(() => {
    try { if (localStorage.getItem(key) === "1") return "hidden"; } catch { /* Storage may be disabled. */ }
    return "offer";
  });

  if (view === "hidden" || (!email && view !== "created")) return null;
  if (view === "later") return <p className="guest-account-card" role="status">No problem. You can create a password anytime from your profile.</p>;
  return <section className="guest-account-card" aria-labelledby="guest-account-title">
    <h2 id="guest-account-title">Your guest account is ready!</h2>
    {view === "created" ? <p className="account-success" role="status"><CheckCircle2 size={16} aria-hidden="true" />Password created. Next time, sign in with it or with an email code.</p>
      : <p>You can sign in anytime using your email verification code. You can also create a password for future visits.</p>}
    {view === "form" && email && <CreatePasswordForm email={email} onCreated={() => setView("created")} onCancel={() => setView("offer")} />}
    {view === "offer" && <div className="create-password-actions">
      <button type="button" className="btn btn-accent" onClick={() => setView("form")}><KeyRound size={16} aria-hidden="true" />Create password</button>
      <button type="button" className="btn btn-soft" onClick={() => { try { localStorage.setItem(key, "1"); } catch { /* Asked again next time. */ } setView("later"); }}>Maybe later</button>
    </div>}
  </section>;
}
