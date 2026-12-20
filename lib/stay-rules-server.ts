import { supabase } from "@/lib/supabase";
import type { StayRuleTerms } from "@/lib/stay-rules";

// PostgREST and Postgres codes for a table that does not exist yet.
const MISSING_TABLE = new Set(["PGRST205", "42P01"]);

/**
 * Active stay rules for arrivals from `from` to `to`, both included. For estimates only, so it
 * never fails: without rules the calendar and search still work, and the database still refuses
 * a hold that breaks a rule. A missing table means the migration is not applied: no rules.
 */
export async function getActiveStayRules(from: string, to: string): Promise<StayRuleTerms[]> {
  if (!supabase) return [];
  try {
    const { data, error } = await supabase.from("stay_rules")
      .select("kind,start_date,end_date,days_of_week,room_type_ids,min_nights")
      .eq("status", "active").lte("start_date", to).gte("end_date", from);
    if (error) throw error;
    return (data ?? []) as StayRuleTerms[];
  } catch (error) {
    const code = String((error as { code?: unknown } | null)?.code ?? "unknown");
    if (!MISSING_TABLE.has(code)) console.error("Stay rules lookup failed", { code });
    return [];
  }
}
