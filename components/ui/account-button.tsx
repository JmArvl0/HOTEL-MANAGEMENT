import type { RefObject } from "react";
import { ChevronDown } from "lucide-react";
import { firstName, initials } from "@/lib/format";

/** Opens the staff account menu. It shows the first name; the full name is in its label and in the menu. */
export function AccountButton({ ref, name, email, open, onToggle }: { ref: RefObject<HTMLButtonElement | null>; name?: string | null; email?: string | null; open: boolean; onToggle: () => void }) {
  const full = name?.trim() ?? "";
  return <button ref={ref} type="button" className="profile-menu-btn" onClick={onToggle} aria-expanded={open} aria-haspopup="menu" aria-label={full ? `Account menu, ${full}` : "Account menu"} title={full || undefined}>
    <b aria-hidden="true">{initials(full || email || "U")}</b>
    <span>{firstName(full) || "Account"}</span>
    <ChevronDown size={14} aria-hidden="true" />
  </button>;
}
