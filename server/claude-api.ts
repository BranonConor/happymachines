import { createHash } from "node:crypto";
import type { ConnectionStore, PublicConnection } from "./connections.js";

type Model = { id: string; name: string };

export class ClaudeApiAccounts {
  private readonly pending = new Map<string, Set<AbortController>>();
  constructor(private readonly store: ConnectionStore, private readonly fetcher: typeof fetch = fetch) {}

  cancel(id: string): void {
    for (const controller of this.pending.get(id) ?? []) controller.abort();
  }

  private async catalogFor(id: string, key: string, signal?: AbortSignal): Promise<Model[]> {
    const controller = new AbortController();
    const pending = this.pending.get(id) ?? new Set<AbortController>();
    pending.add(controller);
    this.pending.set(id, pending);
    const combined = signal ? AbortSignal.any([controller.signal, signal]) : controller.signal;
    const cancelled = new Promise<never>((_, reject) => {
      const abort = () => reject(new Error("The Claude account changed while loading models. Try again."));
      if (combined.aborted) abort();
      else combined.addEventListener("abort", abort, { once: true });
    });
    try { return await Promise.race([this.catalog(key, combined), cancelled]); }
    finally {
      pending.delete(controller);
      if (!pending.size) this.pending.delete(id);
    }
  }

  private async catalog(key: string, signal: AbortSignal): Promise<Model[]> {
    const check = () => { if (signal.aborted) throw new Error("The Claude account changed while loading models. Try again."); };
    const models: Model[] = [];
    let cursor = "";
    const seen = new Set<string>();
    for (let page = 0; page < 20; page++) {
      check();
      const url = new URL("https://api.anthropic.com/v1/models");
      url.searchParams.set("limit", "100");
      if (cursor) url.searchParams.set("after_id", cursor);
      let response: Response;
      try {
        response = await this.fetcher(url, { headers: { "x-api-key": key, "anthropic-version": "2023-06-01" },
          redirect: "error", signal: AbortSignal.any([signal, AbortSignal.timeout(15_000)]) });
      } catch {
        check();
        throw new Error("Could not reach Anthropic to check the API key and models. Try again.");
      }
      check();
      if (!response.ok) throw new Error(response.status === 401 || response.status === 403
        ? "Anthropic rejected this API key or its access. Check the key and workspace permissions."
        : `Anthropic model catalog unavailable (HTTP ${response.status}). Try again.`);
      const result: unknown = await response.json().catch(() => { throw new Error("Anthropic returned an invalid model catalog."); });
      check();
      if (!result || typeof result !== "object" || !("data" in result) || !Array.isArray(result.data) ||
        !("has_more" in result) || typeof result.has_more !== "boolean") throw new Error("Anthropic returned an invalid model catalog.");
      for (const item of result.data) {
        if (!item || typeof item !== "object" || typeof item.id !== "string" ||
          !/^[a-zA-Z0-9][a-zA-Z0-9._:/-]{0,127}$/.test(item.id) || item.id.includes(key) ||
          typeof item.display_name !== "string" || item.display_name.length > 200) {
          throw new Error("Anthropic returned an invalid model catalog.");
        }
        models.push({ id: item.id, name: item.display_name.replaceAll(key, "[redacted]") });
      }
      if (!result.has_more) return models;
      const next = "last_id" in result ? result.last_id : undefined;
      if (typeof next !== "string" || !next || seen.has(next)) throw new Error("Anthropic returned an invalid model catalog cursor.");
      seen.add(next);
      cursor = next;
    }
    throw new Error("Anthropic model catalog has too many pages.");
  }

  async connect(key: string, label: string): Promise<PublicConnection> {
    if (!/^sk-ant-api[a-zA-Z0-9_-]{20,4000}$/.test(key)) throw new Error("Enter an Anthropic API key from the Claude Console.");
    this.store.registerCredentialTokens({ token: key });
    if (label.includes(key)) throw new Error("Account labels must not contain the API key.");
    const id = createHash("sha256").update(key).digest("hex").slice(0, 24);
    const epoch = this.store.epoch(id);
    if (this.store.isDisconnecting(id)) throw new Error("The Claude account is disconnecting. Try again.");
    await this.catalogFor(id, key);
    return this.store.saveClaudeApiKey(key, label, epoch);
  }

  async models(id: string, signal?: AbortSignal): Promise<Model[]> {
    const account = this.store.getClaude(id);
    if (!account || account.auth !== "api-key" || this.store.isDisconnecting(id)) throw new Error("Connect an Anthropic API key first.");
    const epoch = this.store.epoch(id);
    const models = await this.catalogFor(id, account.token, signal);
    if (this.store.epoch(id) !== epoch || this.store.isDisconnecting(id) || this.store.getClaude(id)?.token !== account.token) {
      throw new Error("The Claude account changed while loading models. Try again.");
    }
    return models;
  }

  async select(id: string, model: string, commit: () => Promise<void>): Promise<void> {
    const models = await this.models(id);
    const epoch = this.store.epoch(id);
    await this.store.serialize(async () => {
      if (this.store.isDisconnecting(id) || this.store.epoch(id) !== epoch || this.store.getClaude(id)?.auth !== "api-key") {
        throw new Error("The Claude account changed. Reconnect and try again.");
      }
      if (!models.some(item => item.id === model)) throw new Error("This model is no longer available for the selected Claude account.");
      await commit();
    });
  }
}
