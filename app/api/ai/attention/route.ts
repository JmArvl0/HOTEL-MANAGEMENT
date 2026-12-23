import { hasAttention, loadAttention } from "@/lib/ai/attention-data";
import { guardManager, managerGuardFailed, type ManagerContext } from "@/lib/manager-route";
import { publicJson } from "@/lib/server-errors";
import type { AttentionRole } from "@/lib/ai/attention";

/** What needs this Owner or Manager today, from hotel records. Makes no AI call and changes nothing. */
export async function GET() {
  const context = await guardManager(hasAttention, "This summary is for the Owner and Manager.");
  if (managerGuardFailed(context)) return context;
  try {
    return publicJson({ data: await loadAttention(context as ManagerContext & { role: AttentionRole }) }, { headers: { "Cache-Control": "private, no-store" } });
  } catch {
    return publicJson({ error: "HAVEN could not check what needs you. Try again shortly." }, { status: 503 });
  }
}
