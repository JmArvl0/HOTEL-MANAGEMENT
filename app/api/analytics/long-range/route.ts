import { getServerSession } from "next-auth";
import { authOptions } from "@/lib/auth";
import { publicJson } from "@/lib/server-errors";
import { canViewLongRange } from "@/lib/analytics/access";
import { LONG_RANGE_HORIZONS } from "@/lib/analytics/long-range";
import { loadLongRange } from "@/lib/analytics/long-range-data";

export const maxDuration = 30;

export async function GET(request: Request) {
  const session = await getServerSession(authOptions);
  if (!session || session.user.disabled || session.user.otpPending) {
    return publicJson({ error: "Please sign in to continue." }, { status: 401 });
  }
  if (!canViewLongRange(session.user.role)) return publicJson({ error: "Analytics access required." }, { status: 403 });
  const days = new URL(request.url).searchParams.get("days");
  const horizon = LONG_RANGE_HORIZONS.find(option => String(option) === days);
  if (!horizon) return publicJson({ error: "Choose 30, 60 or 90 days." }, { status: 400 });
  try {
    return publicJson({ data: await loadLongRange(horizon) });
  } catch {
    return publicJson({ error: "The longer outlook is temporarily unavailable." }, { status: 500 });
  }
}
