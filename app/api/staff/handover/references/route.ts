import { publicJson } from "@/lib/server-errors";
import {NextResponse} from "next/server";
import {hotelGuard,hotelStaff} from "@/lib/hotel-operations-route";
import {readAllRows} from "@/lib/read-all-rows";
export async function GET(request:Request){const ctx=await hotelGuard(hotelStaff);if(ctx instanceof NextResponse)return ctx;const contacts=["front_desk","manager","owner"].includes(ctx.role),rooms=["front_desk","manager","owner","housekeeping","maintenance"].includes(ctx.role),reservations=contacts;try{
 if(new URL(request.url).searchParams.get("scope")==="brief"){
   const [locations,assignees]=await Promise.all([
     rooms?readAllRows(()=>ctx.client.from("rooms").select("id,number").order("number")):[],
     readAllRows(()=>ctx.client.from("user_accounts").select("id,name").eq("active",true).eq("account_status","active").in("role",["front_desk","housekeeping","maintenance","manager"]).order("name")),
   ]);
   return publicJson({data:{rooms:locations,assignees}});
 }
 const[r,s,t,g]=await Promise.all([
 rooms?readAllRows(()=>ctx.client.from("rooms").select("id,number").order("number")):[],
 reservations?readAllRows(()=>ctx.client.from("reservations").select("id,confirmation_number").in("status",["pending","confirmed","checked_in"]).order("created_at",{ascending:false})):[],
 ["front_desk","manager","owner","housekeeping"].includes(ctx.role)?readAllRows(()=>ctx.client.from("housekeeping_tasks").select("id,room_number,task_type").in("status",["pending","assigned","in_progress","deferred"]).order("created_at",{ascending:false})):[],
 contacts?readAllRows(()=>ctx.client.from("guests").select("id,name").order("name")):[],
 ]);return publicJson({data:{rooms:r,reservations:s,tasks:t,guests:g}});}catch{return publicJson({error:"Unable to load handover links."},{status:503});}}
