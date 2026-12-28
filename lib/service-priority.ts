import { assess } from "@/lib/repair-priority";

type Level = "normal" | "high" | "urgent";
export type ServiceRating = { priority: Level; reason: string };

const urgent = (reason: string): ServiceRating => ({ priority: "urgent", reason });
const high = (reason: string): ServiceRating => ({ priority: "high", reason });

/** Service requests and cleaning work use the operational three-level scale.
 * No guest names, tier, or public claims of VIP status are inputs. */
export function servicePriority(issue: string, department = "front_desk"): ServiceRating {
  const repair = assess({ issue, role: "front_desk" });
  if (repair.priority === "urgent" || repair.priority === "critical") return urgent(repair.reason);
  const text = issue.toLowerCase().normalize("NFKC").replace(/[’‘]/g, "'").replace(/[‐‑-]/g, " ").replace(/\s+/g, " ")
    .replace(/\b(?:no one is|nobody is|no|without|not|walang|hindi|no sign of) (?:any )?(?:injuries|injury|broken glass|blood|unconscious|bleeding|security issue|ambulance|emergency|broken|sugat|dugo|naghihintay|waiting|slippery)\b/g, " ");
  if (/\b(?:broken glass|shattered glass|glass shards?|blood (?:on|in)|needle on|sewage|slippery (?:floor|stairs)|madulas|basag na salamin|tubig sa sahig|may dugo|pumapasok ang tubig)\b/.test(text))
    return urgent("A hazard needs immediate attention.");
  if (/\b(?:guest(?:s)? (?:is |are )?waiting (?:in the lobby|at the door|outside|for (?:the |their )?(?:room|check in))|naghihintay (?:ang guest |ang bisita )?sa (?:lobby|labas)|stranded|locked out|hindi makapasok)\b/.test(text))
    return urgent("Guest access is delayed right now.");
  if (repair.priority === "high") return high(repair.reason);
  if (/\b(?:water (?:is )?leaking|water leak|tumutulo ang tubig|leak above (?:the )?bed)\b/.test(text.replace(/\b(?:no|without|walang) (?:a )?water leaks?\b/g, " ")))
    return high("A water leak needs attention.");
  if (/\b(?:accessib(?:le|ility)|wheelchair|mobility aid|shower chair|inaccessible|walang malinis na kumot|no clean (?:sheets|linen|towels)|missed (?:service|cleaning)|guest (?:is )?still waiting|second (?:call|request)|follow(?:ing)? up again|overdue|check in (?:now|in \d+ minutes?)|arrival in \d+ minutes?)\b/.test(text))
    return high("An access need, delay or imminent arrival affects service.");
  if (department === "housekeeping" && /\b(?:wet bed|soiled (?:linen|sheets|bed)|vomit|suka sa kama|bed bugs?|pests?|ipis|basa ang kama|needs? reclean)\b/.test(text))
    return high("The guest needs a usable room.");
  return { priority: "normal", reason: "No immediate disruption identified." };
}

/** Show newly recognized impact on active requests without changing stored history. */
export function queuePriority(row: { request: string; department: string; status: string; approval_status: string; priority: string }) {
  if (!["open", "in_progress"].includes(row.status) || !["approved", "pending"].includes(row.approval_status) || ["urgent", "critical"].includes(row.priority)) return {};
  const rating = servicePriority(row.request, row.department);
  if (rating.priority === "normal" || rating.priority === row.priority) return {};
  return { priority: rating.priority, priority_reason: rating.reason };
}

/** An escalation already needs management attention. Only the reported impact can raise it. */
export function escalationSeverity(reason: string) {
  return servicePriority(reason).priority === "urgent" ? "critical" : "high";
}

type CleaningFacts = {
  id?: unknown; task?: unknown; task_type?: unknown; priority?: unknown; service_due_at?: unknown;
  service_outcome?: unknown; next_arrival?: unknown; next_arrival_time?: unknown; status?: unknown;
};

/** Never downgrade an existing task. Arrival and overdue flags are recalculated on reads
 * without creating updates or clearing blocked rooms, inspections, DND or assignments. */
export function cleaningPriority(task: CleaningFacts, reason: string, today: string, now = Date.now()): ServiceRating {
  const stored = task.priority === "urgent" || task.priority === "high" ? task.priority : "normal";
  if (task.status === "completed" || task.status === "cancelled" || task.task_type === "inspection")
    return { priority: stored, reason: "Existing task priority." };
  const fresh = servicePriority(reason, "housekeeping");
  const base = servicePriority(String(task.task ?? ""), "housekeeping");
  if (fresh.priority === "urgent") return fresh;
  if (base.priority === "urgent") return base;
  if (stored === "urgent") return urgent("The task is already urgent.");
  const arrivesToday = Boolean(today) && task.next_arrival === today;
  const clock = String(task.next_arrival_time ?? "").slice(0, 5);
  const arrival = arrivesToday && /^\d{2}:\d{2}$/.test(clock) ? Date.parse(today + "T" + clock + ":00+08:00") : NaN;
  if (Number.isFinite(arrival) && arrival <= now) return urgent("The expected arrival time has passed.");
  if (fresh.priority === "high") return fresh;
  if (base.priority === "high") return base;
  if (arrivesToday) return high("A guest is arriving today.");
  if (task.service_outcome === "late_service" || Date.parse(String(task.service_due_at ?? "")) < now)
    return high("Service is overdue.");
  if (task.task_type === "reclean") return high("The room needs another clean.");
  if (stored === "high") return high("The task is already high priority.");
  return fresh;
}
