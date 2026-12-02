import { Card } from "@/components/ui/card";
import { Skeleton } from "@/components/ui/skeleton";
import { PanelsSkeleton } from "@/features/dashboard/dashboard-skeleton";

export default function DashboardLoading() {
  return (
    <div className="dashboard-page">
      <Card className="dash-toolbar" aria-hidden>
        <Skeleton className="skeleton-control" />
        <Skeleton className="skeleton-control" />
      </Card>
      <PanelsSkeleton />
    </div>
  );
}
