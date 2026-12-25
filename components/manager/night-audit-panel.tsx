"use client";
import { CircleAlert, CircleCheck, Info, RefreshCw } from "lucide-react";
import { CloseStatus } from "./close-status";
import { userMessage } from "@/lib/errors";
import {useRef,useState} from "react";
import type {NightAudit} from "@/lib/hotel-operations";
import {hotelRequest,useHotelResource} from "./hotel-operations-client";
import { DownloadMenu, printDownload } from "@/components/ui/download-menu";
import {formatHotelDateTime,formatStayDate} from "@/lib/format";
import {cashMoney as formatPeso} from "@/lib/cash-shift-display";
import {OperationsConfirm} from "./operations-confirm";
import {ModalChange,ModalNote,ModalRows} from "@/components/ui/modal-parts";
import {shiftDate} from "@/lib/analytics/types";
import FinanceCloseHistory from "./finance-close-history";
import OperatingDayCoverage from "@/components/owner/operating-day-coverage";
import ManagerCorrectionLimit from "@/components/owner/manager-correction-limit";
import StayTimeSettingsPanel from "@/components/owner/stay-time-settings";
import FinanceHandoffsPanel from "@/components/owner/finance-handoffs-panel";

// Plain-language close checks: what is wrong and who fixes it. Unknown codes fall back
// to the code itself so a new server check is never hidden.
const CLOSE_CHECKS: Record<string, string> = {
  UNRESOLVED_DEPARTURE: "A guest due to leave is still checked in. Front Desk checks the guest out or extends the stay.",
  UNRESOLVED_ARRIVAL: "An arrival is still waiting. Front Desk checks the guest in, or records a no-show or cancellation.",
  OPEN_CASH_SHIFT: "A cash drawer from this day is still open. Its cashier closes it, or the day-close Manager closes it in Cash & Shifts.",
  CALENDAR_DAY_STILL_OPEN: "This calendar day has not ended yet. Close it after midnight hotel time.",
  CLOSE_CUTOFF_NOT_REACHED: "The no-show cutoff for this day has not passed yet.",
  LEDGER_RECONCILIATION_REQUIRED: "A guest folio does not add up. The day-close Manager reviews it in Guest Folios.",
  FROZEN_RATES_REQUIRED: "A stay is missing its saved nightly rate. Review the booking before closing.",
  OPERATING_DAY_NOT_ACTIVE: "Operating-day tracking is not on yet.",
  UNRECONCILED_CASH_SHIFT: "A closed drawer still needs variance review in Drawer & Refund Review.",
  FOLIO_TOTAL_REVIEW: "A folio total looks different from its stay. Check it when you can.",
  PENDING_INSPECTIONS: "Rooms are waiting for a Manager inspection.",
  OPEN_HANDOVER_WORK: "Department follow-ups are still open.",
};
const closeCheck = (code: string) => CLOSE_CHECKS[code] ?? code.replaceAll("_", " ").toLowerCase();
// Role is imported separately to keep this panel free of server/database imports.
export default function NightAuditPanel({role,onReservation,onCash,onFolios,readOnly=false}:{role:import("@/lib/types").Role;onReservation?:(id:string)=>void;onCash?:()=>void;onFolios?:()=>void;readOnly?:boolean}){
 const{data,error:loadError,loading,refresh}=useHotelResource<NightAudit>("/api/staff/night-audit");
 const[error,setError]=useState(""),[busy,setBusy]=useState(false),[reviewed,setReviewed]=useState(false),[activation,setActivation]=useState(false),[done,setDone]=useState("");
 const [confirm,setConfirm]=useState(false);
 const canManage=!loading&&!loadError&&!readOnly && data?.canManage===true && (role==="manager"||role==="owner");
 const pending=useRef<{businessDate:string;expectedVersion:number;idempotencyKey:string}|null>(null);
 async function close(){if(!data?.active||!canManage||!reviewed||busy||data.blockers.length)return;
 setConfirm(false);setReviewed(false);setBusy(true);setError("");if(pending.current?.businessDate!==data.businessDate||pending.current?.expectedVersion!==data.version)pending.current={businessDate:data.businessDate,expectedVersion:data.version,idempotencyKey:crypto.randomUUID()};try{const result=await hotelRequest<{business_date:string;snapshot?:{bookedNights:number}}>("/api/staff/night-audit/close",pending.current),posted=result.snapshot?.bookedNights;setDone(`Operating day ${result.business_date} closed.${posted?` ${posted} room ${posted===1?"charge":"charges"} posted.`:""}`);pending.current=null;setReviewed(false);await refresh();}catch(e){setError(userMessage((e as Error), "We couldn't confirm the update. Check the record before trying again."));}finally{setBusy(false);}}
 async function activate(){if(!canManage||busy||data?.active)return;setBusy(true);setError("");try{await hotelRequest("/api/staff/operational-date",{});setActivation(false);await refresh();}catch(e){setError(userMessage((e as Error), "We couldn't confirm the update. Check the record before trying again."));}finally{setBusy(false);}}
 return <section className={`hotel-ops ops-audit${readOnly?" si-workspace":""}`}><header className="si-title"><h2>Operating day and night audit</h2>
 <button className="si-button" disabled={loading||busy} onClick={()=>{setReviewed(false);setConfirm(false);setActivation(false);void refresh();}}><RefreshCw size={15} aria-hidden="true"/>Refresh night audit</button></header>
 {confirm&&canManage&&data?.active&&<OperationsConfirm title="Close the hotel day?" action={"Close "+formatStayDate(data.businessDate)} cancel={()=>setConfirm(false)} confirm={()=>void close()}>
 <ModalChange before={{label:"Now",value:formatStayDate(data.businessDate),text:"Open"}} after={{label:"After you close",value:formatStayDate(shiftDate(data.businessDate,1)),text:"Open"}}/>
 {data.metrics&&<ModalRows rows={[["Net receipts",formatPeso(data.metrics.netReceipts)],["Outstanding",formatPeso(data.metrics.outstanding)]]}/>}
 {data.warnings.length>0&&<ModalNote tone="warn" title={data.warnings.length+" carry-forward "+(data.warnings.length===1?"check":"checks")}>{data.warnings.map((w,i)=><span className="modal-note-line" key={i}>{closeCheck(w.code)}</span>)}</ModalNote>}
 <ModalNote title="You can’t undo this">The closed record is permanent. HAVEN checks for blockers again before it closes.</ModalNote>
 </OperationsConfirm>}{(error||loadError)&&<p role="alert">{error||loadError}</p>}{done&&<div className="ops-receipt" role="status"><strong><CircleCheck size={17} aria-hidden="true"/>{done}</strong>{!loading&&!loadError&&data?.active&&<p>Current operating day · {data.businessDate}</p>}</div>}{loadError?<p>Assessment unavailable. Refresh before taking action.</p>:loading?<p>Loading operating-day assessment…</p>:data?.active?<>
 <div className="ops-audit-summary">
   <div>
     <strong>Operating day {data.businessDate}</strong>
     <small>Calendar day {data.calendarDate} · Assessed {formatHotelDateTime(data.assessedAt)} PHT</small>
   </div>
   <CloseStatus blockers={data.blockers.length}/>
   <span>{data.warnings.length} advisory {data.warnings.length===1?"check":"checks"}</span>
 </div>
 <div className="ops-close-grid">
 <section><h3>Required before close</h3>{data.blockers.length?<ul className="ops-checks" data-required="true">{data.blockers.map((blocker,i)=><li key={`${blocker.code}-${i}`}><CircleAlert aria-hidden="true" size={17}/><span>{closeCheck(blocker.code)}</span>{blocker.code==="OPEN_CASH_SHIFT"&&onCash&&<button type="button" className="si-button" onClick={onCash}>View Cash &amp; Shifts</button>}{blocker.code==="LEDGER_RECONCILIATION_REQUIRED"&&onFolios&&<button type="button" className="si-button" onClick={onFolios}>View guest folios</button>}{blocker.reservationId&&onReservation&&<button className="si-button" aria-label={`Open booking ${blocker.reservationId}`} onClick={()=>onReservation(blocker.reservationId!)}>Open booking</button>}</li>)}</ul>:<p className="ops-clear"><CircleCheck size={16} aria-hidden="true"/>No current close blockers.</p>}</section>
 {data.warnings.length>0&&<section><h3>Carry-forward work</h3><ul className="ops-checks">{data.warnings.map(w=><li key={w.code}><Info aria-hidden="true" size={17}/><span>{closeCheck(w.code)}</span>{w.code==="FOLIO_TOTAL_REVIEW"&&onFolios&&<button type="button" className="si-button" onClick={onFolios}>View guest folios</button>}</li>)}</ul></section>}
 </div>
 {role!=="front_desk"&&data.metrics&&<details className="ops-stay" open><summary>Reconciliation · {data.businessDate} · live</summary><small>Assessed {formatHotelDateTime(data.assessedAt)} PHT · Physical rack measured at assessment</small><p>Capacity uses closing active inventory. Booked nights and physical occupancy have separate bases. Receipts include server-stamped postings after tracking starts; earlier payments retain their original calendar timestamps.</p><dl className="hotel-ops-metrics">{Object.entries({"Booked room nights":data.metrics.bookedNights,"Live occupied rooms":data.metrics.liveOccupiedRooms,"Active capacity":data.metrics.capacity,"Serviceable capacity":data.metrics.serviceableCapacity}).map(([label,value])=><div key={label}><dt>{label}</dt><dd>{value}</dd></div>)}{Object.entries({"Booked room accrual":data.metrics.roomAccrual,"Hotel receipts":data.metrics.received,"Refunds paid":data.metrics.refunds,"Net receipts":data.metrics.netReceipts,"Assessed charges":data.metrics.assessedCharges,"Cancellation fees (net)":data.metrics.cancellationFees??0,"No-show fees (net)":data.metrics.noShowFees??0,"Signed adjustments":data.metrics.adjustments,"Outstanding at assessment":data.metrics.outstanding}).map(([label,value])=><div key={label}><dt>{label}</dt><dd>{value===null?"Unresolved frozen rates":formatPeso(value)}</dd></div>)}</dl></details>}
 {data.roomCharges&&<details className="ops-stay ops-room-charges"><summary>Room charges for this close · {data.roomCharges.length} {data.roomCharges.length===1?"room":"rooms"} · {data.metrics?.roomAccrual==null?"Unresolved frozen rates":formatPeso(data.metrics.roomAccrual)}</summary><p>Closing the day posts one charge per room for this night. The amounts are already in each guest’s stay total, so no balance changes.</p>{data.roomCharges.length>0?<ul>{data.roomCharges.map(charge=><li key={charge.reservationId}><span><strong>{charge.room?`Room ${charge.room}`:"No room yet"}</strong><small>{[charge.guest,charge.roomType].filter(Boolean).join(" · ")}</small></span><b>{charge.amount===null?"No saved rate":formatPeso(charge.amount)}</b></li>)}</ul>:<p>No rooms were booked for this night.</p>}</details>}
 {!readOnly&&role==="manager"&&data.canManage===false&&<p>Only the Owner or the assigned main and backup day-close Managers can close the day. Ask the Owner to assign you.</p>}{canManage&&<div className="ops-signoff"><label className="hotel-ops-check"><input type="checkbox" disabled={busy||!!data.blockers.length} checked={reviewed} onChange={e=>setReviewed(e.target.checked)} />I reviewed the assessment, ledger and carry-forward work.</label><button className="si-button primary" disabled={busy||!reviewed||data.blockers.length>0} onClick={()=>setConfirm(true)}>Close operating day</button></div>}
 {role==="owner"&&!readOnly ? <FinanceCloseHistory closes={data.recentCloses??[]} /> : role!=="front_desk"&&data.recentCloses?.length>0&&<><h3>Immutable close history</h3><ul className="hotel-ops-list">{data.recentCloses.map(c=><li key={c.business_date}><strong>{c.business_date} · Closed</strong><span>Booked accrual {c.snapshot.roomAccrual===null?"Unresolved":formatPeso(c.snapshot.roomAccrual)} · Receipts {formatPeso(c.snapshot.received)} · Refunds {formatPeso(c.snapshot.refunds)}</span><small>{formatHotelDateTime(c.closed_at)} PHT</small></li>)}</ul></>}
 </>:data?<><p>Operating-day tracking is not active. Existing real-time booking and security clocks continue normally.</p>{!readOnly&&role==="manager"&&data.canManage===false&&<p>Ask the Owner to assign you as a main or backup day-close Manager to start tracking.</p>}{canManage&&(activation?<><p>Start with the current hotel-local date. Historical records retain their original dates.</p><button className="btn btn-accent" disabled={busy} onClick={()=>void activate()}>Confirm tracking activation</button></>:<button className="btn btn-soft" onClick={()=>setActivation(true)}>Start operating-day tracking</button>)}</>:null}
 {role==="owner"&&!readOnly&&<><OperatingDayCoverage/><ManagerCorrectionLimit/><StayTimeSettingsPanel/><FinanceHandoffsPanel/></>}
 <div className="btn-row">{!loading&&!loadError&&data?.active&&<DownloadMenu label="Download operating-day report" actions={[printDownload]} alignStart />}</div></section>;
}
