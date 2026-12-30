import { HavenSkeleton } from "@/components/ui/haven-skeleton";
import "@/components/customer/stay-guide.css";

export default function GuideLoading() {
  return <div className="sg-page" role="status" aria-label="Loading stay guide">
    <HavenSkeleton width="min(235px,75%)" height={52} radius={12} />
    <div className="sg-today">
      <HavenSkeleton width="100%" height={396} radius={22} />
      <HavenSkeleton width="100%" height={396} radius={22} />
    </div>
  </div>;
}
