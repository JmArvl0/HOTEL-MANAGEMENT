import { expect, it, vi } from "vitest";
import { GET as readProof } from "@/app/api/booking/payments/[id]/proof/route";
import { existsSync } from "node:fs";
import { join } from "node:path";
import * as stayPayments from "@/app/api/account/reservations/[id]/payments/route";

const proof = vi.hoisted(() => ({
  id: "11111111-1111-4111-8111-111111111111",
  path: "pending/old-hold/legacy.png",
  createSignedUrl: vi.fn(),
}));

vi.mock("next-auth", () => ({
  getServerSession: async () => ({ user: { id: "proof-owner", role: "guest" } }),
}));
vi.mock("@/lib/supabase", async () => {
  const { fakeSupabase } = await import("./fake-supabase");
  return { supabase: {
    ...fakeSupabase({
      payments: [{ id: proof.id, proof_storage_path: proof.path, reservations: { user_id: "proof-owner" } }],
      audit_logs: [],
    }),
    storage: { from: () => ({ createSignedUrl: proof.createSignedUrl }) },
  } };
});

it.each([
  "app/api/booking/holds/[token]/confirm/route.ts",
  "app/api/booking/holds/[token]/proof/route.ts",
  "app/api/booking/payments/gateway/route.ts",
  "app/api/webhooks/payments/route.ts",
  "app/api/owner/payment-destination/route.ts",
  "app/api/owner/payment-qr/route.ts",
  "app/api/front-desk/deposits/[id]/verify/route.ts",
  "app/api/accounting/payments/[id]/verify/route.ts",
  "app/api/accounting/payments/[id]/reject/route.ts",
])("removes the retired manual payment route %s", path => {
  expect(existsSync(join(process.cwd(), path))).toBe(false);
});

it("keeps only the guest payment-status read on the stay payments route", () => {
  expect(typeof stayPayments.GET).toBe("function");
  expect("POST" in stayPayments).toBe(false);
});

it("keeps historical payment proof readable, even in the old staged namespace", async () => {
  proof.createSignedUrl.mockResolvedValue({ data: { signedUrl: "https://example.test/legacy.png" }, error: null });
  const response = await readProof(new Request("https://example.test/proof"), {
    params: Promise.resolve({ id: proof.id }),
  });
  expect(response.status).toBe(200);
  expect(response.headers.get("Cache-Control")).toBe("private, no-store");
  expect(proof.createSignedUrl).toHaveBeenCalledWith(proof.path, 60);
});
