import { ApiError, GoogleGenAI, type Content, type FunctionDeclaration, type GenerateContentResponse, type Schema } from "@google/genai";
import type { z } from "zod";

/**
 * Server-side Gemini client. Server-only — importing this from a client
 * component would expose nothing directly, but the API key must never be read
 * outside server code. GEMINI_API_KEY stays in .env.local / the deployment
 * environment; there is deliberately no NEXT_PUBLIC_ Gemini variable.
 *
 * Every call returns a discriminated result and NEVER throws, so a Gemini
 * outage can only take down AI explanations — reservations, payments,
 * housekeeping and reports keep working.
 */

export type AiFailureReason = "unconfigured" | "unavailable" | "rate_limited" | "timeout" | "invalid" | "tool_context";
export type AiResult<T> =
  | { ok: true; data: T; model: string; latencyMs: number }
  // httpStatus/errorCode carry Google's safe error category (e.g. 403
  // PERMISSION_DENIED) so server logs can distinguish auth/project denials
  // from bad requests, retired models and outages — the user-facing fallback
  // stays generic. Never includes the key or prompt content.
  | { ok: false; reason: AiFailureReason; message: string; httpStatus?: number; errorCode?: string };

/** Single source of truth for the Gemini model. Keep gemini-3.6-flash; override with GEMINI_MODEL. */
export const GEMINI_MODEL_DEFAULT = "gemini-3.6-flash";

const blank = (value: string | undefined) => {
  const trimmed = value?.trim();
  return trimmed ? trimmed : undefined;
};

const apiKey = () => blank(process.env.GEMINI_API_KEY);
export const geminiModel = () => blank(process.env.GEMINI_MODEL) ?? GEMINI_MODEL_DEFAULT;
/**
 * The quick model. It answers Ask HAVEN, where a person waits through several calls, and it takes over when
 * the main model cannot answer. Measured on 2026-12-24 with the hotel's free key: the main model took 10 to
 * 20 seconds a call, answered 503 often and allowed 20 calls a day. The quick model took about 1 second
 * and allowed 15 calls a minute. Google counts every model separately, so the next one can still answer.
 */
export const GEMINI_FAST_MODEL_DEFAULT = "gemini-3.5-flash-lite";
export const geminiFastModel = () => blank(process.env.GEMINI_FAST_MODEL) ?? GEMINI_FAST_MODEL_DEFAULT;
/** The models to ask for a question, in order. */
export const askModels = () => [...new Set([geminiFastModel(), geminiModel()])];
/** Slow, overloaded, used up or retired: another model may still answer. A bad key or a wrong request fails there too. */
export const canTryOtherModel = ({ reason, httpStatus }: { reason: AiFailureReason; httpStatus?: number }) =>
  reason === "timeout" || reason === "rate_limited" || (reason === "unavailable" && (httpStatus === undefined || httpStatus === 404 || httpStatus >= 500));
export const aiConfigured = () => Boolean(apiKey());

let client: GoogleGenAI | null = null;
const getClient = () => {
  const key = apiKey();
  if (!key) return null;
  client ??= new GoogleGenAI({ apiKey: key });
  return client;
};

/** True when a provider message describes a tool-context/signature problem (never logged verbatim). */
export function isToolContextMessage(message: string): boolean {
  return /thought[_-]?signature|functioncall[^a-z0-9]{0,20}(is\s+)?missing/i.test(message ?? "");
}

function classifyCallError(error: unknown, httpStatus: number | undefined): AiFailureReason {
  if (httpStatus === 429) return "rate_limited";
  if (error instanceof Error && (error.name === "TimeoutError" || error.name === "AbortError")) return "timeout";
  if (httpStatus === 400 && error instanceof Error && isToolContextMessage(error.message)) return "tool_context";
  return "unavailable";
}

/**
 * Full model content for tool-history preservation (Gemini 3 thought signatures).
 * Returns the original candidates[0].content with its parts array intact —
 * including thoughtSignature siblings of functionCall parts, original order,
 * and call ids — or null when it cannot be recovered. Callers MUST fail safe
 * (AI_TOOL_CONTEXT_ERROR) instead of reconstructing {name,args} when tool
 * calls exist but this returns null; reconstruction drops the signature and
 * the next call fails with HTTP 400.
 */
export function getModelContentForToolHistory(response: GenerateContentResponse): Content | null {
  const content = response?.candidates?.[0]?.content;
  const parts = content?.parts;
  if (!content || !Array.isArray(parts) || parts.length === 0) return null;
  return { role: "model", parts };
}

/**
 * Builds one functionResponse part per executed call, preserving order and
 * echoing the SDK call id when present so responses match their calls.
 */
export function buildFunctionResponseParts(
  calls: { name?: string; id?: string }[],
  outputs: unknown[]
): { functionResponse: { name: string; id?: string; response: Record<string, unknown> } }[] {
  return calls.map((call, index) => {
    const name = call.name ?? "unknown";
    const response: Record<string, unknown> = { result: outputs[index] };
    return { functionResponse: call.id ? { name, id: call.id, response } : { name, response } };
  });
}

const DEFAULT_TIMEOUT_MS = 20_000;

export interface GeminiCallOptions {
  systemInstruction?: string;
  contents: string | Content[];
  temperature?: number;
  responseSchema?: Schema;
  tools?: FunctionDeclaration[];
  timeoutMs?: number;
  model?: string;
}

async function callModel(options: GeminiCallOptions): Promise<AiResult<GenerateContentResponse>> {
  const ai = getClient();
  if (!ai) return { ok: false, reason: "unconfigured", message: "GEMINI_API_KEY is not configured on the server." };
  const model = options.model ?? geminiModel();
  const started = Date.now();
  try {
    const response = await ai.models.generateContent({
      model,
      contents: options.contents,
      config: {
        systemInstruction: options.systemInstruction,
        temperature: options.temperature,
        responseMimeType: options.responseSchema ? "application/json" : undefined,
        responseSchema: options.responseSchema,
        tools: options.tools?.length ? [{ functionDeclarations: options.tools }] : undefined,
        abortSignal: AbortSignal.timeout(options.timeoutMs ?? DEFAULT_TIMEOUT_MS)
      }
    });
    return { ok: true, data: response, model, latencyMs: Date.now() - started };
  } catch (error) {
    const message = error instanceof Error ? error.message : "Unknown Gemini error";
    // ApiError carries Google's HTTP status; some SDK/network errors expose a
    // numeric code on the JSON body instead. Safe fields only — never headers.
    const httpStatus = error instanceof ApiError ? error.status : typeof (error as { code?: unknown })?.code === "number" ? (error as { code: number }).code : undefined;
    const errorCode = typeof (error as { error?: { status?: unknown } })?.error?.status === "string" ? (error as { error: { status: string } }).error.status : undefined;
    // One safe server-side line per failed call: category only, never the
    // provider message body, key, signature, or prompt content.
    const reason = classifyCallError(error, httpStatus);
    console.error(`[ai] Gemini call failed — model=${model} reason=%s httpStatus=%s errorCode=%s`,
      reason,
      httpStatus ?? "n/a", errorCode ?? "n/a");
    if (reason === "rate_limited") return { ok: false, reason, message, httpStatus, errorCode };
    if (reason === "timeout") return { ok: false, reason, message, httpStatus, errorCode };
    if (reason === "tool_context") return { ok: false, reason, message, httpStatus, errorCode };
    return { ok: false, reason: "unavailable", message, httpStatus, errorCode };
  }
}

/** One answer without tools. When the main model cannot answer, the quick model gets one try. */
async function callWithBackup(options: GeminiCallOptions): Promise<AiResult<GenerateContentResponse>> {
  const first = await callModel(options), backup = geminiFastModel();
  return first.ok || !canTryOtherModel(first) || backup === (options.model ?? geminiModel()) ? first : callModel({ ...options, model: backup });
}

export function extractText(response: GenerateContentResponse): string {
  return typeof response.text === "string" ? response.text : "";
}

/** Structured output: JSON response guided by an SDK schema, then zod-validated before it ever reaches the UI. */
export async function generateJson<T>(options: GeminiCallOptions & { schema: z.ZodType<T> }): Promise<AiResult<T>> {
  const result = await callWithBackup(options);
  if (!result.ok) return result;
  try {
    const parsed = JSON.parse(extractText(result.data));
    const validated = options.schema.safeParse(parsed);
    if (!validated.success) return { ok: false, reason: "invalid", message: "Gemini response did not match the expected structure." };
    return { ok: true, data: validated.data, model: result.model, latencyMs: result.latencyMs };
  } catch {
    return { ok: false, reason: "invalid", message: "Gemini returned unparseable JSON." };
  }
}

export async function generateText(options: GeminiCallOptions): Promise<AiResult<string>> {
  const result = await callWithBackup(options);
  if (!result.ok) return result;
  const text = extractText(result.data);
  if (!text.trim()) return { ok: false, reason: "invalid", message: "Gemini returned an empty response." };
  return { ok: true, data: text, model: result.model, latencyMs: result.latencyMs };
}

/** Raw tool-calling pass for the Ask HAVEN loop; the caller executes tools and appends function responses. */
export async function generateWithTools(options: GeminiCallOptions): Promise<AiResult<GenerateContentResponse>> {
  return callModel(options);
}
