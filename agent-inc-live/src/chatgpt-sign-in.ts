type Popup = Pick<Window, "closed" | "close" | "location">;
type Attempt = { popup?: Popup; id?: string; timer?: ReturnType<typeof setInterval>; startedAt: number;
  cancelRequested: boolean; cancelling: boolean; checking?: boolean; unknownReviewed?: boolean };
export type SignInView = { busy: boolean; cancelling: boolean; message: string; canCancel: boolean; canAcknowledgeUnknown?: boolean; issue?: boolean };
type AttemptStorage = { save(id: string): void; clear(): void };

export class ChatGPTSignInSession {
  private attempt: Attempt | null = null;
  private disposed = false;
  constructor(private readonly browserId: string, private readonly request: typeof fetch,
    private readonly update: (view: SignInView) => void, private readonly refresh: () => Promise<void>,
    private readonly now = Date.now, private readonly timeout = 120_000,
    private readonly storage: AttemptStorage = { save() {}, clear() {} },
    private readonly completed: (connectionId: string) => void = () => {}) {}

  private show(view: SignInView) {
    if (!this.disposed) this.update(view);
  }

  async start(popup: Popup, connectionId?: string): Promise<void> {
    if (this.attempt) throw new Error("Finish cancelling the previous ChatGPT sign-in first.");
    const attempt: Attempt = { popup, startedAt: this.now(), cancelRequested: false, cancelling: false };
    this.attempt = attempt;
    this.show({ busy: true, cancelling: false, message: "Waiting for ChatGPT sign-in.", canCancel: true });
    attempt.timer = setInterval(() => {
      if (popup.closed) void this.cancel(false, "", true);
      else if (this.now() - attempt.startedAt >= this.timeout) void this.cancel();
      else void this.poll(attempt);
    }, 1000);
    try {
      const response = await this.request("/api/connections/chatgpt/start", { method: "POST",
        signal: AbortSignal.timeout(15_000),
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ browserId: this.browserId, ...(connectionId ? { connectionId } : {}) }) });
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
        this.show({ busy: false, cancelling: false, canCancel: false, message, issue: true });
      }
    }
  }

  private async poll(attempt: Attempt): Promise<void> {
    if (!attempt.id || attempt.checking || attempt.cancelRequested || this.disposed || this.attempt !== attempt) return;
    attempt.checking = true;
    try {
      const response = await this.request("/api/connections/chatgpt/poll", { method: "POST",
        signal: AbortSignal.timeout(15_000), headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ browserId: this.browserId, attemptId: attempt.id }) });
      const result = await response.json() as { status?: string; error?: string };
      if (!response.ok || !["pending", "exchanging", "completed", "failed", "cancelled", "unknown"].includes(result.status ?? "")) {
        throw new Error(result.error ?? "Could not check ChatGPT sign-in.");
      }
      if (this.attempt !== attempt || attempt.cancelRequested || this.disposed) return;
      if (result.status !== "pending" && result.status !== "exchanging") await this.cancel(false, "", true);
    } catch (error) {
      if (this.attempt === attempt && !attempt.cancelRequested) this.show({ busy: true, cancelling: false, canCancel: true, issue: true,
        message: `Could not check ChatGPT sign-in: ${error instanceof Error ? error.message : String(error)}. Retrying automatically; you can also check or cancel.` });
    } finally { attempt.checking = false; }
  }

  async recover(id: string): Promise<void> {
    if (this.attempt) throw new Error("A ChatGPT sign-in is already being checked.");
    this.attempt = { id, startedAt: this.now(), cancelRequested: true, cancelling: false };
    await this.cancel();
  }

  async cancel(keepalive = false, reason = "", enterIfCompleted = false): Promise<void> {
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
    let unknown = false;
    try {
      const response = await this.request("/api/connections/chatgpt/cancel", { method: "POST", keepalive: keepalive || this.disposed,
        signal: AbortSignal.timeout(15_000),
        headers: { "Content-Type": "application/json" }, body: JSON.stringify({ browserId: this.browserId, attemptId: attempt.id }) });
      const result = await response.json() as { status?: "cancelled" | "completed" | "failed" | "unknown"; error?: string; connectionId?: string };
      if (!response.ok || !["cancelled", "completed", "failed", "unknown"].includes(result.status ?? "")) {
        throw new Error(result.error ?? "Could not confirm the sign-in outcome.");
      }
      if (result.status === "unknown") {
        unknown = true;
        if (this.disposed) return;
        await this.refresh();
        attempt.cancelling = false;
        attempt.unknownReviewed = true;
        this.show({ busy: true, cancelling: false, canCancel: false, canAcknowledgeUnknown: true, issue: true,
          message: "The sign-in outcome is unknown because the server no longer has this attempt. Review your connected accounts, then acknowledge the unknown outcome to start again. This only clears the local sign-in reference." });
        return;
      }
      this.storage.clear();
      const outcome = result.status === "cancelled" ? "ChatGPT sign-in cancelled. Existing accounts were kept."
        : result.status === "completed" ? `ChatGPT sign-in already completed.${result.error ? ` ${result.error}` :
          !result.connectionId ? " The signed-in account could not be verified; review your connected accounts before continuing." : ""}`
          : `ChatGPT sign-in failed: ${result.error ?? "Start a new sign-in."}`;
      const message = reason ? `${reason} ${outcome}` : outcome;
      if (result.status === "completed" && !this.disposed) {
        try { await this.refresh(); }
        catch (error) {
          this.attempt = null;
          this.show({ busy: false, cancelling: false, canCancel: false, issue: true,
            message: `${message} Could not refresh accounts: ${error instanceof Error ? error.message : String(error)}` });
          return;
        }
      }
      this.attempt = null;
      this.show({ busy: false, cancelling: false, canCancel: false, message,
        issue: result.status !== "completed" || !!result.error || !result.connectionId || !!reason });
      if (result.status === "completed" && !result.error && result.connectionId && enterIfCompleted && !this.disposed) {
        this.completed(result.connectionId);
      }
    } catch (error) {
      attempt.cancelling = false;
      const detail = error instanceof Error ? error.message : String(error);
      const message = unknown
        ? `The sign-in outcome is unknown. Could not refresh connected accounts: ${detail}. Retry the check before continuing.`
        : `${reason ? `${reason} ` : ""}Could not confirm cancellation or clear its saved reference: ${detail}. Check the outcome before retrying sign-in.`;
      if (this.disposed) console.error(message);
      this.show({ busy: true, cancelling: false, canCancel: true, message, issue: true });
    }
  }

  acknowledgeUnknown(): void {
    const attempt = this.attempt;
    if (!attempt?.unknownReviewed || attempt.cancelling) return;
    try {
      this.storage.clear();
      this.attempt = null;
      this.show({ busy: false, cancelling: false, canCancel: false, issue: true,
        message: "The previous sign-in outcome remains unknown. Its local reference was cleared; connected accounts were not changed." });
    } catch (error) {
      this.show({ busy: true, cancelling: false, canCancel: false, canAcknowledgeUnknown: true, issue: true,
        message: `The sign-in outcome remains unknown. Could not clear its local reference: ${error instanceof Error ? error.message : String(error)}.` });
    }
  }

  dispose(): void {
    this.disposed = true;
    void this.cancel();
  }
}
