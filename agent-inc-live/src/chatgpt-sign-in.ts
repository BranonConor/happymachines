type Popup = Pick<Window, "closed" | "close" | "location">;
type Attempt = { popup?: Popup; id?: string; timer?: ReturnType<typeof setInterval>; startedAt: number;
  cancelRequested: boolean; cancelling: boolean };
export type SignInView = { busy: boolean; cancelling: boolean; message: string; canCancel: boolean };
type AttemptStorage = { save(id: string): void; clear(): void };

export class ChatGPTSignInSession {
  private attempt: Attempt | null = null;
  private disposed = false;
  constructor(private readonly browserId: string, private readonly request: typeof fetch,
    private readonly update: (view: SignInView) => void, private readonly refresh: () => Promise<void>,
    private readonly now = Date.now, private readonly timeout = 120_000,
    private readonly storage: AttemptStorage = { save() {}, clear() {} }) {}

  private show(view: SignInView) {
    if (!this.disposed) this.update(view);
  }

  async start(popup: Popup, storageConsent: boolean, connectionId?: string): Promise<void> {
    if (this.attempt) throw new Error("Finish cancelling the previous ChatGPT sign-in first.");
    const attempt: Attempt = { popup, startedAt: this.now(), cancelRequested: false, cancelling: false };
    this.attempt = attempt;
    this.show({ busy: true, cancelling: false, message: "Waiting for ChatGPT sign-in.", canCancel: true });
    attempt.timer = setInterval(() => {
      if (popup.closed || this.now() - attempt.startedAt >= this.timeout) void this.cancel();
    }, 1000);
    try {
      const response = await this.request("/api/connections/chatgpt/start", { method: "POST",
        signal: AbortSignal.timeout(15_000),
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ browserId: this.browserId, storageConsent, ...(connectionId ? { connectionId } : {}) }) });
      const result = await response.json() as { authorizeUrl?: string; attemptId?: string; error?: string };
      if (!response.ok || !result.authorizeUrl || !result.attemptId) throw new Error(result.error ?? "Could not start ChatGPT sign-in.");
      attempt.id = result.attemptId;
      this.storage.save(attempt.id);
      if (attempt.cancelRequested || this.disposed || popup.closed) {
        await this.cancel();
        return;
      }
      popup.location.href = result.authorizeUrl;
    } catch (error) {
      if (attempt.timer) clearInterval(attempt.timer);
      popup.close();
      if (attempt.id) {
        await this.cancel(false, `Could not open ChatGPT sign-in: ${error instanceof Error ? error.message : String(error)}.`);
      } else {
        this.attempt = null;
        const message = `Could not start ChatGPT sign-in: ${error instanceof Error ? error.message : String(error)}`;
        if (this.disposed) console.error(message);
        this.show({ busy: false, cancelling: false, canCancel: false, message });
      }
    }
  }

  async recover(id: string): Promise<void> {
    if (this.attempt) throw new Error("A ChatGPT sign-in is already being checked.");
    this.attempt = { id, startedAt: this.now(), cancelRequested: true, cancelling: false };
    await this.cancel();
  }

  async cancel(keepalive = false, reason = ""): Promise<void> {
    const attempt = this.attempt;
    if (!attempt || attempt.cancelling) return;
    attempt.cancelRequested = true;
    if (attempt.timer) clearInterval(attempt.timer);
    attempt.timer = undefined;
    attempt.popup?.close();
    if (!attempt.id) {
      this.show({ busy: true, cancelling: true, canCancel: false, message: "Waiting to cancel ChatGPT sign-in." });
      return;
    }
    attempt.cancelling = true;
    this.show({ busy: true, cancelling: true, canCancel: false, message: "Checking ChatGPT sign-in outcome." });
    try {
      const response = await this.request("/api/connections/chatgpt/cancel", { method: "POST", keepalive: keepalive || this.disposed,
        signal: AbortSignal.timeout(15_000),
        headers: { "Content-Type": "application/json" }, body: JSON.stringify({ browserId: this.browserId, attemptId: attempt.id }) });
      const result = await response.json() as { status?: "cancelled" | "completed" | "failed"; error?: string };
      if (!response.ok || !["cancelled", "completed", "failed"].includes(result.status ?? "")) {
        throw new Error(result.error ?? "Could not confirm the sign-in outcome.");
      }
      this.storage.clear();
      this.attempt = null;
      const outcome = result.status === "cancelled" ? "ChatGPT sign-in cancelled. Existing accounts were kept."
        : result.status === "completed" ? `ChatGPT sign-in already completed.${result.error ? ` ${result.error}` : ""}`
          : `ChatGPT sign-in failed: ${result.error ?? "Start a new sign-in."}`;
      const message = reason ? `${reason} ${outcome}` : outcome;
      if (result.status === "completed" && !this.disposed) {
        try { await this.refresh(); }
        catch (error) {
          this.show({ busy: false, cancelling: false, canCancel: false,
            message: `${message} Could not refresh accounts: ${error instanceof Error ? error.message : String(error)}` });
          return;
        }
      }
      this.show({ busy: false, cancelling: false, canCancel: false, message });
    } catch (error) {
      attempt.cancelling = false;
      const message = `${reason ? `${reason} ` : ""}Could not confirm cancellation or clear its saved reference: ${error instanceof Error ? error.message : String(error)}. Check the outcome before retrying sign-in.`;
      if (this.disposed) console.error(message);
      this.show({ busy: true, cancelling: false, canCancel: true, message });
    }
  }

  dispose(): void {
    this.disposed = true;
    void this.cancel();
  }
}
