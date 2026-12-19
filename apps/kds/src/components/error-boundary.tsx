"use client";

import { Button } from "@vif/ui";
import { RefreshCw, TriangleAlert } from "lucide-react";
import { Component, type ErrorInfo, type ReactNode } from "react";
import { useKdsI18n } from "../i18n/provider";

interface BoundaryLabels {
  title: string;
  body: string;
  retry: string;
  appName: string;
}

interface BoundaryProps {
  labels: BoundaryLabels;
  children: ReactNode;
}

interface BoundaryState {
  failed: boolean;
}

class PassErrorBoundaryInner extends Component<BoundaryProps, BoundaryState> {
  override state: BoundaryState = { failed: false };

  static getDerivedStateFromError(): BoundaryState {
    return { failed: true };
  }

  override componentDidCatch(error: Error, info: ErrorInfo): void {
    console.error("KDS error boundary caught an error", error, info.componentStack);
  }

  private readonly retry = () => {
    this.setState({ failed: false });
  };

  override render() {
    if (!this.state.failed) {
      return this.props.children;
    }

    const { labels } = this.props;

    return (
      <div
        role="alert"
        className="flex min-h-dvh flex-col items-center justify-center gap-4 bg-canvas px-6 text-center text-ink"
      >
        <div className="flex size-16 items-center justify-center rounded-full bg-red-soft text-red">
          <TriangleAlert className="size-icon-2xl" strokeWidth={1.75} aria-hidden="true" />
        </div>
        <div className="max-w-md">
          <p className="text-sm font-medium text-ink-2">{labels.appName}</p>
          <h1 className="mt-1 text-xl font-semibold text-ink">{labels.title}</h1>
          <p className="mt-1 text-base text-ink-2">{labels.body}</p>
        </div>
        <Button
          variant="primary"
          size="lg"
          leadingIcon={<RefreshCw className="size-icon-md" strokeWidth={1.75} aria-hidden="true" />}
          onClick={this.retry}
        >
          {labels.retry}
        </Button>
      </div>
    );
  }
}

/** Functional wrapper so the fallback copy follows the active locale. */
export function PassErrorBoundary({ children }: { children: ReactNode }) {
  const { t } = useKdsI18n();

  return (
    <PassErrorBoundaryInner
      labels={{
        title: t("kds.errorTitle"),
        body: t("kds.errorBody"),
        retry: t("errors.retry"),
        appName: t("common.appName"),
      }}
    >
      {children}
    </PassErrorBoundaryInner>
  );
}
