"use client";
import { userMessage } from "@/lib/errors";
import {useRef,useState} from "react";
import type {NightAudit} from "@/lib/hotel-operations";
import {hotelRequest,useHotelResource} from "./hotel-operations-client";
import { DownloadMenu, printDownload } from "@/components/ui/download-menu";
import {formatPeso} from "@/lib/format";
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
  PENDING_INSPECTIONS: "Rooms are waiting for a Housekeeping inspection.",
  OPEN_HANDOVER_WORK: "Shift handover items are still open.",
};
const closeCheck = (code: string) => CLOSE_CHECKS[code] ?? code.replaceAll("_", " ").toLowerCase();
// Role is imported separately to keep this panel free of server/database imports.
export default function NightAuditPanel({role,onReservation,readOnly=false}:{role:import("@/lib/types").Role;onReservation?:(id:string)=>void;readOnly?:boolean}){
 const{data,error:loadError,loading,refresh}=useHotelResource<NightAudit>("/api/staff/night-audit");
 const[error,setError]=useState(""),[busy,setBusy]=useState(false),[reviewed,setReviewed]=useState(false),[activation,setActivation]=useState(false),[done,setDone]=useState("");
 const canManage=!readOnly && data?.canManage===true && (role==="manager"||role==="owner");
 const pending=useRef<{businessDate:string;expectedVersion:number;idempotencyKey:string}|null>(null);
 async function close(){if(!data||!canManage||!reviewed)return;setBusy(true);setError("");if(pending.current?.businessDate!==data.businessDate||pending.current?.expectedVersion!==data.version)pending.current={businessDate:data.businessDate,expectedVersion:data.version,idempotencyKey:crypto.randomUUID()};try{const result=await hotelRequest<{business_date:string}>("/api/staff/night-audit/close",pending.current);setDone(`Operating day ${result.business_date} closed.`);pending.current=null;setReviewed(false);await refresh();}catch(e){setError(userMessage((e as Error), "We couldn't confirm the update. Check the record before trying again."));}finally{setBusy(false);}}
 async function activate(){if(!canManage)return;setBusy(true);setError("");try{await hotelRequest("/api/staff/operational-date",{});setActivation(false);await refresh();}catch(e){setError(userMessage((e as Error), "We couldn't confirm the update. Check the record before trying again."));}finally{setBusy(false);}}
 return <section className="hotel-ops"><h2>Operating day and night audit</h2>{(error||loadError)&&<p role="alert">{error||loadError}</p>}{done&&<p role="status">{done}</p>}{loading?<p>Loading operating-day assessment…</p>:data?.active?<><p><strong>Operating day {data.businessDate}</strong> · Calendar day {data.calendarDate} · Open assessment</p><p>Resolve hotel operations, reconcile the ledger, then confirm close. The commit checks all blockers again.</p><h3>Required before close</h3>{data.blockers.length?<ul>{data.blockers.map((blocker,i)=><li key={`${blocker.code}-${i}`}>{closeCheck(blocker.code)}{blocker.reservationId&&onReservation&&<button className="btn btn-soft" aria-label={`Open booking ${blocker.reservationId}`} onClick={()=>onReservation(blocker.reservationId!)}>Open booking</button>}</li>)}</ul>:<p>No current close blockers.</p>}{data.warnings.length>0&&<><h3>Carry-forward work</h3><ul>{data.warnings.map(w=><li key={w.code}>{closeCheck(w.code)}</li>)}</ul></>}
 {role!=="front_desk"&&data.metrics&&<><h3>Reconciliation · {data.businessDate} · live</h3><small>Assessed {new Date(data.assessedAt).toLocaleString()} · Physical rack measured at assessment</small><p>Capacity uses closing active inventory. Booked nights and physical occupancy have separate bases. Receipts include server-stamped postings after tracking starts; earlier payments retain their original calendar timestamps.</p><dl className="hotel-ops-metrics">{Object.entries({"Booked room nights":data.metrics.bookedNights,"Live occupied rooms":data.metrics.liveOccupiedRooms,"Active capacity":data.metrics.capacity,"Serviceable capacity":data.metrics.serviceableCapacity}).map(([label,value])=><div key={label}><dt>{label}</dt><dd>{value}</dd></div>)}{Object.entries({"Booked room accrual":data.metrics.roomAccrual,"Hotel receipts":data.metrics.received,"Refunds paid":data.metrics.refunds,"Net receipts":data.metrics.netReceipts,"Assessed charges":data.metrics.assessedCharges,"Cancellation fees (net)":data.metrics.cancellationFees??0,"No-show fees (net)":data.metrics.noShowFees??0,"Signed adjustments":data.metrics.adjustments,"Outstanding at assessment":data.metrics.outstanding}).map(([label,value])=><div key={label}><dt>{label}</dt><dd>{value===null?"Unresolved frozen rates":formatPeso(value)}</dd></div>)}</dl></>}
 {!readOnly&&role==="manager"&&data.canManage===false&&<p>Only the Owner or the assigned main and backup day-close Managers can close the day. Ask the Owner to assign you.</p>}{canManage&&<><label className="hotel-ops-check"><input type="checkbox" checked={reviewed} onChange={e=>setReviewed(e.target.checked)} />I reviewed the assessment, ledger and carry-forward work.</label><button className="btn btn-accent" disabled={busy||!reviewed||data.blockers.length>0} onClick={()=>void close()}>Close operating day</button></>}
 {role==="owner"&&!readOnly ? <FinanceCloseHistory closes={data.recentCloses??[]} /> : role!=="front_desk"&&data.recentCloses?.length>0&&<><h3>Immutable close history</h3><ul className="hotel-ops-list">{data.recentCloses.map(c=><li key={c.business_date}><strong>{c.business_date} · Closed</strong><span>Booked accrual {c.snapshot.roomAccrual===null?"Unresolved":formatPeso(c.snapshot.roomAccrual)} · Receipts {formatPeso(c.snapshot.received)} · Refunds {formatPeso(c.snapshot.refunds)}</span><small>{new Date(c.closed_at).toLocaleString()}</small></li>)}</ul></>}
 </>:data?<><p>Operating-day tracking is not active. Existing real-time booking and security clocks continue normally.</p>{!readOnly&&role==="manager"&&data.canManage===false&&<p>Ask the Owner to assign you as a main or backup day-close Manager to start tracking.</p>}{canManage&&(activation?<><p>Start with the current hotel-local date. Historical records retain their original dates.</p><button className="btn btn-accent" disabled={busy} onClick={()=>void activate()}>Confirm tracking activation</button></>:<button className="btn btn-soft" onClick={()=>setActivation(true)}>Start operating-day tracking</button>)}</>:null}
 {role==="owner"&&!readOnly&&<><OperatingDayCoverage/><ManagerCorrectionLimit/><StayTimeSettingsPanel/><FinanceHandoffsPanel/></>}
 <div className="btn-row"><button type="button" className="btn btn-soft" disabled={loading||busy} onClick={()=>{setReviewed(false);void refresh();}}>Refresh night audit</button>{data?.active&&<DownloadMenu label="Download operating-day report" actions={[printDownload]} alignStart />}</div></section>;
}
