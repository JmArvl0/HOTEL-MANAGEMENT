import { describe, expect, it, vi } from "vitest";

const state = vi.hoisted(() => ({ error: null as null | { message: string }, throws: false }));
vi.mock("@/lib/supabase", () => ({
  supabase: { from: () => ({ select: () => ({ limit: () => ({ abortSignal: async () => { if (state.throws) throw new Error("down"); return { error: state.error }; } }) }) }) },
}));
import { GET } from "@/app/api/health/route";
import { POST as clientError } from "@/app/api/monitoring/client-error/route";

describe("health endpoint", () => {
  it("answers 200 when the database responds and never returns data", async () => {
    const response = await GET();
    expect(response.status).toBe(200);
    expect(response.headers.get("cache-control")).toBe("no-store");
    expect(Object.keys(await response.json()).sort()).toEqual(["checkedAt", "database", "ms", "status"]);
  });
  it("answers 503 when the database fails", async () => {
    state.error = { message: "nope" };
    expect((await GET()).status).toBe(503);
    state.error = null; state.throws = true;
    expect((await GET()).status).toBe(503);
  });
});

describe("browser error reports", () => {
  it("accepts a small report and rejects anything else", async () => {
    vi.spyOn(console, "error").mockImplementation(() => {});
    const post = (body: string) => clientError(new Request("http://localhost/api/monitoring/client-error", { method: "POST", body }));
    expect((await post(JSON.stringify({ message: "boom", path: "/booking/search" }))).status).toBe(204);
    expect((await post(JSON.stringify({ message: "boom", extra: 1 }))).status).toBe(400);
    expect((await post("not json")).status).toBe(400);
    expect((await post(JSON.stringify({ message: "x".repeat(5000) }))).status).toBe(413);
  });
});
