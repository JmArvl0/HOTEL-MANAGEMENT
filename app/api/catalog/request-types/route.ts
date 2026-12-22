import { z } from "zod";
import { adminGuardFailed, guardCatalog } from "@/lib/admin-route";
import { validationMessage } from "@/lib/errors";
import { guestServicesSnapshot, publishGuestServices } from "@/lib/guest-services-data";
import { logServerError, publicJson } from "@/lib/server-errors";

// Haven Services. The whole list is published at once, so order, visibility and stock links stay in step.
const publishSchema = z.object({
  version: z.string().min(1).max(100),
  deleted: z.array(z.string().uuid()).max(200),
  services: z.array(z.object({
    id: z.string().min(1).max(60),
    label: z.string().max(200),
    department: z.enum(["front_desk", "housekeeping", "maintenance"]),
    active: z.boolean(),
    inventory_item_id: z.string().trim().min(1).max(80).nullable(),
    pre_arrival_requestable: z.boolean(),
  })).min(1).max(200),
});

export async function GET() {
  const c = await guardCatalog();
  if (adminGuardFailed(c)) return c;
  try {
    return publicJson({ data: await guestServicesSnapshot(c) }, { headers: { "Cache-Control": "private, no-store" } });
  } catch (error) {
    logServerError("guest-services.load", error);
    return publicJson({ error: "Unable to load the guest services." }, { status: 503 });
  }
}

export async function PUT(request: Request) {
  const c = await guardCatalog();
  if (adminGuardFailed(c)) return c;
  const parsed = publishSchema.safeParse(await request.json().catch(() => null));
  if (!parsed.success) return publicJson({ error: validationMessage(parsed.error) }, { status: 400 });
  try {
    const result = await publishGuestServices(c, parsed.data);
    return "error" in result ? publicJson({ error: result.error, outcome: "rejected" }, { status: result.status }) : publicJson({ data: result });
  } catch (error) {
    logServerError("guest-services.publish", error);
    return publicJson({ error: "The services could not be published." }, { status: 503 });
  }
}
