"use client";

import Image from "next/image";
import Link from "next/link";
import { useState } from "react";
import { ArrowLeft, CheckCircle2, CircleAlert, Printer, RefreshCw } from "lucide-react";
import { fetchPublic, readResponse } from "@/lib/client-errors";
import { ConfirmDialog } from "@/components/ui/Modal";
import { HavenLogo } from "@/components/ui/haven-logo";
import "./qr-placard.css";

type Props = {
  room: { id: string; number: string; floor: number; type: string };
  dataUrl: string;
  canRotate: boolean;
};

export function QrPlacard({ room, dataUrl, canRotate }: Props) {
  const [current, setCurrent] = useState(dataUrl);
  const [loaded, setLoaded] = useState(false);
  const [confirming, setConfirming] = useState(false);
  const [rotating, setRotating] = useState(false);
  const [replaced, setReplaced] = useState(false);
  const [problem, setProblem] = useState("");
  const printable = loaded && !problem && !rotating;

  async function rotate() {
    if (!canRotate || rotating) return;
    setRotating(true);
    try {
      const response = await fetchPublic(`/api/qr/room/${encodeURIComponent(room.id)}/rotate`, { method: "POST" });
      const body = await readResponse(response);
      if (!response.ok || !body.data?.dataUrl) throw new Error();
      setLoaded(false);
      setCurrent(body.data.dataUrl);
      setReplaced(true);
    } catch {
      // An interruption can follow a successful replacement. Never offer a stale code to print.
      setProblem("We couldn’t confirm the replacement. Reload to check the current QR before printing.");
    } finally {
      setRotating(false);
    }
  }

  return <main className="qr-placard-page" data-printable={!!printable}>
    <Link className="placard-back" href="/manager_dashboard"><ArrowLeft size={17} aria-hidden />Hotel workspace</Link>
    <div className="placard-layout">
      <div className="placard-preview">
        <article className="qr-placard-sheet" id="qr-placard-sheet" aria-label={`Room ${room.number} placard`}>
          <div className="placard-brand"><HavenLogo size={24} />HAVEN</div>
          <p className="placard-room">Room <strong>{room.number}</strong></p>
          <p>Floor {room.floor} · {room.type}</p>
          {problem || rotating ? <div className="placard-placeholder">{problem ? <CircleAlert size={34} aria-hidden /> : "Replacing…"}</div>
            : <Image unoptimized loading="eager" width={320} height={320} className="placard-code" src={current}
              alt={`Room ${room.number} QR code`} onLoad={() => setLoaded(true)}
              onError={() => setProblem("The QR didn’t load. Reload the placard before printing.")} />}
          <strong className="placard-hint">Scan for room services</strong>
          <p>For guests and hotel staff</p>
        </article>
      </div>
      <section className="placard-actions" aria-labelledby="placard-title">
        {printable && <span className="placard-state"><CheckCircle2 size={17} aria-hidden />{replaced ? "New QR active" : "Active room QR"}</span>}
        <h1 id="placard-title">Room placard</h1>
        {problem ? <>
          <p className="placard-problem" role="alert">{problem}</p>
          <button type="button" onClick={() => window.location.reload()}><RefreshCw size={17} aria-hidden />Reload placard</button>
        </> : <>
          <p role="status">{rotating ? "Replacing the room QR…" : replaced
            ? `The old code no longer works. Print and post this placard in Room ${room.number}.`
            : "Guests can request service. Staff see room details and work for their role."}</p>
          <button type="button" className="placard-print" disabled={!printable} onClick={() => window.print()}>
            <Printer size={18} aria-hidden />Print or save as PDF
          </button>
          {canRotate && <button type="button" disabled={rotating} onClick={() => setConfirming(true)}>
            <RefreshCw size={17} aria-hidden />Replace QR code
          </button>}
        </>}
      </section>
    </div>
    <ConfirmDialog isOpen={confirming} title={`Replace the QR for Room ${room.number}?`}
      message="The printed placard will stop working immediately. Print and post the new code after replacement."
      onClose={() => setConfirming(false)} onConfirm={rotate} loading={rotating} variant="danger" confirmText="Replace QR" />
  </main>;
}
