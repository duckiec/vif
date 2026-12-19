import * as TabsPrimitive from "@radix-ui/react-tabs";
import { cva, type VariantProps } from "class-variance-authority";
import type { ReactNode } from "react";
import { cn } from "../utils.js";
import { Badge } from "./badge.js";

const tabListVariants = cva("flex items-center", {
  variants: {
    variant: {
      underline: "gap-1 border-b border-line",
      pill: "gap-1 rounded-md bg-surface-sunken p-1",
    },
    size: {
      sm: "h-10",
      md: "h-11",
    },
  },
  defaultVariants: { variant: "underline", size: "md" },
});

const tabTriggerVariants = cva(
  [
    "vif-focus-ring inline-flex select-none items-center justify-center gap-2 whitespace-nowrap font-medium text-ink-2",
    "transition-colors duration-[var(--motion-fast)] disabled:pointer-events-none disabled:opacity-40",
  ],
  {
    variants: {
      variant: {
        underline:
          "h-full border-b-2 border-transparent px-3 data-[state=active]:border-accent data-[state=active]:text-ink",
        pill: "h-full rounded-sm px-3 data-[state=active]:bg-surface-raised data-[state=active]:text-ink data-[state=active]:shadow-1",
      },
      size: {
        sm: "text-sm",
        md: "text-sm",
      },
    },
    defaultVariants: { variant: "underline", size: "md" },
  },
);

export type TabsVariant = NonNullable<VariantProps<typeof tabListVariants>["variant"]>;
export type TabsSize = NonNullable<VariantProps<typeof tabListVariants>["size"]>;

export interface TabItem {
  value: string;
  label: ReactNode;
  count?: number;
  icon?: ReactNode;
  disabled?: boolean;
  content?: ReactNode;
}

export interface TabsProps {
  items: ReadonlyArray<TabItem>;
  variant?: TabsVariant;
  size?: TabsSize;
  value?: string;
  defaultValue?: string;
  onValueChange?: (value: string) => void;
  orientation?: "horizontal" | "vertical";
  activationMode?: "automatic" | "manual";
  label?: string;
  className?: string;
  listClassName?: string;
}

/**
 * Page navigation (underline) and in-panel filters (pill). Radix supplies
 * arrow-key, Home/End, and focus behavior (DESIGN.md 7.9).
 */
export function Tabs({
  items,
  variant = "underline",
  size = "md",
  value,
  defaultValue,
  onValueChange,
  orientation = "horizontal",
  activationMode = "automatic",
  label,
  className,
  listClassName,
}: TabsProps) {
  return (
    <TabsPrimitive.Root
      {...(value !== undefined ? { value } : {})}
      {...(defaultValue !== undefined ? { defaultValue } : {})}
      {...(onValueChange ? { onValueChange } : {})}
      orientation={orientation}
      activationMode={activationMode}
      className={cn("flex flex-col gap-4", className)}
    >
      <TabsPrimitive.List
        aria-label={label}
        className={cn(
          tabListVariants({ variant, size }),
          orientation === "vertical" && "h-auto flex-col items-stretch border-b-0 border-r",
          listClassName,
        )}
      >
        {items.map((item) => (
          <TabsPrimitive.Trigger
            key={item.value}
            value={item.value}
            disabled={item.disabled ?? false}
            className={cn(
              tabTriggerVariants({ variant, size }),
              orientation === "vertical" &&
                "justify-start border-b-0 border-r-2 border-transparent",
            )}
          >
            {item.icon ? (
              <span className="flex shrink-0 items-center" aria-hidden="true">
                {item.icon}
              </span>
            ) : null}
            <span>{item.label}</span>
            {item.count !== undefined ? (
              <Badge variant="count" aria-hidden="true">
                {item.count}
              </Badge>
            ) : null}
          </TabsPrimitive.Trigger>
        ))}
      </TabsPrimitive.List>
      {items.map((item) =>
        item.content !== undefined ? (
          <TabsPrimitive.Content
            key={item.value}
            value={item.value}
            className="vif-focus-ring rounded-md text-base text-ink outline-none"
          >
            {item.content}
          </TabsPrimitive.Content>
        ) : null,
      )}
    </TabsPrimitive.Root>
  );
}
