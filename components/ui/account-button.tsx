import type { RefObject } from "react";
import { ChevronDown } from "lucide-react";
import { ProfilePhoto } from "./profile-photo";
import { firstName } from "@/lib/format";

/** Opens the staff account menu. It shows the first name; the full name is in its label and in the menu. */
export function AccountButton({ ref, name, open, onToggle }: { ref: RefObject<HTMLButtonElement | null>; name?: string | null; email?: string | null; open: boolean; onToggle: () => void }) {
  const full = name?.trim() ?? "";
  return <button ref={ref} type="button" className="profile-menu-btn" onClick={onToggle} aria-expanded={open} aria-haspopup="menu" aria-label={full ? `Account menu, ${full}` : "Account menu"} title={full || undefined}>
    <b aria-hidden="true"><ProfilePhoto self size={30} /></b>
    <span>{firstName(full) || "Account"}</span>
    <ChevronDown size={14} aria-hidden="true" />
  </button>;
}
