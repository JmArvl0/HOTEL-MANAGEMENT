import { redirect } from "next/navigation";

// Keep old bookmarks useful. Guests present the pass in My Stay at the desk.
export default function LegacyKioskPage() {
  redirect("/account");
}
