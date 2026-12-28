import sharp from "sharp";
import { beforeEach, describe, expect, it, vi } from "vitest";

const state = vi.hoisted(() => ({
  session: null as { user: { id: string; role: string; otpPending?: boolean } } | null,
  from: vi.fn(), rpc: vi.fn(), bucket: vi.fn(), files: vi.fn(), create: vi.fn(),
}));
vi.mock("@/lib/auth", () => ({ authOptions: {} }));
vi.mock("next-auth", () => ({ getServerSession: async () => state.session }));
vi.mock("@/lib/supabase", () => ({ supabase: {
  from: state.from, rpc: state.rpc,
  storage: { getBucket: state.bucket, from: state.files, createBucket: state.create },
} }));
vi.mock("@/lib/request-catalog", () => ({ portalCatalogOptions: async () => [{ value: "maintenance" }, { value: "extra_towels" }] }));

import { prepareRepairPhoto, readRepairJson, saveRepairEvidence } from "./repair-evidence";
import { GET, POST } from "@/app/api/maintenance/orders/[id]/evidence/route";
import { POST as submitGuest } from "@/app/api/account/requests/route";
import { GET as guestPhoto } from "@/app/api/maintenance/requests/[id]/photo/route";

const event = "bf13e5fe-20e6-42e4-88a1-eaceb01add65";
const report = {
  actorId: "u1", orderId: "MWO-1234ABCD", issue: "AC not cooling", equipment: "air", priority: "high",
  reason: "No cooling", flags: [], photo: null, idempotencyKey: "0ad0be00-4d04-4722-bdb0-3c6259036206",
};
const data = (id = report.orderId) => ({ params: Promise.resolve({ id }) });
const body = (value: unknown) => new Request("http://haven.test", { method: "POST", body: JSON.stringify(value) });
const image = async (format: "png" | "webp" | "jpeg") => {
  const bytes = await sharp({ create: { width: 64, height: 12, channels: 3, background: "white" } })
    .withExif({ IFD0: { Artist: "Private" } }).toFormat(format).toBuffer();
  return "data:image/" + format + ";base64," + bytes.toString("base64");
};
function query(result: unknown) {
  const stub = {
    eq: vi.fn().mockReturnThis(), in: vi.fn().mockReturnThis(), select: vi.fn().mockReturnThis(),
    is: vi.fn().mockReturnThis(), update: vi.fn().mockReturnThis(),
    maybeSingle: vi.fn().mockResolvedValue({ data: result }), order: vi.fn().mockResolvedValue({ data: result }),
    insert: vi.fn().mockResolvedValue({ error: null }),
  };
  state.from.mockReturnValueOnce(stub);
  return stub;
}
const login = (role: string) => { state.session = { user: { id: "u1", role } }; };
beforeEach(() => { vi.resetAllMocks(); state.session = null; });

describe("Private repair photos", () => {
  it.each(["png", "webp", "jpeg"] as const)("turns %s into bounded WebP without source metadata", async format => {
    const prepared = await prepareRepairPhoto(await image(format));
    const info = await sharp(Buffer.from(prepared!, "base64")).metadata();
    expect(info.format).toBe("webp");
    expect(info.exif).toBeUndefined();
    expect(info.width).toBe(64);
  });
  it("rejects disguised, damaged or oversized media before creating a report", async () => {
    await expect(prepareRepairPhoto((await image("png")).replace("png", "jpeg"))).rejects.toThrow();
    await expect(prepareRepairPhoto("data:image/jpeg;base64,/9j/")).rejects.toThrow();
    await expect(prepareRepairPhoto("data:image/webp;base64," + "a".repeat(7_000_000))).rejects.toThrow();
    expect(await readRepairJson(body({ photo: "a".repeat(7_100_000) }))).toBeNull();
  });
  it.each(["guest", "accounting", "admin", "owner", "front_desk", "housekeeping"])("refuses %s order evidence before reads", async role => {
    login(role);
    expect((await GET(new Request("http://haven.test"), data())).status).toBe(403);
    expect((await POST(body({}), data())).status).toBe(403);
    expect(state.from).not.toHaveBeenCalled();
  });
  it("requires a complete login and an assigned, unfinished repair for technician uploads", async () => {
    expect((await GET(new Request("http://haven.test"), data())).status).toBe(401);
    login("manager");
    expect((await POST(body({}), data())).status).toBe(403);
    login("maintenance");
    query({ assigned_user_id: "other", status: "assigned" });
    expect((await POST(body({}), data())).status).toBe(403);
    query({ assigned_user_id: "u1", status: "completed" });
    expect((await POST(body({}), data())).status).toBe(403);
    expect(state.files).not.toHaveBeenCalled();
  });
  it("matches both event and order IDs before opening private storage", async () => {
    login("manager");
    query({ guest_request_id: null });
    const lookup = query(null);
    expect((await GET(new Request("http://haven.test?photo=" + event), data())).status).toBe(404);
    expect(lookup.eq).toHaveBeenCalledWith("order_id", report.orderId);
    expect(lookup.eq).toHaveBeenCalledWith("id", event);
    expect(state.files).not.toHaveBeenCalled();
  });
  it("never downloads from a public bucket", async () => {
    login("manager");
    query({ guest_request_id: null });
    query({ event_type: "reported", metadata: { repair: { hasPhoto: true } } });
    state.bucket.mockResolvedValue({ data: { public: true } });
    expect((await GET(new Request("http://haven.test?photo=" + event), data())).status).toBe(503);
    expect(state.files).not.toHaveBeenCalled();
  });
  it("uses a scoped route, never a bucket URL or image payload in history", async () => {
    login("maintenance");
    query({ guest_request_id: null });
    query([{ id: event, event_type: "reported", actor: { name: "Test staff" }, metadata: { repair: { ...report, hasPhoto: true, photo: "secret" } } }]);
    const response = await GET(new Request("http://haven.test"), data());
    expect(response.headers.get("Cache-Control")).toContain("no-store");
    const results = await response.json();
    expect(results.data[0]).toMatchObject({ issue: report.issue, reporter: "Test staff", photoUrl: "/api/maintenance/orders/MWO-1234ABCD/evidence?photo=" + event });
    expect(JSON.stringify(results)).not.toContain("secret");
    expect(state.bucket).not.toHaveBeenCalled();
  });
  it("keeps existing report metadata and never replaces an earlier upload on replay", async () => {
    const guard = query({ id: report.orderId, issue: report.issue });
    query({ id: event, metadata: { roomId: "r1" } });
    const save = query({ id: event });
    expect(await saveRepairEvidence(report)).toBe(true);
    expect(guard.eq).toHaveBeenCalledWith("reported_by", report.actorId);
    expect(guard.eq).toHaveBeenCalledWith("idempotency_key", report.idempotencyKey);
    expect(save.is).toHaveBeenCalledWith("metadata->repair", null);
    const patch = save.update.mock.calls[0][0];
    expect(patch.metadata.roomId).toBe("r1");
    expect(patch.metadata.repair).not.toHaveProperty("photo");
    query({ id: report.orderId, issue: report.issue });
    query({ id: event, ...patch });
    expect(await saveRepairEvidence({ ...report, equipment: "tv" })).toBe(false);
    expect(state.bucket).not.toHaveBeenCalled();
  });
  it("provisions a private image-only bucket on the first authorized progress photo", async () => {
    login("maintenance");
    query({ assigned_user_id: "u1", status: "in_progress" });
    query({ id: report.orderId });
    const events = query(null);
    state.bucket.mockResolvedValueOnce({ error: { message: "Bucket not found" } }).mockResolvedValueOnce({ data: { public: false } });
    const upload = vi.fn().mockResolvedValue({ error: null });
    state.files.mockReturnValue({ upload });
    const response = await POST(body({ photo: await image("jpeg"), note: "Fan replaced" }), data());
    expect(response.status).toBe(201);
    expect(state.create).toHaveBeenCalledWith("repair-evidence", expect.objectContaining({ public: false, allowedMimeTypes: ["image/webp"] }));
    const row = events.insert.mock.calls[0][0];
    expect(row).toMatchObject({ order_id: report.orderId, note: "Fan replaced", actor_user_id: "u1", metadata: { hasPhoto: true } });
    expect(upload.mock.calls[0][0]).toBe("events/" + row.id + ".webp");
    expect(state.files).toHaveBeenCalledWith("repair-evidence");
  });
  it("serves only authenticated, uncached WebP content for authorized repairs", async () => {
    login("maintenance");
    query({ guest_request_id: null });
    query({ event_type: "repair_photo", metadata: { hasPhoto: true } });
    state.bucket.mockResolvedValue({ data: { public: false } });
    const download = vi.fn().mockResolvedValue({ data: new Blob([new Uint8Array([1, 2, 3])]) });
    state.files.mockReturnValue({ download });
    const response = await GET(new Request("http://haven.test?photo=" + event), data());
    expect(response.headers.get("Content-Type")).toBe("image/webp");
    expect(response.headers.get("Cache-Control")).toContain("no-store");
    expect(download).toHaveBeenCalledWith("events/" + event + ".webp");
    expect((await response.arrayBuffer()).byteLength).toBe(3);
  });
  it("checks ownership for guest access and rejects access to pending photos by technicians", async () => {
    login("guest");
    const guest = query(null);
    expect((await guestPhoto(new Request("http://haven.test"), data(event))).status).toBe(404);
    expect(guest.eq).toHaveBeenCalledWith("reservations.user_id", "u1");
    login("maintenance");
    query({ approval_status: "pending", requested_action: { repair: { hasPhoto: true } } });
    expect((await guestPhoto(new Request("http://haven.test"), data(event))).status).toBe(404);
    expect(state.files).not.toHaveBeenCalled();
  });
  it("derives guest priority from the issue and never includes image data in RPC parameters", async () => {
    login("guest");
    const photo = await image("png");
    state.rpc.mockResolvedValue({ data: [{ id: event }] });
    const requests = query(null);
    requests.in.mockResolvedValue({ data: [{ id: event, approval_status: "pending", priority: "normal", department: "maintenance", request: "AC not cooling", requested_action: { repair: {equipment:"air", issue:"AC not cooling",flags:[]} } }] });
    const update = query({ id: event });
    query({ id: event });
    state.bucket.mockResolvedValue({ data: { public: false } });
    const upload = vi.fn().mockResolvedValue({ error: null });
    state.files.mockReturnValue({ upload });
    const response = await submitGuest(body({ reservationId: "RSV-A", requestTypes: ["maintenance"], description: "AC not cooling",
      idempotencyKey: report.idempotencyKey, repair: { equipment: "air", priority: "low", flags: [], photo } }));
    expect(response.status).toBe(201);
    expect((await response.json()).warning).toBeUndefined();
    const args = state.rpc.mock.calls[0][1];
    expect(args.p_requested_action.repair).toMatchObject({ equipment: "air", priority: "high", hasPhoto: true });
    expect(JSON.stringify(args)).not.toContain("base64");
    expect(update.update).toHaveBeenCalledWith({ priority: "high" });
    expect(upload).toHaveBeenCalledWith("requests/" + event + ".webp", expect.any(Buffer), expect.objectContaining({ upsert: false }));
  });
});
