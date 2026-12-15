import { publicJson } from "@/lib/server-errors";
import { NextRequest } from "next/server";
import { aiConfigured, generateJson, geminiModel } from "@/lib/ai/gemini-client";
import { aiGuardFailed, guardAiSession } from "@/lib/ai/guard";
import { aiRateLimited, recordAiInteraction } from "@/lib/ai/audit";
import { HAVEN_SYSTEM_PROMPT, AI_UNAVAILABLE_MESSAGE } from "@/lib/ai/prompts";
import { BriefResponseSchema, BriefSchema } from "@/lib/ai/schemas";
import { buildBriefInput, formatBriefInput, getBriefIndicators, type BriefIndicators } from "@/lib/ai/brief";

/**
 * HAVEN AI daily operations brief. One Gemini call per hotel day (cached
 * per server instance). All generations are limited, with a tighter refresh limit. The brief is
 * always derived from HAVEN's own analytics output.
 */

const BRIEF_TASK = `Produce the HAVEN AI daily operations brief from the JSON operational input below.
Rules:
- Every number must come from the input. Do not invent or recompute figures.
- Distinguish FACT (observed data), PREDICTION (HAVEN analytics output) and RECOMMENDATION (your suggestion) in your wording.
- summary: 3-6 sentences covering tomorrow's occupancy outlook, arrivals/departures, housekeeping workload and the most pressing risks.
- priority_actions: 1-4 ordered actions the Manager should consider, each with a short rationale. Tag each action with the owning queue when one fits: housekeeping_tasks, maintenance_orders, inventory, guest_requests, transportation or approvals — omit the tag when no queue fits.
- warnings: anything needing attention (inventory shortages, recurring maintenance, escalated requests).
- prediction_explanations: one entry per forecast you reference, labeled with the forecast name and noting its data quality when limited.`;

// ponytail: per-instance in-memory cache; on serverless each warm instance
// shares it. The rate limit is the real guard against quota burn.
let cachedBrief: { date: string; brief: unknown; indicators: BriefIndicators; model: string; generatedAt: string } | null = null;
const hotelDay = () => new Intl.DateTimeFormat("en-CA", { timeZone: "Asia/Manila", year: "numeric", month: "2-digit", day: "2-digit" }).format(new Date());

export async function GET(request: NextRequest) {
  const session = await guardAiSession();
  if (aiGuardFailed(session)) return session;

  if (!aiConfigured()) {
    return publicJson({ data: null, message: AI_UNAVAILABLE_MESSAGE }, { status: 200 });
  }

  const refresh = request.nextUrl.searchParams.get("refresh") === "1";
  const today = hotelDay();
  if (!refresh && cachedBrief?.date === today) {
    return publicJson({ data: cachedBrief.brief, indicators: cachedBrief.indicators, model: cachedBrief.model, generatedAt: cachedBrief.generatedAt, cached: true });
  }

  if (await aiRateLimited(session.userId, "brief", 20, 60) ||
      (refresh && await aiRateLimited(session.userId, "brief", 3, 10))) {
    await recordAiInteraction({ userId: session.userId, role: session.role, feature: "brief", toolCalls: [], status: "rate_limited" });
    return publicJson({ error: "Brief refresh limit reached. Try again in a few minutes." }, { status: 429 });
  }

  try {
    const input = await buildBriefInput();
    const indicators = getBriefIndicators(input);
    const result = await generateJson({
      systemInstruction: `${HAVEN_SYSTEM_PROMPT}\n\n${BRIEF_TASK}`,
      contents: formatBriefInput(input),
      responseSchema: BriefResponseSchema,
      schema: BriefSchema,
      temperature: 0.2
    });
    await recordAiInteraction({
      userId: session.userId, role: session.role, feature: "brief", toolCalls: [],
      status: result.ok ? "ok" : result.reason === "rate_limited" ? "rate_limited" : "unavailable",
      model: geminiModel(), latencyMs: result.ok ? result.latencyMs : undefined
    });
    if (!result.ok) {
      console.error(`[ai] brief served fallback — reason=${result.reason} httpStatus=${result.httpStatus ?? "n/a"} errorCode=${result.errorCode ?? "n/a"}`);
      return publicJson({ data: null, indicators, message: AI_UNAVAILABLE_MESSAGE }, { status: 200 });
    }
    cachedBrief = { date: today, brief: result.data, indicators, model: result.model, generatedAt: new Date().toISOString() };
    return publicJson({ data: result.data, indicators, model: result.model, generatedAt: cachedBrief.generatedAt });
  } catch {
    await recordAiInteraction({ userId: session.userId, role: session.role, feature: "brief", toolCalls: [], status: "error" });
    return publicJson({ data: null, message: AI_UNAVAILABLE_MESSAGE }, { status: 200 });
  }
}
