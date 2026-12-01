"use client";
import {useRef,useState} from "react";
import {AlertTriangle, CheckCircle2, Info, Plus, RefreshCw, UsersRound, X} from "lucide-react";
import type {Occupant,Party} from "@/lib/hotel-operations";
import {hotelRequest,useHotelResource} from "./hotel-operations-client";
import ReservationDndControl from "./reservation-dnd-control";
type DraftOccupant=Omit<Occupant,"occupantId"|"guestId"> & {occupantId?:string;guestId?:string|null;clientKey?:string};
const ageGroupLabel:Record<Occupant["occupantType"],string>={adult:"Adult",child:"Child",infant:"Infant",unknown:"Age group not provided"};
const attendanceLabel:Record<Occupant["attendanceStatus"],string>={expected:"Expected arrival",present:"Present",departed:"Departed",unknown:"Presence not recorded",removed:"Removed"};
export default function ReservationPartyPanel({reservationId,editable=false,canSetDnd=false,variant="default"}:{reservationId:string;editable?:boolean;canSetDnd?:boolean;variant?:"default"|"review"}){
 const url=`/api/staff/reservations/${encodeURIComponent(reservationId)}/guests`;
 const{data,error:loadError,loading,refresh,setData}=useHotelResource<Party>(url);
 const[draft,setDraft]=useState<DraftOccupant[]|null>(null),[name,setName]=useState(""),[newType,setNewType]=useState<Occupant["occupantType"]>("unknown");
 const[showCompanionForm,setShowCompanionForm]=useState(false);
 const[verifyId,setVerifyId]=useState<string|null>(null),[dob,setDob]=useState(""),[age,setAge]=useState(""),[error,setError]=useState(""),[busy,setBusy]=useState(false),[notice,setNotice]=useState(""),[completeRegister,setCompleteRegister]=useState(false);
 const retry=useRef<{body:string;key:string}|null>(null);
 const presenceRetries=useRef(new Map<string,string>()),verifyRetries=useRef(new Map<string,{body:string;key:string}>());
 const members:DraftOccupant[]=draft??(data?.members??[]);
 async function save(){
  if(!data)return;setBusy(true);setError("");
  const payload=members.map(member=>({
   ...(member.occupantId?{occupantId:member.occupantId}:{}),
   ...(member.guestId!==undefined?{guestId:member.guestId}:{}),
   name:member.name,role:member.role,occupantType:member.occupantType,dateOfBirth:member.dateOfBirth,nationality:member.nationality,
  }));
  if(completeRegister&&payload.length!==data.declaredCount){setError("The list must match the declared guest count before it can be confirmed.");setBusy(false);return;}
  const body=JSON.stringify({members:payload,completeRegister,expectedVersion:data.version});
  if(retry.current?.body!==body)retry.current={body,key:crypto.randomUUID()};
  try{
   const result=await hotelRequest<Party>(`/api/front-desk/reservations/${encodeURIComponent(reservationId)}/guests`,{members:payload,completeRegister,expectedVersion:data.version,idempotencyKey:retry.current.key});
   setData(result);setDraft(null);setShowCompanionForm(false);retry.current=null;setCompleteRegister(false);setNotice("Staying guests saved.");
  }catch(e){setError((e as Error).message);}finally{setBusy(false);}
 }
 async function verify(member:DraftOccupant){
  if(!member.occupantId)return;setBusy(true);setError("");
  const payload={...(dob?{dateOfBirth:dob}:{}),...(age?{verifiedAgeYears:Number(age)}:{})},body=JSON.stringify(payload),previous=verifyRetries.current.get(member.occupantId!);
  if(!previous||previous.body!==body)verifyRetries.current.set(member.occupantId!,{body,key:crypto.randomUUID()});
  try{
   await hotelRequest(`/api/front-desk/reservations/${encodeURIComponent(reservationId)}/occupants/${member.occupantId}/verify`,{
    ...payload,idempotencyKey:verifyRetries.current.get(member.occupantId!)!.key,
   });verifyRetries.current.delete(member.occupantId!);setVerifyId(null);setDob("");setAge("");await refresh();setNotice("ID check recorded by Front Desk.");
  }catch(e){setError((e as Error).message);}finally{setBusy(false);}
 }
 async function presence(member:DraftOccupant,action:"arrive"|"depart"){
  if(!data||!member.occupantId)return;setBusy(true);setError("");
  const retryKey=`${member.occupantId}:${action}:${data.version}`;
  if(!presenceRetries.current.has(retryKey))presenceRetries.current.set(retryKey,crypto.randomUUID());
  try{
   await hotelRequest(`/api/front-desk/reservations/${encodeURIComponent(reservationId)}/occupants/${member.occupantId}/presence`,{action,expectedVersion:data.version,idempotencyKey:presenceRetries.current.get(retryKey)});
   presenceRetries.current.delete(retryKey);
   await refresh();setNotice(action==="arrive"?"Arrival recorded.":"Departure recorded.");
  }catch(e){setError((e as Error).message);}finally{setBusy(false);}
 }
 if(variant==="review"){
  const registered=(data?.members??[]).filter(member=>member.occupantId||member.name.trim()).length;
  const primary=members.some(member=>member.role==="primary");
  const savedPrimary=Boolean(data?.members.some(member=>member.role==="primary"));
  const canAddCompanion=Boolean(editable&&savedPrimary&&!draft&&data&&members.length<data.capacity&&!busy);
  const showCompanionRow=Boolean(data&&(members.length===0||(!savedPrimary&&primary)||(savedPrimary&&!draft&&members.length<data.capacity)));
  const orderedMembers=members.map((member,index)=>({member,index})).sort((a,b)=>Number(b.member.role==="primary")-Number(a.member.role==="primary"));
  return <section className="hotel-ops rd-party-panel rd-party-register" aria-label="Staying guests">
   <div className="rd-party-head">
    <h3><UsersRound size={19} aria-hidden="true"/> Staying guests</h3>
    {data&&<div className={`rd-party-tally${data.complete?" is-complete":""}`}><strong>{registered} of {data.declaredCount} registered</strong><small>Room capacity {data.capacity}</small></div>}
   </div>
   {editable&&data?.status==="checked_in"&&<ReservationDndControl reservationId={reservationId} checkedIn canSet={canSetDnd}/>}
   {data&&<p role="status" className={`rd-party-warning${data.complete?" is-complete":""}`}>
    {data.complete?<CheckCircle2 size={19} aria-hidden="true"/>:<AlertTriangle size={19} aria-hidden="true"/>}
    <strong>{data.complete?"Register complete":"Register incomplete"}</strong>
   </p>}
   {(error||loadError)&&<p role="alert" className="rd-party-message">{error||loadError}</p>}
   {notice&&<p role="status" className="rd-party-message">{notice}</p>}
   {loading?<p className="rd-party-message">Loading staying guests…</p>:data?<ul className="rd-party-rows">
    {!primary&&<li className="rd-party-row">
     <span className="rd-party-step" aria-hidden="true">1</span>
     <strong className="rd-party-row-title">Primary guest</strong>
     <span className="rd-party-row-status">{data.primaryGuestId?"Not added":"Unavailable"}</span>
     {editable&&<button type="button" className="btn rd-party-primary-action" disabled={!data.primaryGuestId||Boolean(draft)||busy} onClick={()=>{setDraft([{guestId:data.primaryGuestId!,name:data.primaryGuestName??"",role:"primary",occupantType:"unknown",dateOfBirth:null,nationality:null,idVerified:false,ageVerified:false,attendanceStatus:"expected",clientKey:crypto.randomUUID()}]);setShowCompanionForm(false);setNotice("");}}><Plus size={17} aria-hidden="true"/> Add primary guest</button>}
    </li>}
    {orderedMembers.map(({member,index},order)=><li className="rd-party-row" key={member.occupantId||member.clientKey||index}>
     <span className="rd-party-step" aria-hidden="true">{order+1+(primary?0:1)}</span>
     <div className="rd-party-person"><strong>{member.role==="primary"?"Primary guest":"Companion"}</strong><small>{member.name||"Name needed"} · {ageGroupLabel[member.occupantType]} · {attendanceLabel[member.attendanceStatus]}</small></div>
     <span className={`rd-party-row-status${member.idVerified?" is-verified":""}`}>{member.occupantId?member.idVerified?"ID verified":"ID not verified":"Pending save"}</span>
     <div className="rd-party-row-actions">
      {editable&&!draft&&member.occupantId&&!member.idVerified&&<button type="button" className="btn btn-soft" disabled={busy} onClick={()=>{setVerifyId(verifyId===member.occupantId?null:member.occupantId??null);setDob("");setAge("");}}>Verify ID</button>}
      {editable&&!draft&&data.status==="checked_in"&&member.occupantId&&<><button type="button" className="btn btn-soft" disabled={busy||member.attendanceStatus==="present"} onClick={()=>void presence(member,"arrive")}>{member.attendanceStatus==="unknown"?"Confirm present":"Record arrival"}</button>{member.attendanceStatus==="present"&&<button type="button" className="btn btn-soft" disabled={busy} onClick={()=>void presence(member,"depart")}>Record departure</button>}{member.attendanceStatus==="unknown"&&<button type="button" className="btn btn-soft" disabled={busy} onClick={()=>void presence(member,"depart")}>Confirm absent</button>}</>}
     </div>
     {editable&&draft&&<div className="hotel-ops-fields rd-party-inline-form">
      <label>Occupant name<input value={member.name} maxLength={160} onChange={e=>setDraft(members.map((item,i)=>i===index?{...item,name:e.target.value}:item))}/></label>
      <label>Age group<select value={member.occupantType} onChange={e=>setDraft(members.map((item,i)=>i===index?{...item,occupantType:e.target.value as Occupant["occupantType"]}:item))}><option value="unknown">Not provided</option><option value="adult">Adult</option><option value="child">Child</option><option value="infant">Infant</option></select></label>
      {member.role!=="primary"&&member.attendanceStatus!=="present"&&<button type="button" className="btn btn-soft" onClick={()=>setDraft(members.filter((_,i)=>i!==index))}>Remove {member.name}</button>}
     </div>}
     {verifyId===member.occupantId&&<form className="hotel-ops-fields rd-party-inline-form rd-party-verify-form" onSubmit={e=>{e.preventDefault();void verify(member);}}>
      <label>Date of birth from ID<input type="date" value={dob} onChange={e=>setDob(e.target.value)}/></label>
      <label>Verified age if DOB is not recorded<input type="number" min="0" max="120" value={age} onChange={e=>setAge(e.target.value)}/></label>
      <small>Front Desk must inspect official ID in person. An uploaded document is not age verification.</small>
      <button type="submit" className="btn btn-accent" disabled={busy||(!dob&&!age)}>Record ID verification</button>
     </form>}
    </li>)}
    {showCompanionRow&&<li className="rd-party-row rd-party-companion-row">
     <span className="rd-party-step" aria-hidden="true">{Math.max(2,members.length+1)}</span>
     <strong className="rd-party-row-title">Companion</strong>
     <span className="rd-party-row-note">{savedPrimary?"Not added":primary?"Available after primary guest is saved":"Available after primary guest"}</span>
     {editable&&<button type="button" className="btn rd-party-companion-action" disabled={!canAddCompanion} onClick={()=>setShowCompanionForm(value=>!value)}>{showCompanionForm?<X size={17} aria-hidden="true"/>:<Plus size={17} aria-hidden="true"/>} {showCompanionForm?"Close":"Add companion"}</button>}
     {showCompanionForm&&<div className="hotel-ops-fields rd-party-inline-form rd-party-add-fields">
      <label>Companion name<input value={name} maxLength={160} onChange={e=>setName(e.target.value)}/></label>
      <label>Age group<select value={newType} onChange={e=>setNewType(e.target.value as Occupant["occupantType"])}><option value="unknown">Not provided</option><option value="adult">Adult</option><option value="child">Child</option><option value="infant">Infant</option></select></label>
      <button type="button" className="btn btn-accent" disabled={busy||name.trim().length<2||members.length>=data.capacity} onClick={()=>{setDraft([...members,{guestId:null,name:name.trim(),role:"accompanying",occupantType:newType,dateOfBirth:null,nationality:null,idVerified:false,ageVerified:false,attendanceStatus:"expected",clientKey:crypto.randomUUID()}]);setName("");setShowCompanionForm(false);setNotice("");}}>Add to register</button>
     </div>}
    </li>}
   </ul>:<p className="rd-party-message">Staying guest register is unavailable.</p>}
   {draft&&data&&<div className="rd-party-edit-actions">
    <label className="hotel-ops-check rd-party-confirm"><input type="checkbox" checked={completeRegister} onChange={e=>setCompleteRegister(e.target.checked)} disabled={members.length!==data.declaredCount}/> I confirmed this list names everyone included in the reservation.</label>
    <div className="btn-row"><button type="button" className="btn btn-accent" disabled={busy||members.filter(m=>m.role==="primary").length!==1||members.some(m=>!m.name.trim())||(completeRegister&&members.length!==data.declaredCount)} onClick={()=>void save()}>Save staying guests</button><button type="button" className="btn btn-soft" disabled={busy} onClick={()=>{setDraft(null);retry.current=null;void refresh();}}>Cancel edits</button></div>
   </div>}
   <div className="rd-party-bottom">
    <p><Info size={17} aria-hidden="true"/> Companions are recorded for this stay and do not need permanent guest profiles.</p>
    <div className="rd-party-bottom-actions">{editable&&!draft&&registered>0&&<button type="button" className="btn btn-soft" disabled={busy||loading} onClick={()=>{setDraft(members.map(member=>({...member})));setCompleteRegister(Boolean(data?.complete));setVerifyId(null);setError("");setNotice("");retry.current=null;}}>Edit staying guests</button>}<button type="button" className="btn btn-soft" disabled={loading||busy} onClick={()=>void refresh()}><RefreshCw size={15} aria-hidden="true"/> Refresh</button></div>
   </div>
  </section>;
 }
 return <section className="hotel-ops" aria-label="Staying guests">
  <h3>Staying guests</h3><p>Companions are recorded on this stay and do not need permanent guest profiles. {data&&`${members.filter(member=>member.occupantId||member.name.trim()).length} of ${data.declaredCount} declared guests · room capacity ${data.capacity}.`}</p>
  {editable&&data?.status==="checked_in"&&<ReservationDndControl reservationId={reservationId} checkedIn canSet={canSetDnd}/>}
  {data&&!data.complete&&<p role="status" className="rd-party-warning">The staying guest list is incomplete and must match the declared count before check-in when the register policy takes effect.</p>}
  {(error||loadError)&&<p role="alert">{error||loadError}</p>}{notice&&<p role="status">{notice}</p>}
  {loading?<p>Loading staying guests…</p>:members.length?<ul className="hotel-ops-list rd-party-list">{members.map((member,index)=><li key={member.occupantId||member.clientKey||index}>
   <span><strong>{member.name}</strong><br/><small>{member.role==="primary"?"Primary staying guest":"Accompanying guest"} · {ageGroupLabel[member.occupantType]} · {attendanceLabel[member.attendanceStatus]}</small></span>
   {member.idVerified?<span className="rd-party-verified">ID verified</span>:editable&&member.occupantId&&<button type="button" className="btn btn-soft" disabled={busy||Boolean(draft)} onClick={()=>{setVerifyId(verifyId===member.occupantId?null:member.occupantId??null);setDob("");setAge("");}}>Verify ID</button>}
   {editable&&draft&&<div className="hotel-ops-fields">
    <label>Occupant name<input value={member.name} maxLength={160} onChange={e=>setDraft(members.map((item,i)=>i===index?{...item,name:e.target.value}:item))}/></label>
    <label>Age group<select value={member.occupantType} onChange={e=>setDraft(members.map((item,i)=>i===index?{...item,occupantType:e.target.value as Occupant["occupantType"]}:item))}><option value="unknown">Not provided</option><option value="adult">Adult</option><option value="child">Child</option><option value="infant">Infant</option></select></label>
    {member.role!=="primary"&&member.attendanceStatus!=="present"&&<button type="button" className="btn btn-soft" onClick={()=>setDraft(members.filter((_,i)=>i!==index))}>Remove {member.name}</button>}
   </div>}
   {editable&&!draft&&data?.status==="checked_in"&&member.occupantId&&<><button type="button" className="btn btn-soft" disabled={busy||member.attendanceStatus==="present"} onClick={()=>void presence(member,"arrive")}>{member.attendanceStatus==="unknown"?"Confirm present":"Record arrival"}</button>{member.attendanceStatus==="present"&&<button type="button" className="btn btn-soft" disabled={busy} onClick={()=>void presence(member,"depart")}>Record departure</button>}{member.attendanceStatus==="unknown"&&<button type="button" className="btn btn-soft" disabled={busy} onClick={()=>void presence(member,"depart")}>Confirm absent</button>}</>}
   {verifyId===member.occupantId&&<form className="hotel-ops-fields" onSubmit={e=>{e.preventDefault();void verify(member);}}>
    <label>Date of birth from ID<input type="date" value={dob} onChange={e=>setDob(e.target.value)}/></label>
    <label>Verified age if DOB is not recorded<input type="number" min="0" max="120" value={age} onChange={e=>setAge(e.target.value)} /></label>
    <small>Front Desk must inspect official ID in person. An uploaded document is not age verification.</small>
    <button type="submit" className="btn btn-accent" disabled={busy||(!dob&&!age)}>Record ID verification</button>
   </form>}
  </li>)}</ul>:<p className="rd-party-empty">No staying guests recorded yet.</p>}
  {editable&&data&&<>{!members.some(m=>m.role==="primary")&&data.primaryGuestId&&<button type="button" className="btn btn-soft" disabled={Boolean(draft)||busy} onClick={()=>{setDraft([{guestId:data.primaryGuestId,name:data.primaryGuestName??"",role:"primary",occupantType:"unknown",dateOfBirth:null,nationality:null,idVerified:false,ageVerified:false,attendanceStatus:"expected",clientKey:crypto.randomUUID()}]);}}>Add the reservation’s primary guest to this register</button>}{!draft&&<div className="rd-party-add"><div className="hotel-ops-fields rd-party-add-fields">
   <label>Companion name<input value={name} maxLength={160} onChange={e=>setName(e.target.value)} /></label>
   <label>Age group<select value={newType} onChange={e=>setNewType(e.target.value as Occupant["occupantType"])}><option value="unknown">Not provided</option><option value="adult">Adult</option><option value="child">Child</option><option value="infant">Infant</option></select></label>
   <button className="btn btn-soft" type="button" disabled={busy||name.trim().length<2||members.length>=data.capacity||!members.some(m=>m.role==="primary")} onClick={()=>{setDraft([...members,{guestId:null,name:name.trim(),role:"accompanying",occupantType:newType,dateOfBirth:null,nationality:null,idVerified:false,ageVerified:false,attendanceStatus:"expected",clientKey:crypto.randomUUID()}]);setName("");setNotice("");}}>Add companion</button>
  </div></div>}
  {draft&&<><label className="hotel-ops-check rd-party-confirm"><input type="checkbox" checked={completeRegister} onChange={e=>setCompleteRegister(e.target.checked)} disabled={members.length!==data.declaredCount}/> I confirmed this list names everyone included in the reservation.</label><div className="btn-row rd-party-actions">
   <button type="button" className="btn btn-accent" disabled={busy||members.filter(m=>m.role==="primary").length!==1||members.some(m=>!m.name.trim())||(completeRegister&&members.length!==data.declaredCount)} onClick={()=>void save()}>Save staying guests</button>
   <button type="button" className="btn btn-soft" disabled={busy} onClick={()=>{setDraft(null);retry.current=null;void refresh();}}>Cancel edits</button>
  </div></>}
  {!members.some(m=>m.role==="primary")&&<p role="alert">Resolve the reservation’s registered primary guest before adding companions.</p>}
  {!draft&&<div className="btn-row rd-party-actions">
   <button type="button" className="btn btn-soft" disabled={busy||loading||!members.some(member=>member.role==="primary")} onClick={()=>{setDraft(members.map(member=>({...member})));setCompleteRegister(Boolean(data.complete));setVerifyId(null);setError("");setNotice("");retry.current=null;}}>Edit staying guests</button>
   <button type="button" className="btn btn-soft" disabled={loading||busy} onClick={()=>void refresh()}>Refresh staying guests</button>
  </div>}
  </>}
 </section>;
}
