import { adminGuardFailed, guardAdmin } from "@/lib/admin-route";
import { publicJson } from "@/lib/server-errors";

const buckets = ["recovery-selfies", "guest-ids"] as const;
type Item = { deletion_id: string | null; bucket: string; path: string };

export async function POST(request: Request) {
  const context = await guardAdmin();
  if (adminGuardFailed(context)) return context;
  const body = await request.json().catch(() => null);
  const dryRun = body?.confirm !== true;
  const { client } = context;

  try {
    const result = await client.rpc("purge_expired_identity_media", { p_dry_run: dryRun });
    if (result.error) throw result.error;
    const items: Item[] = result.data ?? [];
    const eligible = items.length;
    if (dryRun) {
      return publicJson({
        dryRun, eligible, deleted: 0,
        paths: items.map(({ bucket, path }) => ({ bucket, path })),
      }, { headers: { "Cache-Control": "no-store" } });
    }

    let deleted = 0;
    let acknowledged = 0;
    for (const bucket of buckets) {
      const batch = items.filter(item => item.bucket === bucket && item.deletion_id);
      if (!batch.length) continue;
      try {
        const storage = client.storage.from(bucket);
        const removed = await storage.remove(batch.map(item => item.path));
        if (removed.error) continue;
        const names = new Set(removed.data.map(file => file.name));
        deleted += names.size;
        const done = [];
        for (const item of batch) {
          // A previous request may have deleted the file but lost its response.
          if (!names.has(item.path)) {
            const check = await storage.exists(item.path);
            if (check.data || (check.error && !("status" in check.error && check.error.status === 404))) continue;
          }
          done.push(item.deletion_id);
        }
        if (!done.length) continue;
        const ack = await client.from("identity_media_deletions").delete().in("id", done);
        if (!ack.error) acknowledged += done.length;
      } catch {
        // Leave unacknowledged items in the queue and try the other bucket.
      }
    }

    const counts = { dryRun, eligible, deleted, pending: eligible - acknowledged };
    if (counts.pending) {
      return publicJson({ ...counts, error: "Some photos still need cleanup. Please try again." }, { status: 503 });
    }
    return publicJson(counts);
  } catch {
    return publicJson({ error: "We couldn't check the photos for cleanup. Please try again." }, { status: 503 });
  }
}
