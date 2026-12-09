import { getServerSession } from "next-auth";
import { authOptions } from "@/lib/auth";
import { hotelToday } from "@/lib/booking";
import { canViewGuestContact } from "@/lib/permissions";
import { publicJson } from "@/lib/server-errors";
import { getStaffGuestDirectory } from "@/lib/staff-data";

export async function GET() {
  const session = await getServerSession(authOptions);
  if (!session || session.user.disabled || session.user.otpPending) return publicJson({ error: "Please sign in to continue." }, { status: 401 });
  if (!canViewGuestContact(session.user.role)) return publicJson({ error: "You don't have permission to perform this action. Ask your system administrator if you need access." }, { status: 403 });
  try {
    return publicJson({ data: await getStaffGuestDirectory(hotelToday(), session.user.role) }, { headers: { "Cache-Control": "private, no-store" } });
  } catch {
    return publicJson({ error: "Unable to load the guest directory." }, { status: 503 });
  }
}
