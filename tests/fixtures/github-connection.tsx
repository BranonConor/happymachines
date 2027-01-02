import { createRoot } from "react-dom/client";
import { GitHubConnection } from "../../agent-inc-live/src/github-connection";
import "../../agent-inc-live/src/shadcn.css";
import "../../agent-inc-live/design-system.css";
import "../../agent-inc-live/overview.css";

const root = document.getElementById("root");
if (!root) throw new Error("Missing fixture root.");
createRoot(root).render(<div className="live-shell" style={{ width: "100%", minHeight: "100vh", padding: 16 }}>
  <div style={{ maxWidth: 440, margin: "0 auto" }}>
    <GitHubConnection requested fetcher={fetch} onDismiss={() => {
      void fetch("/api/connections/github/dismiss", { method: "POST", body: "{}" });
    }} />
  </div>
</div>);
