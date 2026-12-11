---
title: "Loop 0–1: Deterministic Harness, Unit Runners & VCR Lock"
description: "Verify graph and mesh contracts in Loop 0 (agboss check --against) and harness logic in Loop 1 (npm test) with testWith, testAgent, testUnit runners, and VCR locks."
---

In the AGBoss [5-Loop Cost & Determinism Verification Funnel](/concepts/verification-funnel/), **Loop 0 (`$ agboss check`, plus `--against` for mesh contracts, `< 1s`, `$0`)** proves graph topology and cross-service mesh contracts at compile time, while **Loop 1 (`npm test`, `~3s`, `$0`)** tests your entire TypeScript harness (`@Action`, `@Tool`, `@ToolInterceptor`, code `@Router` and `@Arbiter`, `@PiiPolicy`, `@Memory`, queues, retries, and LIFO sagas) without calling a live LLM. Together, `@agboss/core/testing` provides `testWith(Application)` on a deterministic `VirtualClock`, one isolated unit runner (`testUnit`) for every component kind, `testAgent(Agent)` for one agent without a workflow, `ModelFailure` chaos injection, and VCR cassettes locked to [Loop 2 live PR evals](/guides/evaluation-and-profiles/) via `promptHash` and `schemaHash` (`[vcr.stale-cassette]`, reported by `agboss gate check`).

---

## How do Loop 0 (`agboss check`) and Loop 1 (`npm test`) fit into the 5-Loop Funnel?

| Loop | Command | Latency & Cost | Objects Verified | Lock to Next Loop |
| :--- | :--- | :--- | :--- | :--- |
| **Loop 0: Static Proof** | `$ agboss check` (`--against <snapshots>` for the mesh) | `< 1s` · **`$0`** (every save & first CI step) | **Object 1 (Topology & Mesh Contracts):** Path Scope dominance (`[input.missing-on-path]`), outdating of stale values (`[input.outdated-on-path]`), LIFO saga compensations (`[flow.uncompensated-action]`), and Agent Mesh schemas | Emits `.agboss/types.d.ts` required for Loop 1 |
| **Loop 1: Deterministic Harness & Chaos** | `npm test` (`@agboss/core/testing` + VCR) | `~3s` · **`$0`** (every commit; no live LLM) | **Object 2 (Harness Code):** `testUnit` runners, full-graph `testWith(App)` with `mockModel`, `ModelFailure` chaos (`429`, timeouts, truncated JSON), `TestConcurrency.inOrder`, and multi-pod `{ instances: 2 }` leases | **`[vcr.stale-cassette]`** (`promptHash` + `schemaHash`) triggers [Loop 2 PR Smoke Gate](/guides/evaluation-and-profiles/) whenever a prompt or DTO schema changes |

---

## Complete example: `testWith(Application)` and `testUnit`

`testWith(Application)` boots your real `@Application` container and infrastructure in each test while scripting model turns via `mockModel`, action calls via `mockAction`, tool failures via `mockTool`, and service methods via `mockService`:

<!-- snippet-context
import { Tool, WorkflowFinish, WorkflowStart } from "@agboss/core";
import { WorkflowFinishTextDto, WorkflowStartTextDto } from "@agboss/core/dto";
@Tool({ name: "lookup_order", description: "Looks up order", effect: "at-least-once", reason: "the service takes the call's idempotency key, so a repeat is one effect", input: WorkflowStartTextDto, output: WorkflowFinishTextDto })
export class LookupOrderTool {
  execute({ text }: WorkflowStartTextDto): Promise<WorkflowFinishTextDto> { return Promise.resolve({ text }); }
}
@WorkflowStart({ name: "support-workflow-start", description: "Start", input: WorkflowStartTextDto })
export class SupportWorkflowStart {}
@WorkflowFinish({ name: "support-workflow-finish", description: "Finish", output: WorkflowFinishTextDto })
export class SupportWorkflowFinish {}
// @snippet
-->
```ts title="src/support.workflow.ts" file=src/support.workflow.ts
import { Agent, Workflow, onStart, inline, Ttl } from "@agboss/core";

@Agent({
  name: "support-agent",
  description: "Answers support questions using LookupOrderTool",
  model: "moonshotai/kimi-k2.6",
  prompt: inline("Look up the order and answer the customer."),
  tools: [LookupOrderTool],
})
export class SupportAgent {}

@Workflow({
  name: "support-workflow",
  version: "1.0.0",
  historyTtl: Ttl.Forever,
  flow: [
    onStart(SupportWorkflowStart)
      .toAgent(SupportAgent)
      .toFinish(SupportWorkflowFinish),
  ],
})
export class SupportWorkflow {}
```

<!-- snippet-context
import { Injectable, type JudgeHandler, type JudgeInput, type JudgeVerdict, inline } from "@agboss/core";
import { PlainTextDto, Text } from "@agboss/core/dto";
export class ChangesRequestedDto {
  @Text({ prompt: "what to change" })
  notes!: string;
}
export class DraftApprovedDto {}
declare class OfferApplication {}
declare class OfferWorkflowStart {}
declare class ReviewerAgent {}
declare class EditorAgent {}
declare class SendOfferAction {}
declare class SearchJobsTool {
  execute(input: { readonly query: string }): Promise<{ readonly jobs: string }>;
}
declare class GroundedJudge implements JudgeHandler<PlainTextDto> {
  judge(input: JudgeInput<PlainTextDto>): Promise<JudgeVerdict>;
}
@Injectable()
export class JobBoardService {
  search(query: string): Promise<readonly string[]> {
    return Promise.resolve([query]);
  }
}
@Injectable()
export class FakeJobBoardService extends JobBoardService {}
declare const shortlist: never;
-->
```ts title="test/support.workflow.test.ts"
import { expect, it } from "vitest";
import {
  decideWith,
  replyWith,
  testUnit,
  testWith,
  waitFor,
} from "@agboss/core/testing";
import { seconds, usd } from "@agboss/core/units";

const test = testWith(OfferApplication);

test("reviewer asks for changes, then approves", async ({
  app,
  mockModel,
  mockAction,
}) => {
  mockModel(ReviewerAgent)
    .when({ draft: { text: "v1" } })
    .thenReturn(replyWith(ChangesRequestedDto, { notes: "shorter" }));
  mockModel(ReviewerAgent)
    .when({ draft: { text: "v2" } })
    .thenReturn(
      waitFor(seconds(1)),
      replyWith(DraftApprovedDto, {}, { cost: usd(0.01) }),
    );
  mockModel(EditorAgent).thenReturn(replyWith("v2"));

  await app.execute(OfferWorkflowStart, shortlist);

  expect(mockModel(ReviewerAgent)).toHaveBeenCalledTimes(2);
  expect(mockModel(ReviewerAgent)).toHaveReturned(ChangesRequestedDto, {
    notes: "shorter",
  });
  expect(mockAction(SendOfferAction)).toHaveBeenCalledWith({
    draft: { text: "v2" },
  });
});

it("searches the board it is given in isolation", async () => {
  const runSearch = testUnit(SearchJobsTool, { services: [FakeJobBoardService] }); // a class that extends the real one

  const { output, spend } = await runSearch(
    { query: "TS" },
    { timeout: seconds(1) },
  );

  expect(output.jobs).toContain("TS");
  expect(spend.totalUsd).toBe(0);
});

it("a grounded reply passes the decision judge", async () => {
  const runJudge = testUnit(GroundedJudge, {
    model: decideWith({ grounded: 0.9 }),
  });

  const answer = { text: "Acme hires TS engineers [acme.example]" };
  const { output } = await runJudge({
    variant: PlainTextDto,
    output: answer,
    task: "Find TS jobs",
    attempt: 0,
  });

  expect(output.passed).toBe(true);
});
```

---

## How should I test an AGBoss application?

1. **Test your graph code in `npm test`, and test prompt behavior in Evals:**
   A scripted `mockModel(Agent)` reply proves that **your workflow graph, DTO contracts, error edges, and compensators** behave deterministically given any sequence of model decisions. Never assert what a real LLM "would answer" inside a unit test; instead, assert what your step **sent** to the model (`mockModel(Agent).requests`, `toHaveBeenAskedWith`) and use [Evals & signed baselines](/guides/evaluation-and-profiles/) (`agboss eval run`) to evaluate prompt changes on real models.
2. **Deterministic parallel ordering (`TestConcurrency`):**
   Parallel branches (`.inParallel([…])`, `.forEachItem(…)`) run one at a time in declaration order by default (`TestConcurrency.Sequential`). To reproduce a specific parallel race or quorum arrival order without flaky `setTimeout` sleeps, pass `concurrency: TestConcurrency.inOrder([step(FastAgent), step(SlowAgent)])` to `testWith`.
3. **Zero wall-clock waits (`VirtualClock`):**
   Every timeout (`seconds(10)`), quorum `deadline`, retry backoff, and 30-second execution lease runs on the test's shared `clock` (`VirtualClock`). Calling `await clock.advance(seconds(31))` lets started steps reach their next wait point and advances virtual time instantaneously.
4. **Multi-instance cluster testing (`{ instances: 2 }`):**
   Passing `testWith(App, { instances: 2 })` boots two independent application containers (`apps[0]` and `apps[1]`) sharing the same stores and `VirtualClock` so you can test cross-pod `app.resume()`, `app.cancel()`, and 30-second lease recovery in milliseconds.

---

## The unit runners in `@agboss/core/testing`

When testing a single component's logic — such as a PII policy, a tool interceptor, a custom compaction handler, or an arbiter's quorum voting — use `testUnit(Component)`. One runner serves every kind below: it builds the component's own container (its `deps`, `services` — fake classes that `extends` the real ones or name a port with `injectAs` —, `provide(TOKEN, value)`, `env: configureEnv(...)` overrides), runs every call in the frame of its step, and returns `{ output, spend }`; `run.clock` is its `VirtualClock`. `testDto(Dto)` gives `{ validate, mask, jsonSchema }` and `testService(Class)` runs a multi-method service:

| Unit Runner | Target Component | What It Validates |
| :--- | :--- | :--- |
| `testUnit(ToolClass, opts?)` | [`@Tool`](/reference/tool/) | Input/output DTO validation, `deps` injection, timeouts (`clock.advance`), and `execute(input)` result |
| `testUnit(InterceptorClass, opts?)` | [`@ToolInterceptor`](/reference/tool-interceptor/) | `beforeToolCall(ToolClass, input)` (a `ToolCallDecision`) and `afterToolCall(ToolClass, input, output)` DTO-validated transformation of the `@BeforeTool` / `@AfterTool` hooks |
| `testUnit(ActionClass, opts?)` | [`@Action`](/reference/action/) | Deterministic step logic, `SpendRecorder` entries, and `execute(input)` output |
| `testUnit(RouterClass, opts?)` | [`@Router`](/reference/router/) | Model or code route selection (a model router with `routeTo`, a code router by its `route()`) |
| `testUnit(ArbiterClass, opts?)` | [`@Arbiter`](/reference/arbiter/) | Quorum answer acceptance across `@Arbitrate(Agent)` or `decideWith` model criteria |
| `testUnit(RagClass, opts?)` | [`@Rag`](/reference/rag/) | `retrieve(query, { topK })` results and reported `rag:<name>` spend; `{ documents }` swaps the read for an in-memory index of the documents you list |
| `testUnit(JudgeClass, opts?)` | [`@Judge`](/reference/judge/) | Quality gate `judge({ output, variant, task, attempt, toolCalls })` with `decideWith`, `replyWith`, or code logic |
| `testUnit(MemoryClass, opts?)` | [`@Memory`](/reference/memory/) | Single-step memory compaction (`CompactionInput` $\to$ `{ summaries, requests }`) across `SummaryQueue`, `SingleSummary`, or a `compact()` of your own, verifying that critical constraints are passed and preserved |
| `testUnit(Policies, opts?)` | [`@PiiPolicy`](/reference/pii-policy/) | Assembly rule checks, `mask(text)` token generation, and `reveal(text)` restoration |
| `testUnit(GuardrailClass, opts?)` | [`@InputGuardrail` / `@OutputGuardrail`](/reference/guardrail/) | Pre-model and post-model safety refusal checks (a model guardrail with `decideWith`, a code guardrail by its `check(content)`) |

### One agent without a workflow: `testAgent(Agent)`

`testAgent(Agent, options?)` runs one `@Agent` on its own at `$0`. You write no `@Workflow` or `@Application`: the test assembles a workflow of one agent around it, with the services its tools, judges and guardrails reach through `deps` and budgets far above what a scripted test spends. Naming `{ workflow: DeskWorkflow }` runs the agent as that workflow configures it.

```ts no-check: DeskAgent, LookupTool and the other classes are the project's own
const agent = await testAgent(DeskAgent, { components: [DeskModelProvider], modelProvider: DeskModelProvider });
agent.mockModel().thenReturn(callTool(LookupTool, { orderId: "9" }), replyWith(DeskAnswerDto, { text: "It arrived broken." }));

const run = await agent.run("Where is order 9?", { tenant: { tenantId: "acme" } });

expect(run.answer).toMatchObject({ text: "It arrived broken." });
expect(run.toolCalls).toHaveLength(1);
```

`await agent(input)` is the reply, `agent.run(input)` an `AgentRun` (`answer`, `toolCalls`, `judgeVerdicts`, `spend`), and `agent.renderPrompt(input)` shows what the model reads before its first turn.

### Retrieval: `testUnit(Rag, { documents })` and `toMatchRetrieval`

A knowledge base is tested without an index service: `testUnit(Rag, { documents: [{ id, source, text }] })` replaces its read with an in-memory SQLite FTS5 index of the documents (the real chunking and BM25 ranking), while the reranker, scope rules and spend stay the pipeline's. State what the retrieval must show with the matcher `toMatchRetrieval({ requiredDocIds?, requiredSources?, forbiddenDocIds?, minRecallAtK?, k? })`; an eval case's `retrieval` field takes the same contract, so a unit test and an `@EvalSuite` case judge a search the same way.

```ts no-check: HandbookRag is the project's own @Rag
const runSearch = testUnit(HandbookRag, {
  documents: [
    { id: "leave-1", source: "leave.md", text: "Employees get 25 days of paid leave." },
    { id: "pay-1", source: "pay.md", text: "Salary is paid on the 25th." },
  ],
});

const result = await runSearch("how many days of leave", { topK: 3 });

expect(result).toMatchRetrieval({ requiredDocIds: ["leave-1"], forbiddenDocIds: ["pay-1"], k: 1 });
```

---

## Tool-Call Trajectories (`ToolCallRecord`), Order-Independent Matchers & Silent Failure Detection

### Why you should never test a rigid sequence of tool calls

In an agentic tool loop, an LLM often has two or more independent lookup tools (for example, `GetOrderTool` and `CheckPolicyTool`). Whether the model calls `GetOrderTool` before `CheckPolicyTool`, calls `CheckPolicyTool` first, or calls both in the same turn is an irrelevant execution detail. Asserting `calls[0] === "get_order" && calls[1] === "check_policy"` creates brittle tests that break whenever a model update reorders independent lookups.

Instead, AGBoss verifies **trajectory invariants** over sets and argument predicates:

- **`expect(result).toHaveCalledTools([GetOrderTool, CheckPolicyTool])`:** Verifies the **required tool set** — every listed tool was called at least once, regardless of call order.
- **`expect(result).not.toHaveCalledTools([DeleteOrderTool])`:** Verifies the **forbidden tool set** — none of the listed tools were invoked at any point in the execution.
- **`expect(result).toHaveToolCallMatching(GetOrderTool, (input) => input.orderId === "555")`:** Verifies **argument invariants** (accepts either a predicate `(input) => boolean` or a partial object `{ orderId: "555" }`).
- **`StepRecord.toolCalls` & `JudgeInput.toolCalls` (`ReadonlyArray<ToolCallRecord>`):** Every `ExecutionOutput`, `StepRecord`, and `JudgeInput<TReply>` carries the full `readonly toolCalls: readonly ToolCallRecord[]` trajectory (narrowable by tool via `toolCallsOf(GetOrderTool, input.toolCalls)`). This allows a `@Judge` to catch **"silent failures"** inside the agent loop — such as an agent calling `GetOrderTool` on another customer's order (`orderId: "999"`), reading their private data into context, and then answering the current customer (`orderId: "555"`) politely.

---

## Chaos & Invalid-Turn Scripting (`callToolWithInvalidArguments`, `replyWithInvalidAnswer`, `ModelFailure`)

Real language models occasionally emit malformed JSON, truncated tool arguments, schema-violating answers, or HTTP `429` / timeout failures. `@agboss/core/testing` lets you script these exact faults in `Loop 1` (`$0`) to prove your harness self-corrects:

- **`callToolWithInvalidArguments(ToolClass, invalidFields)`:** Scripts a tool call whose arguments violate the tool's input `@Dto` (`ToolCallStatus.InvalidArguments`), verifying that the agent loop feeds the validation error back to the model and succeeds on the next turn.
- **`callToolWithTruncatedArguments(ToolClass, partialArgs)`:** Simulates a tool call cut off mid-stream (`maxOutputTokens` truncation) so you can verify retry recovery.
- **`replyWithInvalidAnswer(DtoClass, invalidFields)`:** Scripts an invalid structured final answer, incrementing `step.validationAttempts` on the `StepRecord` and throwing `StepError.AgentAnswerInvalid` once retries are exhausted.
- **`failWith(ModelFailure.RateLimited)` / `Timeout` / `ServerError` / `NetworkError`:** Simulates transport-level provider failures to test retry backoff on `VirtualClock` and `.onError()` workflow recovery edges.
- **`a2aServer({ endpoint, authenticator })`:** Boots an in-process loopback HTTP server for your `@Application` inside `testWith` so you can test `A2AClient` calls, `authenticator` `401`/`403` rejections (`A2AError.CallerRejected`, where `code` is `"a2a.caller-rejected"` and `wireCode` holds the server's code `"a2a.caller-unauthenticated"` or `"a2a.caller-forbidden"`), and signed `MeshEnvelope` propagation without opening external sockets.
- **Multi-instance tests (`testWith(App, { instances: 2 })`, `#458`):** When `instances: 2` is passed, `testWith` shares the default `InMemory*` stores and `VirtualClock` across all instances automatically. If your application lists `Sqlite*` stores, note that a SQLite `path` of `":memory:"` opens a **separate** in-memory database per instance connection; to test multiple instances sharing one SQLite database, override the `defineEnv` value the driver's `path` reads with a temporary file path (`mkdtempSync`): `testWith(App, { instances: 2, env: configureEnv(appEnv, { dbPath }) })`.

<!-- snippet-context
import { DecidedBy, Judge, JudgeVerdict, Tool, ToolCallStatus, toolCallsOf, type JudgeHandler, type JudgeInput, inline } from "@agboss/core";
import { Text } from "@agboss/core/dto";
export class OrderIdDto {
  @Text({ prompt: "Order ID" })
  orderId!: string;
}
@Tool({ name: "get-order-tool", description: "Gets order", effect: "at-least-once", reason: "the service takes the call's idempotency key, so a repeat is one effect", input: OrderIdDto, output: OrderIdDto })
export class GetOrderTool {
  execute(input: OrderIdDto): Promise<OrderIdDto> { return Promise.resolve(input); }
}
@Tool({ name: "check-policy-tool", description: "Checks policy", effect: "read-only", input: OrderIdDto, output: OrderIdDto })
export class CheckPolicyTool {
  execute(input: OrderIdDto): Promise<OrderIdDto> { return Promise.resolve(input); }
}
@Tool({ name: "delete-order-tool", description: "Deletes order", effect: "at-least-once", reason: "the service takes the call's idempotency key, so a repeat is one effect", input: OrderIdDto, output: OrderIdDto })
export class DeleteOrderTool {
  execute(input: OrderIdDto): Promise<OrderIdDto> { return Promise.resolve(input); }
}
declare class SupportTestApp {}
declare class OrderSupportStart {}
declare class OrderSupportAgent {}
declare const orderStartInput: never;
-->
```ts title="test/trajectory-and-chaos.test.ts"
import { expect } from "vitest";
import {
  callTool,
  callToolWithInvalidArguments,
  replyWith,
  replyWithInvalidAnswer,
  testWith,
} from "@agboss/core/testing";

// Code @Judge inspecting JudgeInput.toolCalls to catch silent cross-order reads:
@Judge({
  name: "no-cross-order-read-judge",
  description: "Fails if the agent inspected any order other than 555 during its tool loop",
  output: OrderIdDto,
})
export class NoCrossOrderReadJudge implements JudgeHandler<OrderIdDto> {
  judge(input: JudgeInput<OrderIdDto>): Promise<JudgeVerdict> {
    const orderCalls = toolCallsOf(GetOrderTool, input.toolCalls);
    const leaked = orderCalls.some(
      (call) => call.status === ToolCallStatus.Succeeded && call.input.orderId !== "555",
    );
    return Promise.resolve(
      leaked
        ? JudgeVerdict.failed("Agent read an unauthorized order ID during tool loop.")
        : JudgeVerdict.passed(),
    );
  }
}

const test = testWith(SupportTestApp);

test("verifies trajectory invariants and self-correction after invalid tool args & answer", async ({
  app,
  mockModel,
}) => {
  mockModel(OrderSupportAgent).thenReturn(
    callToolWithInvalidArguments(GetOrderTool, { orderId: 12345 }),
    callTool(CheckPolicyTool, { orderId: "555" }),
    callTool(GetOrderTool, { orderId: "555" }),
    replyWithInvalidAnswer(OrderIdDto, { orderId: null }),
    replyWith(OrderIdDto, { orderId: "555" }),
  );

  const result = await app.execute(OrderSupportStart, orderStartInput);

  expect(result).toHaveCalledTools([GetOrderTool, CheckPolicyTool]);
  expect(result).not.toHaveCalledTools([DeleteOrderTool]);
  expect(result).toHaveToolCallMatching(GetOrderTool, (input) => input.orderId === "555");
});
```

---

## Recorded VCR Cassettes & Stale-Cassette Guard (`[vcr.stale-cassette]`)

Between scripted unit tests and live evaluation sits **VCR recording**: `testWith(Application, { vcr: { cassetteName: "onboarding", mode: process.env.CI ? VcrMode.Replay : VcrMode.Auto } })` records real model calls once to `__snapshots__/onboarding.cassette.json` and replays them deterministically in milliseconds in CI (`VcrMode.Replay`).

Each recorded cassette (version 2) embeds the component's **`promptHash`** and **`schemaHash`**. If an engineer or coding agent edits an `@Agent`'s prompt or changes a `@Dto` / `@Tool` schema:

1. **`agboss gate check <trigger>` (with `cassettes: {}` in `gates.yaml`, or `--cassettes`) and `VcrMode.Replay` (in Loop 1)** fail immediately with `StaleCassetteError` (**`[vcr.stale-cassette]`**, reporting `CassetteChange.Prompt`, `Schema`, or `Removed`) instead of silently passing against an outdated prompt snapshot.
2. **Surgical re-recording (`record-stale`):** Run `AGBOSS_VCR_MODE=record-stale npm test` to replay all unchanged steps from the cassette while re-recording **only** the components whose `promptHash` or `schemaHash` changed, then trigger [Loop 2 (`agboss eval run`)](/guides/evaluation-and-profiles/) to verify the updated behavior.

---

## How should the `tests/` directory be laid out? (mirroring `src/`)

All 7 reference applications in **[`agbossjs/agboss-examples`](https://github.com/agbossjs/agboss-examples)** (`01-hello-agboss` through `07-langgraph-migration`) organize `tests/` as a 1-to-1 mirror of `src/` (`tests/services/`, `tests/tools/`, `tests/actions/`, `tests/routers/`, `tests/guardrails/`, `tests/interceptors/`, `tests/http/`, `tests/workflows/<name>/`). Inspect [`01-hello-agboss`](https://github.com/agbossjs/agboss-examples/tree/main/01-hello-agboss) and [`03-support-refund-desk`](https://github.com/agbossjs/agboss-examples/tree/main/03-support-refund-desk) for complete unit runner and `testWith` suites (see [7 Verified Examples](/examples/verified-examples/)).
