import { assess, IMPACT_FLAGS, type ImpactFlag } from "@/lib/repair-priority";
import { Equipment } from "./equipment";
import { PriorityNotice } from "./repair-fields";
import "./repair-fields.css";

/** Only for maintenance lines. The photo endpoint rechecks the request and viewer. */
export function RequestRepair({ id, issue, repair, review, priority }: {
  id: string; issue: string; repair: unknown; review?: boolean; priority?: string | null;
}) {
  const meta = repair && typeof repair === "object" ? repair as Record<string, unknown> : {};
  const key = typeof meta.equipment === "string" ? meta.equipment : undefined;
  const flags = Array.isArray(meta.flags) ? meta.flags.filter((f): f is ImpactFlag => IMPACT_FLAGS.includes(f)) : [];
  const rating = assess({ issue: typeof meta.issue === "string" ? meta.issue : issue, key, flags, role: "front_desk" });
  if ((priority === "urgent" || priority === "high") && (rating.priority === "normal" || priority === "urgent" && rating.priority !== priority)) {
    rating.priority = priority;
    rating.reason = "Existing higher priority retained.";
  }
  return <div className="rp-request">
    <Equipment issue={issue} equipment={key} />
    {meta.hasPhoto === true && <a target="_blank" rel="noopener noreferrer"
      href={"/api/maintenance/requests/" + encodeURIComponent(id) + "/photo"}>View original photo</a>}
    {review && <PriorityNotice rating={rating} approval />}
  </div>;
}
