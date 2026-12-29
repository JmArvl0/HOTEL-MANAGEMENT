import { publicJson } from "@/lib/server-errors";
import { getServerSession } from "next-auth";

import { authOptions } from "@/lib/auth";
import { supabase } from "@/lib/supabase";
import { normalizeTier, tierProgress, spendToNextTier, nextTier, tierLabel, POINTS_TO_PESO, type LoyaltyTier } from "@/lib/loyalty";

// Guest's own loyalty dashboard: balance, tier, progress, ledger history.
export async function GET(request: Request) {
  const session = await getServerSession(authOptions);
  if (!session || session.user.disabled) return publicJson({ error: "Please sign in to continue." }, { status: 401 });
  if (session.user.role !== "guest") return publicJson({ error: "Please sign in with a guest account to continue." }, { status: 403 });
  if (!supabase) return publicJson({ error: "This service is temporarily unavailable. Please try again shortly." }, { status: 503 });
  const { data: guest, error: profileError } = await supabase.from("guests").select("id,loyalty_tier,loyalty_points,lifetime_spend").eq("user_account_id", session.user.id).maybeSingle();
  if (profileError) return publicJson({ error: "Unable to load your rewards." }, { status: 503 });
  // Only the redemption dialog needs open invoices. Scope to the signed-in
  // account AND its own guest profile. The RPC rechecks both at submission.
  if (new URL(request.url).searchParams.get("view") === "redemption") {
    const points = Number(guest?.loyalty_points ?? 0);
    if (!guest || points < 1) return publicJson({ data: { points, stays: [] } });
    const { data, error } = await supabase.from("reservations")
      .select("id,confirmation_number,room_type,check_in,check_out,status,invoices!inner(balance)")
      .eq("user_id", session.user.id)
      .eq("guest_id", guest.id)
      .in("status", ["confirmed", "checked_in"])
      .neq("invoices.status", "cancelled")
      .gte("invoices.balance", POINTS_TO_PESO)
      .order("check_in", { ascending: true });
    if (error) return publicJson({ error: "Unable to load your bills." }, { status: 503 });
    const stays = (data ?? []).flatMap(row => {
      const invoice = Array.isArray(row.invoices) ? row.invoices[0] : row.invoices;
      const balance = Number(invoice?.balance);
      return Number.isFinite(balance) && balance >= POINTS_TO_PESO ? [{
        id: row.id, reference: row.confirmation_number || row.id, room: row.room_type,
        checkIn: row.check_in, checkOut: row.check_out, current: row.status === "checked_in", balance,
      }] : [];
    });
    return publicJson({ data: { points, stays } });
  }
  if (!guest) return publicJson({ data: { points: 0, tier: "silver" as LoyaltyTier, tierLabel: "Silver", lifetimeSpend: 0, nextTier: "gold" as LoyaltyTier, nextTierLabel: "Gold", spendToNext: 20000, progress: 0, ledger: [] } });
  const tier = normalizeTier((guest as { loyalty_tier?: string }).loyalty_tier);
  const lifetimeSpend = Number((guest as { lifetime_spend?: number }).lifetime_spend ?? 0);
  const { data: ledger, error: ledgerError } = await supabase.from("guest_loyalty_ledger")
    .select("id,points,transaction_type,notes,reservation_id,created_at")
    .eq("guest_id", (guest as { id: string }).id).order("created_at", { ascending: false }).limit(100);
  if (ledgerError) return publicJson({ error: "Unable to load your points history." }, { status: 503 });
  const upcoming = nextTier(tier);
  return publicJson({
    data: {
      points: Number((guest as { loyalty_points?: number }).loyalty_points ?? 0),
      tier, tierLabel: tierLabel(tier), lifetimeSpend,
      nextTier: upcoming, nextTierLabel: upcoming ? tierLabel(upcoming) : null,
      spendToNext: spendToNextTier(lifetimeSpend, tier),
      progress: tierProgress(lifetimeSpend, tier),
      ledger: ledger ?? []
    }
  });
}
