import { beforeEach, describe, expect, it, vi } from "vitest";
import sharp from "sharp";
import { DELETE, POST, PUT } from "./route";

const viewer = "b78024e0-1141-453c-8cb1-44afba1af2fa";
const colleague = "a52e9d6a-b12e-43d8-a7c4-417d46cbc417";
const customer = "1d3dff98-016f-4bbd-9709-620ac11259b5";
const session = vi.hoisted(()=>vi.fn());
const storage = vi.hoisted(()=>({
  getBucket:vi.fn(), createBucket:vi.fn(), from:vi.fn(), upload:vi.fn(), remove:vi.fn(),
  createSignedUrl:vi.fn(),createSignedUrls:vi.fn(),
}));
const from = vi.hoisted(()=>vi.fn());
vi.mock("@/lib/authorization",()=>({getAuthenticatedSession:session}));
vi.mock("@/lib/supabase",()=>({supabase:{storage,from}}));
const select = (role:string) => session.mockResolvedValue({user:{id:viewer,role}});
const req=(body:unknown,account=viewer)=>new Request("http://localhost/api/account/profile/photo",{
  method:"POST",headers:{"content-type":"application/json","x-haven-account-id":account},body:JSON.stringify(body),
});
async function image(){
 const raw=await sharp({create:{width:720,height:530,channels:3,background:"#4f607a"}}).jpeg().withMetadata().toBuffer();
 return "data:image/jpeg;base64,"+raw.toString("base64");
}
beforeEach(()=>{
 vi.resetAllMocks();
 select("guest");
 storage.from.mockReturnValue(storage);
 storage.getBucket.mockResolvedValue({data:{public:false}});
 storage.createSignedUrls.mockImplementation(async(paths:string[])=>({data:paths.map(path=>({path,signedUrl:"https://example.test/"+path}))}));
 storage.createSignedUrl.mockResolvedValue({data:{signedUrl:"https://example.test/picture"}});
 storage.upload.mockResolvedValue({error:null});
 storage.remove.mockResolvedValue({error:null});
 from.mockImplementation((table:string)=>({select:()=>({in:()=>table==="guests"?
   {data:[{id:"GST-ABC012",user_account_id:customer}]}:
   {eq:()=>({data:[{id:customer,role:"guest"},{id:colleague,role:"housekeeping",account_status:"active"}]})}
 })}));
});
describe("private profile photos",()=>{
 it("rejects signed-out, retired and changed viewers before reading storage",async()=>{
   session.mockResolvedValueOnce(null);
   expect((await POST(req({self:true}))).status).toBe(401);
   select("accounting");
   expect((await DELETE(req(null))).status).toBe(401);
   select("guest");
   expect((await PUT(req({},colleague))).status).toBe(403);
   expect(storage.getBucket).not.toHaveBeenCalled();
 });
 it("re-encodes a real image, strips metadata and replaces and removes only the viewer's image",async()=>{
   const photo=await image();
   storage.getBucket.mockResolvedValueOnce({error:{message:"Bucket not found"}});
   expect((await PUT(req({photo}))).status).toBe(200);
   expect(storage.createBucket).toHaveBeenCalledWith("profile-photos",expect.objectContaining({public:false}));
   const [key,bytes,options]=storage.upload.mock.calls[0];
   expect(options).toMatchObject({contentType:"image/webp",upsert:true});
   expect(key).not.toContain(viewer);
   const result=await sharp(bytes).metadata();
   expect(result).toMatchObject({format:"webp",width:320,height:320});
   expect(result.exif).toBeUndefined();
   expect((await PUT(req({photo,id:colleague}))).status).toBe(400);
   expect((await PUT(req({photo}))).status).toBe(200);
   expect(storage.upload.mock.calls[1][0]).toBe(key);
   expect(await (await DELETE(req({id:colleague}))).json()).toEqual({self:null});
   expect(storage.remove).toHaveBeenCalledWith([key]);
 });
 it("never uses a public bucket, even after concurrent provisioning",async()=>{
   storage.getBucket.mockResolvedValueOnce({error:{message:"not found"}}).mockResolvedValue({data:{public:true}});
   expect((await PUT(req({photo:await image()}))).status).toBe(503);
   expect((await POST(req({self:true}))).status).toBe(503);
   expect((await DELETE(req(null))).status).toBe(503);
   expect(storage.from).not.toHaveBeenCalled();
 });
 it("does not provision storage on a first read or removal",async()=>{
   storage.getBucket.mockResolvedValue({error:{message:"Bucket not found"}});
   expect(await (await POST(req({self:true}))).json()).toEqual({self:null,photos:{},guests:{}});
   expect((await DELETE(req(null))).status).toBe(200);
   expect(storage.createBucket).not.toHaveBeenCalled();
 });
 it("rejects unsupported, mismatched and incomplete photo data",async()=>{
   for(const photo of ["data:image/gif;base64,YWJj","data:image/webp;base64,UklGRg==",(await image()).replace("jpeg","png")]){
     expect((await PUT(req({photo}))).status).toBe(400);
   }
   expect(storage.upload).not.toHaveBeenCalled();
 });
 it.each(["guest","admin"])("keeps %s lookups self-only",async role=>{
   select(role);
   const response=await POST(req({self:true,ids:[colleague,customer],guestIds:["GST-ABC012"]}));
   expect(response.headers.get("Cache-Control")).toContain("no-store");
   expect(await response.json()).toEqual({photos:{},guests:{},self:expect.any(String)});
   expect(from).not.toHaveBeenCalled();
   expect(storage.createSignedUrls.mock.calls[0][0]).toHaveLength(1);
 });
 it.each(["manager","owner","front_desk","housekeeping","maintenance"])("batches scoped %s lookups and never exposes the guest account ID",async role=>{
   select(role);
   const response=await POST(req({self:true,ids:[colleague,customer,colleague],guestIds:["GST-ABC012"]}));
   const body=await response.json();
   expect(Object.keys(body.photos)).toEqual([colleague]);
   expect(Object.keys(body.guests)).toEqual(["manager","owner","front_desk"].includes(role)?["GST-ABC012"]:[]);
   expect(JSON.stringify(body)).not.toContain(customer);
   expect(storage.createSignedUrls).toHaveBeenCalledTimes(1);
 });
});
