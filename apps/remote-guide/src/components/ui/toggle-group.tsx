import { ToggleGroup as ToggleGroupPrimitive } from "radix-ui";
import type { ComponentProps } from "react";

import { cn } from "@/lib/utils";

// shadcn new-york ToggleGroup을 바탕으로 한 붙은 칸 고르기. 고른 칸의 바탕은 App에서 motion으로 옮긴다.
function ToggleGroup({ className, ...props }: ComponentProps<typeof ToggleGroupPrimitive.Root>) {
  return (
    <ToggleGroupPrimitive.Root
      data-slot="toggle-group"
      className={cn("inline-flex rounded-work border border-line bg-raised p-0.5", className)}
      {...props}
    />
  );
}

function ToggleGroupItem({ className, ...props }: ComponentProps<typeof ToggleGroupPrimitive.Item>) {
  return (
    <ToggleGroupPrimitive.Item
      data-slot="toggle-group-item"
      className={cn(
        "relative h-8 rounded-[calc(var(--radius)-1px)] px-3 text-[14px] font-semibold text-muted transition-colors duration-200 ease-[var(--ease-out)] hover:text-ink data-[state=on]:text-on-accent",
        className,
      )}
      {...props}
    />
  );
}

export { ToggleGroup, ToggleGroupItem };
