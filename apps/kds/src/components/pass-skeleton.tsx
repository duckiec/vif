import { Skeleton } from "@vif/ui";
import { useKdsI18n } from "../i18n/provider";

/** Layout-preserving loading state for the pass (DESIGN.md 7.27 / 8.7). */
export function PassSkeleton() {
  const { t } = useKdsI18n();

  return (
    <div role="status" aria-live="polite" className="flex min-h-dvh flex-col bg-canvas">
      <span className="sr-only">{t("kds.loading")}</span>

      <div className="flex h-14 items-center gap-3 border-b border-line bg-surface px-4">
        <Skeleton variant="circle" width={10} height={10} />
        <Skeleton variant="title" width={96} height={20} />
        <div className="flex-1" />
        <Skeleton variant="rect" width={160} height={40} />
        <Skeleton variant="rect" width={144} height={40} />
        <Skeleton variant="circle" width={44} height={44} />
        <Skeleton variant="rect" width={80} height={40} />
        <Skeleton variant="title" width={64} height={20} />
      </div>

      <div className="grid flex-1 grid-cols-1 gap-4 p-4 min-[744px]:grid-cols-2 min-[1194px]:grid-cols-3">
        {[0, 1, 2].map((column) => (
          <div
            key={column}
            className="flex min-h-64 flex-col gap-4 rounded-lg border border-line bg-surface p-4"
          >
            <div className="flex items-center justify-between gap-3">
              <Skeleton variant="title" width={112} height={24} />
              <Skeleton variant="rect" width={56} height={20} />
            </div>
            <Skeleton variant="text" width={160} height={16} />
            <div className="flex flex-col gap-3 border-t border-line pt-3">
              <Skeleton variant="title" width="70%" height={22} />
              <Skeleton variant="text" width="55%" height={18} />
              <Skeleton variant="title" width="60%" height={22} />
              <Skeleton variant="text" width="45%" height={18} />
            </div>
            <div className="mt-auto">
              <Skeleton variant="rect" width="100%" height={48} />
            </div>
          </div>
        ))}
      </div>

      <div className="flex h-16 items-center gap-6 border-t border-line bg-surface px-4">
        <Skeleton variant="rect" width={88} height={20} />
        <Skeleton variant="rect" width={120} height={24} />
        <Skeleton variant="rect" width={120} height={24} />
        <div className="flex-1" />
        <Skeleton variant="rect" width={140} height={20} />
      </div>
    </div>
  );
}
