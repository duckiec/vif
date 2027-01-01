import { Skeleton } from "@vif/ui/server";

export default function TrainingLoading() {
  return (
    <div data-testid="training-loading-page">
      <div className="sticky top-14 z-sticky border-b border-line bg-canvas">
        <div className="mx-auto flex min-h-16 w-full max-w-[1440px] items-center justify-between gap-4 px-4 py-3 sm:px-6 lg:px-8">
          <div className="flex flex-col gap-2">
            <Skeleton variant="title" width={220} height={24} />
            <Skeleton variant="text" width={280} height={16} />
          </div>
        </div>
      </div>
      <div className="mx-auto flex w-full max-w-[1440px] flex-col gap-4 px-4 py-6 sm:px-6 lg:px-8">
        <Skeleton variant="rect" width="100%" height={120} />
        <Skeleton variant="rect" width="100%" height={360} />
      </div>
    </div>
  );
}
