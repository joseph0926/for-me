import { Accordion as AccordionPrimitive } from "radix-ui";
import type { ComponentProps } from "react";

import { cn } from "@/lib/utils";

// shadcn new-york Accordion을 바탕으로 했다. 열림 애니메이션(tw-animate-css의 accordion-down)은 쓰지 않고
// 단계 목록이 motion으로 높이를 바꾼다. 그래서 Content는 늘 그려 두고(forceMount) 안쪽에서 열고 닫는다.
function Accordion(props: ComponentProps<typeof AccordionPrimitive.Root>) {
  return <AccordionPrimitive.Root data-slot="accordion" {...props} />;
}

function AccordionItem({ className, ...props }: ComponentProps<typeof AccordionPrimitive.Item>) {
  return <AccordionPrimitive.Item data-slot="accordion-item" className={className} {...props} />;
}

function AccordionTrigger({ className, ...props }: ComponentProps<typeof AccordionPrimitive.Trigger>) {
  return (
    <AccordionPrimitive.Header className="flex">
      <AccordionPrimitive.Trigger
        data-slot="accordion-trigger"
        className={cn("group flex flex-1 items-start text-left", className)}
        {...props}
      />
    </AccordionPrimitive.Header>
  );
}

function AccordionContent(props: ComponentProps<typeof AccordionPrimitive.Content>) {
  return <AccordionPrimitive.Content data-slot="accordion-content" forceMount {...props} />;
}

export { Accordion, AccordionContent, AccordionItem, AccordionTrigger };
