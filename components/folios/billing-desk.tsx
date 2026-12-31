"use client";

import { useMemo, useState, type ComponentProps } from "react";
import { ArrowUpRight, BedDouble, CalendarDays, ChevronRight, FileText, History, NotebookTabs, ReceiptText, WalletCards } from "lucide-react";
import { SlidingRail } from "@/components/ui/sliding-rail";
import { fixKinds, type Folio } from "@/lib/folios";
import { BillingDirectory, asMoney } from "./billing-directory";
import { BillingCoast } from "./billing-overview";
import { FolioDialog, day, fixTitle, placeOf, signedPeso, stayText } from "./folio-dialog";
import { RoomNights } from "./room-nights";
import css from "./billing-desk.module.css";

type Props = Pick<ComponentProps<typeof FolioDialog>, "save" | "readOnly" | "canFix" | "limit" | "retryRead"> & {
  folios: Folio[]; search?: string; setSearch?: (query: string) => void;
  onOpen?: (folio: Folio) => void;
  onPayments?: (folio: Folio) => void;
  onReservation?: (id: string) => void;
};

const panels = [["bill", "Entries", ReceiptText], ["history", "Corrections", History], ["stay", "Stay details", NotebookTabs]] as const;

export function BillingDesk({ folios, search, setSearch, onOpen, onPayments, onReservation, ...actions }: Props) {
  const [dialog, setDialog] = useState<{ folio: Folio; edit: boolean; entry?: string }>();
  const [panel, setPanel] = useState("bill");
  const rows = useMemo(() => folios.map(folio => ({ ...folio, corrected: folio.fixes.length > 0,
    date: folio.when === "upcoming" ? folio.stay?.checkIn : folio.stay?.checkOut })), [folios]);
  const current = dialog && folios.find(f => f.id === dialog.folio.id);
  const recent = useMemo(() => folios.flatMap(f => f.fixes.map(fix => ({ f, fix })))
    .sort((a, b) => b.fix.at.localeCompare(a.fix.at)).slice(0, 10), [folios]);

  return <>
    <BillingDirectory rows={rows} scope="All guest bills" search={search} setSearch={setSearch}>
      {folio => {
        const upcoming = folio.when === "upcoming", room = placeOf(folio);
        const status = folio.credit ? "Guest credit" : folio.closed ? "Closed" : upcoming ? folio.missed ? "Arrival date passed, not checked in" : "Not due until arrival" : folio.due ? "Balance due" : "Settled";
        const edit = actions.canFix && fixKinds(folio).length > 0;
        const view = () => onOpen ? onOpen(folio) : setDialog({ folio, edit: false });
        return <article key={folio.id} className={css.bill}>
          <header className={css.hero}>
            <BillingCoast />
            <div><span>{room}</span><small>{folio.confirmation || folio.reservationId}</small></div>
            <h2>{folio.guest}</h2>
            <p><span><BedDouble size={16} aria-hidden />{folio.roomType || room}</span>
              {folio.stay && <span><CalendarDays size={16} aria-hidden />{day(folio.stay.checkIn)} – {day(folio.stay.checkOut)}</span>}</p>
          </header>
          <div className={css.body}>
            <div className={css.balance}>
              <div><span>{status}</span><strong>{asMoney(folio.credit || folio.due)}</strong></div>
              {edit && <button className="btn btn-accent" type="button" onClick={() => setDialog({ folio, edit: true })}>Correct folio</button>}
            </div>
            <div className={css.calc}><span>Total charges <b>{asMoney(folio.total)}</b></span><span>Paid <b>{asMoney(folio.paid)}</b></span></div>
            {!actions.canFix && actions.readOnly && <p className={css.note}>{actions.readOnly}</p>}
            <SlidingRail role="group" active={panel} aria-label="Folio sections">
              {panels.map(([value, text, Icon]) => <button key={value} aria-pressed={value === panel} type="button" onClick={() => setPanel(value)}><Icon size={16} aria-hidden />{text}</button>)}
            </SlidingRail>
            {panel === "stay" ? <div className={css.stay}>
              <p>{stayText(folio)}</p><p>Reservation · {folio.confirmation || folio.reservationId}</p>
              {folio.stay && <RoomNights nights={folio.nights} checkIn={folio.stay.checkIn} checkOut={folio.stay.checkOut} />}
              {onReservation && folio.stay && <button type="button" className="btn btn-soft" onClick={() => onReservation(folio.reservationId)}>Open stay <ArrowUpRight size={16} aria-hidden /></button>}
            </div> : <ul className={css.entries} aria-label={panel === "bill" ? "Folio entries" : "Corrections"}>
              {panel === "bill" && <>
                {folio.booking !== 0 && <li><BedDouble aria-hidden /><span>{folio.booking > 0 ? "Room and booking" : "Other changes"}</span><b>{folio.booking < 0 ? "−" : ""}{asMoney(Math.abs(folio.booking))}</b></li>}
                {folio.charges.map(charge => <li key={charge.id}><ReceiptText aria-hidden /><span>{charge.name}{charge.removed > 0 && <small>{asMoney(charge.removed)} reversed</small>}</span><b>{asMoney(charge.amount)}</b></li>)}
              </>}
              {folio.fixes.toSorted((a, b) => b.at.localeCompare(a.at)).map(fix => <li key={fix.id}>
                <button type="button" className={css.correction} onClick={() => setDialog({ folio, edit: false, entry: fix.id })}>
                  <History aria-hidden /><span>{fixTitle(folio, fix)}<small>{day(fix.at)} · {fix.reason}</small></span><b>{signedPeso(fix.amount)}</b><ChevronRight aria-hidden />
                </button>
              </li>)}
              {panel === "history" && !folio.fixes.length && <li>No corrections recorded</li>}
              {panel === "bill" && <li><WalletCards aria-hidden /><span>Payments applied</span><b>{folio.paid ? "−" : ""}{asMoney(folio.paid)}</b></li>}
            </ul>}
          </div>
          <footer className={css.footer}>
            <button className="btn btn-soft" type="button" onClick={view}><FileText size={16} aria-hidden />Open folio</button>
            {onPayments && <button type="button" className="btn btn-soft" onClick={() => onPayments(folio)}>Payments <ChevronRight size={15} aria-hidden /></button>}
          </footer>
        </article>;
      }}
    </BillingDirectory>
    {recent.length > 0 && <details className={css.recent}><summary>Recent corrections</summary>
      {recent.map(({ f, fix }) => <button type="button" key={fix.id} onClick={() => setDialog({ folio: f, edit: false, entry: fix.id })}>
        <span>{f.guest} · {fixTitle(f, fix)}<small>{day(fix.at)} · {fix.reason}</small></span><b>{signedPeso(fix.amount)}</b>
      </button>)}
    </details>}
    {dialog && <FolioDialog key={dialog.folio.id} {...actions} canFix={actions.canFix && !!current} startFix={dialog.edit} initialEntry={dialog.entry}
      folio={current ?? dialog.folio} stay={stayText(current ?? dialog.folio)} onClose={() => setDialog(undefined)} />}
  </>;
}
