import { readFeaturedRooms } from "@/lib/homepage-server";
import { publicJson } from "@/lib/server-errors";

export const dynamic = "force-dynamic";

export async function GET() {
  const result = await readFeaturedRooms(AbortSignal.timeout(5000));
  const headers = { "Cache-Control": "no-store" };
  return result.unavailable
    ? publicJson({ error: "The room catalog is unavailable." }, { status: 503, headers })
    : publicJson({ data: result.content }, { headers });
}
