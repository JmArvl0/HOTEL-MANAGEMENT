"use client";

import { useState } from "react";
import { ArrowUpRight, BedDouble, Bell, Brush, DoorClosed, LogIn, LogOut, Wrench } from "lucide-react";
import { CareTasks, RoomSignal, roomName, useCarePhone, type CareView } from "@/components/manager/housekeeping-views";
import { Modal } from "@/components/ui/Modal";
import type { ReviewItem } from "@/lib/owner-oversight";
import "./owner-room-care.css";

type Context = { linked: Map<string, ReviewItem[]>; format: Intl.DateTimeFormat };
const readable = (value: string) => value.replaceAll("_", " ").replace(/^./, c => c.toUpperCase());
const linksFor = (row: ReviewItem, linked: Context["linked"]) => row.roomId ? linked.get(row.roomId) ?? [] : [];
const roomFor = (row: ReviewItem, linked: Context["linked"]) => linksFor(row, linked).find(item => item.queue === "rooms");
const recordIcons = { maintenance: Wrench, housekeeping: Brush, arrivals: LogIn, departures: LogOut, requests: Bell, rooms: BedDouble, stock: Brush };

export function OwnerCareDetail({ row, linked, format, summary = false }: Context & { row: ReviewItem; summary?: boolean }) {
  const room = roomFor(row, linked);
  const others = linksFor(row, linked).filter(item => item.queue !== "rooms" && item.id !== row.id);
  return <div className="ohk-detail">
    <h3>{readable(row.title)}</h3>
    {room?.blocked && <div className="ohk-block"><DoorClosed size={18} aria-hidden />Unavailable for assignment</div>}
    <dl className="ohk-facts">
      {row.due != null && <div><dt>{row.overdue ? "Overdue since" : "Due"}</dt><dd>{format.format(row.due)}</dd></div>}
      {row.created && <div><dt>Reported</dt><dd>{format.format(new Date(row.created))}</dd></div>}
      <div><dt>Task</dt><dd>{readable(row.status)} · {readable(row.detail)}</dd></div>
    </dl>
    {room && <div className="ohk-room-state"><BedDouble size={19} aria-hidden /><div>
      <strong>{room.title}</strong>
      <small>{[room.detail, room.status].filter(Boolean).join(" · ").split(" · ").map(readable).filter((part, i, all) => all.indexOf(part) === i).join(" · ")}</small>
    </div></div>}
    {others.length > 0 && <section className="ohk-work">
      <h4>Linked to this room</h4>
      {(summary ? others.slice(0, 3) : others).map(item => {
        const Icon = recordIcons[item.queue];
        return <div key={item.id}>
          <Icon size={18} aria-hidden />
          <div>
            <strong>{readable(item.title)}</strong>
            <small>{[item.status, item.detail].filter(Boolean).map(readable).join(" · ")}</small>
            {!summary && (item.created || item.due != null) && <small>{[
              item.created && "Reported " + format.format(new Date(item.created)),
              item.due != null && "Due " + format.format(item.due),
            ].filter(Boolean).join(" · ")}</small>}
          </div>
        </div>;
      })}
      {summary && others.length > 3 && <small>{others.length - 3} more in room review</small>}
    </section>}
  </div>;
}

export function OwnerRoomCare({ rows, linked, format, view, today }: Context & { rows: ReviewItem[]; view: CareView; today: string }) {
  const mobile = useCarePhone();
  const [reviewId, review] = useState("");
  const selected = rows.find(row => row.id === reviewId);
  const byId = new Map(rows.map(row => [row.id, row]));
  // Reuse the task layouts with only the facts in the read-only oversight snapshot.
  const tasks = rows.map(row => {
    const room = roomFor(row, linked);
    return {
      id: row.id, task: readable(row.title), status: row.status, room_number: row.room,
      room_floor: room?.floor, priority: row.priority, assignment_unknown: true, maintenance_blocked: room?.blocked, overdue: row.overdue,
      due: row.due == null ? undefined : format.format(row.due),
    };
  });
  return <div className="care-surface ohk">
    <CareTasks view={view} mobile={mobile} rows={tasks} today={today}>
      {(task, dialog) => {
        const row = byId.get(task.id)!;
        if (dialog) return <OwnerCareDetail row={row} linked={linked} format={format} />;
        return <div className="ohk-panel">
          <div className="ohk-title"><h2 tabIndex={-1}>{roomName(task)}</h2><RoomSignal item={task} /></div>
          <OwnerCareDetail row={row} linked={linked} format={format} summary />
          {row.roomId && <button className="si-button" type="button" onClick={() => review(row.id)}>
            Review room <ArrowUpRight size={16} aria-hidden />
          </button>}
        </div>;
      }}
    </CareTasks>
    {selected && <Modal isOpen className="desk-sheet ho-dialog" title={"Room " + selected.room}
      description="Housekeeping · Read-only" onClose={() => review("")}>
      <OwnerCareDetail row={selected} linked={linked} format={format} />
    </Modal>}
  </div>;
}
