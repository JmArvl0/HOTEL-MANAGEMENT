import { NextRequest, NextResponse } from "next/server";
import { runRecommendationWorker } from "@/lib/ai/placement-worker.server";

export const maxDuration = 60;

/** Server scheduler only. Opening a module or drawer never invokes this route. */
export async function GET(request: NextRequest) {
  const secret = process.env.CRON_SECRET?.trim();
  if (!secret || request.headers.get("authorization") !== `Bearer ${secret}`) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }
  try {
    const result = await runRecommendationWorker();
    return NextResponse.json({ data: result }, { status: result.ok ? 200 : 503, headers: { "Cache-Control": "private, no-store" } });
  } catch {
    return NextResponse.json({ error: "Recommendation worker unavailable" }, { status: 503 });
  }
}
