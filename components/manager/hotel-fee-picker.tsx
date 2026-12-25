"use client";
import { RefreshCw } from "lucide-react";
import { HavenSelect } from "@/components/ui/haven-select";
import { userMessage } from "@/lib/errors";
import {useRef,useState} from "react";
import type {HotelFee} from "@/lib/hotel-operations";
import {cashMoney} from "@/lib/cash-shift-display";
import {HavenSearchInput} from "@/components/ui/haven-data-controls";
import {formatPeso} from "@/lib/format";
import {hotelRequest,useHotelResource} from "./hotel-operations-client";
export default function HotelFeePicker({reservationId,onPosted}:{reservationId:string;onPosted?:()=>void}){
 const{data,error:loadError,loading,refresh}=useHotelResource<HotelFee[]>("/api/staff/hotel-fees");
 const[code,setCode]=useState(""),[quantity,setQuantity]=useState(1),[quote,setQuote]=useState<{amount:number;version:number;code:string;quantity:number}|null>(null),[error,setError]=useState(""),[busy,setBusy]=useState(false),[notice,setNotice]=useState("");
 const retry=useRef<string|null>(null);
 async function review(){setBusy(true);setError("");try{const fee=data?.find(f=>f.code===code);if(!fee)return;setQuote(await hotelRequest("/api/front-desk/fees/quote",{feeCode:code,quantity,catalogVersion:fee.version,idempotencyKey:crypto.randomUUID()}));}catch(e){setError(userMessage((e as Error), "We couldn't confirm the update. Check the record before trying again."));}finally{setBusy(false);}}
 async function post(){if(!quote)return;setBusy(true);setError("");retry.current??=crypto.randomUUID();try{await hotelRequest(`/api/front-desk/reservations/${encodeURIComponent(reservationId)}/charge`,{feeCode:quote.code,quantity:quote.quantity,catalogVersion:quote.version,idempotencyKey:retry.current});setNotice("Fee posted to the folio.");setQuote(null);retry.current=null;onPosted?.();}catch(e){setError(userMessage((e as Error), "We couldn't confirm the update. Check the record before trying again."));}finally{setBusy(false);}}
 return <section className="hotel-ops"><h3>Hotel fee</h3>{(error||loadError)&&<p role="alert">{error||loadError}</p>}{notice&&<p role="status">{notice}</p>}{loading?<p>Loading fee catalog…</p>:data?.some(f=>f.active)?<><div className="hotel-ops-fields"><label>Catalog fee<select value={code} onChange={e=>{setCode(e.target.value);setQuote(null);}}><option value="">Choose a fee</option>{data.filter(f=>f.active).map(f=><option value={f.code} key={f.code}>{f.name} · {formatPeso(Number(f.unit_amount))}</option>)}</select></label><label>Quantity<input type="number" value={quantity} min={1} max={100} step={1} onChange={e=>{setQuantity(Number(e.target.value));setQuote(null);}} /></label><button className="btn btn-soft" disabled={busy||!code||quantity<1||quantity>100||!Number.isInteger(quantity)} onClick={()=>void review()}>Review fee</button></div>{quote&&<><p>Server quote: {formatPeso(quote.amount)}. Tax follows the reservation&apos;s frozen policy.</p><button className="btn btn-accent" disabled={busy} onClick={()=>void post()}>Post quoted fee</button></>}</>:<p>No active hotel fees. The Owner can configure the catalog; generic authorized charges remain available.</p>}<button className="btn btn-soft" disabled={loading||busy} onClick={()=>{setQuote(null);void refresh();}}>Refresh fees</button></section>;
}
export function HotelFeeCatalog({onEdit}:{onEdit?:()=>void}){
 const{data,error:loadError,loading,refresh}=useHotelResource<HotelFee[]>("/api/staff/hotel-fees");
 const [search,setSearch]=useState(""),[status,setStatus]=useState("all");
 const rows=data?.filter(item=>(status==="all"||item.active===(status==="active"))&&
   (item.name+" "+item.code).toLowerCase().includes(search.toLowerCase().trim()));
 return <section className="hotel-ops ops-catalog">
 <header className="si-title"><div><h2>Hotel fee catalog</h2><p>Owner-managed prices in PHP. Posted fees keep their original name, quantity, price and tax basis.</p></div>
 <button className="si-button" disabled={loading} onClick={()=>void refresh()}><RefreshCw size={15} aria-hidden="true"/>Refresh catalog</button>{onEdit&&<button className="si-button" onClick={onEdit}>Edit in Haven Money</button>}</header>
 <div className="ops-directory">
 <div>
 <div className="si-tools"><HavenSearchInput label="Search fees" placeholder="Fee name or code" value={search} onValueChange={setSearch}/>
 <HavenSelect ariaLabel="Fee status" value={status} onChange={setStatus} options={[
   {value:"all",label:"All fees"},{value:"active",label:"Active"},{value:"inactive",label:"Inactive"}
 ]}/></div>
 {!loading&&rows?.length===0&&<p>No matching fees.</p>}{loadError&&<p role="alert">{loadError}</p>}{loading?<p>Loading catalog…</p>:<ul className="hotel-ops-list ops-fees">{rows?.map(item=><li key={item.code}>
 <strong>{item.name}<small>{item.code}</small></strong><b>{cashMoney(Number(item.unit_amount))}</b>
 <span className="ops-state" data-active={item.active}>{item.active?"Active":"Inactive"}</span></li>)}</ul>}</div></div></section>;
}
