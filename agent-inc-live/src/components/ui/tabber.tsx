import { useRef, type ComponentProps } from "react";
import { TabsList, TabsTrigger } from "./tabs";
import { cn } from "cn";

function Tabber({ className, children, onPointerMove, onPointerLeave, ...props }: ComponentProps<typeof TabsList>) {
  const hoverLine = useRef<HTMLSpanElement>(null);
  return <TabsList {...props} variant="line" activateOnFocus className={cn("panel-tabber", className)}
    onPointerMove={event => {
      onPointerMove?.(event);
      if (event.pointerType === "touch" || !hoverLine.current || !(event.target instanceof Element)) return;
      const label = event.target.closest('[role="tab"]')?.querySelector(".panel-tabber-label");
      if (!label) return;
      const bounds = label.getBoundingClientRect();
      const parent = event.currentTarget.getBoundingClientRect();
      hoverLine.current.style.width = `${bounds.width}px`;
      hoverLine.current.style.transform = `translateX(${bounds.left - parent.left}px)`;
      hoverLine.current.style.opacity = "1";
    }}
    onPointerLeave={event => {
      onPointerLeave?.(event);
      if (hoverLine.current) hoverLine.current.style.opacity = "0";
    }}>
    {children}
    <span ref={hoverLine} className="panel-tabber-hover" aria-hidden="true" />
  </TabsList>;
}

function TabberItem({ className, children, ...props }: ComponentProps<typeof TabsTrigger>) {
  return <TabsTrigger {...props} className={cn("panel-tabber-item", className)}>
    <span className="panel-tabber-label">{children}</span>
  </TabsTrigger>;
}

export { Tabber, TabberItem };
