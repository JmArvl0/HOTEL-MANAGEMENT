import { getAuthenticatedSession } from "@/lib/authorization";
import { ScanEntry } from "./scan-entry";
import "./scan.css";

export const metadata = { title: "Scan QR — Haven", robots: { index: false, follow: false } };

export default async function ScanPage() {
  const session = await getAuthenticatedSession();
  return <ScanEntry role={session?.user.role ?? null} />;
}
