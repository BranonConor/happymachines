import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import { test } from "node:test";
import { randomUUID } from "node:crypto";
import { createServer, type ServerResponse } from "node:http";
import { mkdir, mkdtemp, readFile, realpath, rm, symlink, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { setTimeout as delay } from "node:timers/promises";
import { CopilotClient, type Tool } from "@github/copilot-sdk";
import { teamUpdatesByManager } from "../agent-inc-live/src/team-updates.js";
import { canonicalGitHubUrl, type RemoteRepository, type RepositorySource } from "../server/github-repositories.js";
import { sessionModel, validateProfile } from "../server/providers.js";
import { readWorktreeDiff } from "../server/repository.js";
import { RoomController } from "../server/room.js";
import { restrictToolsDuringMeeting, SdkAdapter } from "../server/sdk.js";
import { CLAUDE_NATIVE_CONNECTION_ID } from "../server/claude-identity.js";
import { FileStore } from "../server/storage.js";
import type { Agent, AgentTask, Meeting } from "../server/types.js";
import { WebSearch } from "../server/web-search.js";
import { TEAM_FOLLOWUP_PROMPT, TEAM_RECAP_PROMPT } from "../shared/team-recap.js";
import { INTERRUPTED_OUTPUT } from "../server/output-redaction.js";

async function openReturningRoom(...args: Parameters<typeof RoomController.open>): Promise<RoomController> {
  const [, store, workspace] = args;
  if (!await store.read()) await store.write({ workspace, agents: [], connected: false, error: null, revision: 0 });
  return RoomController.open(...args);
}

test("meeting guard blocks even permission-free custom tools before external calls", async () => {
  let called = 0;
  let meeting = true;
  const tool: Tool = { name: "search_web", description: "External web search", skipPermission: true,
    parameters: { type: "object", properties: {} },
    handler: async () => { called++; return "result"; } };
  const guarded = restrictToolsDuringMeeting([tool], () => meeting)[0];
  const invoke = () => guarded.handler!({}, {} as Parameters<NonNullable<Tool["handler"]>>[1]);
  await assert.rejects(async () => await invoke(), /cannot use tools/);
  assert.equal(called, 0);
  meeting = false;
  assert.equal(await invoke(), "result");
  assert.equal(called, 1);
});

test("subscription runtimes refuse to resume from a moved or symlinked workspace", async () => {
  const root = await mkdtemp(join(tmpdir(), "happymachines-runtime-path-"));
  try {
    const actual = join(root, "actual");
    const alias = join(root, "alias");
    await mkdir(actual);
    await symlink(actual, alias);
    const adapter = new SdkAdapter(actual);
    const claude = validateProfile({ id: "claude-plan", kind: "anthropic", model: "claude-sonnet",
      engine: "claude-code", connectionId: CLAUDE_NATIVE_CONNECTION_ID });
    await assert.rejects(adapter.resume("saved-session", alias, async () => ({ kind: "approve" }),
      undefined, undefined, undefined, claude), /became a symlink/);
  } finally {
    await rm(root, { recursive: true, force: true });
  }
});

test("unsigned SDK session streams an OpenAI-compatible local model response", { timeout: 45_000 }, async () => {
  const workspace = await mkdtemp(join(tmpdir(), "agentcorp-unsigned-sdk-"));
  const requests: string[] = [];
  const mock = createServer(async (request, response) => {
    let body = "";
    for await (const chunk of request) body += chunk.toString();
    requests.push(body);
    response.writeHead(200, { "Content-Type": "text/event-stream" });
    response.write(`data: ${JSON.stringify({ id: "mock", object: "chat.completion.chunk", created: 1,
      model: "qwen2.5:7b", choices: [{ index: 0, delta: { role: "assistant", content: "Local model ready" } }] })}\n\n`);
    response.write(`data: ${JSON.stringify({ id: "mock", object: "chat.completion.chunk", created: 1,
      model: "qwen2.5:7b", choices: [{ index: 0, delta: {}, finish_reason: "stop" }] })}\n\ndata: [DONE]\n\n`);
    response.end();
  });
  const client = new CopilotClient({ workingDirectory: workspace, baseDirectory: join(workspace, "copilot-home"),
    useLoggedInUser: false, mode: "empty", logLevel: "none" });
  try {
    await new Promise<void>(resolve => mock.listen(0, "127.0.0.1", resolve));
    const address = mock.address();
    if (!address || typeof address === "string") throw new Error("Mock server did not bind to a TCP port.");
    const profile = validateProfile({ id: "local", kind: "ollama", model: "qwen2.5:7b",
      endpoint: `http://127.0.0.1:${address.port}/v1`, maxContextWindowTokens: 32768 });
    await client.start();
    assert.equal((await client.getAuthStatus()).isAuthenticated, false);
    const session = await client.createSession({
      ...sessionModel(profile), workingDirectory: workspace, availableTools: [], streaming: true,
      systemMessage: { mode: "append", content: "Persona preference: concise answers" }
    });
    try {
      const completed = new Promise<string>((resolve, reject) => {
        let content = "";
        const off = session.on(event => {
          if (event.type === "assistant.message_delta") content += event.data.deltaContent;
          if (event.type === "session.error") { off(); reject(new Error(event.data.message)); }
          if (event.type === "session.idle") { off(); resolve(content); }
        });
      });
      await session.send({ prompt: "Say hello" });
      assert.equal(await completed, "Local model ready");
      assert.equal(requests.length, 1);
      assert.equal(JSON.parse(requests[0]).model, "qwen2.5:7b");
      assert.match(requests[0], /Persona preference: concise answers/);
    } finally {
      await session.disconnect();
    }
    const resumed = await client.resumeSession(session.sessionId, {
      ...sessionModel(profile), workingDirectory: workspace, availableTools: [], streaming: true,
      continuePendingWork: false,
      systemMessage: { mode: "append", content: "Persona preference: revised on resume" }
    });
    try {
      assert.equal(resumed.sessionId, session.sessionId);
      const completed = new Promise<void>((resolve, reject) => {
        const off = resumed.on(event => {
          if (event.type === "session.error") { off(); reject(new Error(event.data.message)); }
          if (event.type === "session.idle") { off(); resolve(); }
        });
      });
      await resumed.send({ prompt: "Say hello again" });
      await completed;
      assert.equal(requests.length, 2);
      assert.match(requests[1], /Persona preference: revised on resume/);
    } finally {
      await resumed.disconnect();
    }
  } finally {
    await client.stop();
    await new Promise<void>(resolve => mock.close(() => resolve()));
    await rm(workspace, { recursive: true, force: true });
  }
});

class UnsignedOfficeAdapter extends SdkAdapter {
  constructor(private readonly fixtureWorkspace: string, search = new WebSearch({}), credentialDirectory?: string) {
    super(fixtureWorkspace, search, undefined, undefined, undefined, credentialDirectory);
  }

  protected override createCopilotClient(): CopilotClient {
    return new CopilotClient({ workingDirectory: this.fixtureWorkspace,
      baseDirectory: join(this.fixtureWorkspace, "copilot-home"), useLoggedInUser: false, mode: "empty", logLevel: "none",
      env: { PATH: process.env.PATH, HOME: this.fixtureWorkspace, USERPROFILE: this.fixtureWorkspace,
        SystemRoot: process.env.SystemRoot, COPILOT_TELEMETRY_DISABLED: "1" } });
  }
}

test("unsigned Copilot agent setup fails with a sign-in instruction instead of a ready session",
  { timeout: 30_000 }, async () => {
    const workspace = await realpath(await mkdtemp(join(tmpdir(), "happymachines-unsigned-copilot-")));
    const adapter = new UnsignedOfficeAdapter(workspace);
    const room = await openReturningRoom(adapter, new FileStore(join(workspace, "state.json")),
      workspace, join(workspace, "worktrees"));
    try {
      await room.connect();
      assert.equal(room.state.connected, false);
      assert.equal(room.state.error, null);
      const agent = await room.create(0, { name: "Unsigned agent", workingStyle: "", instructions: "" });
      const deadline = Date.now() + 15_000;
      while (agent.sessionStartup === "starting" && Date.now() < deadline) await delay(50);
      assert.equal(agent.sessionStartup, "failed");
      assert.equal(agent.sessionConnection, "failed");
      assert.match(agent.activity, /Copilot CLI is not signed in/);
      assert.equal(room.state.connected, false);
      assert.equal(room.state.agents.length, 1);
      await assert.rejects(adapter.resume("unsigned-session", workspace, async () => ({ kind: "approve" })),
        /Contact your server administrator to restore this session's authentication/);
    } finally {
      await room.close();
      await rm(workspace, { recursive: true, force: true });
    }
  });

test("Copilot create and resume honor SDK authentication status and propagate probe failures",
  { timeout: 30_000 }, async () => {
    const root = await realpath(await mkdtemp(join(tmpdir(), "happymachines-copilot-auth-status-")));
    const workspace = join(root, "workspace"), credentials = join(root, "credentials");
    await Promise.all([mkdir(workspace), mkdir(credentials)]);
    let statusCalls = 0;
    let failStatus = false;
    let authenticated = true;
    let createdSession: Awaited<ReturnType<CopilotClient["createSession"]>> | undefined;
    let configuredTools: Tool[] = [];
    class AuthStatusAdapter extends UnsignedOfficeAdapter {
      protected override createCopilotClient(): CopilotClient {
        const client = super.createCopilotClient();
        const createSession = client.createSession.bind(client);
        client.createSession = async config => {
          configuredTools = config.tools ?? [];
          createdSession = await createSession(config);
          return createdSession;
        };
        client.resumeSession = async id => {
          assert.ok(createdSession);
          assert.equal(id, createdSession.sessionId);
          return createdSession;
        };
        client.getAuthStatus = async () => {
          statusCalls++;
          if (failStatus) throw new Error("Auth status unavailable");
          return { isAuthenticated: authenticated };
        };
        return client;
      }
    }
    const adapter = new AuthStatusAdapter(workspace, new WebSearch({ provider: "brave", key: "fixture" },
      async () => Response.json({ web: { results: [] } }), () => 10_000), credentials);
    const permission = async () => ({ kind: "approve" as const });
    try {
      const created = await adapter.create(workspace, permission, undefined, undefined, undefined, undefined,
        undefined, undefined, "", async () => "Queued.");
      const toolByName = (name: string) => configuredTools.find(tool => tool.name === name);
      assert.equal(toolByName("propose_team_work")?.skipPermission, true);
      assert.equal(toolByName("search_web")?.skipPermission, true);
      assert.notEqual(toolByName("research_attached_repository")?.skipPermission, true);
      assert.notEqual(toolByName("request_repository_access")?.skipPermission, true);
      const id = created.sessionId;
      const resumed = await adapter.resume(id, workspace, permission);
      assert.equal(resumed.sessionId, id);
      await resumed.disconnect();
      assert.equal(statusCalls, 2);
      failStatus = true;
      await assert.rejects(adapter.create(workspace, permission), /Auth status unavailable/);
      await assert.rejects(adapter.resume(id, workspace, permission), /Auth status unavailable/);
      assert.equal(statusCalls, 4);
      failStatus = false;
      authenticated = false;
      const assertAmbientFailure = (error: unknown) => {
        assert.ok(error instanceof Error);
        assert.match(error.message, /not signed in/);
        assert.match(error.message, /Contact your server administrator to restore this session's authentication/);
        assert.doesNotMatch(error.message, /Reconnect the account|COPILOT_GITHUB_TOKEN/);
        return true;
      };
      await assert.rejects(adapter.create(workspace, permission), assertAmbientFailure);
      await assert.rejects(adapter.resume(id, workspace, permission), assertAmbientFailure);
      authenticated = true;
      const retried = await adapter.create(workspace, permission);
      assert.equal(statusCalls, 7, "retry checks current auth status instead of caching failure");
      await retried.disconnect();
    } finally {
      await adapter.stop();
      await rm(root, { recursive: true, force: true });
    }
  });

type ModelRequest = {
  model: string;
  messages: { role: string; content?: unknown; tool_call_id?: string }[];
  tools?: { function?: { name: string; description?: string } }[];
};

function streamModelReply(response: ServerResponse, model: string, delta: object, finishReason: string | null = "stop"): void {
  const chunk = { id: "mock", object: "chat.completion.chunk", created: 1, model };
  response.writeHead(200, { "Content-Type": "text/event-stream" });
  response.write(`data: ${JSON.stringify({ ...chunk, choices: [{ index: 0, delta: { role: "assistant", ...delta } }] })}\n\n`);
  if (finishReason !== null) {
    response.end(`data: ${JSON.stringify({ ...chunk, choices: [{ index: 0, delta: {}, finish_reason: finishReason }] })}\n\ndata: [DONE]\n\n`);
  }
}

test("unsigned SDK delegation waits for an explicit retry after restart, then carries updated outcomes to the reviewer and recap",
  { timeout: 45_000 }, async () => {
    const root = await realpath(await mkdtemp(join(tmpdir(), "happymachines-sdk-team-")));
    const workspace = join(root, "workspace"), credentials = join(root, "credentials");
    await Promise.all([mkdir(workspace), mkdir(credentials)]);
    const stateFile = join(workspace, "state.json");
    const model = "qwen2.5:7b";
    const managerPrompt = "Coordinate a short office orientation with the team.";
    const researcherBrief = "Identify the orientation meeting location.";
    const reviewerBrief = "Check that the orientation location is clear for new coworkers.";
    const partialResearch = "I am checking the old orientation schedule.";
    const researcherSummary = "Orientation is at the north atrium beside the paper crane.";
    const reviewerSummary = "The paper crane landmark makes the orientation location easy to find.";
    const recapSummary = "Orientation is ready in the north atrium. The landmark was reviewed and nothing needs attention.";
    const toolCallId = "call_fixture_team";
    const turns: string[] = [];
    let fixtureError: unknown;
    let researcherReply: ServerResponse | undefined;
    let researcherRetryApproved = false;
    let researcherId: string;
    let reviewerId: string;
    let room: RoomController | undefined;

    const mock = createServer(async (request, response) => {
      try {
        assert.equal(request.method, "POST");
        assert.equal(request.url, "/v1/chat/completions");
        let body = "";
        for await (const chunk of request) {
          body += chunk.toString();
          assert.ok(body.length < 512 * 1024, "SDK request exceeds fixture body limit");
        }
        const input = JSON.parse(body) as ModelRequest;
        assert.equal(input.model, model);
        const content = input.messages.filter(message => message.role === "user").at(-1)?.content;
        assert.ok(typeof content === "string", "Expected a text user prompt");
        const prompt = content.replace(/^<current_datetime>[^<]*<\/current_datetime>\s*/, "");
        assert.ok(turns.length < 6, "Unexpected additional SDK request");

        if (prompt.startsWith(managerPrompt)) {
          const systemGuidance = input.messages.filter(message => message.role === "system")
            .map(message => typeof message.content === "string" ? message.content : JSON.stringify(message.content)).join("\n");
          assert.match(systemGuidance, /independent workstreams or specialist knowledge/);
          assert.match(systemGuidance, /do not ask for approval for routine delegation/);
          const result = input.messages.find(message => message.role === "tool" && message.tool_call_id === toolCallId);
          if (result) {
            turns.push("manager continued");
            assert.match(String(result.content), /Saved.*assign these follow-up tasks/i);
            streamModelReply(response, model, { content: "I delegated the orientation location and its review." });
          } else {
            turns.push("manager proposed");
            const delegationTool = input.tools?.find(tool => tool.function?.name === "propose_team_work");
            assert.ok(delegationTool);
            assert.match(delegationTool.function?.description ?? "", /successCriteria/i);
            streamModelReply(response, model, { tool_calls: [{ index: 0, id: toolCallId, type: "function",
              function: { name: "propose_team_work", arguments: JSON.stringify({
                rationale: "Find the orientation location and have a teammate check the directions.",
                tasks: [{ brief: researcherBrief, suggestedAgentId: researcherId,
                  successCriteria: ["Name at least two relevant sources."] },
                  { brief: reviewerBrief, suggestedAgentId: reviewerId, dependsOn: [1],
                    successCriteria: ["Check the recommendation against the sources."] }],
              }) } }] }, "tool_calls");
          }
        } else if (prompt.startsWith(`- ${researcherBrief}`)) {
          assert.match(prompt, /Name at least two relevant sources/);
          assert.ok(!prompt.includes("<HappyMachinesPrerequisiteOutcomes>"));
          if (!researcherReply) {
            turns.push("researcher");
            researcherReply = response;
            streamModelReply(response, model, { content: partialResearch }, null);
          } else {
            assert.ok(researcherRetryApproved, "Restart replayed the interrupted research attempt");
            assert.ok(!turns.includes("researcher retry"), "Researcher received more than one retry");
            turns.push("researcher retry");
            streamModelReply(response, model, { content: researcherSummary });
          }
        } else if (prompt.startsWith(`- ${reviewerBrief}`)) {
          assert.match(prompt, /Check the recommendation against the sources/);
          assert.ok(!turns.includes("reviewer"), "Reviewer received more than one task");
          turns.push("reviewer");
          assert.match(prompt, /<HappyMachinesPrerequisiteOutcomes>/);
          assert.ok(prompt.includes(`Completed prerequisite from Researcher: - ${researcherBrief}`));
          assert.ok(prompt.includes(`Worker's final summary: ${researcherSummary}`));
          assert.ok(!prompt.includes(partialResearch));
          streamModelReply(response, model, { content: reviewerSummary });
        } else if (prompt.startsWith(TEAM_FOLLOWUP_PROMPT)) {
          turns.push("followup");
          assert.ok(prompt.includes(researcherSummary));
          assert.ok(prompt.includes(reviewerSummary));
          streamModelReply(response, model, { content: recapSummary });
        } else if (prompt.startsWith(TEAM_RECAP_PROMPT)) {
          turns.push("recap");
          const evidence = prompt.match(/<HappyMachinesTeamOutcomes>\n[^\n]+\n([^\n]+)\n<\/HappyMachinesTeamOutcomes>/);
          assert.ok(evidence, "Recap request must contain saved team outcomes");
          const outcomes = JSON.parse(evidence[1]) as { handoffs: { workers: unknown[] }[] };
          assert.equal(outcomes.handoffs.length, 1);
          assert.deepEqual(outcomes.handoffs[0].workers, [
            { name: "Researcher", status: "completed", brief: `- ${researcherBrief}`,
              successChecks: [{ criterion: "Name at least two relevant sources.", status: "not-reviewed" }],
              result: researcherSummary, delegatedTeam: [] },
            { name: "Reviewer", status: "completed", brief: `- ${reviewerBrief}`,
              successChecks: [{ criterion: "Check the recommendation against the sources.", status: "not-reviewed" }],
              result: reviewerSummary, delegatedTeam: [] },
          ]);
          streamModelReply(response, model, { content: recapSummary });
        } else {
          assert.fail(`Unexpected SDK prompt: ${prompt.slice(0, 420)}`);
        }
      } catch (error) {
        fixtureError ??= error;
        response.writeHead(400).end("Unexpected local model request");
      }
    });

    async function waitFor<T>(read: () => T | undefined | false, description: string): Promise<T> {
      const deadline = Date.now() + 10_000;
      do {
        if (fixtureError) throw fixtureError;
        const value = read();
        if (value) return value;
        await delay(20);
      } while (Date.now() < deadline);
      assert.fail(`Timed out waiting for ${description}. Room error: ${room?.state.error ?? "none"}`);
    }

    const openRoom = () => openReturningRoom(new UnsignedOfficeAdapter(workspace, new WebSearch({}), credentials), new FileStore(stateFile),
      workspace, join(workspace, "worktrees"));
    try {
      await new Promise<void>((resolve, reject) => {
        mock.once("error", reject);
        mock.listen(0, "127.0.0.1", resolve);
      });
      const address = mock.address();
      assert.ok(address && typeof address !== "string");
      const office = room = await openRoom();
      await office.addModelProfile({ id: "local-fixture", kind: "ollama", model,
        endpoint: `http://127.0.0.1:${address.port}/v1`, maxContextWindowTokens: 32768 });
      await office.chooseDefaultModelProfile("local-fixture");

      const manager = await office.create(0, { name: "Manager", workingStyle: "Coordinate the team." });
      const researcher = await office.create(1, { name: "Researcher", workingStyle: "Find specific facts." });
      const reviewer = await office.create(2, { name: "Reviewer", workingStyle: "Check reported facts." });
      researcherId = researcher.id;
      reviewerId = reviewer.id;
      await waitFor(() => [manager, researcher, reviewer].every(agent => agent.sessionConnection === "ready"),
        "all three SDK sessions to start");
      await office.setDelegationTeam(manager.id, [researcherId, reviewerId]);

      await office.send(manager.id, managerPrompt);
      await waitFor(() => researcherReply, "researcher's held model response");
      const managerTask = office.state.tasks?.find(task => task.agentId === manager.id);
      assert.equal(managerTask?.status, "completed");
      const proposal = managerTask?.delegationProposals?.[0];
      assert.equal(proposal?.status, "accepted");
      const meeting = office.state.meetings?.find(item => item.id === proposal.meetingId);
      assert.ok(meeting);
      assert.equal(meeting.sourceTaskId, managerTask.id);
      const researchOwner = meeting.owners.find(owner => owner.agentId === researcherId);
      const reviewOwner = meeting.owners.find(owner => owner.agentId === reviewerId);
      assert.ok(researchOwner && reviewOwner);
      assert.equal(researchOwner.status, "running");
      assert.equal(reviewOwner.status, "queued");
      assert.deepEqual(reviewOwner.dependsOn, [researcherId]);
      assert.match(reviewOwner.waitingReason ?? "", /Waiting for Researcher/);
      assert.deepEqual(turns, ["manager proposed", "manager continued", "researcher"]);

      const initialAttemptId = researchOwner.taskId;
      const partialMessage = await waitFor(() => researcher.messages.find(message =>
        message.taskId === initialAttemptId && message.role === "assistant" && message.pending),
        "the interrupted attempt's protected assistant placeholder");
      assert.equal(partialMessage.content, "");
      assert.equal(partialMessage.pending, true);
      const sessionIds = [manager, researcher, reviewer].map(agent => agent.sessionId);
      await office.close();

      const restarted = room = await openRoom();
      const savedMeeting = restarted.state.meetings?.find(item => item.id === meeting.id);
      const savedResearchOwner = savedMeeting?.owners.find(owner => owner.agentId === researcherId);
      const savedReviewOwner = savedMeeting?.owners.find(owner => owner.agentId === reviewerId);
      const interruptedAttempt = restarted.state.tasks?.find(task => task.id === initialAttemptId);
      const savedResearcher = restarted.state.agents.find(agent => agent.id === researcherId);
      assert.ok(savedMeeting && savedResearchOwner && savedReviewOwner && interruptedAttempt && savedResearcher);
      assert.equal(interruptedAttempt.status, "interrupted");
      assert.equal(interruptedAttempt.attempt, 1);
      assert.equal(savedResearchOwner.status, "interrupted");
      assert.equal(savedResearchOwner.taskId, interruptedAttempt.id);
      const savedPartialMessage = savedResearcher.messages.find(message => message.id === partialMessage.id);
      assert.equal(savedPartialMessage?.content, INTERRUPTED_OUTPUT);
      assert.equal(savedPartialMessage.pending, false);
      assert.equal(savedReviewOwner.status, "queued");
      assert.equal(savedReviewOwner.taskId, undefined);

      await restarted.connect();
      assert.deepEqual(restarted.state.agents.map(agent => agent.sessionId), sessionIds);
      assert.ok(restarted.state.agents.every(agent => agent.sessionConnection === "ready"));
      await waitFor(() => /Researcher's task interrupted; retry it/.test(savedReviewOwner.waitingReason ?? ""),
        "the reviewer to wait for a researcher retry");
      assert.equal(savedResearchOwner.status, "interrupted");
      assert.equal(savedReviewOwner.status, "queued");
      assert.deepEqual(turns, ["manager proposed", "manager continued", "researcher"]);

      researcherRetryApproved = true;
      await restarted.startMeetingFollowUps(savedMeeting.id, { agentId: researcherId, taskId: interruptedAttempt.id });
      await waitFor(() => savedReviewOwner.status === "completed", "the reviewer to complete after the explicit retry");
      const retry = restarted.state.tasks?.find(task => task.id === savedResearchOwner.taskId);
      assert.ok(retry);
      assert.notEqual(retry.id, interruptedAttempt.id);
      assert.equal(retry.retryOfTaskId, interruptedAttempt.id);
      assert.equal(retry.runGroupId, interruptedAttempt.runGroupId);
      assert.equal(retry.attempt, 2);
      assert.equal(retry.status, "completed");
      assert.equal(interruptedAttempt.status, "interrupted");
      assert.equal(savedResearchOwner.status, "completed");
      assert.equal(savedResearchOwner.outcome?.finalSummary, researcherSummary);
      assert.equal(savedReviewOwner.outcome?.finalSummary, reviewerSummary);
      const reviewTask = restarted.state.tasks?.find(task => task.id === savedReviewOwner.taskId);
      assert.ok(reviewTask?.contextSources?.some(source => source.label === "Completed prerequisites"));

      const followup = await waitFor(() => restarted.state.tasks?.find(task => task.agentId === manager.id &&
        task.goal === TEAM_FOLLOWUP_PROMPT && task.status === "completed"),
      "the manager's autonomous team update to complete after the teammate retry");
      assert.equal(followup.finalSummary, recapSummary);
      assert.ok(followup.contextSources?.some(source => source.label === "Team outcomes"));
      const teamUpdate = teamUpdatesByManager(restarted.state).get(manager.id)?.updates.find(item => item.meetingId === meeting.id);
      assert.deepEqual(teamUpdate?.teammates?.find(teammate => teammate.agentId === researcherId)?.successChecks,
        [{ criterion: "Name at least two relevant sources.", status: "not-reviewed" }]);
      assert.deepEqual(teamUpdate?.teammates?.find(teammate => teammate.agentId === reviewerId)?.successChecks,
        [{ criterion: "Check the recommendation against the sources.", status: "not-reviewed" }]);
      assert.deepEqual(turns, ["manager proposed", "manager continued", "researcher", "researcher retry", "reviewer", "followup"]);
      assert.equal(restarted.state.meetings?.length, 1);
    } finally {
      try {
        researcherReply?.destroy();
        await room?.close();
      } finally {
        await new Promise<void>(resolve => {
          mock.close(() => resolve());
          mock.closeAllConnections();
        });
        await rm(root, { recursive: true, force: true });
      }
    }
  });

test("unsigned SDK manager delegates two scoped edits that can be reviewed and combined in local Git",
  { timeout: 45_000 }, async () => {
    const root = await realpath(await mkdtemp(join(tmpdir(), "happymachines-sdk-git-")));
    const workspace = join(root, "workspace");
    const credentials = join(root, "credentials");
    const repositoryPath = join(root, "repository");
    const model = "qwen2.5:7b";
    const fullName = "Fixture/office-guide";
    const managerPrompt = `Coordinate two independent documentation edits in ${fullName}.`;
    const workers = [
      { name: "Guide Editor", file: "guide.md", brief: "Update only guide.md with the meeting directions.",
        updatedLine: "The meeting is in the north atrium.", summary: "I added the meeting directions to the guide." },
      { name: "Index Editor", file: "index.md", brief: "Update only index.md with the orientation entry.",
        updatedLine: "Orientation is listed in the office calendar.", summary: "I added the orientation entry to the index." },
    ];
    const originalLine = "Original documentation.";
    const toolCallId = "call_fixture_git_team";
    const workerIds: string[] = [];
    const workerReplies = new Map<string, ServerResponse>();
    const revisionReplies = new Map<string, ServerResponse>();
    const revisionPrompts = new Map<string, string>();
    let managerRequests = 0;
    let fixtureError: unknown;
    let room: RoomController | undefined;

    const mock = createServer(async (request, response) => {
      try {
        assert.equal(request.method, "POST");
        assert.equal(request.url, "/v1/chat/completions");
        let body = "";
        for await (const chunk of request) {
          body += chunk.toString();
          assert.ok(body.length < 512 * 1024, "SDK request exceeds fixture body limit");
        }
        const input = JSON.parse(body) as ModelRequest;
        assert.equal(input.model, model);
        const content = input.messages.filter(message => message.role === "user").at(-1)?.content;
        assert.ok(typeof content === "string", "Expected a text user prompt");
        const prompt = content.replace(/^<current_datetime>[^<]*<\/current_datetime>\s*/, "");
        if (prompt.startsWith("<working_directory_changed>")) {
          // Copilot sends this internal context notice when a task switches
          // between an agent workspace and its task worktree. Acknowledge it
          // without treating it as another user task.
          streamModelReply(response, model, { content: "" });
          return;
        }
        if (prompt.startsWith(TEAM_FOLLOWUP_PROMPT)) {
          streamModelReply(response, model, { content: "The guide and index edits are complete and accepted. There are no remaining gaps or blockers, so no more teammate work is needed." });
          return;
        }
        if (prompt.startsWith(managerPrompt)) {
          const result = input.messages.find(message => message.role === "tool" && message.tool_call_id === toolCallId);
          if (managerRequests++ === 0) {
            assert.equal(result, undefined);
            assert.ok(input.tools?.some(tool => tool.function?.name === "propose_team_work"));
            streamModelReply(response, model, { tool_calls: [{ index: 0, id: toolCallId, type: "function",
              function: { name: "propose_team_work", arguments: JSON.stringify({
                rationale: "Assign the two documentation edits to teammates who can work on separate files.",
                tasks: workers.map(({ brief }, index) => ({ brief, suggestedAgentId: workerIds[index], repositoryAccess: "edit" })),
              }) } }] }, "tool_calls");
          } else {
            assert.equal(managerRequests, 2, "Unexpected manager request");
            assert.match(String(result?.content), /Saved.*assign these follow-up tasks/i);
            streamModelReply(response, model, { content: "I assigned the guide and index edits." });
          }
          return;
        }
        const worker = workers.find(({ brief }) => prompt.startsWith(`- ${brief}`));
        if (!worker && prompt.includes("Please revise your previous work using the human review below.")) {
          const revisionWorker = workers.find(({ brief }) => prompt.includes(`- ${brief}`));
          assert.ok(revisionWorker, `Unexpected revision prompt: ${prompt.slice(0, 420)}`);
          assert.ok(workerReplies.has(revisionWorker.file), "A revision must follow the original task response");
          assert.ok(!revisionReplies.has(revisionWorker.file), `Unexpected second revision for ${revisionWorker.file}`);
          revisionReplies.set(revisionWorker.file, response);
          revisionPrompts.set(revisionWorker.file, prompt);
          return;
        }
        assert.ok(worker, `Unexpected SDK prompt: ${prompt.slice(0, 420)}`);
        assert.ok(!workerReplies.has(worker.file), `Unexpected second request for ${worker.file}`);
        workerReplies.set(worker.file, response);
      } catch (error) {
        fixtureError ??= error;
        response.writeHead(400).end("Unexpected local model request");
      }
    });

    async function waitFor<T>(read: () => T | undefined | false, description: string, timeoutMs = 10_000): Promise<T> {
      const deadline = Date.now() + timeoutMs;
      do {
        if (fixtureError) throw fixtureError;
        const value = read();
        if (value) return value;
        await delay(20);
      } while (Date.now() < deadline);
      assert.fail(`Timed out waiting for ${description}. Room error: ${room?.state.error ?? "none"}`);
    }

    const git = (path: string, ...args: string[]) => execFileSync("git", [
      "-C", path, "-c", "core.hooksPath=/dev/null", "-c", "commit.gpgsign=false", ...args,
    ], { encoding: "utf8", timeout: 5_000 }).trimEnd();
    const commit = (path: string, subject: string) =>
      git(path, "-c", "user.name=Fixture", "-c", "user.email=fixture@example.test", "commit", "-qm", subject);
    try {
      await Promise.all([mkdir(repositoryPath), mkdir(credentials)]);
      git(repositoryPath, "init", "-qb", "main");
      for (const { file } of workers) await writeFile(join(repositoryPath, file), originalLine + "\n");
      git(repositoryPath, "add", ...workers.map(({ file }) => file));
      commit(repositoryPath, "Seed documentation");
      const baseCommit = git(repositoryPath, "rev-parse", "HEAD");
      const project: RemoteRepository = { fullName, url: canonicalGitHubUrl(fullName),
        defaultBranch: "main", privacy: "public", sizeKiB: 4 };
      const source: RepositorySource = {
        async lookup(hint) {
          assert.equal(hint, fullName);
          return [project];
        },
        async provision(repository) {
          assert.equal(repository.fullName, fullName);
          return { path: repositoryPath, fullName, url: project.url, ref: project.defaultBranch, commit: baseCommit,
            privacy: project.privacy, fetchedAt: Date.now() };
        },
        async verify(snapshot) {
          assert.equal(snapshot.path, repositoryPath);
          assert.equal(snapshot.commit, git(repositoryPath, "rev-parse", "main"));
        },
      };
      await new Promise<void>((resolve, reject) => {
        mock.once("error", reject);
        mock.listen(0, "127.0.0.1", resolve);
      });
      const address = mock.address();
      assert.ok(address && typeof address !== "string");
      const office: RoomController = await openReturningRoom(new UnsignedOfficeAdapter(workspace, new WebSearch({}), credentials),
        new FileStore(join(root, "state.json")), workspace, join(root, "worktrees"), source);
      room = office;
      await office.addModelProfile({ id: "local-fixture", kind: "ollama", model,
        endpoint: `http://127.0.0.1:${address.port}/v1`, maxContextWindowTokens: 32768 });
      await office.chooseDefaultModelProfile("local-fixture");
      const [availableProject] = await office.lookupProject(fullName);
      await office.addProject(availableProject, true, true);
      const manager = await office.create(0, { name: "Manager", workingStyle: "Coordinate the team." });
      const agents: Agent[] = [];
      for (const worker of workers) {
        const agent = await office.create(agents.length + 1, { name: worker.name, workingStyle: "Edit only the assigned file." });
        agents.push(agent);
        workerIds.push(agent.id);
      }
      await waitFor(() => [manager, ...agents].every(agent => agent.sessionConnection === "ready"), "all SDK sessions to start");
      await office.setDelegationTeam(manager.id, workerIds);
      await office.send(manager.id, managerPrompt);
      await waitFor(() => workerReplies.size === workers.length, "both scoped Edit workers to reach the model");

      const managerTask = office.state.tasks?.find(task => task.agentId === manager.id);
      assert.equal(managerTask?.status, "completed");
      assert.equal(managerTask.repository, fullName);
      assert.equal(managerTask.repositoryAccess, "edit");
      const proposal = managerTask.delegationProposals?.[0];
      assert.equal(proposal?.status, "accepted");
      const meeting = office.state.meetings?.find(item => item.id === proposal.meetingId);
      assert.ok(meeting);
      assert.equal(meeting.sourceTaskId, managerTask.id);
      assert.equal(meeting.sourceAgentId, manager.id);
      assert.equal(meeting.owners.length, workers.length);

      // The fixture supplies the edits and commits in the app-owned worktrees.
      // The SDK, scheduler, review, and integration paths are exercised by the app.
      const branches: { worker: typeof workers[number]; task: AgentTask; branch: string; commit: string }[] = [];
      for (const [index, worker] of workers.entries()) {
        const agentId = workerIds[index];
        const owner: Meeting["owners"][number] | undefined = meeting.owners.find(item => item.agentId === agentId);
        assert.equal(owner?.status, "running");
        assert.equal(owner.repositoryAccess, "edit");
        const task: AgentTask | undefined = office.state.tasks?.find(item => item.id === owner.taskId);
        assert.ok(task?.branch);
        assert.equal(task.agentId, agentId);
        assert.equal(task.repositoryAccess, "edit");
        const grant = await office.taskReviewGrant(task.id, task.branch);
        assert.ok(grant?.worktree);
        assert.equal(git(grant.worktree.path, "rev-parse", "HEAD"), baseCommit);
        await writeFile(join(grant.worktree.path, worker.file), worker.updatedLine + "\n");
        git(grant.worktree.path, "add", worker.file);
        commit(grant.worktree.path, `Edit ${worker.file}`);
        branches.push({ worker, task, branch: task.branch, commit: git(grant.worktree.path, "rev-parse", "HEAD") });
      }
      for (const { file, summary } of workers) streamModelReply(workerReplies.get(file)!, model, { content: summary });

      const update = await waitFor(() => {
        const current = teamUpdatesByManager(office.state).get(manager.id)?.updates.find(item => item.meetingId === meeting.id);
        return current?.counts.review === workers.length && current;
      }, "both exact worktree changes to appear in the manager's Team update");
      assert.equal(update.state, "review");

      const revisionSource = branches[0]!;
      const firstGrant = await office.taskReviewGrant(revisionSource.task.id, revisionSource.branch);
      assert.ok(firstGrant);
      const firstDiff = await readWorktreeDiff(firstGrant, revisionSource.branch);
      const revisionNote = "Add one concise edge-case note to the guide.";
      await office.reviewTask(revisionSource.task.id, "changes-requested",
        revisionSource.task.reviewCriteria?.map(() => "needs-work" as const) ?? [], revisionNote,
        randomUUID(), firstDiff);
      const revisionRequestId = office.state.tasks?.find(task => task.id === revisionSource.task.id)?.humanReview?.revisionRequestId;
      assert.ok(revisionRequestId, "manager-owned work should save an automatic revision request");
      const revisionResponse = await waitFor(() => revisionReplies.get(revisionSource.worker.file), "the reviewed task revision to reach the SDK");
      assert.ok(revisionPrompts.get(revisionSource.worker.file)?.includes(revisionNote));
      const revisionTask = await waitFor(() => office.state.tasks?.find(task => task.requestId === revisionRequestId),
        "the linked revision task to be saved");
      assert.equal(revisionTask.retryOfTaskId, revisionSource.task.id);
      assert.equal(revisionTask.branch, revisionSource.branch);
      const revisionGrant = await office.taskReviewGrant(revisionTask.id, revisionTask.branch);
      assert.ok(revisionGrant?.worktree);
      const revisedLine = `${revisionSource.worker.updatedLine} Edge case covered.`;
      await writeFile(join(revisionGrant.worktree.path, revisionSource.worker.file), revisedLine + "\n");
      git(revisionGrant.worktree.path, "add", revisionSource.worker.file);
      commit(revisionGrant.worktree.path, `Revise ${revisionSource.worker.file}`);
      streamModelReply(revisionResponse, model, { content: "I added the requested edge-case note." });
      await waitFor(() => office.state.tasks?.find(task => task.id === revisionTask.id && task.status === "completed"),
        "the reviewed revision to finish");
      branches[0] = { worker: revisionSource.worker, task: revisionTask, branch: revisionSource.branch,
        commit: git(revisionGrant.worktree.path, "rev-parse", "HEAD") };

      const revisedUpdate = await waitFor(() => {
        const current = teamUpdatesByManager(office.state).get(manager.id)?.updates.find(item => item.meetingId === meeting.id);
        const teammate = current?.teammates?.find(item => item.agentId === revisionTask.agentId);
        return teammate?.reviewTask?.taskId === revisionTask.id && current;
      }, "the manager update to link the new revision");
      const reviewDiffs = [];
      for (const { worker, task, branch, commit: head } of branches) {
        const teammate = revisedUpdate.teammates?.find(item => item.agentId === task.agentId);
        assert.equal(teammate?.state, "review");
        assert.equal(teammate.detail, task.retryOfTaskId ? "I added the requested edge-case note." : worker.summary);
        assert.deepEqual(teammate.reviewTask, { taskId: task.id, repository: fullName, branch });
        const grant = await office.taskReviewGrant(teammate.reviewTask.taskId, teammate.reviewTask.branch);
        assert.ok(grant?.worktree);
        const diff = await readWorktreeDiff(grant, branch);
        assert.equal(diff.headCommit, head);
        assert.equal(diff.workingTreeDirty, false);
        assert.deepEqual(diff.files.map(file => ({ path: file.path, status: file.status, additions: file.additions,
          deletions: file.deletions })), [{ path: worker.file, status: "modified", additions: 1, deletions: 1 }]);
        const expectedLine = task.retryOfTaskId ? `${worker.updatedLine} Edge case covered.` : worker.updatedLine;
        assert.ok(diff.files[0].patch.includes(`\n-${originalLine}\n+${expectedLine}\n`));
        await office.reviewTask(task.id, "accepted", task.reviewCriteria?.map(() => "met" as const) ?? [], "", randomUUID(), diff);
        assert.equal(task.humanReview?.reviewedCommit, head);
        assert.equal(task.humanReview?.contentFingerprint, diff.contentFingerprint);
        reviewDiffs.push(diff.files[0]);
      }
      const finalTeamState = await waitFor(() => {
        const update = teamUpdatesByManager(office.state).get(manager.id)?.updates[0];
        const managerTasks = office.state.tasks?.filter(task => task.agentId === manager.id) ?? [];
        const systemTurnRunning = managerTasks.some(task =>
          [TEAM_FOLLOWUP_PROMPT, TEAM_RECAP_PROMPT].includes(task.goal) && task.status === "running");
        return update?.state === "finished" || update?.state === "attention" && !systemTurnRunning
          ? { update, managerTasks: managerTasks.map(task => ({ id: task.id, requestId: task.requestId,
            teamRecapRequestId: task.teamRecapRequestId, workItemId: task.workItemId, runGroupId: task.runGroupId,
            goal: task.goal, status: task.status, error: task.error, proposalCount: task.delegationProposals?.length })) }
          : undefined;
      }, "the manager's final team follow-up to settle", 25_000);
      assert.equal(finalTeamState.update?.state, "finished", JSON.stringify(finalTeamState));
      const preview = await office.previewMeetingIntegration(meeting.id);
      assert.equal(preview.integrationReady, true, preview.blockers.join(", ") || preview.detail);
      assert.equal(preview.baseCommit, baseCommit);
      assert.deepEqual(preview.branchCommits, branches.map(({ branch, commit }) => ({ branch, commit })));
      const integration = await office.createMeetingIntegration(meeting.id);
      assert.ok(integration);
      assert.equal(git(integration.path, "write-tree"), preview.mergedTree);
      const combined = await office.getMeetingIntegrationDiff(meeting.id);
      assert.equal(combined.integrationId, meeting.id);
      assert.equal(combined.repository, fullName);
      assert.equal(combined.branch, integration.branch);
      assert.deepEqual(combined.files, reviewDiffs);
      assert.equal(git(repositoryPath, "rev-parse", "main"), baseCommit);
      for (const { file, updatedLine } of workers) {
        const expectedLine = file === revisionSource.worker.file ? `${updatedLine} Edge case covered.` : updatedLine;
        assert.equal(await readFile(join(integration.path, file), "utf8"), expectedLine + "\n");
      }
      assert.equal(managerRequests, 2);
      if (fixtureError) throw fixtureError;
    } finally {
      try {
        for (const response of workerReplies.values()) if (!response.writableEnded) response.destroy();
        await room?.close();
      } finally {
        await new Promise<void>(resolve => {
          mock.close(() => resolve());
          mock.closeAllConnections();
        });
        await rm(root, { recursive: true, force: true });
      }
    }
  });
