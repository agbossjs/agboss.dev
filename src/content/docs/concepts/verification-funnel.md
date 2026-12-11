---
title: The 5-Loop Verification Funnel & Production Feedback Loops
description: "How AGBoss structures agent verification as a 5-loop cost and determinism funnel — from $0 static agboss check and VCR unit tests to a verified Judge Gate and signed @EvalSuite baselines."
---

**AGBoss** (**Agent Graph Builder Open Source System**) replaces the traditional `Unit -> Integration -> E2E` testing pyramid with a **5-loop cost and determinism verification funnel** closed by **two production feedback loops**. In classical software engineering, every function is deterministic (`f(x) = y`); in a multi-agent system, an LLM node costs money, takes seconds, and exhibits variance even at `temperature: 0`. AGBoss therefore enforces one foundational rule across [`agboss check`](/cli/), `@agboss/core/testing`, and `@agboss/core/eval`: **never verify with a paid language model what can be proven by the compiler or checked by deterministic TypeScript; and when you invoke a model, check $0 trajectory invariants and code judges first before calling a calibrated LLM judge.**

---

## Complete example: Fail-Fast Cascade from `$0` code guards to calibrated `@Judge`

Before looking at each axis of the funnel, here is how Loops 0, 1, and 2 work together in code — combining a deterministic [`@Tool`](/reference/tool/), a deterministic `$0` [`@Judge`](/reference/judge/) (`CitationFormatJudge`, `0ms`), a calibrated model `@Judge` (`RefundPolicyGroundedJudge`), and a `testWith(Application)` + `testUnit` verification suite:

```ts title="src/funnel/refund.dto.ts" file=src/funnel/refund.dto.ts
import { Integer, Text } from "@agboss/core/dto";

export class RefundTaskDto {
  @Text({ prompt: "Order ID and customer refund request" })
  request!: string;
}

export class RefundToolInputDto {
  @Text({ prompt: "Order ID starting with ORD-" })
  orderId!: string;

  @Integer({ prompt: "Refund amount in cents" })
  amountCents!: number;
}

export class RefundReplyDto {
  @Text({ prompt: "Refund confirmation citing [ORD-id]" })
  confirmation!: string;
}
```

```ts title="src/funnel/refund-providers.ts" file=src/funnel/refund-providers.ts
import { secret } from "@agboss/core";
import { DecisionsDriver, ModelCost, ModelProvider, OpenRouterDriver } from "@agboss/core/models";
import { minutes, seconds } from "@agboss/core/units";

// there is no built-in provider: the application names the providers that serve its models
@ModelProvider({
  name: "openrouter-model-provider",
  description: "OpenRouter chat models",
  driver: OpenRouterDriver({ apiKey: secret("OPENROUTER_API_KEY") }),
  timeout: minutes(2),
  maxStreamDuration: minutes(5),
  cost: ModelCost.fromResponse(),
})
export class OpenRouterModelProvider {}

@ModelProvider({
  name: "decisions-model-provider",
  description: "Decision models on OpenRouter's Decisions API",
  driver: DecisionsDriver({ baseUrl: "https://openrouter.ai/api/v1", apiKey: secret("OPENROUTER_API_KEY") }),
  timeout: seconds(30),
  cost: ModelCost.fromResponse(),
})
export class DecisionsModelProvider {}
```

```ts title="src/funnel/refund-verification.components.ts" file=src/funnel/refund-verification.components.ts
import {
  Agent,
  Application,
  Budget,
  BudgetPeriod,
  BudgetScope,
  Tool,
  Workflow,
  WorkflowFinish,
  WorkflowStart,
  onStart,
  type BudgetHandler,
  inline,
  Ttl,
} from "@agboss/core";
import { usd, type Usd } from "@agboss/core/units";
import { OpenRouterModelProvider, DecisionsModelProvider } from "./refund-providers.js";
import { RefundReplyDto, RefundTaskDto, RefundToolInputDto } from "./refund.dto.js";
import { CitationFormatJudge, RefundPolicyGroundedJudge } from "./refund-judges.js";

@Tool({
  name: "issue-refund-tool",
  description: "Issues a refund for an order",
  effect: "at-least-once",
  reason: "the service takes the call's idempotency key, so a repeat is one effect",
  input: RefundToolInputDto,
  output: RefundReplyDto,
})
export class IssueRefundTool {
  execute(input: RefundToolInputDto): RefundReplyDto {
    return { confirmation: `Refunded ${String(input.amountCents)} cents for [${input.orderId}]` };
  }
}

@WorkflowStart({ name: "refund-workflow-start", description: "Start", input: RefundTaskDto })
export class RefundWorkflowStart {}

@WorkflowFinish({ name: "refund-workflow-finish", description: "Finish", output: RefundReplyDto })
export class RefundWorkflowFinish {}

@Agent({
  name: "refund-specialist-agent",
  description: "Processes customer refunds using IssueRefundTool",
  model: "moonshotai/kimi-k2.6",
  prompt: inline("Call issue_refund and confirm with [ORD-id]."),
  input: { task: RefundTaskDto },
  output: RefundReplyDto,
  tools: [IssueRefundTool],
  judges: [CitationFormatJudge, RefundPolicyGroundedJudge],
  executionLimits: { maxRetries: 1 },
})
export class RefundSpecialistAgent {}

@Workflow({
  name: "refund-verification-workflow",
  version: "1.0.0",
  historyTtl: Ttl.Forever,
  flow: [
    onStart(RefundWorkflowStart)
      .toAgent(RefundSpecialistAgent)
      .toFinish(RefundWorkflowFinish),
  ],
})
export class RefundVerificationWorkflow {}

@Budget({ name: "funnel-app-budget", scope: BudgetScope.Application, period: BudgetPeriod.Day })
export class FunnelAppBudget implements BudgetHandler { maxSpend(): Usd { return usd(50); } }
@Budget({ name: "funnel-tenant-budget", scope: BudgetScope.Tenant, period: BudgetPeriod.Day })
export class FunnelTenantBudget implements BudgetHandler { maxSpend(): Usd { return usd(5); } }
@Budget({ name: "funnel-exec-budget", scope: BudgetScope.Execution })
export class FunnelExecBudget implements BudgetHandler { maxSpend(): Usd { return usd(0.5); } }

@Application({
  name: "refund-verification-application",
  version: "1.0.0",
  defaults: { models: { maxTokens: 4096 } },
  workflows: [RefundVerificationWorkflow],
  modelProvider: OpenRouterModelProvider,
  providers: [OpenRouterModelProvider, DecisionsModelProvider],
  budgets: [FunnelAppBudget, FunnelTenantBudget, FunnelExecBudget],
})
export class RefundVerificationApplication {}
```

```ts title="src/funnel/refund-judges.ts" file=src/funnel/refund-judges.ts
import { Decision, Judge, JudgeDecisionModel, JudgeVerdict, type JudgeHandler, type JudgeInput } from "@agboss/core";
import { seconds } from "@agboss/core/units";
import { DecisionsModelProvider } from "./refund-providers.js";
import { RefundReplyDto } from "./refund.dto.js";

// Cascade Step 1 ($0, 0ms): a code @Judge (no judge model in deps) runs BEFORE any paid LLM judge
@Judge({
  name: "citation-format-judge",
  description: "Verifies deterministically that confirmation contains an [ORD-...] citation",
  output: RefundReplyDto,
  timeout: seconds(5), // code a judge runs is bounded: its own timeout, else defaults.actions.timeout
})
export class CitationFormatJudge implements JudgeHandler<RefundReplyDto> {
  judge(input: JudgeInput<RefundReplyDto>): JudgeVerdict {
    return /\[ORD-\d+\]/.test(input.output.confirmation)
      ? JudgeVerdict.passed()
      : JudgeVerdict.failed("Confirmation must cite [ORD-<digits>].");
  }
}

// Cascade Step 2 (Paid Decision Model): Runs only after $0 code invariants pass
@Judge({
  name: "refund-policy-grounded-judge",
  description: "Evaluates whether the refund explanation matches tool evidence",
  maxModelCalls: 2, // the model calls one judge() may make
  timeout: seconds(30),
  model: "typesafe/jev-1.13",
  modelProvider: DecisionsModelProvider,
  output: RefundReplyDto,
  deps: [JudgeDecisionModel],
})
export class RefundPolicyGroundedJudge implements JudgeHandler<RefundReplyDto> {
  constructor(private readonly judgeModel: JudgeDecisionModel) {}

  async judge(input: JudgeInput<RefundReplyDto>): Promise<JudgeVerdict> {
    const res = await this.judgeModel.decide({
      state: { task: input.task, confirmation: input.output.confirmation },
      questions: {
        grounded: Decision.boolean("Does the confirmation match the issue_refund tool output?"),
      },
    });
    return res.grounded.probability >= 0.85
      ? JudgeVerdict.passed({ metrics: { grounded: res.grounded.probability } })
      : JudgeVerdict.failed("Confirmation does not match tool output.");
  }
}
```

```ts title="test/refund-verification.funnel.test.ts" file=test/refund-verification.funnel.test.ts
import { expect } from "vitest";
import { decideWith, replyWith, testUnit, testWith } from "@agboss/core/testing";
import {
  IssueRefundTool,
  RefundSpecialistAgent,
  RefundVerificationApplication,
  RefundWorkflowStart,
} from "../src/funnel/refund-verification.components.js";
import { RefundReplyDto } from "../src/funnel/refund.dto.js";
import { CitationFormatJudge, RefundPolicyGroundedJudge } from "../src/funnel/refund-judges.js";

const test = testWith(RefundVerificationApplication);

test("runs $0 unit tests and cascading judges in Loop 1", async ({
  app,
  mockModel,
}) => {
  // 1. Isolated unit tests ($0, 1ms):
  const runTool = testUnit(IssueRefundTool);
  const toolRes = await runTool({ orderId: "ORD-101", amountCents: 2500 });
  expect(toolRes.output.confirmation).toContain("[ORD-101]");

  const runFormatJudge = testUnit(CitationFormatJudge);
  const badFormat = await runFormatJudge({
    variant: RefundReplyDto,
    output: { confirmation: "Refunded without order tag" },
    task: "Refund order ORD-101",
    attempt: 0,
  });
  expect(badFormat.output.passed).toBe(false);

  // 2. Full workflow test with scripted LLM & judge cascade ($0, 2ms):
  mockModel(RefundSpecialistAgent).thenReturn(
    replyWith(RefundReplyDto, { confirmation: "Refunded 2500 cents for [ORD-101]" }),
  );
  mockModel(RefundPolicyGroundedJudge).thenReturn(decideWith({ grounded: 0.96 }));

  const result = await app.execute(RefundWorkflowStart, {
    request: "Refund 2500 cents on ORD-101",
  });
  expect(result.output).toEqual({
    confirmation: "Refunded 2500 cents for [ORD-101]",
  });
});
```

---

## Axis 1: What are the 4 objects of verification in AGBoss?

Every failure in a multi-agent system originates in one of **4 distinct architectural layers** ([7 Architectural Invariants](/concepts/architecture/)). Mixing them into a single undifferentiated test suite makes failures noisy and expensive to debug:

| # | Object of Verification | What Can Go Wrong | Primary AGBoss Primitives |
| :--- | :--- | :--- | :--- |
| **1** | **Topology & Mesh Contracts (`Graph & Mesh Contracts`)** | Missing upstream inputs on a branch, reading a stale draft in a review loop, forgetting a saga compensator, or breaking a schema consumed by a remote server | [`agboss check`](/cli/), `$ agboss check --against`, `.agboss/types.d.ts`, [`Path Scope`](/concepts/path-scope/), [`compensateWith` / `committedBy`](/guides/error-handling-and-rollback/) |
| **2** | **Harness Code (`Harness Code`)** | Bugs in deterministic TypeScript surrounding the model: [`@Action`](/reference/action/), `DecidedBy.Code` [`@Router`](/reference/router/) & code [`@Arbiter`](/reference/arbiter/), [`@Tool`](/reference/tool/), [`@ToolInterceptor`](/reference/tool-interceptor/), code guardrails, [`@PiiPolicy`](/reference/pii-policy/) masking, rate-limit queues, retries, and LIFO rollbacks | [`testUnit` runners](/guides/testing-agents/#the-unit-runners-in-agbosscoretesting), `testWith(App)`, `mockModel`, `TestConcurrency.inOrder`, `VirtualClock`, `instances: 2` |
| **3** | **Model & Tool Trajectory (`Model & Trajectory`)** | The model misunderstands the prompt, skips `requiredTools`, calls `forbiddenTools`, passes another tenant's ID in tool arguments, or hallucinates an ungrounded answer | `toHaveCalledTools`, `toHaveToolCallMatching`, `toolInvariant`, [`@Judge`](/reference/judge/), [`@EvalSuite`](/guides/evaluation-and-profiles/) (`pass@k` & `pass^k`) |
| **4** | **Memory & Compaction (`Memory & Compaction`)** | A critical safety constraint disappears after [`@Memory`](/reference/memory/) summarisation, or the agent relies on an outdated fact from an old turn when a `@Tool` or [`@Rag`](/reference/rag/) returns updated rules | `testUnit()`, multi-turn `pastTurn()` + `turn()` in `@EvalSuite`, outdating of stale values |

---

## Axis 2: How does the 5-Loop Cost & Determinism Funnel work?

AGBoss arranges verification into **5 concentric loops** ordered strictly by **speed (`< 1s` $\to$ `24/7`)** and **token cost (`$0` $\to$ `$$`)**:

```mermaid
flowchart TD
    L0["<b>Loop 0: Static Compiler Proof</b><br/><code>agboss check</code> &amp; <code>--against</code> · &lt; 1s · $0 · Every save"]
    L1["<b>Loop 1: Deterministic Harness &amp; Chaos</b><br/><code>npm test</code> (<code>testUnit</code> + <code>testWith</code> + VCR) · ~3s · $0 · Every commit"]
    LOCK["<b>Freshness Lock: <code>[vcr.stale-cassette]</code></b><br/>Compares cassette <code>promptHash</code> &amp; <code>schemaHash</code> against current code (<code>agboss gate check</code>)"]
    L2["<b>Loop 2: Live-Model PR Smoke Gate</b><br/><code>agboss eval run --affected main --tier core</code> · ~1 min · $ · On PR, affected suites only"]
    L3["<b>Loop 3: Nightly Polygon</b><br/><code>agboss eval run --all --mode stability --runs 20 --chaos 0.2 --chaos-seed 42</code> · ~15 min · $$ · Nightly / Pre-release"]
    L4["<b>Loop 4: Production Telemetry &amp; Mesh Hub</b><br/>PII-scrubbed <code>ExecutionRecord</code> → <code>agboss eval ui</code> · 24/7"]

    L0 --> L1 --> LOCK --> L2 --> L3 --> L4
    L4 -. "<b>Loop A: Failure Taxonomy &amp; Judge Calibration</b><br/>Tag failures, verify Cohen's κ ≥ 0.80, promote to draft cases with <code>agboss eval mine-traces --promote-drafts</code>" .-> L2
    L2 -. "<b>Loop B: Progressive Crystallization</b><br/>Move settled routes &amp; tool guards from Loop 2 ($ LLM) back to Loop 1 ($0 Code)" .-> L1
```

| Loop | Command / Stage | Latency | LLM Cost | When It Runs | What It Catches |
| :--- | :--- | :--- | :--- | :--- | :--- |
| **Loop 0** | `agboss check` (`--against`); `agboss gate check` for cassettes | **`< 1s`** | **`$0.00`** | Every file save & first CI step | 100% of graph wiring errors (`[input.missing-on-path]`), stale loop inputs (`[input.outdated-on-path]`), uncompensated sagas (`[flow.uncompensated-action]`), and broken cross-repo MCP/A2A schemas |
| **Loop 1** | [`npm test` (`@agboss/core/testing`)](/guides/testing-agents/) | **`~3s`** | **`$0.00`** | Every commit (live LLM is **never** called) | Logic bugs in every component kind, workflow branching, parallel quorum races (`TestConcurrency.inOrder`), `ModelFailure` retries, 30s lease handoff (`instances: 2`), and VCR schema integration |
| **Loop 2** | [`$ agboss eval run --affected main --tier core`](/guides/evaluation-and-profiles/) | **`~1 min`** | **`$`** | Pull Requests that modify `promptHash`, `schemaHash`, or tools | Prompt regressions on the critical smoke suite (`--runs <k>` trials per case) using the Judge Gate, a Fail-Fast `$0 -> $$$` judge cascade, a signed baseline and `flaky-on-baseline` quarantine |
| **Loop 3** | `$ agboss eval run --all --mode stability --runs 20 --chaos 0.2 --chaos-seed 42` | **`~15 min`** | **`$$`** | Nightly on `main` & before releases / model upgrades | Paraphrase fragility (metamorphic `variants` with a declared `relation`), multi-turn `@Memory` loss, live provider fault recovery (`--chaos`), and silent upstream model quantization drift |
| **Loop 4** | [`ExecutionRecord` $\to$ `$ agboss eval ui`](/guides/observability-and-tracing/) | **`24/7`** | **—** | Continuously on production traffic | Real-world edge cases, new failure modes, `@Judge` rubric drift (`eval calibrate` Cohen's $\kappa$), and candidates for [Progressive Crystallization](/concepts/progressive-crystallization/) |

---

### Loop 0: Static Compiler Proof (`agboss check` + `--against`) — `$0`, `< 1s`

- **When:** On every file save during development and as the very first gate in CI.
- **What it proves:** 100% of graph edge types, [`Path Scope`](/concepts/path-scope/) dominance, review-loop freshness (outdating), saga compensation closure (`[flow.uncompensated-action]`), prompt cache invariance (`[prompt.input-in-instructions]`), and cross-service `@McpServer` / `@A2AAgent` contracts (`$ agboss check --against <snapshots>`, exit `6` on an incompatible neighbour). `agboss check` is the language only: a pure function of the source, the same verdict on every machine. What reads the repository or the process (cassettes, `--models`, signers) is the project gate, `agboss gate check <trigger>` / `agboss gate run <trigger>`.
- **Why it exists:** Eliminates architectural and contract errors before a single unit test or model token is spent.

### Loop 1: Deterministic Harness & Infrastructure Chaos (`npm test`) — `$0`, `~3s`

- **When:** On every commit. **A live LLM is never called in Loop 1.**
- **What runs inside Loop 1:**
  - **[isolated unit runners](/guides/testing-agents/#the-unit-runners-in-agbosscoretesting):** `testUnit(Component)` validates one `@Tool`, `@Action`, `@Router`, `@Arbiter`, `@Rag`, `@Judge`, guardrail, `@ChannelInterpreter`, `@PiiPolicy`, `@Memory` or `@ToolInterceptor` in `1ms`.
  - **Full-graph `testWith(Application)` tests:** Execute complete workflows against scripted `mockModel` replies and recorded VCR cassettes (`VcrMode.Replay`).
  - **Resilience & chaos injection:** Deterministically inject `failWith(ModelFailure.RateLimit)`, `ModelFailure.Timeout`, `ModelFailure.InvalidOutput`, and `ModelFailure.InvalidToolArguments`, control parallel race arrival order via `TestConcurrency.inOrder()`, and verify multi-pod 30-second lease failover (`testWith(App, { instances: 2 })`) on a `VirtualClock`.
- **The Freshness Lock to Loop 2 (`[vcr.stale-cassette]`):**
  Every VCR cassette embeds the `promptHash` and `schemaHash` of the steps it recorded. As long as you only refactor TypeScript services, `@Action` nodes, or DI wiring, your entire test suite runs for `$0` on cassettes. The moment you change a single word in a prompt or a field on a `@Dto`, `[vcr.stale-cassette]` trips (reported by `agboss gate check`) — signaling that the fixture is stale and Loop 2 must run against a live model.

### Loop 2: Live-Model PR Smoke Gate (`npx agboss eval run --affected main --tier core`)

- **When:** On Pull Requests (triggered automatically when `promptHash`, `schemaHash`, or tool bindings change).
- **Why `temperature: 0` still requires `--runs 5` or more (`pass@k` vs `pass^k`):** Modern GPU inference servers use dynamic continuous batching across concurrent requests, and `BF16` / `FP8` matrix reductions are non-associative. As a result, the exact same prompt at `temperature: 0` can take different tool-call trajectories across runs — making single-run (`K=1`) evaluations statistically unreliable. AGBoss measures both **`pass@k`** (passed at least once in $k$ runs — *capability*) and **`pass^k`** (passed all $k$ of $k$ runs — *production reliability*).
- **How Loop 2 maximizes accuracy while minimizing token spend:**
  0. **Judge Gate first (`$`, once per judge surface):** every model `@Judge` of the suite is run on its held-out fixtures (`mustPass`, `mustFail`, `adversarial`) before any agent runs. An unreliable judge stops the run with exit `8` and no agent is blamed.
  1. **Fail-Fast Cascade inside every trial (`$0 -> $$$`, `EvalCascade.StopAtFirstFailure`):**
     - **Step 1 (`$0`, `0ms`):** Verify deterministic trajectory invariants (`checkTrajectory()`) first — were `required` tools called (`toolCall`), were `forbidden` tools avoided, did tool arguments satisfy `toolInvariant` predicates, and did the run stay within its `@Budget`?
     - **Step 2 (`$0`, `0ms`):** Run deterministic code `@Judge` classes (`CitationFormatJudge`, `FairDecisionJudge`).
     - **Step 3 (`$`):** Only if Steps 1 and 2 pass does AGBoss invoke the calibrated LLM `@Judge`, passing it the full `toolCalls` trajectory and final `reply`.
  2. **Multi-trial reliability (`pass^k`) vs the signed baseline (no double spend):**
     - Critical smoke cases (`tier: core`) run $K$ trials each (`--runs`), while `--affected main` runs only the suites a change can have touched.
     - Instead of running every eval twice on every PR (once on `main`, once on the PR branch), the run is compared with the suite's committed baseline (`eval-suites/baselines/<suite>.baseline.json`, written by `--save-baseline` and bound to a signed anchor).
     - If a case had `5/5` (`pass^5 = 1.00`) in the baseline and drops in the PR, CI fails with exit code `5` (a suite that has a baseline is gated by default). If a case already had `0 < pass^k < 1` on `main`, it is automatically quarantined as **`flaky-on-baseline`** (`CaseComparison.FlakyOnBaseline`) so baseline noise never blocks unrelated PRs.
  3. **Artifact output:** Attaches a self-contained single-file `eval-report.html` (`--html`) directly to the Pull Request.

### Loop 3: Nightly Polygon (Regression, `--metamorphic`, Memory Drift & `--chaos`)

- **When:** On a nightly schedule on `main` or before a production release / model migration.
- **What it verifies:**
  - **Full domain benchmark with pinned hosts (`only`, `quantizations`):** Runs 30–50+ real domain cases with strict [`@ModelProvider`](/reference/model-provider/) host and quantization pinning (`quantizations: ["fp8", "bf16"]`, `allowFallbacks: false`) and saves a fresh baseline (`--save-baseline`, refused unless every case passed) for tomorrow's PRs.
  - **Paraphrase invariance (metamorphic `variants`):** Varies the phrasing or language of the user prompt with `variant(input, relation)` (`sameRoute()`, `sameDecision()`, `mustClarify()`, ...) and verifies that each reworded run keeps the relation it declares. `--mode stability` runs the variants.
  - **Multi-turn memory & `@Memory` survival:** Uses `pastTurn()` + `turn()` to verify that (a) critical negative constraints survive `@Memory` summarization, and (b) fresh `@Tool` / `@Rag` evidence overrides outdated facts from earlier turns in the thread.
  - **Live-graph fault injection (`--chaos`):** Injects transient upstream `429`s, network timeouts, and malformed tool JSON mid-run on the live graph to prove retry and `.onError()` resilience under real model nondeterminism.
  - **Silent provider drift detection:** Catches unannounced upstream model weight or quantization changes when `main` code has not changed but nightly `pass^k` drops.

---

## Axis 3: How do the two production feedback loops improve the graph?

The verification pipeline does not end at deployment — Loop 4 (`ExecutionRecord` telemetry) closes **two continuous feedback loops** back into Loops 2 and 1:

### Feedback Loop A: From Production to Draft Cases & `@Judge` Calibration (Failure Taxonomy Loop)

1. **PII-scrubbed production traces:** In production, workflows persist [`ExecutionRecord`](/guides/observability-and-tracing/) (`Turn`) entries into `ExecutionRecordRepository`, already pseudonymized at the boundary by [`@PiiPolicy`](/reference/pii-policy/).
2. **Failure taxonomy tagging in Eval UI / Mesh Hub:** Engineers open `$ agboss eval ui` locally (or the AGBoss Mesh Hub across a fleet), filter failed or high-latency trajectories, and tag root causes with concise taxonomy labels (`wrong-tool`, `forgot-compacted-constraint`, `policy-hallucination`).
3. **Calibrating `@Judge` via Cohen's kappa ($\kappa \ge 0.80$):** On 20–30 real recorded sessions, human domain experts record pass/fail labels (`eval/labels/<suite>.jsonl`) and run `$ agboss eval calibrate --report <run.json>`. AGBoss computes pairwise **Cohen's kappa ($\kappa$)** and a confusion matrix (`TP`, `FP`, `TN`, `FN`) for each `@Judge` (and warns with `[judge.same-model-family]` if the judge shares the agent's model family). If $\kappa < 0.80$, you refine the `@Judge` rubric until automated grading aligns with human judgment.
4. **Promotion to draft cases (`agboss eval mine-traces --promote-drafts`):** Kept executions are mined at `$0` into five buckets (judge-human disagreements, negative feedback, tool-approval declines and edits, incidents, abandoned threads) and written as draft `@EvalSuite` cases. A draft gates nothing until a person reviews and signs it (`agboss eval review`, `agboss eval approve`); then it is a permanent regression guard in Loops 2 and 3.

### Feedback Loop B: Progressive Crystallization (From Loop 2 back to Loop 1)

The relationship between **`pass@k`** (passed at least once in $k$ trials — *capability*) and **`pass^k`** (passed all $k$ of $k$ trials — *production reliability*) tells you exactly how to make the graph faster, cheaper, and more deterministic ([Progressive Crystallization](/concepts/progressive-crystallization/)):

| Observed Eval Signal | What It Means | Architectural Action (Loop 2 $\to$ Loop 1) |
| :--- | :--- | :--- |
| **High `pass@k` (`100%`), Low `pass^k` (`40%`)** | The model *knows how* to solve the task, but slips on 3 of 5 attempts (e.g., calling a `@Tool` with an invalid filter or missing prefix). | Do **not** bloat the system prompt. Add a deterministic [`@ToolInterceptor`](/reference/tool-interceptor/) (`ToolCallDecision.replyToModel`) or a code [`@InputGuardrail`](/reference/guardrail/) that catches the mistake in `0ms` for `$0`. |
| **Stable `pass^k = 100%` across thousands of runs** | `agboss describe --json` + `ExecutionRecord` traces show a `DecidedBy.Model` `@Router` or a model `@Arbiter` making a predictable decision from DTO fields on $>99\%$ of runs. | Crystallize the component from `DecidedBy.Model` to **`DecidedBy.Code`** (or collapse a fixed tool chain into an [`@Action`](/reference/action/)). Its verification permanently moves from paid **Loop 2 (`agboss eval`)** into free, `1ms` **Loop 1 (`npm test`)**. |

---

## Summary in Three Lines

1. **`agboss check` (`--against`)** proves statically in `< 1s` (`$0`) that your graph topology, Path Scope DTOs, saga compensations, and cross-service mesh contracts are sound (see [`02-path-scope-proof`](https://github.com/agbossjs/agboss-examples/tree/main/02-path-scope-proof) and [`06-enterprise-agent-mesh`](https://github.com/agbossjs/agboss-examples/tree/main/06-enterprise-agent-mesh)).
2. **`npm test` (`testWith` + `testUnit` + hash-locked VCR cassettes)** verifies 100% of your TypeScript harness code, chaos recovery, and concurrency deterministically in seconds (`$0`) on every commit, using a symmetric Spring-style `tests/` directory mirroring `src/` (see [`01-hello-agboss`](https://github.com/agbossjs/agboss-examples/tree/main/01-hello-agboss)).
3. **`agboss eval` (`--runs K`, a signed baseline, `eval ui` / Mesh Hub)** measures true model reliability (`pass^k`), verifies the judges first (Judge Gate), blocks regressions against a compact git-diff-friendly baseline, calibrates judges by Cohen's $\kappa$, and pinpoints which stochastic nodes are ready to crystallize into deterministic code (see [`03-support-refund-desk`](https://github.com/agbossjs/agboss-examples/tree/main/03-support-refund-desk)).
