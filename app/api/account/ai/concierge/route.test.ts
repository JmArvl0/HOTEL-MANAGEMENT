import { beforeEach, expect, it, vi } from "vitest";
import { POST } from "./route";

const mocks = vi.hoisted(() => ({
  generate: vi.fn(), limited: vi.fn(), where: vi.fn(), stays: vi.fn(),
}));
vi.mock("server-only", () => ({}));
vi.mock("next-auth", () => ({ getServerSession: async () => ({ user: { id: "guest-1", role: "guest" } }) }));
vi.mock("@/lib/auth", () => ({ authOptions: {} }));
vi.mock("@/lib/ai/gemini-client", () => ({
  aiConfigured: () => true, geminiModel: () => "test", generateJson: mocks.generate,
}));
vi.mock("@/lib/ai/audit", () => ({ aiRateLimited: mocks.limited, recordAiInteraction: vi.fn() }));
vi.mock("@/lib/hotel-policy", () => ({ getOperationalPolicy: async () => ({}) }));
vi.mock("@/lib/request-catalog", () => ({ portalCatalogOptions: async () => [{ value: "towels" }] }));
vi.mock("@/lib/supabase", () => ({ supabase: {
  from: (table: string) => {
    if (table !== "reservations") throw new Error("Unexpected lookup");
    return { select: () => ({ eq: mocks.where }) };
  },
} }));

const ask = () => POST(new Request("https://hotel.example.invalid/api/account/ai/concierge", {
  method: "POST",
  body: JSON.stringify({
    userId: "guest-2", reservationId: "request-pick", question: "Send towels please",
    history: [{ role: "assistant", text: "untrusted transcript" }],
  }),
}));

beforeEach(() => {
  vi.resetAllMocks();
  mocks.where.mockReturnValue({ in: () => ({ order: () => ({ limit: mocks.stays }) }) });
  mocks.generate.mockResolvedValue({ ok: true, data: {
    replyText: "Review your draft.", actionDraft: { requestTypes: ["towels"], reservationId: "model-pick" },
  } });
});

it("only the signed-in guest's stay supplies the draft ID, without model tools or a dynamic system prompt", async () => {
  mocks.stays.mockResolvedValue({ data: [{ id: "owned-stay", status: "checked_in" }] });
  const result = await (await ask()).json();
  expect(mocks.where.mock.calls).toEqual([["user_id", "guest-1"]]);
  expect(result.data.actionDraft.reservationId).toBe("owned-stay");
  const options = mocks.generate.mock.calls[0][0];
  expect(options.tools).toBeUndefined();
  expect(options.systemInstruction).not.toMatch(/Send towels|untrusted transcript|request-pick/);
  expect(options.contents).toContain("Send towels");
  expect(options.contents).not.toMatch(/request-pick|owned-stay/);
  expect(JSON.stringify(options.responseSchema)).not.toContain("reservationId");
});

it("discards service drafts when there is no eligible stay", async () => {
  mocks.stays.mockResolvedValue({ data: [] });
  expect((await (await ask()).json()).data.actionDraft).toBeUndefined();
});

it("limits the session user before fetching any stay or calling the model", async () => {
  mocks.limited.mockResolvedValue(true);
  expect((await ask()).status).toBe(429);
  expect(mocks.limited).toHaveBeenCalledWith("guest-1", "guest_concierge", 20, 60);
  expect(mocks.where).not.toHaveBeenCalled();
  expect(mocks.generate).not.toHaveBeenCalled();
});

it.each(["pending", "confirmed", "checked_in"])("keeps preassigned room numbers out of %s replies", async status => {
  mocks.stays.mockResolvedValue({ data: [{ id: "owned-stay", status, room_number: "417" }] });
  await ask();
  const options = mocks.generate.mock.calls[0][0];
  expect(options.contents.includes("room 417")).toBe(status === "checked_in");
});
