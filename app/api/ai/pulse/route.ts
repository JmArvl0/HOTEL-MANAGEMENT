import { guardManager, managerGuardFailed } from "@/lib/manager-route";
import { publicJson } from "@/lib/server-errors";
import { hasAttention } from "@/lib/ai/attention";
import type { Connections } from "@/lib/ai/attention-staff";
import { GRAPHS, type Graph } from "@/lib/ai/graph";
import { pulseViews } from "@/lib/ai/pulse";
import { AI_TOOLS } from "@/lib/ai/tools";

function delivery(data: unknown): Graph {
  const { connections } = data as Connections;
  const totals = new Map<string, number>();
  for (const { messages } of connections) {
    for (const [status, count] of Object.entries(messages)) {
      totals.set(status, (totals.get(status) ?? 0) + count);
    }
  }
  return {
    title: "Integration messages", kind: "rows", series: ["Messages"],
    points: Array.from(totals, ([key, value]) => {
      const name = key.replaceAll("_", " ").replace(/^./, letter => letter.toUpperCase());
      const text = value.toLocaleString("en-US");
      return { name, label: name, values: [value], marks: [text], text };
    }),
  };
}

/** One on-demand, role-authorized chart. No model call or unfiltered tool output. */
export async function GET(request: Request) {
  const context = await guardManager(hasAttention, "This view is for hotel staff.");
  if (managerGuardFailed(context)) return context;
  const requested = new URL(request.url).searchParams.get("chart");
  const chart = pulseViews(context.role).find(view => view === requested);
  const source = chart === "delivery" ? { record: "getSystemConnections", draw: delivery } : chart && GRAPHS[chart];
  const tool = source && AI_TOOLS[source.record];
  if (!source || !tool?.allow(context.role)) return publicJson({ error: "This chart is unavailable." }, { status: 403 });
  try {
    const graph = source.draw(await tool.execute({ role: context.role, userId: context.actorId }));
    return publicJson({ data: graph?.points.length ? graph : null, readAt: new Date().toISOString() },
      { headers: { "Cache-Control": "private, no-store" } });
  } catch {
    return publicJson({ error: "The chart could not be loaded." }, { status: 503 });
  }
}
