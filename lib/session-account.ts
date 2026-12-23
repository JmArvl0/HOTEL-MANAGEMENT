import type { SupabaseClient } from "@supabase/supabase-js";

export type CheckedAccount = { id: string; role: string; active: boolean; recovery_required: boolean };

// The session check reads the signed-in account from the database on every request. Its row is
// kept with that one session object, so a guard in the same request does not ask again.
// Nothing here outlives the request: the next request builds a new session and reads again.
const checked = new WeakMap<object, CheckedAccount>();
export const rememberAccount = (session: object, account: CheckedAccount) => { checked.set(session, account); };

/** The account behind this request's session, exactly as the database has it now. */
export async function currentAccount(client: SupabaseClient, session: { user: { id: string } }): Promise<CheckedAccount | null> {
  const known = checked.get(session);
  if (known && known.id === session.user.id) return known;
  const { data } = await client.from("user_accounts").select("id,role,active,recovery_required").eq("id", session.user.id).maybeSingle();
  return data;
}
