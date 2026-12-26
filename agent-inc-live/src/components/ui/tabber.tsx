import type { ComponentProps } from "react";
import { TabsList, TabsTrigger } from "./tabs";
import { cn } from "cn";

function Tabber({ className, ...props }: ComponentProps<typeof TabsList>) {
  return <TabsList {...props} variant="line" activateOnFocus className={cn("panel-tabber", className)} />;
}

function TabberItem({ className, children, ...props }: ComponentProps<typeof TabsTrigger>) {
  return <TabsTrigger {...props} className={cn("panel-tabber-item", className)}>
    <span className="panel-tabber-label">{children}</span>
  </TabsTrigger>;
}

export { Tabber, TabberItem };
