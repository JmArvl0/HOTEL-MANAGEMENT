import { publicJson } from "@/lib/server-errors";
import { NextRequest } from "next/server";
import { aiConfigured, generateJson, geminiModel } from "@/lib/ai/gemini-client";
import { aiGuardFailed, guardAiSession } from "@/lib/ai/guard";
import { aiRateLimited, recordAiInteraction } from "@/lib/ai/audit";
import { AI_DISCLOSURE, AI_UNAVAILABLE_MESSAGE, HAVEN_SYSTEM_PROMPT } from "@/lib/ai/prompts";
import { ExplanationResponseSchema, ExplanationSchema } from "@/lib/ai/schemas";
import { buildExplainContext, canExplainForecast, isExplainType } from "@/lib/ai/explain";
import { unsupportedNumbers } from "@/lib/ai/number-check";

/**
 * "Explain with AI": the server rebuilds the named forecast from live data and
 * hands Gemini the structured output to interpret. The client never supplies
 * numbers, and Gemini never recomputes them. Every number in the answer is checked
 * against that output before anyone sees it.
 */

const UNVERIFIED_MESSAGE = "HAVEN could not confirm the numbers in this explanation, so it is not shown. The forecast itself is not affected.";

const EXPLAIN_TASK = `Explain HAVEN's prediction output below for a hotel manager.
Rules:
- Treat every figure in the input as HAVEN's authoritative output. Do not recompute, adjust or invent numbers. Never add, subtract, average or compare numbers to make a new one: HAVEN rejects any number that is not in the input.
- Write in plain English. Do not use field names from the input.
- explanation: 2-4 short sentences a manager can act on, with the main point first. Label what is KNOWN/BOOKED (fact) versus PREDICTED, and what the risk level means operationally.
- key_factors: the 1-4 main drivers, each one line. If a holiday or event is listed, say what it did to the estimate, or that it changed nothing yet.
- data_quality_note: if past accuracy is given, say how close past forecasts were. Then state plainly how much history the prediction is based on and what that means for confidence (e.g. "limited history; treat as indicative"). Never attach invented confidence percentages.`;

export async function POST(request: NextRequest) {
  const session = await guardAiSession();
  if (aiGuardFailed(session)) return session;

  if (!aiConfigured()) {
    return publicJson({ data: null, message: AI_UNAVAILABLE_MESSAGE }, { status: 200 });
  }

  let body: unknown;
  try {
    body = await request.json();
  } catch {
    return publicJson({ error: "Please check the details and try again." }, { status: 400 });
  }
  const type = body && typeof body === "object" && "type" in body ? body.type : undefined;
  if (!isExplainType(type)) {
    return publicJson({ error: "Unknown prediction type." }, { status: 400 });
  }
  if (!canExplainForecast(session.role, type)) {
    return publicJson({ error: "Analytics access required." }, { status: 403 });
  }

  const focus = body && typeof body === "object" && "focus" in body ? body.focus : undefined;
  if (focus !== undefined && (typeof focus !== "string" || !focus.length || focus.length > 240)) {
    return publicJson({ error: "Choose a valid forecast record." }, { status: 400 });
  }

  if (await aiRateLimited(session.userId, "explain", 20, 10)) {
    await recordAiInteraction({ userId: session.userId, role: session.role, feature: "explain", toolCalls: [], status: "rate_limited" });
    return publicJson({ error: "Explanation limit reached. Try again in a few minutes." }, { status: 429 });
  }

  try {
    const { label, method, context } = await buildExplainContext(type, focus);
    if (context === null) {
      return publicJson({ error: focus ? "This forecast record has changed. Refresh the outlook and try again." : "There is nothing to explain here yet." }, { status: 409 });
    }
    const contents = `Prediction to explain: ${label}\nMethod used by HAVEN's analytics engine: ${method}\n\n${JSON.stringify(context, null, 2)}`;
    const ask = (correction = "") => generateJson({
      systemInstruction: `${HAVEN_SYSTEM_PROMPT}\n\n${EXPLAIN_TASK}`,
      contents: contents + correction,
      responseSchema: ExplanationResponseSchema,
      schema: ExplanationSchema,
      temperature: 0.2
    });
    let result = await ask();
    let wrong = result.ok ? unsupportedNumbers(Object.values(result.data).flat().join("\n"), contents) : [];
    if (wrong.length) {
      result = await ask(`\n\nA first draft used numbers that are not in the input: ${wrong.join(", ")}. Write it again using only numbers from the input, or no number.`);
      wrong = result.ok ? unsupportedNumbers(Object.values(result.data).flat().join("\n"), contents) : [];
    }
    await recordAiInteraction({
      userId: session.userId, role: session.role, feature: "explain", toolCalls: [],
      status: wrong.length ? "invalid" : result.ok ? "ok" : result.reason === "rate_limited" ? "rate_limited" : "unavailable",
      model: geminiModel(), latencyMs: result.ok ? result.latencyMs : undefined
    });
    if (wrong.length) return publicJson({ data: null, message: UNVERIFIED_MESSAGE }, { status: 200 });
    if (!result.ok) {
      console.error(`[ai] explain served fallback — reason=${result.reason} httpStatus=${result.httpStatus ?? "n/a"} errorCode=${result.errorCode ?? "n/a"}`);
      return publicJson({ data: null, message: AI_UNAVAILABLE_MESSAGE }, { status: 200 });
    }
    return publicJson({ data: result.data, model: result.model, disclosure: AI_DISCLOSURE });
  } catch {
    await recordAiInteraction({ userId: session.userId, role: session.role, feature: "explain", toolCalls: [], status: "error" });
    return publicJson({ error: "Unable to load prediction data." }, { status: 500 });
  }
}
