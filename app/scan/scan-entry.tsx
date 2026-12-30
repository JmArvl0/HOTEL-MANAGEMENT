"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useEffect, useState } from "react";
import { ArrowLeft, ArrowRight, ScanLine } from "lucide-react";
import { HavenLogo } from "@/components/ui/haven-logo";
import { QrScannerModal } from "@/components/qr/qr-scanner";
import { roomTokenFromHash } from "@/lib/qr/input";

const pendingRoom = "haven.pending-room-scan";

// A phone camera can open the placard while signed out. Retain only the room
// identifier in this tab for a short sign-in round trip, never an Express Pass.
function resumeRoom() {
  try {
    const pending = sessionStorage.getItem(pendingRoom);
    sessionStorage.removeItem(pendingRoom);
    if (pending) {
      const { expires, hash } = JSON.parse(pending);
      if (expires > Date.now() && typeof hash === "string") return roomTokenFromHash(hash);
    }
  } catch { /* Storage disabled. The guest can rescan after signing in. */ }
  return null;
}

export function ScanEntry({ role }: { role: string | null }) {
  const router = useRouter();
  const [token, setToken] = useState<string | null | undefined>();
  const home = !role ? "/" : role === "guest" ? "/account" : "/manager_dashboard";
  useEffect(() => {
    let cancelled = false;
    void Promise.resolve().then(() => {
      if (cancelled) return;
      const previous = role ? resumeRoom() : null;
      const code = roomTokenFromHash(location.hash) ?? previous;
      if (location.hash) history.replaceState(history.state, "", location.pathname);
      if (role && ["manager", "front_desk", "maintenance", "housekeeping"].includes(role)) {
        // Use the existing dashboard actions for filtered staff queues.
        window.location.replace("/manager_dashboard" + (code ? "#room=" + code : "#scan"));
        return;
      }
      setToken(code);
    });
    return () => { cancelled = true; };
  }, [role]);

  function startSignIn() {
    try {
      if (token) sessionStorage.setItem(pendingRoom, JSON.stringify({ hash: "#room=" + token, expires: Date.now() + 600000 }));
      else sessionStorage.removeItem(pendingRoom);
    } catch { /* A fresh scan is available after sign-in. */ }
  }

  function open(action: string, id?: string) {
    if (id && action === "guest_request") router.push("/account/requests?reservation=" + encodeURIComponent(id) + "&arrange=1");
    else if (id && action === "reservation") router.push("/my-reservations/" + encodeURIComponent(id));
    else router.push(home);
  }

  return <main className="haven-scan-page">
    <nav aria-label="Haven"><Link href={home}><HavenLogo size={26} />HAVEN</Link>
      <Link href={home}><ArrowLeft size={17} aria-hidden />{role === "guest" ? "My stay" : role ? "Workspace" : "Home"}</Link></nav>
    {token === undefined ? <p role="status">Opening scanner…</p> : !role ?
      <section className="scan-signin">
        <ScanLine size={34} aria-hidden />
        <h1>Room services</h1>
        <p>Sign in to see what’s available for your room.</p>
        <Link href="/login?callbackUrl=%2Fscan" onClick={startSignIn}>Sign in <ArrowRight size={18} aria-hidden /></Link>
      </section>
      : <QrScannerModal standalone initialToken={token} onCta={open} />}
  </main>;
}
