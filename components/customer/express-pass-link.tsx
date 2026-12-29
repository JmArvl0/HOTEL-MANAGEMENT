"use client";

import { ArrowUpRight, QrCode } from "lucide-react";
import Link from "next/link";
import { useState } from "react";
import { Modal } from "@/components/ui/Modal";
import { CheckInQr } from "./check-in-qr";

type PassProps = {
  href: string;
  reservationId: string;
  reference: string;
  checkedIn: boolean;
  roomType: string;
  dates: string;
  ticket?: boolean;
  validIdRequired?: boolean;
};

export function ExpressPassLink({ href, reservationId, reference, checkedIn, roomType, dates, ticket, validIdRequired }: PassProps) {
  const [open, setOpen] = useState(false);
  return <>
    <Link href={href} aria-haspopup="dialog" className={ticket ? "gr-button gr-primary" : "pocket-pass"}
      aria-label={ticket ? undefined : checkedIn ? "Express Pass" : "View arrival pass"}
      onClick={event => {
        if (event.button !== 0 || event.metaKey || event.ctrlKey || event.shiftKey || event.altKey) return;
        event.preventDefault();
        setOpen(true);
      }}>
      {ticket ? <><QrCode size={18} aria-hidden="true" />Express Pass</>
        : <>
          <QrCode size={56} strokeWidth={1.6} aria-hidden="true" />
          <span><strong>{checkedIn ? "Express Pass" : "View arrival pass"}</strong><small>{reference}</small></span>
          <ArrowUpRight aria-hidden="true" size={21} />
        </>}
    </Link>
    {open && <Modal isOpen onClose={() => setOpen(false)} title="Digital Express Pass"
      description={roomType + " · " + dates} className="stay-pass-dialog" size="sm" portal>
      <CheckInQr reservationId={reservationId} confirmationNumber={reference} checkedIn={checkedIn} validIdRequired={validIdRequired} inDialog />
    </Modal>}
  </>;
}
