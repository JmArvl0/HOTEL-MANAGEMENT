import { beforeEach, describe, expect, it, vi } from "vitest";
import { POST } from "./route";

const mock = vi.hoisted(() => ({
  session: vi.fn(), account: vi.fn(), rpc: vi.fn(), storage: vi.fn(),
  remove: vi.fn(), exists: vi.fn(), ack: vi.fn(),
}));
vi.mock("next-auth", () => ({ getServerSession: mock.session }));
vi.mock("@/lib/auth", () => ({ authOptions: {} }));
vi.mock("@/lib/supabase", () => ({ supabase: {
  rpc: mock.rpc,
  from: (table: string) => table === "user_accounts"
    ? { select: () => ({ eq: () => ({ maybeSingle: mock.account }) }) }
    : { delete: () => ({ in: mock.ack }) },
  storage: { from: mock.storage },
} }));

const post = (body?: object) => POST(new Request("https://hotel.example.invalid/api/admin/identity-media/purge", {
  method: "POST", body: JSON.stringify(body),
}));
const paths = [
  { bucket: "recovery-selfies", path: "recovery-selfies/old.jpg" },
  { bucket: "guest-ids", path: "verified/old.png" },
];
function signIn(role: string) {
  const user = { id: "staff", role, active: true };
  mock.session.mockResolvedValue({ user });
  mock.account.mockResolvedValue({ data: user });
}
beforeEach(() => {
  vi.resetAllMocks();
  signIn("admin");
  mock.rpc.mockResolvedValue({ data: paths.map((item, i) => ({ ...item, deletion_id: String(i) })) });
  mock.storage.mockReturnValue({ remove: mock.remove, exists: mock.exists });
  mock.remove.mockImplementation(async (files: string[]) => ({ data: files.map(name => ({ name })) }));
  mock.ack.mockResolvedValue({ error: null });
});

describe("identity media cleanup", () => {
  it.each(["guest", "manager", "front_desk"])("rejects %s even with a forged actor", async role => {
    signIn(role);
    expect((await post({ confirm: true, actorId: "owner" })).status).toBe(403);
    expect(mock.rpc).not.toHaveBeenCalled();
    expect(mock.storage).not.toHaveBeenCalled();
  });

  it("requires sign-in and rechecks the active account", async () => {
    mock.session.mockResolvedValueOnce(null);
    expect((await post()).status).toBe(401);
    mock.account.mockResolvedValueOnce({ data: { role: "admin", active: false } });
    expect((await post({ confirm: true })).status).toBe(401);
    expect(mock.rpc).not.toHaveBeenCalled();
  });

  it("shows paths without writes unless confirm is the boolean true", async () => {
    for (const body of [undefined, {}, { confirm: false }, { confirm: "true" }]) {
      const result = await post(body);
      expect(result.status).toBe(200);
      expect(result.headers.get("cache-control")).toBe("no-store");
      expect(await result.json()).toEqual({ dryRun: true, eligible: 2, deleted: 0, paths });
      expect(mock.rpc).toHaveBeenLastCalledWith("purge_expired_identity_media", { p_dry_run: true });
    }
    expect(mock.storage).not.toHaveBeenCalled();
    expect(mock.ack).not.toHaveBeenCalled();
  });

  it.each(["owner", "admin"])("allows %s to remove only the returned files", async role => {
    signIn(role);
    const response = await post({ confirm: true, bucket: "payment-proofs", paths: ["extra"] });
    expect(await response.json()).toEqual({ dryRun: false, eligible: 2, deleted: 2, pending: 0 });
    expect(mock.rpc).toHaveBeenCalledWith("purge_expired_identity_media", { p_dry_run: false });
    expect(mock.storage.mock.calls).toEqual(paths.map(item => [item.bucket]));
    expect(mock.remove.mock.calls).toEqual(paths.map(item => [[item.path]]));
    expect(mock.ack.mock.calls).toEqual([["id", ["0"]], ["id", ["1"]]]);
  });

  it("leaves failed storage deletions available for retry", async () => {
    mock.remove.mockResolvedValueOnce({ error: new Error("storage offline") });
    const response = await post({ confirm: true });
    expect(response.status).toBe(503);
    expect(await response.json()).toMatchObject({ deleted: 1, pending: 1, error: "Some photos still need cleanup. Please try again." });
    expect(mock.ack.mock.calls).toEqual([["id", ["1"]]]);
  });

  it("acknowledges a retry only if the missing object is confirmed absent", async () => {
    mock.remove.mockResolvedValue({ data: [] });
    mock.exists.mockResolvedValueOnce({ data: false, error: { status: 404 } }).mockResolvedValueOnce({ data: true });
    const response = await post({ confirm: true });
    expect(await response.json()).toMatchObject({ deleted: 0, pending: 1 });
    expect(mock.ack.mock.calls).toEqual([["id", ["0"]]]);
  });
});
