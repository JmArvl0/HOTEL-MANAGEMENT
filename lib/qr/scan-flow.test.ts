import { NextRequest } from "next/server";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { GET as reservationPass } from "@/app/api/qr/reservation/[id]/route";
import { GET as placard } from "@/app/api/qr/room/[roomId]/route";
import { POST as rotate } from "@/app/api/qr/room/[roomId]/rotate/route";
import { POST as resolve } from "@/app/api/qr/resolve/route";
import { POST as express } from "@/app/api/qr/express-checkin/route";
import type { FakeDb } from "@/lib/fake-supabase";
import { ensureRoomQrToken, rotateReservationQrToken } from "./tokens";

const fake = vi.hoisted(() => ({ db: {} as FakeDb, session: vi.fn(), rpc: vi.fn() }));
vi.mock("next-auth", () => ({ getServerSession: fake.session }));
vi.mock("@/lib/auth", () => ({ authOptions: {} }));
vi.mock("@/lib/supabase", async () => {
  const { fakeSupabase } = await import("@/lib/fake-supabase");
  const client = fakeSupabase(fake.db);
  return { supabase: {
    rpc: fake.rpc,
    from(table: string) {
      const query = client.from(table);
      if (table !== "maintenance_assets") return query;
      // Only the due-assets query uses PostgREST's OR filter, absent in the shared fake.
      return Object.assign(query, {
        or(expression: string) {
          const cutoff = /^next_service_date\.is\.null,next_service_date\.lte\.(\d{4}-\d{2}-\d{2})$/.exec(expression)?.[1];
          if (!cutoff) throw new Error("Unexpected asset filter");
          const due = fake.db.maintenance_assets.filter(row => row.next_service_date == null || String(row.next_service_date) <= cutoff);
          return query.in("id", due.map(row => row.id));
        },
      });
    },
  } };
});

const BASE = "https://haven.test/api/qr/";
const HOME = "room-406";
const AWAY = "room-512";
const STAY = "stay-1";
const OTHER = "stay-2";
const GUEST = "guest-1";
const STAFF = ["front_desk", "manager", "owner", "admin"];
function signIn(role: string, id = role === "guest" ? GUEST : role + "-1") {
  fake.session.mockResolvedValue({ user: { id, role } });
}
const getStay = (id = STAY, self = false) => reservationPass(
  new NextRequest(BASE + "reservation/" + id + (self ? "?self=1" : "")), { params: Promise.resolve({ id }) },
);
const getRoom = (roomId = HOME) => placard(new NextRequest(BASE + "room/" + roomId), { params: Promise.resolve({ roomId }) });
const replaceRoom = () => rotate(
  new NextRequest(BASE + "room/" + HOME + "/rotate", { method: "POST" }), { params: Promise.resolve({ roomId: HOME }) },
);
function post(path: string, body: Record<string, string>) {
  return new NextRequest(BASE + path, { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify(body) });
}
async function scan(token: string, status = 200) {
  const response = await resolve(post("resolve", { token }));
  expect(response.status).toBe(status);
  return response.json();
}
async function roomToken(id = HOME) {
  const token = await ensureRoomQrToken(id, "manager-1");
  if (!token) throw new Error("Expected a placard");
  return token;
}
async function stayToken(id = STAY) {
  const response = await getStay(id);
  expect(response.status).toBe(200);
  const token = fake.db.reservations.find(r => r.id === id)?.qr_code;
  if (typeof token !== "string") throw new Error("Missing stay QR");
  return token;
}
beforeEach(() => {
  fake.rpc.mockReset();
  signIn("front_desk");
  Object.assign(fake.db, {
    qr_tokens: [], qr_scan_events: [],
    rooms: [
      { id: HOME, number: "406", floor: "4", type: "Deluxe King", status: "occupied", housekeeping: "clean" },
      { id: AWAY, number: "512", floor: "5", type: "Twin", status: "available", housekeeping: "dirty" },
    ],
    reservations: [
      { id: STAY, user_id: GUEST, guest_name: "Sofia Reyes", room_id: HOME, room_number: "406", status: "checked_in",
        confirmation_number: "HVN-2841", check_in: "2026-12-29", check_out: "2026-12-31", room_type: "Deluxe King" },
      { id: OTHER, user_id: "guest-2", guest_name: "Luis Cruz", room_id: AWAY, room_number: "512", status: "confirmed",
        confirmation_number: "HVN-4362", check_in: "2026-12-30", check_out: "2027-01-01", room_type: "Twin" },
    ],
    housekeeping_tasks: [
      { id: "clean", room_id: HOME, status: "in_progress" }, { id: "done", room_id: HOME, status: "completed" },
      { id: "elsewhere", room_id: AWAY, status: "pending" },
    ],
    maintenance_orders: [
      { id: "fix", room_id: HOME, status: "open" }, { id: "done", room_id: HOME, status: "resolved" },
      { id: "elsewhere", room_id: AWAY, status: "open" },
    ],
    maintenance_assets: [
      { id: "ac", room_id: HOME, active: true, name: "AC", next_service_date: null },
      { id: "later", room_id: HOME, active: true, name: "Lamp", next_service_date: "2999-01-01" },
      { id: "inactive", room_id: HOME, active: false, name: "Safe", next_service_date: null },
      { id: "elsewhere", room_id: AWAY, active: true, name: "Fan", next_service_date: null },
    ],
  });
});

describe("QR identity and rotation", () => {
  it("issues distinct repeatable QR images for each room and each active stay", async () => {
    const images = [];
    for (const issue of [() => getRoom(), () => getRoom(AWAY), () => getStay(), () => getStay(OTHER)]) {
      const first = (await (await issue()).json()).data;
      expect(first.dataUrl).toMatch(/^data:image\/png;base64,/);
      expect(first.token).toBeUndefined();
      expect((await (await issue()).json()).data.dataUrl).toBe(first.dataUrl);
      images.push(first.dataUrl);
    }
    expect(new Set(images).size).toBe(4);
    const rows = fake.db.qr_tokens;
    expect(rows).toHaveLength(4);
    expect(new Set(rows.map(row => row.token_hash)).size).toBe(4);
    expect(rows.map(row => row.resource_id)).toEqual([HOME, AWAY, STAY, OTHER]);
  });

  it.each(["manager", "owner", "admin"])("%s can replace a placard without invalidating another room or stay", async role => {
    signIn(role);
    const before = await roomToken(), other = await roomToken(AWAY), stay = await stayToken();
    const response = await replaceRoom();
    expect(response.status).toBe(200);
    const replacement = await roomToken();
    expect(replacement).not.toBe(before);
    expect((await response.json()).data.dataUrl).toBe((await (await getRoom()).json()).data.dataUrl);
    expect((await scan(before, 410)).result).toBe("revoked");
    expect((await scan(replacement)).room.number).toBe("406");
    expect(await roomToken(AWAY)).toBe(other);
    expect(await stayToken()).toBe(stay);
  });

  it.each(["guest", "housekeeping", "maintenance", "front_desk"])("%s cannot replace a room placard", async role => {
    const before = await roomToken();
    signIn(role);
    expect((await getRoom()).status).toBe(role === "guest" ? 403 : 200);
    expect((await replaceRoom()).status).toBe(403);
    expect(await roomToken()).toBe(before);
  });

  it("rejects the revoked stay pass and keeps the replacement stable", async () => {
    const old = await stayToken();
    await rotateReservationQrToken(STAY, "manager-1");
    const current = await stayToken();
    expect(current).not.toBe(old);
    expect((await scan(old, 410)).result).toBe("revoked");
    expect((await scan(current)).reservation.id).toBe(STAY);
    expect(await stayToken()).toBe(current);
  });
});

describe("role and current assignment at scan time", () => {
  it.each(STAFF)("%s sees the correct guest and room, without starting check-in", async role => {
    signIn(role);
    expect(await scan(await roomToken())).toMatchObject({
      action: "room_summary", room: { id: HOME, number: "406" }, currentStay: { guestName: "Sofia Reyes" },
    });
    expect((await scan(await roomToken(AWAY))).currentStay).toBeNull();
    const token = await stayToken(OTHER);
    expect(await scan(token)).toMatchObject({
      action: "check_in", reservation: { id: OTHER, guestName: "Luis Cruz", roomId: AWAY, roomNumber: "512", status: "confirmed" },
    });
    expect(fake.db.reservations[1].status).toBe("confirmed");
    expect(fake.rpc).not.toHaveBeenCalled();
  });

  it("links an assigned guest to their exact checked-in reservation and follows a room move", async () => {
    const old = await roomToken(), next = await roomToken(AWAY);
    signIn("guest");
    expect(await scan(old)).toMatchObject({ action: "guest_request", reservationId: STAY, room: { number: "406" } });
    const denied = await scan(next, 403);
    expect(denied.result).toBe("unauthorized");
    expect(denied).not.toHaveProperty("room");
    expect(denied).not.toHaveProperty("reservationId");
    Object.assign(fake.db.reservations[0], { room_id: AWAY, room_number: "512" });
    expect((await scan(old, 403)).result).toBe("unauthorized");
    expect(await scan(next)).toMatchObject({ action: "guest_request", reservationId: STAY, room: { number: "512" } });
    fake.db.reservations[0].status = "checked_out";
    expect((await scan(next, 403)).result).toBe("unauthorized");
    expect(fake.db.qr_scan_events.map(event => event.result)).toEqual(["authorized", "unauthorized", "unauthorized", "authorized", "unauthorized"]);
  });

  it("does not treat a preassigned room as a checked-in stay", async () => {
    const token = await roomToken(AWAY);
    signIn("guest", "guest-2");
    expect((await scan(token, 403)).result).toBe("unauthorized");
  });

  it.each(["housekeeping", "maintenance"])("%s receives only open work for the scanned room", async role => {
    const pass = await stayToken(), room = await roomToken();
    signIn(role);
    const result = await scan(room);
    expect(result).not.toHaveProperty("currentStay");
    expect(result).toMatchObject(role === "housekeeping" ? {
      action: "room_tasks", openTasks: 1, tasks: [{ id: "clean", status: "in_progress" }],
    } : {
      action: "work_orders", openOrders: 1, orders: [{ id: "fix", status: "open" }],
      dueAssets: [{ id: "ac", name: "AC", nextServiceDate: null }],
    });
    expect((await getStay()).status).toBe(403);
    expect((await scan(pass, 403)).reservation).toBeUndefined();
  });

  it.each(["checked_out", "cancelled", "no_show", "pending"])("refuses to reissue or use a %s stay", async status => {
    const token = await stayToken();
    fake.db.reservations[0].status = status;
    expect((await getStay()).status).toBe(409);
    expect((await scan(token, status === "pending" ? 409 : 410)).result).toBe(status === "pending" ? "ineligible" : "expired");
    expect(fake.db.qr_tokens).toHaveLength(1);
  });
});

describe("Front Desk arrival", () => {
  it("only returns a QR image even for legacy self-service requests, and keeps room assignment private", async () => {
    const token = await stayToken(OTHER);
    for (const role of STAFF) {
      signIn(role);
      const staff = await getStay(OTHER, true);
      expect((await staff.json()).data).toEqual({ dataUrl: expect.stringMatching(/^data:image\/png;base64,/) });
    }
    signIn("guest");
    expect((await getStay(OTHER, true)).status).toBe(403);
    expect((await getStay(OTHER)).status).toBe(403);
    expect((await scan(token, 403)).result).toBe("unauthorized");
    signIn("guest", "guest-2");
    const response = await getStay(OTHER, true);
    expect(response.status).toBe(200);
    expect(response.headers.get("cache-control")).toContain("no-store");
    expect((await response.json()).data).toEqual({ dataUrl: expect.stringMatching(/^data:image\/png;base64,/) });
    const owner = await scan(token);
    expect(owner.action).toBe("reservation");
    expect(owner.reservation).not.toHaveProperty("roomNumber");
    expect(owner.reservation).not.toHaveProperty("guestName");
    expect(fake.db.qr_tokens).toHaveLength(1);
  });

  it("retires self check-in without issuing a key or changing the reservation", async () => {
    signIn("guest", "guest-2");
    await stayToken(OTHER);
    const response = express();
    expect(response.status).toBe(410);
    expect(await response.json()).toEqual({ error: expect.stringMatching(/front desk/i) });
    expect(fake.rpc).not.toHaveBeenCalled();
    expect(fake.db.reservations[1].status).toBe("confirmed");
  });

  it.each(["signed out", "disabled", "otpPending"])("blocks %s requests on every QR route before issuing a token", async reason => {
    fake.session.mockResolvedValue(reason === "signed out" ? null : { user: { id: "manager-1", role: "manager", [reason]: true } });
    const responses = await Promise.all([
      getStay(), getStay(STAY, true), getRoom(), replaceRoom(), resolve(post("resolve", { token: "unknown" })),
    ]);
    expect(responses.map(r => r.status)).toEqual([401, 401, 401, 401, 401]);
    expect(fake.db.qr_tokens).toHaveLength(0);
    expect(fake.db.qr_scan_events).toHaveLength(0);
    expect(fake.rpc).not.toHaveBeenCalled();
  });
});
