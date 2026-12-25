import { createRoot } from "react-dom/client";
import { Button } from "../../agent-inc-live/src/components/ui/button";
import { Tabs, TabsList, TabsTrigger } from "../../agent-inc-live/src/components/ui/tabs";
import "../../agent-inc-live/src/shadcn.css";
import "../../agent-inc-live/overview.css";
import "../../agent-inc-live/sdk-chat.css";
import "../../agent-inc-live/design-system.css";
import "../../agent-inc-live/sprite-showcase.css";
import "../../agent-inc-live/src/organization.css";

createRoot(document.getElementById("root")!).render(<main className="live-shell" style={{ background: "var(--background)", color: "var(--foreground)", padding: 24 }}>
  <div style={{ background: "var(--card)", padding: 20 }}>
    <Button variant="default">Primary</Button>
    <Button variant="outline">Outline</Button>
    <Button variant="secondary">Secondary</Button>
    <Button variant="ghost">Ghost</Button>
    <Tabs defaultValue="one"><TabsList><TabsTrigger value="one">Selected tab</TabsTrigger><TabsTrigger value="two">Other tab</TabsTrigger></TabsList></Tabs>
    <div className="overview-list"><button className="overview-disclosure">Settings disclosure</button></div>
    <div className="hackathon-tools"><details><summary>Objective details</summary></details></div>
    <button className="org-person"><span><strong>Agent name</strong><small>Agent status</small></span></button>
    <div id="system-panel"><button className="canvas-diff-file">Changed file</button></div>
    <a className="hm-back-office" href="#fixture">Asset library link</a>
  </div>
</main>);
