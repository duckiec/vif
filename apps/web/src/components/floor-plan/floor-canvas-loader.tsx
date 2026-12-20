"use client";

import dynamic from "next/dynamic";
import type { FloorCanvasProps } from "./floor-canvas";

const DynamicFloorCanvas = dynamic(() => import("./floor-canvas"), {
  ssr: false,
  loading: () => <div className="h-full min-h-0 w-full bg-canvas-deep" aria-hidden="true" />,
});

export function FloorCanvasLoader(props: FloorCanvasProps) {
  return <DynamicFloorCanvas {...props} />;
}

export type { FloorCanvasProps, TableTransform } from "./floor-canvas";
