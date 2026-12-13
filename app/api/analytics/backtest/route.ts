import { getServerSession } from "next-auth";
import { authOptions } from "@/lib/auth";
import { publicJson } from "@/lib/server-errors";
import { canViewBacktest } from "@/lib/analytics/access";
import { readLatestBacktest } from "@/lib/analytics/backtest-data";

export async function GET() {
  const session = await getServerSession(authOptions);
  if (!session || session.user.disabled || session.user.otpPending) {
    return publicJson({ error: "Please sign in to continue." }, { status: 401 });
  }
  if (!canViewBacktest(session.user.role)) return publicJson({ error: "Analytics access required." }, { status: 403 });
  try {
    return publicJson({ data: { backtest: await readLatestBacktest() } });
  } catch {
    return publicJson({ error: "Forecast accuracy is temporarily unavailable." }, { status: 500 });
  }
}
