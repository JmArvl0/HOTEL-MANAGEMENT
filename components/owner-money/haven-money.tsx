"use client";

import { useState, type ComponentProps } from "react";
import { ChartNoAxesCombined, Files, Wallet, CreditCard, RefreshCw, SlidersHorizontal } from "lucide-react";
import { SlidingRail } from "@/components/ui/sliding-rail";
import { ReviewDialog } from "@/components/cash-review/review-dialog";
import { correctionSummary, FolioDialog, stayText } from "@/components/folios/folio-dialog";
import { hotelRequest, useHotelResource } from "@/components/manager/hotel-operations-client";
import { DayDialog, FeeDialog, FinanceDialog, LimitDialog, StatementDialog, type Send } from "@/components/owner-money/money-dialogs";
import { OwnerPayments } from "@/components/payments/payment-recovery-desk";
import { OnlineDialog } from "@/components/payments/online-review-dialog";
import { OwnerRefunds } from "@/components/refunds/refund-desk";
import { MoneyCommand } from "./money-command";
import { MoneyRecords } from "@/components/owner-money/money-records";
import { MoneyRules } from "@/components/owner-money/money-rules";
import { HavenSkeletonCard } from "@/components/ui/haven-data-controls";
import type { Drawer } from "@/lib/cash-review";
import type { Folio } from "@/lib/folios";
import type { HotelFee } from "@/lib/hotel-operations";
import type { FinanceRecord, MoneyDay, OnlineCheck, OwnerMoney } from "@/lib/owner-money";
import "@/components/manager/staff-inbox.css";
import "@/components/manager/staff-task-dialog.css";
import "@/components/access/access.css";
import "@/components/admin/haven-governance.css";
import "@/components/catalog/haven-services.css";
import "@/components/maintenance/haven-repairs.css";
import "@/components/folios/haven-folios.css";
import "@/components/cash-review/haven-cash-review.css";
import "./haven-money.css";

const TABS = [["Now", ChartNoAxesCombined], ["Records", Files], ["Rules", SlidersHorizontal], ["Refunds", Wallet], ["Online payments", CreditCard]] as const;
export type Opened = { kind: "record"; row: FinanceRecord; from?: MoneyDay } | { kind: "online"; row: OnlineCheck } | { kind: "drawer"; row: Drawer } | { kind: "bill"; row: Folio } | { kind: "day"; row: MoneyDay } | { kind: "fee"; row?: HotelFee } | { kind: "limit" } | { kind: "check" };

/** Haven Money: who has each open amount, what every record says and the Owner's money rules. */
export default function HavenMoney({ startAtRules = false, startFeeCode }: { startAtRules?: boolean; startFeeCode?: string }) {
  const { data: money, error, loading, refresh } = useHotelResource<OwnerMoney>("/api/owner/money");
  const [view, setView] = useState(startAtRules ? 2 : 0);
  // A dialog keeps the state it opened with, so a failed refresh never removes what is being typed.
  const [opened, setOpened] = useState<{ item: Opened; live: boolean }>();
  const live = Boolean(money) && !error && !loading, close = () => setOpened(undefined), open = (item: Opened) => setOpened({ item, live });
  // Resolve the catalog link once, against the Owner's current rules. Keep that
  // version with the draft even if a later retry refreshes the list.
  const [pendingFee, setPendingFee] = useState(startAtRules ? startFeeCode : undefined);
  if (pendingFee && money && live) {
    setPendingFee(undefined);
    const row = money.fees.find(fee => fee.code === pendingFee);
    if (row) open({ kind: "fee", row });
  }
  const item = opened?.item;
  // Failed saves keep their entries and idempotency key. Recheck the affected record
  // before a retry if the subsequent refresh also failed.
  const send: Send = async (url, body, method) => {
    if (loading || !money) throw new Error("Wait for the latest records.");
    try {
      const current = error ? await hotelRequest<OwnerMoney>("/api/owner/money") : money;
      if ((item?.kind === "record" && !current.records.some(row => row.id === item.row.id && row.state === item.row.state))
        || (item?.kind === "online" && !current.online.some(row => row.id === item.row.id))
        || (item?.kind === "drawer" && !current.drawers.some(row => row.id === item.row.id && !row.reviewed))
        || (item?.kind === "fee" && item.row && !current.fees.some(row => row.code === item.row!.code && row.version === item.row!.version))) {
        throw new Error("This record changed. Reopen it to see the latest details.");
      }
      return await hotelRequest(url, body, method);
    }
    finally { await refresh(); }
  };
  const saveBill: ComponentProps<typeof FolioDialog>["save"] = async (folio, request, idempotencyKey) => {
    if (!live || !money?.folios.some(row => row.id === folio.id && row.reservationId === folio.reservationId)) throw new Error("Refresh to enable corrections.");
    const saved = await send<{ folioBalance?: number; folioCredit?: number }>(request.url, { ...request.body, idempotencyKey });
    return correctionSummary(saved);
  };
  const head = <header className="si-title"><h1 className="sr-only">Haven Money</h1>
    {money && <div className="si-options"><SlidingRail active={String(view)} role="tablist" scrollControls aria-label="View">{TABS.map(([name, Icon], index) => <button key={name} role="tab" id={`hm-tab-${index}`} aria-controls="hm-panel" aria-selected={view === index} tabIndex={view === index ? 0 : -1} onClick={() => setView(index)}><Icon size={16} aria-hidden />{name}</button>)}</SlidingRail>
      <button className="si-button hc-refresh" aria-label="Refresh" title="Refresh" disabled={loading} onClick={() => void refresh()}><RefreshCw size={16} aria-hidden /><span>Refresh</span></button></div>}</header>;
  if (!money) return <section className="si-workspace gv hs hr hf hc hm" aria-label="Haven Money">{head}{error && !loading
    ? <div className="si-box si-empty" role="alert"><h3>Money records could not be loaded</h3><p>No amounts are shown because they could not be checked. Nothing was changed.</p><button className="si-button gv-retry" onClick={() => void refresh()}><RefreshCw size={15} aria-hidden />Try again</button></div>
    : <div role="status" aria-label="Loading money records"><HavenSkeletonCard hasHeader /></div>}</section>;

  const can = Boolean(opened?.live), latest = <T extends { id: string }>(rows: T[], row: T) => rows.find(other => other.id === row.id) ?? row;
  const nextDrawer = money.drawers.find(drawer => !drawer.reviewed), readOnly = "Changes are off until HAVEN loads the latest records.";
  const retryRead = error ? { refresh, loading } : undefined;
  return <section className="si-workspace gv hs hr hf hc hm" aria-label="Haven Money">{head}
    <div className="hs-panel" id="hm-panel" role="tabpanel" aria-labelledby={`hm-tab-${view}`}>
      {error && <div className="si-box hs-cleared" role="alert"><p><strong>The latest update did not load.</strong> These are the records from {new Date(money.at).toLocaleTimeString("en-US", { hour: "numeric", minute: "2-digit", timeZone: "Asia/Manila" })}. You can read them, but changes are off until HAVEN checks again.</p><button className="si-button" disabled={loading} onClick={() => void refresh()}><RefreshCw size={15} aria-hidden />Check again</button></div>}
      {view === 0 ? <MoneyCommand money={money} live={live} onOpen={open} bills={() => { setView(1); document.getElementById("hm-tab-1")?.focus(); }} /> : view === 1 ? <MoneyRecords money={money} live={live} onOpen={open} saveBill={saveBill} retryRead={retryRead} /> : view === 4 ? <OwnerPayments money={money} onReview={live ? row => open({ kind: "online", row }) : undefined} /> : view === 3 ? <OwnerRefunds money={money} edit={live ? row => open({ kind: "record", row }) : undefined} /> : <MoneyRules money={money} live={live} onOpen={open} />}
    </div>
    {item?.kind === "record" && <FinanceDialog key={item.row.id} record={latest(money.records, item.row)} live={can} send={send} onClose={close} back={item.from && { name: "Back to the day", go: () => open({ kind: "day", row: item.from! }) }} />}
    {item?.kind === "online" && <OnlineDialog key={item.row.id} item={latest(money.online, item.row)} waiting={money.online.some(other => other.id === item.row.id)} live={live} retry={error && !loading ? () => void refresh() : undefined} send={send} onClose={close} />}
    {item?.kind === "day" && <DayDialog key={item.row.date} day={item.row} records={money.records.filter(record => record.day === item.row.date)} live={can} onOpen={row => open({ kind: "record", row, from: item.row })} onClose={close} />}
    {item?.kind === "drawer" && <ReviewDialog key={item.row.id} item={{ kind: "drawer", row: latest(money.drawers, item.row) }} canReview={live && money.drawers.some(row => row.id === item.row.id)} readOnly={readOnly}
      retry={error && !loading ? () => void refresh() : undefined}
      next={nextDrawer && nextDrawer.id !== item.row.id && live ? () => open({ kind: "drawer", row: nextDrawer }) : undefined} onClose={close}
      save={async (_, notes) => { await send(`/api/accounting/cash-shifts/${item.row.id}`, { action: "reconcile", ...(notes && { notes }) }, "PATCH"); return "Drawer reviewed."; }} />}
    {item?.kind === "bill" && <FolioDialog key={item.row.id} folio={latest(money.folios, item.row)} stay={stayText(latest(money.folios, item.row))} limit={Infinity}
      canFix={can && live && money.folios.some(row => row.id === item.row.id)} readOnly={readOnly} onClose={close} save={saveBill} retryRead={retryRead} />}
    {item?.kind === "check" && <StatementDialog today={money.today} send={send} onClose={close} />}
    {item?.kind === "limit" && <LimitDialog limit={money.limit} send={send} onClose={close} />}
    {item?.kind === "fee" && <FeeDialog key={item.row?.code ?? "new"} fee={item.row} fees={money.fees} send={send} onClose={close} />}
  </section>;
}
