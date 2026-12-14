import { getServerSession } from "next-auth";
import { authOptions } from "@/lib/auth";
import { publicJson } from "@/lib/server-errors";
import { canViewForecast } from "@/lib/analytics/access";
import { loadRevenue } from "@/lib/analytics/revenue-data";

export const maxDuration = 30;

export async function GET() {
  const session = await getServerSession(authOptions);
  if (!session || session.user.disabled || session.user.otpPending) {
    return publicJson({ error: "Please sign in to continue." }, { status: 401 });
  }
  if (!canViewForecast(session.user.role, "revenue")) return publicJson({ error: "Analytics access required." }, { status: 403 });
  try {
    return publicJson({ data: await loadRevenue() });
  } catch {
    return publicJson({ error: "The revenue forecast is temporarily unavailable." }, { status: 500 });
  }
}
