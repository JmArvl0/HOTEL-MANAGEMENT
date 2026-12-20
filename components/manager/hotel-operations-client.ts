"use client";
import { fetchPublic, readResponse } from "@/lib/client-errors";

import { userMessage } from "@/lib/errors";
import {useCallback,useEffect,useRef,useState} from "react";
import "./hotel-operations.css";
export async function hotelRequest<T>(url:string,body?:unknown,method="POST"):Promise<T>{
 const response=await fetchPublic(url,body===undefined?{cache:"no-store"}:{method,headers:{"Content-Type":"application/json"},body:JSON.stringify(body)});
 const result=await readResponse(response).catch(()=>({}));
 if(!response.ok)throw new Error(result.error??"Hotel operations are temporarily unavailable.");
 if(!("data" in result))throw new Error("The hotel response was incomplete. Refresh and try again.");
 return result.data as T;
}
export function useHotelResource<T>(url:string | null){
 const[data,setData]=useState<T|null>(null),[error,setError]=useState(""),[loading,setLoading]=useState(true);
 const sequence=useRef(0);
 const [updatedAt, setUpdatedAt] = useState<number | null>(null);
 const invalidate = useCallback(() => { sequence.current++; }, []);
 const refresh = useCallback(async () => {
   if (!url) return;
   const request = ++sequence.current;
   setLoading(true);
   try {
     const next = await hotelRequest<T>(url);
     if (request !== sequence.current) return;
     setData(next);
     setUpdatedAt(Date.now());
     setError("");
   } catch (error) {
     if (request === sequence.current) setError(userMessage(error, "Unable to load hotel operations."));
   } finally {
     if (request === sequence.current) setLoading(false);
   }
 }, [url]);
 useEffect(()=>{const timer=window.setTimeout(()=>void refresh(),0);return()=>{window.clearTimeout(timer);invalidate();};},[refresh,invalidate]);
 return { data, error, loading: Boolean(url) && loading, refresh, setData, updatedAt };
}
