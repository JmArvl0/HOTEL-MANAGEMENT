import { beforeEach, describe, expect, it, vi } from "vitest";
import { GET } from "./route";

// Keep the real session checks, role guard, RPC wrapper and HTTP response handling.
const boundary = vi.hoisted(() => ({
  session: vi.fn(), rpc: vi.fn(), from: vi.fn(), select: vi.fn(), in: vi.fn(), abortSignal: vi.fn(),
}));
vi.mock("next-auth", () => ({ getServerSession: boundary.session }));
vi.mock("@/lib/auth", () => ({ authOptions: {} }));
vi.mock("@/lib/supabase", () => ({ supabase: { rpc: boundary.rpc, from: boundary.from } }));

const request = (params = "scope=board&billing=1") => new Request(`https://haven.test/api/staff/bookings?${params}`);
const signIn = (role: string) => boundary.session.mockResolvedValue({ user: { id: "staff-27", role } });

beforeEach(() => {
  vi.resetAllMocks();
  signIn("front_desk");
  boundary.from.mockReturnValue({ select: boundary.select });
  boundary.select.mockReturnValue({ in: boundary.in });
  boundary.in.mockReturnValue({ abortSignal: boundary.abortSignal });
});

describe("Front Desk daily billing board", () => {
  it.each(["manager", "owner", "housekeeping", "maintenance", "guest"])("rejects %s before reading bookings", async role => {
    signIn(role);
    expect((await GET(request())).status).toBe(403);
    expect(boundary.rpc).not.toHaveBeenCalled();
    expect(boundary.from).not.toHaveBeenCalled();
  });

  it("requires a signed-in session", async () => {
    boundary.session.mockResolvedValue(null);
    expect((await GET(request())).status).toBe(401);
    expect(boundary.rpc).not.toHaveBeenCalled();
    expect(boundary.from).not.toHaveBeenCalled();
  });

  it.each([
    ["scope=history&billing=1", 403],
    ["scope=window&from=2026-12-26&through=2026-12-27&billing=1", 403],
    ["scope=unknown&billing=1", 400],
    ["scope=board&billing=true", 400],
  ] as const)("rejects %s before accessing data", async (params, status) => {
    expect((await GET(request(params))).status).toBe(status);
    expect(boundary.rpc).not.toHaveBeenCalled();
    expect(boundary.from).not.toHaveBeenCalled();
  });

  it("uses only the authorized daily stays and preserves all other board data", async () => {
    const data = {
      daily: [{ id: "a", room_number: "104", folio_balance: 0 }, { id: "b" }, { id: "c" }],
      rows: [{ id: "other" }], counts: { arrivals: 2 }, page: 1,
    };
    boundary.rpc.mockResolvedValue({ data });
    boundary.abortSignal.mockResolvedValue({ data: [
      { reservation_id: "b", balance: "0.00", credit_balance: "35.50" },
      { reservation_id: "c", balance: 0, credit_balance: 0 },
      { reservation_id: "a", balance: "1123.75", credit_balance: 0 },
    ] });
    const req = request("scope=board&billing=1&search=other");
    const response = await GET(req);
    expect(response.status).toBe(200);
    expect(boundary.rpc).toHaveBeenCalledExactlyOnceWith("hotel_front_office_booking_page", {
      p_actor: "staff-27", p_scope: "board", p_from: null, p_through: null, p_queue: "all",
      p_closed: "all", p_search: "other", p_page: 1,
    });
    expect(boundary.from).toHaveBeenCalledExactlyOnceWith("invoices");
    expect(boundary.select).toHaveBeenCalledExactlyOnceWith("reservation_id,balance,credit_balance");
    expect(boundary.in).toHaveBeenCalledExactlyOnceWith("reservation_id", ["a", "b", "c"]);
    expect(boundary.abortSignal).toHaveBeenCalledExactlyOnceWith(req.signal);
    expect(await response.json()).toEqual({ data: { ...data, daily: [
      { id: "a", room_number: "104", folio_balance: 1123.75, folio_credit: 0 },
      { id: "b", folio_balance: 0, folio_credit: 35.5 },
      { id: "c", folio_balance: 0, folio_credit: 0 },
    ] } });
  });

  it("does not report a settled balance for missing, duplicate or invalid invoices", async () => {
    const ids = ["missing", "duplicate", "null", "negative", "invalid", "blank", "boolean"];
    boundary.rpc.mockResolvedValue({ data: { daily: ids.map(id => ({ id, folio_balance: 0 })) } });
    boundary.abortSignal.mockResolvedValue({ data: [
      { reservation_id: "duplicate", balance: 0, credit_balance: 0 },
      { reservation_id: "duplicate", balance: 75, credit_balance: 0 },
      { reservation_id: "null", balance: 0, credit_balance: null },
      { reservation_id: "negative", balance: -1, credit_balance: 0 },
      { reservation_id: "invalid", balance: 0, credit_balance: "unavailable" },
      { reservation_id: "blank", balance: " ", credit_balance: 0 },
      { reservation_id: "boolean", balance: 0, credit_balance: false },
    ] });
    expect(await (await GET(request())).json()).toEqual({ data: {
      daily: ids.map(id => ({ id, folio_balance: null, folio_credit: null })),
    } });
  });

  it("rejects the whole board if an invoice batch fails after the first 100 stays", async () => {
    const ids = Array.from({ length: 101 }, (_, index) => "stay-" + index);
    boundary.rpc.mockResolvedValue({ data: { daily: ids.map(id => ({ id })) } });
    boundary.abortSignal.mockResolvedValueOnce({ data: [{ reservation_id: ids[0], balance: 1, credit_balance: 0 }] })
      .mockResolvedValueOnce({ error: { message: "private invoice error" } });
    const response = await GET(request());
    expect(boundary.in.mock.calls).toEqual([["reservation_id", ids.slice(0, 100)], ["reservation_id", [ids[100]]]]);
    expect(response.status).toBe(503);
    const body = await response.json();
    expect(body).not.toHaveProperty("data");
    expect(JSON.stringify(body)).not.toContain("private invoice error");
  });

  it("stops after a denied booking RPC", async () => {
    boundary.rpc.mockResolvedValue({ error: { message: "BOOKING_PAGE_FORBIDDEN" } });
    expect((await GET(request())).status).toBe(403);
    expect(boundary.from).not.toHaveBeenCalled();
  });

  it("does not fall back to reading every reservation and invoice if the guarded RPC is missing", async () => {
    const logged = vi.spyOn(console, "error").mockImplementation(() => {});
    try {
      boundary.rpc.mockResolvedValue({ error: { code: "PGRST202", message: "Missing booking procedure" } });
      expect((await GET(request())).status).toBe(503);
      expect(boundary.from).not.toHaveBeenCalled();
    } finally {
      logged.mockRestore();
    }
  });

  it("skips the invoice read on an empty day", async () => {
    boundary.rpc.mockResolvedValue({ data: { daily: [] } });
    expect(await (await GET(request())).json()).toEqual({ data: { daily: [] } });
    expect(boundary.from).not.toHaveBeenCalled();
  });

  it("leaves ordinary board requests unchanged for managers", async () => {
    signIn("manager");
    const data = { daily: [{ id: "a", folio_balance: 125 }] };
    boundary.rpc.mockResolvedValue({ data });
    expect(await (await GET(request("scope=board"))).json()).toEqual({ data });
    expect(boundary.from).not.toHaveBeenCalled();
  });
});
