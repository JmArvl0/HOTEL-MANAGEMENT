import { publicJson } from "@/lib/server-errors";
import { validationBody } from "@/lib/errors";
import { getServerSession } from "next-auth";

import { z } from "zod";
import { authOptions } from "@/lib/auth";
import { aiConfigured, geminiModel } from "@/lib/ai/gemini-client";
import { getConciergeDesk } from "@/lib/concierge-desk";
import { aiRateLimited, recordAiInteraction } from "@/lib/ai/audit";
import {
  GUEST_CONCIERGE_DISCLOSURE,
  GUEST_CONCIERGE_UNAVAILABLE_MESSAGE,
  askGuestConcierge,
  buildGuestConciergeContext,
} from "@/lib/ai/guest-concierge";

const BodySchema = z.object({
  question: z.string().trim().min(3).max(600),
  history: z
    .array(z.object({ role: z.enum(["user", "assistant"]), text: z.string().trim().min(1).max(600) }))
    .max(6)
    .default([]),
});

async function guestSession() {
  const session = await getServerSession(authOptions);
  if (!session || session.user.disabled)
    return publicJson({ error: "Please sign in to continue." }, { status: 401 });
  if (session.user.role !== "guest")
    return publicJson({ error: "Please sign in with a guest account to continue." }, { status: 403 });
  return session;
}

/** The guest's stay, open requests and hotel contact. No AI call, so it does not use the hourly limit. */
export async function GET() {
  const session = await guestSession();
  if (session instanceof Response) return session;
  try {
    return publicJson({ data: await getConciergeDesk(session.user.id, session.user.name ?? null) });
  } catch {
    return publicJson({ error: "This service is temporarily unavailable. Please try again shortly." }, { status: 503 });
  }
}

export async function POST(request: Request) {
  const session = await guestSession();
  if (session instanceof Response) return session;

  let body: unknown;
  try {
    body = await request.json();
  } catch {
    return publicJson({ error: "Please check the details and try again." }, { status: 400 });
  }
  const parsed = BodySchema.safeParse(body);
  if (!parsed.success)
    return publicJson(validationBody(parsed.error, { error: "Please enter a question with 3 to 600 characters." }), { status: 400 });

  if (!aiConfigured())
    return publicJson({ data: null, message: GUEST_CONCIERGE_UNAVAILABLE_MESSAGE }, { status: 200 });

  if (await aiRateLimited(session.user.id, "guest_concierge", 20, 60)) {
    await recordAiInteraction({
      userId: session.user.id, role: "guest", feature: "guest_concierge", toolCalls: [], status: "rate_limited",
    });
    return publicJson(
      { error: "Concierge limit reached (20 per hour). Please try again later." },
      { status: 429 }
    );
  }

  const context = await buildGuestConciergeContext(session.user.id);
  const result = await askGuestConcierge(context, parsed.data.question, parsed.data.history);
  if (!result.ok) {
    console.error(`[ai] guest_concierge fallback — reason=${result.reason}`);
    await recordAiInteraction({
      userId: session.user.id, role: "guest", feature: "guest_concierge", toolCalls: [],
      status: result.reason === "rate_limited" ? "rate_limited" : "unavailable",
      model: geminiModel(),
    });
    return publicJson({ data: null, message: GUEST_CONCIERGE_UNAVAILABLE_MESSAGE }, { status: 200 });
  }

  // Drafts are advisory: restrict to live catalog values so Confirm always submits.
  const allowed = new Set(context.catalog.map((c) => c.value));
  const { actionDraft, ...reply } = result.data;
  const reservationId = context.stay.reservationId;
  const data = actionDraft && reservationId && actionDraft.requestTypes.every(type => allowed.has(type))
    ? { ...reply, actionDraft: { ...actionDraft, reservationId } }
    : { ...reply, actionDraft: undefined };

  await recordAiInteraction({
    userId: session.user.id, role: "guest", feature: "guest_concierge",
    toolCalls: data.actionDraft ? ["request_draft"] : [],
    status: "ok", model: result.model, latencyMs: result.latencyMs,
  });
  return publicJson({ data, model: result.model, disclosure: GUEST_CONCIERGE_DISCLOSURE });
}
