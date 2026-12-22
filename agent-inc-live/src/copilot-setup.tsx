import { Button } from "./components/ui/button";
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle, DialogTrigger } from "./components/ui/dialog";

export function isCopilotAuthenticationError(detail: string | undefined): boolean {
  return !!detail && /GitHub Copilot CLI is not signed in/i.test(detail);
}

export const COPILOT_AUTH_SUMMARY = "Copilot authentication is unavailable to this server. Retry checks the connection; it does not sign you in.";

export function CopilotSetupHelp() {
  return <Dialog>
    <DialogTrigger render={<Button type="button" variant="outline" size="sm" />}>Copilot setup help</DialogTrigger>
    <DialogContent className="copilot-setup-dialog">
      <DialogHeader>
        <DialogTitle>Connect Copilot to this server</DialogTitle>
        <DialogDescription>Copilot needs a credential available to the process running HappyMachines.
          This app does not have a Copilot sign-in or token-entry form.</DialogDescription>
      </DialogHeader>
      <p>The bundled SDK runs in empty mode, which disables system keychain access.
        A normal terminal&apos;s <code>copilot login</code> may save its credential in that keychain,
        so repeating that login will not make it available here. Installing another CLI is not required.</p>
      <ol className="copilot-setup-steps">
        <li>The server owner can follow <a href="https://docs.github.com/en/copilot/how-tos/copilot-cli/set-up-copilot-cli/authenticate-copilot-cli#authenticating-with-environment-variables"
          target="_blank" rel="noreferrer">GitHub&apos;s environment authentication instructions</a>.
          One supported option is a fine-grained personal access token owned by your personal account with
          the Account permission <strong>Copilot Requests</strong>. Classic tokens are not supported;
          Copilot entitlement and organization policies still apply.</li>
        <li>On the machine running HappyMachines, the owner must use their local launcher&apos;s protected
          secret/environment configuration to provide <code>COPILOT_GITHUB_TOKEN</code> to the server process.
          An isolated launcher must explicitly pass it through; setting it in an unrelated terminal is not enough.</li>
        <li>Have the owner restart HappyMachines with the same workspace and saved state, then retry this
          agent&apos;s setup or connection. Retrying alone cannot update a running process&apos;s environment.</li>
      </ol>
      <p>Never paste credentials into chat or this UI, command arguments, logs, or project files.
        If someone else runs this server, ask them to configure it locally; a browser cannot change their
        environment. A successful connection check does not verify a paid model request.</p>
      <p>ChatGPT and Claude Code connections are separate providers. Connecting one or changing the default
        for new agents does not authenticate or reassign this saved Copilot conversation.</p>
    </DialogContent>
  </Dialog>;
}
