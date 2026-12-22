import { Skeleton } from "@vif/ui/server";

export interface DashboardSkeletonProps {
  loadingLabel: string;
}

/**
 * Dashboard skeleton matching the final sheet layout: header, ruled KPI band,
 * and a 2×2 figure grid. Used by the route loading boundary and as the delayed
 * (> 300 ms, DESIGN.md 8.7) filter-refresh state.
 */
export function DashboardSkeleton({ loadingLabel }: DashboardSkeletonProps) {
  return (
    <div data-testid="dashboard-skeleton">
      <p role="status" aria-live="polite" className="sr-only">
        {loadingLabel}
      </p>
      <div className="rounded-xl border border-line bg-surface" aria-hidden="true">
        <div className="flex flex-col gap-3 px-5 py-5 sm:px-6 sm:py-6">
          <Skeleton variant="text" width={220} height={16} />
          <Skeleton variant="title" width="78%" height={30} />
        </div>
        <div className="grid grid-cols-1 gap-px border-t border-line bg-line md:grid-cols-2 lg:grid-cols-4">
          {[0, 1, 2, 3].map((cell) => (
            <div key={cell} className="flex flex-col gap-2 bg-surface px-4 py-4 sm:px-5 lg:px-6">
              <Skeleton variant="text" width={90} height={12} />
              <Skeleton variant="title" width={112} height={28} />
              <Skeleton variant="text" width={140} height={12} />
            </div>
          ))}
        </div>
        <div className="grid grid-cols-1 gap-px border-t border-line bg-line lg:grid-cols-2">
          {[0, 1, 2, 3].map((figure) => (
            <div key={figure} className="flex flex-col gap-4 bg-surface p-5 sm:p-6">
              <div className="flex flex-col gap-1.5">
                <Skeleton variant="title" width={160} height={20} />
                <Skeleton variant="text" width={240} height={14} />
              </div>
              <Skeleton variant="rect" height={176} />
            </div>
          ))}
        </div>
      </div>
    </div>
  );
}
