"use client";

import { useMemo, useState } from "react";
import { BedDouble, ChevronRight, ClipboardList } from "lucide-react";
import { ActivityTimeline } from "@/components/reservations/activity-timeline";
import { stayActivity } from "@/components/reservations/stay-activity";
import { Modal } from "@/components/ui/Modal";
import { formatHotelDateTime } from "@/lib/format";
import { RoomAssignments } from "./room-assignment-history";
import { label, type ReservationDetail } from "./manager-dashboard-shared";
import styles from "@/components/reservations/activity-timeline.module.css";

type Props = {
  detail: ReservationDetail;
  oversight?: boolean;
  onFolio: () => void;
  onStay: () => void;
  onRequests: () => void;
  onReceipt?: (paymentId: string) => void;
};

function Milestones({ detail }: { detail: ReservationDetail }) {
  const { reservation, payments, turnover } = detail;
  const status = String(reservation.status);
  const inHouse = ["checked_in", "checked_out"].includes(status);
  const deposits = payments.filter(row => row.purpose === "reservation_deposit");
  const verified = deposits.find(row => row.status === "paid");
  const assigned = detail.assignments.find(row => row.status === "active") ?? detail.assignments[0];
  const rows = [
    ["Booked", reservation.created_at, true],
    ["Deposit submitted", deposits.find(row => row.submitted_at)?.submitted_at],
    ["Deposit verified", verified?.verified_at, !!verified],
    ["Confirmed", null, inHouse || status === "confirmed"],
    ["Room assigned", assigned?.assigned_at, !!assigned],
    ["Checked in", reservation.checked_in_at, inHouse],
    ["Checked out", reservation.checked_out_at, status === "checked_out"],
    ["Room turnover", turnover?.completed_at, false, turnover?.status],
  ] as const;
  return <dl>{rows.map(([name, at, done, stage]) =>
    <div key={name}><dt>{name}</dt><dd>{at ? formatHotelDateTime(String(at)) :
      done ? "Recorded" : stage ? label(stage) : "Not recorded"}</dd></div>)}</dl>;
}

export function StaffHistory({ detail, oversight, onFolio, onStay, onReceipt, onRequests }: Props) {
  const [panel, setPanel] = useState<"Room history" | "Stay milestones" | null>(null);
  const { reservation, room } = detail;
  const reference = String(reservation.confirmation_number || reservation.id);
  const events = useMemo(() => stayActivity({ ...detail,
    staff: { assignments: detail.assignments, documents: detail.documents, closedAt: detail.closedAt,
      turnover: oversight ? detail.turnover : null },
  }), [detail, oversight]);
  const number = room?.number || reservation.room_number;
  return <>
    <ActivityTimeline events={events} reference={reference}
      onFolio={onFolio} onStay={onStay} onRequest={onRequests} onReceipt={onReceipt}
      onRooms={() => setPanel("Room history")} />
    <div className={styles.timeline}>
      <div className={styles.shortcuts}>
        <button type="button" aria-haspopup="dialog" onClick={() => setPanel("Room history")}>
          <BedDouble size={17} aria-hidden />Room history
          <span>{number ? "Room " + number : "Unassigned"}</span>
          <ChevronRight size={16} aria-hidden />
        </button>
        {oversight && <button type="button" aria-haspopup="dialog" onClick={() => setPanel("Stay milestones")}>
          <ClipboardList size={17} aria-hidden />Stay milestones<ChevronRight size={16} aria-hidden />
        </button>}
      </div>
      {detail.maintenance.map(order => <div key={order.id} className={styles.block}>
        <strong>Maintenance block · {label(order.status)}</strong> {label(order.issue)}
      </div>)}
    </div>
    {panel && <Modal isOpen onClose={() => setPanel(null)} title={panel} description={reference} size="sm" focusableBody>
      <div className={styles.timeline}>
        <div className={styles.detail}>
          {panel === "Room history" ? <>
            <dl>
              <div><dt>Reserved type</dt><dd>{label(reservation.room_type)}</dd></div>
              <div><dt>Assigned room</dt><dd>{number || "Not assigned"}</dd></div>
              {room && <>
                <div><dt>Status</dt><dd>{label(room.status)}</dd></div>
                <div><dt>Housekeeping</dt><dd>{label(room.housekeeping)}</dd></div>
              </>}
            </dl>
            <RoomAssignments assignments={detail.assignments} />
          </> : oversight && <Milestones detail={detail} />}
        </div>
      </div>
    </Modal>}
  </>;
}
