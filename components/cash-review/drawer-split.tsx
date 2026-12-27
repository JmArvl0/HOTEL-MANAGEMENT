import { ArrowRight, CheckCircle2, ChevronRight, Clock3 } from "lucide-react";
import { hours, offBy } from "./review-dialog";
import type { Drawer } from "@/lib/cash-review";

function ReviewStatus({ reviewed }: { reviewed: boolean }) {
  const Icon = reviewed ? CheckCircle2 : Clock3;
  return <span className="hc-state" data-reviewed={reviewed}>
    <Icon size={15} aria-hidden />{reviewed ? "Reviewed" : "Needs review"}
  </span>;
}

export function DrawerTile({ row, onOpen }: { row: Drawer; onOpen: () => void }) {
  return <button className="hc-drawer-tile" aria-haspopup="dialog" onClick={onOpen}>
    <strong>{row.who}</strong>
    <small>{hours(row)}</small>
    <span><b>{offBy(row)}</b><ReviewStatus reviewed={row.reviewed} /></span>
    <ChevronRight size={16} aria-hidden />
  </button>;
}

/** Both desks get the review queue in server priority order, with missing counts first. */
export function NextDrawer({ drawer, canReview, onOpen }: {
  drawer?: Drawer;
  canReview: boolean;
  onOpen: (drawer: Drawer) => void;
}) {
  if (!drawer) return <section className="si-box hc-next">
    <CheckCircle2 size={24} aria-hidden />
    <h2>No closed drawers yet</h2>
  </section>;
  const review = canReview && !drawer.reviewed;
  return <section className="si-box hc-next" aria-label={drawer.reviewed ? "Last reviewed drawer" : "Next drawer"}>
    <ReviewStatus reviewed={drawer.reviewed} />
    <h2>{drawer.who}</h2>
    <p>{hours(drawer)}</p>
    <strong data-matched={drawer.difference === 0}>{offBy(drawer)}</strong>
    <button className={`si-button${review ? " primary" : ""}`} aria-haspopup="dialog" onClick={() => onOpen(drawer)}>
      {review ? "Review drawer" : drawer.reviewed ? "View details" : "Open drawer"}<ArrowRight size={16} aria-hidden />
    </button>
  </section>;
}
