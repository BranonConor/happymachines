import { Button } from "./components/ui/button";
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle, DialogTrigger } from "./components/ui/dialog";

export function isCopilotAuthenticationError(detail: string | undefined): boolean {
  return !!detail && /GitHub Copilot CLI is not signed in/i.test(detail);
}

export const COPILOT_AUTH_SUMMARY = "Copilot authentication is unavailable. Contact your server administrator to restore this session's authentication.";

export function CopilotSetupHelp() {
  return <Dialog>
    <DialogTrigger render={<Button type="button" variant="outline" size="sm" />}>Copilot connection help</DialogTrigger>
    <DialogContent>
      <DialogHeader>
        <DialogTitle>Copilot connection</DialogTitle>
        <DialogDescription>Contact your server administrator to restore authentication for this saved session.</DialogDescription>
      </DialogHeader>
    </DialogContent>
  </Dialog>;
}
