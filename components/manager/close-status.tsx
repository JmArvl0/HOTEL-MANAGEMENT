import { CircleAlert, CircleCheck } from "lucide-react";

export function CloseStatus({ blockers, compact = false }: { blockers: number; compact?: boolean }) {
  const Icon = blockers ? CircleAlert : CircleCheck;
  const blockedLabel = compact ? "Close blocked" : `${blockers} close blocker${blockers === 1 ? "" : "s"}`;
  return (
    <span className="ops-close-status" data-blocked={blockers > 0}>
      <Icon size={16} aria-hidden="true" />
      {blockers ? blockedLabel : "Ready for close review"}
    </span>
  );
}
