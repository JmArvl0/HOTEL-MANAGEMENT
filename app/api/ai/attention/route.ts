import { loadAttention } from "@/lib/ai/attention-data";
import { guardManager, managerGuardFailed, type ManagerContext } from "@/lib/manager-route";
import { publicJson } from "@/lib/server-errors";
import { hasAttention, type AttentionRole } from "@/lib/ai/attention";

/** What needs this person today, from hotel records. Makes no AI call and changes nothing. */
export async function GET() {
  const context = await guardManager(hasAttention, "This summary is for hotel staff.");
  if (managerGuardFailed(context)) return context;
  try {
    return publicJson({ data: await loadAttention(context as ManagerContext & { role: AttentionRole }) }, { headers: { "Cache-Control": "private, no-store" } });
  } catch {
    return publicJson({ error: "HAVEN could not check what needs you. Try again shortly." }, { status: 503 });
  }
}
