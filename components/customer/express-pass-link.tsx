"use client";

import { ArrowRight, ChevronRight, QrCode } from "lucide-react";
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
};

export function ExpressPassLink({ href, reservationId, reference, checkedIn, roomType, dates, ticket }: PassProps) {
  const [open, setOpen] = useState(false);
  return <>
    <Link href={href} aria-haspopup="dialog" className={ticket ? "gr-button gr-primary" : checkedIn ? "stay-action" : "btn btn-accent"}
      onClick={event => {
        if (event.button !== 0 || event.metaKey || event.ctrlKey || event.shiftKey || event.altKey) return;
        event.preventDefault();
        setOpen(true);
      }}>
      {ticket ? <><QrCode size={18} aria-hidden="true" />Express Pass</>
        : checkedIn ? <><QrCode size={19} aria-hidden="true" />Express Pass<ChevronRight size={17} aria-hidden="true" /></>
        : <>View arrival pass<ArrowRight size={18} aria-hidden="true" /></>}
    </Link>
    {open && <Modal isOpen onClose={() => setOpen(false)} title="Digital Express Pass"
      description={roomType + " · " + dates} className="stay-pass-dialog" size="sm" portal>
      <CheckInQr reservationId={reservationId} confirmationNumber={reference} checkedIn={checkedIn} inDialog />
    </Modal>}
  </>;
}
