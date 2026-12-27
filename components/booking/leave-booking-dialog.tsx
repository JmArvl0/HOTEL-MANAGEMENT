"use client";

import { useEffect, useRef, useState } from "react";
import { Modal } from "@/components/ui/Modal";
import { ModalNote } from "@/components/ui/modal-parts";
import { formatStayRange } from "@/lib/customer";

/** Asks before unsaved guest details are lost, and says what the guest keeps. */
export function LeaveBookingDialog({ roomType, checkIn, checkOut, holdExpiresAt, onStay, onLeave }: {
  roomType: string; checkIn: string; checkOut: string; holdExpiresAt?: string; onStay: () => void; onLeave: () => void;
}) {
  const keep = useRef<HTMLButtonElement>(null);
  const [now, setNow] = useState(Date.now);
  useEffect(() => {
    if (!holdExpiresAt) return;
    const timer = window.setInterval(() => setNow(Date.now()), 1000);
    return () => window.clearInterval(timer);
  }, [holdExpiresAt]);
  const left = holdExpiresAt ? Math.max(0, Math.ceil((Date.parse(holdExpiresAt) - now) / 1000)) : 0;
  return <Modal isOpen portal size="sm" className="guest-leave-dialog" title="Leave without saving?" onClose={onStay} initialFocusRef={keep}
    footer={<>
      <button type="button" className="btn btn-soft" onClick={onLeave}>Leave anyway</button>
      <button ref={keep} type="button" className="btn btn-accent" onClick={onStay}>Keep editing</button>
    </>}>
    <div className="modal-stack">
      {left > 0 && <div className="modal-keep">
        <div><strong>Your room is still held</strong><small>{roomType}, {formatStayRange(checkIn, checkOut)}</small></div>
        <b role="timer" aria-label="Time left">{Math.floor(left / 60)}:{String(left % 60).padStart(2, "0")}</b>
      </div>}
      <ModalNote tone="warn">{left > 0 ? "Changes since your last room hold will be lost." : "What you typed here will be lost. No room is held for you yet."}</ModalNote>
    </div>
  </Modal>;
}
