import { afterEach, expect, it, vi } from "vitest";
import { POST as checkout } from "./checkout/route";
import { POST as extend } from "./extend/route";

const { rpc, session } = vi.hoisted(() => ({
  rpc: vi.fn(),
  session: async () => ({ user: { id: "staff-1", role: "front_desk" } }),
}));
vi.mock("next-auth", () => ({ getServerSession: session }));
vi.mock("@/lib/authorization", () => ({ getAuthenticatedSession: session }));
vi.mock("@/lib/auth", () => ({ authOptions: {} }));
vi.mock("@/lib/guest-stay-emails", () => ({}));
vi.mock("@/lib/supabase", () => ({ supabase: { rpc } }));

afterEach(() => { vi.restoreAllMocks(); });

const request = () => new Request("https://hotel.example.invalid", {
  method: "POST",
  body: JSON.stringify({ checkOut: "2026-12-20", reason: "Extra night", idempotencyKey: crypto.randomUUID() }),
});
const context = { params: Promise.resolve({ id: "stay" }) };

it.each([
  { operation: "checkout", post: checkout, code: "FOLIO_NOT_FOUND" },
  { operation: "extend", post: extend, code: "INVALID_EXTENSION_DATE" },
])("$operation keeps known conflict codes and hides unexpected database details", async ({ operation, post, code }) => {
  const log = vi.spyOn(console, "error").mockImplementation(() => {});
  rpc.mockResolvedValueOnce({ error: { message: code } });
  const conflict = await post(request(), context);
  expect(conflict.status).toBe(409);
  expect(await conflict.json()).toMatchObject({ code, error: expect.any(String) });

  rpc.mockResolvedValueOnce({ error: { code: "42501", message: "private relation detail" } });
  const failure = await post(request(), context);
  expect(failure.status).toBe(503);
  expect(await failure.text()).not.toContain("private relation detail");
  expect(log).toHaveBeenCalledWith(`front-desk.${operation}`, expect.objectContaining({ code: "42501" }));
});
