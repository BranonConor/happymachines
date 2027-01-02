import type { GitHubRepositorySignIn } from "./github-oauth.js";
import type { RoomController } from "./room.js";

export async function startGitHubDeviceConnection(body: Record<string, unknown>,
  room: Pick<RoomController, "beginGitHubConnection" | "completeGitHubConnection">,
  signIn: Pick<GitHubRepositorySignIn, "start">, redact: (value: string) => string) {
  if (body.repositoryConsent !== true) throw new Error("Approve GitHub repository permission before connecting.");
  if (typeof body.browserId !== "string" || typeof body.attemptId !== "string") throw new Error("Invalid GitHub sign-in attempt.");
  const requestId = body.requestId;
  if (requestId !== undefined) {
    if (typeof requestId !== "string") throw new Error("Choose the current connection request.");
    await room.beginGitHubConnection(requestId, body.attemptId);
  }
  try { return await signIn.start(body.browserId, body.attemptId); }
  catch (error) {
    if (typeof requestId === "string") await room.completeGitHubConnection(false,
      redact(error instanceof Error ? error.message : "Could not connect."),
      { requestId, attemptId: body.attemptId });
    throw error;
  }
}
