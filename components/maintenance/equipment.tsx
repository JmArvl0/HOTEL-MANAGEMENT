import { equipmentKey } from "@/lib/repair-catalog";

/** All artwork is first-party and decorative. The adjacent issue text is the accessible label. */
export function Equipment({ issue, category, equipment, className }: {
  issue: string; category?: string | null; equipment?: string | null; className?: string;
}) {
  const key = equipmentKey(issue, category, equipment);
  return <svg aria-hidden="true" focusable="false" viewBox="0 0 320 160" fill="none"
    className={["repair-art", className].filter(Boolean).join(" ")} data-equipment={key}>
    <use href={`/maintenance/equipment.svg#${key}`} width="320" height="160" />
  </svg>;
}
