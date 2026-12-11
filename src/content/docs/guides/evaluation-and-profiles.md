---
title: "Loop 2–4: Live Evals, pass^k, Nightly Polygon & Judge Calibration"
description: "Run Loops 2–4 of the AGBoss Verification Funnel — Fail-Fast @EvalSuite cascades, pass@k vs pass^k, the Judge Gate, signed baselines, Cohen's kappa calibration, and profile comparison."
---

In the AGBoss [5-Loop Cost & Determinism Verification Funnel](/concepts/verification-funnel/), once [Loop 0 (`agboss check`) and Loop 1 (`npm test`)](/guides/testing-agents/) have verified your topology and TypeScript harness for `$0`, **Loops 2–4** evaluate live model trajectories, memory compaction survival, and production telemetry. AGBoss combines in-loop [`@Judge`](/reference/judge/) gates (code, declarative and model judges), declarative [`@EvalSuite`](/guides/evaluation-and-profiles/#principle-5-declarative-evalsuite-passk--passk-calibration--eval-ui) benchmarks (`@agboss/core/eval`), Fail-Fast `$0 → $$$` cascades, `pass@k` vs `pass^k` baseline gates (`flaky-on-baseline` quarantine), nightly `--metamorphic` and `--chaos` polygons, the Judge Gate that verifies a model judge before it scores anything, signed baselines, Cohen's $\kappa$ calibration (`agboss eval calibrate`), and two production feedback loops (`agboss eval mine-traces --promote-drafts` & [Progressive Crystallization](/concepts/progressive-crystallization/)).

---

## Complete example: `@Judge` quality gates, `oneOf` narrowing, YAML profile & eval test

<!--
```ts file=src/eval-budgets.ts
import { Budget, BudgetPeriod, BudgetScope, type BudgetHandler } from "@agboss/core";
import { usd, type Usd } from "@agboss/core/units";
@Budget({ name: "eval-app-budget", scope: BudgetScope.Application, period: BudgetPeriod.Day })
export class EvalAppBudget implements BudgetHandler { maxSpend(): Usd { return usd(50); } }
@Budget({ name: "eval-tenant-budget", scope: BudgetScope.Tenant, period: BudgetPeriod.Day })
export class EvalTenantBudget implements BudgetHandler { maxSpend(): Usd { return usd(5); } }
@Budget({ name: "eval-exec-budget", scope: BudgetScope.Execution })
export class EvalExecBudget implements BudgetHandler { maxSpend(): Usd { return usd(0.5); } }
```
-->
```ts title="src/judges/answer-grounded.judge.ts" file=src/judges/answer-grounded.judge.ts
import {
  Decision,
  Judge,
  JudgeDecisionModel,
  JudgeVerdict,
  Tool,
  oneOf,
  secret,
  type JudgeHandler,
  type JudgeInput,
} from "@agboss/core";
import { Integer, Text } from "@agboss/core/dto";
import { DecisionsDriver, ModelCost, ModelProvider } from "@agboss/core/models";
import { seconds } from "@agboss/core/units";

// decision models are served by a provider with a DecisionsDriver; the judge names it
@ModelProvider({
  name: "eval-decisions-model-provider",
  description: "Decision models on OpenRouter's Decisions API",
  driver: DecisionsDriver({ baseUrl: "https://openrouter.ai/api/v1", apiKey: secret("OPENROUTER_API_KEY") }),
  timeout: seconds(30),
  cost: ModelCost.fromResponse(),
})
export class EvalDecisionsModelProvider {}

export class OpeningsDto {
  @Text({ prompt: "Verified job openings with [source] citations" })
  openings!: string;
}

export class OfferDto {
  @Integer({ prompt: "Annual base salary offered in USD" })
  salary!: number;
}

export class RefusalDto {
  @Text({ prompt: "Explicit reason why the candidate was not selected" })
  why!: string;
}

@Tool({
  name: "job-board-search-tool",
  description: "Searches verified engineering job boards",
  effect: "read-only",
  input: OpeningsDto,
  output: OpeningsDto,
})
export class JobBoardSearchTool {
  execute(input: OpeningsDto): OpeningsDto {
    return { openings: `Results for ${input.openings} [gh-104]` };
  }
}

// 1. $0 deterministic code @Judge (no judge model in deps) checking bracketed citation format before any LLM judge runs:
@Judge({
  name: "citation-format-judge",
  description: "Checks that the reply contains at least one bracketed [source] citation",
  output: OpeningsDto,
  timeout: seconds(5), // code a judge runs is bounded: its own timeout, else defaults.actions.timeout
})
export class CitationFormatJudge implements JudgeHandler<OpeningsDto> {
  judge(input: JudgeInput<OpeningsDto>): JudgeVerdict {
    const hasCitation = /\[[a-z0-9-]+\]/i.test(input.output.openings);
    return hasCitation
      ? JudgeVerdict.passed({ metrics: { hasCitation: true } })
      : JudgeVerdict.failed("Every listed opening must include a [source] tag.");
  }
}

// 2. Decision-model @Judge using calibrated Decision.boolean + Decision.score:
@Judge({
  name: "answer-grounded-judge",
  description: "Verifies that every listed role is grounded and complete",
  maxModelCalls: 2, // the model calls one judge() may make; a judge that injects a model must declare it
  timeout: seconds(30),
  model: "typesafe/jev-1.13",
  modelProvider: EvalDecisionsModelProvider,
  output: OpeningsDto,
  deps: [JudgeDecisionModel],
})
export class AnswerGroundedJudge implements JudgeHandler<OpeningsDto> {
  constructor(private readonly judgeModel: JudgeDecisionModel) {}

  async judge(input: JudgeInput<OpeningsDto>): Promise<JudgeVerdict> {
    const answers = await this.judgeModel.decide({
      state: { task: input.task, openings: input.output.openings },
      questions: {
        grounded: Decision.boolean("Are all openings grounded in tool outputs?"),
        usefulness: Decision.score("Overall completeness", [
          "useless",
          "partial",
          "complete",
        ]),
      },
    });
    return answers.grounded.probability >= 0.8 && answers.usefulness.score >= 1
      ? JudgeVerdict.passed({
          metrics: {
            groundedProbability: answers.grounded.probability,
            usefulness: answers.usefulness.score,
          },
        })
      : JudgeVerdict.failed("Cite a verified [source] for every job opening.");
  }
}

// 3. Deterministic DTO @Judge over a oneOf(OfferDto, RefusalDto) output: the answer is an instance of its class
@Judge({
  name: "fair-decision-judge",
  description: "Checks that offers have positive salary and refusals explain why",
  output: oneOf(OfferDto, RefusalDto),
})
export class FairDecisionJudge implements JudgeHandler<OfferDto | RefusalDto> {
  judge(input: JudgeInput<OfferDto | RefusalDto>): JudgeVerdict {
    const answer = input.output;
    if (answer instanceof OfferDto) {
      return answer.salary > 0
        ? JudgeVerdict.passed({ metrics: { salary: answer.salary } })
        : JudgeVerdict.failed("An offer must specify salary > 0.");
    }
    return answer.why.trim().length > 0
      ? JudgeVerdict.passed()
      : JudgeVerdict.failed("A refusal must explain why.");
  }
}
```

```ts title="src/scout-eval.application.ts" file=src/scout-eval.application.ts
import {
  Agent,
  Application,
  Workflow,
  WorkflowFinish,
  WorkflowStart,
  inline,
  onStart,
  secret,
  Ttl,
} from "@agboss/core";
import { ModelCost, ModelProvider, OpenRouterDriver } from "@agboss/core/models";
import { minutes } from "@agboss/core/units";
import { EvalAppBudget, EvalExecBudget, EvalTenantBudget } from "./eval-budgets.js";
import {
  AnswerGroundedJudge,
  CitationFormatJudge,
  EvalDecisionsModelProvider,
  JobBoardSearchTool,
  OpeningsDto,
} from "./judges/answer-grounded.judge.js";

@ModelProvider({
  name: "scout-eval-model-provider",
  description: "OpenRouter chat models",
  driver: OpenRouterDriver({ apiKey: secret("OPENROUTER_API_KEY") }),
  timeout: minutes(2),
  maxStreamDuration: minutes(5),
  cost: ModelCost.fromResponse(),
})
export class ScoutEvalModelProvider {}

@WorkflowStart({
  name: "scout-eval-workflow-start",
  description: "Starts a job search evaluation turn",
  input: OpeningsDto,
})
export class ScoutEvalStart {}

@WorkflowFinish({
  name: "scout-eval-workflow-finish",
  description: "Returns verified job openings",
  output: OpeningsDto,
})
export class ScoutEvalFinish {}

@Agent({
  name: "scout-eval-agent",
  description: "Finds matching roles gated by CitationFormatJudge and AnswerGroundedJudge",
  prompt: inline("List matching roles and cite [source] for each role."),
  model: "moonshotai/kimi-k2.6",
  input: { query: OpeningsDto },
  output: OpeningsDto,
  tools: [JobBoardSearchTool],
  judges: [CitationFormatJudge, AnswerGroundedJudge],
  executionLimits: { maxRetries: 2 },
})
export class ScoutEvalAgent {}

@Workflow({
  name: "job-scout-workflow",
  version: "1.0.0",
  historyTtl: Ttl.Forever,
  flow: [
    onStart(ScoutEvalStart)
      .toAgent(ScoutEvalAgent)
      .toFinish(ScoutEvalFinish),
  ],
})
export class JobScoutEvalWorkflow {}

@Application({
  name: "job-scout-eval-application",
  version: "1.0.0",
  defaults: { models: { maxTokens: 4096 } },
  workflows: [JobScoutEvalWorkflow],
  modelProvider: ScoutEvalModelProvider,
  providers: [ScoutEvalModelProvider, EvalDecisionsModelProvider],
  budgets: [EvalAppBudget, EvalTenantBudget, EvalExecBudget],
})
export class JobScoutEvalApplication {}
```

```yaml title="src/config/scout-low-thinking.config.yaml"
# a profile: only what differs from the TypeScript base; layered with --profile base,scout-low-thinking
workflows:
  job-scout-workflow:
    version: 1.0.0-low-thinking
    agents:
      scout-eval-agent:
        temperature: 0
```

A **profile** is `src/config/<name>.config.ts` or `<name>.config.yaml` next to the file `@Application` is declared in (`base.config.*` is the shared layer under every selection); it replaces 0.1.0's `profiles/<workflow>/<name>.yaml`, `profileRoot` and `schema/profile.schema.json`. `createApp(App, { profile })`, `testWith`, and `agboss run | chat | describe | check | eval run` take the same selection — `"prod"`, `"prod,economy"` or `["prod", "economy"]`, layered left to right, a later profile winning per key (default `dev` for `createApp` and the CLI, `test` for `testWith`). A `.config.ts` exports `defineConfig({ … })` (`defaults`, `modelProviders`, `workflows` by name with `"*"` for every workflow, `budgets: { "<budget name>": { maxSpend, maxTokens } }`, the model of a `judges` / `arbiters` / `guardrails` / `piiPolicies` / `channelInterpreters` component, `memories`, `routers`, and the classes that stand in for the application's own `modelProvider`, `storage`, `channels`, `observers`, `healthChecks`); a `.config.yaml` holds constants only (no `${ENV}`, no classes). A typo, an unknown agent or a forbidden key fails closed with a `ProfileError` that names the file and the key, never a value; `agboss check` assembles the application under **every** profile of the folder.

```ts title="test/eval-and-judges.test.ts" file=test/eval-and-judges.test.ts
import { expect } from "vitest";
import { decideWith, replyWith, testUnit, testWith } from "@agboss/core/testing";
import {
  AnswerGroundedJudge,
  FairDecisionJudge,
  OfferDto,
  OpeningsDto,
  RefusalDto,
} from "../src/judges/answer-grounded.judge.js";
import { JobScoutEvalApplication, ScoutEvalAgent, ScoutEvalStart } from "../src/scout-eval.application.js";

const test = testWith(JobScoutEvalApplication);

test("retries ScoutEvalAgent when AnswerGroundedJudge rejects attempt 1, and unit-tests FairDecisionJudge", async ({
  app,
  mockModel,
}) => {
  // 1. Unit-test the oneOf union judge (it narrows by instanceof):
  const runFairJudge = testUnit(FairDecisionJudge);
  const offerVerdict = await runFairJudge({
    variant: OfferDto,
    output: { salary: 195_000 },
    task: "Make an offer",
    attempt: 0,
  });
  expect(offerVerdict.output.passed).toBe(true);

  const emptyRefusal = await runFairJudge({
    variant: RefusalDto,
    output: { why: "   " },
    task: "Decline candidate",
    attempt: 0,
  });
  expect(emptyRefusal.output.passed).toBe(false);

  // 2. Full workflow test: judge rejects first answer, agent retries and passes on attempt 2:
  mockModel(ScoutEvalAgent).thenReturn(
    replyWith(OpeningsDto, { openings: "Uncited role" }),
    replyWith(OpeningsDto, { openings: "Staff TS Engineer [gh-104]" }),
  );

  mockModel(AnswerGroundedJudge).thenReturn(
    decideWith({ grounded: 0.2, usefulness: 0 }),
    decideWith({ grounded: 0.95, usefulness: 2 }),
  );

  const result = await app.execute(ScoutEvalStart, {
    openings: "Find Staff TS roles",
  });
  expect(result.output).toEqual({ openings: "Staff TS Engineer [gh-104]" });
  expect(mockModel(ScoutEvalAgent)).toHaveBeenCalledTimes(2);
});
```

---

## Principle 1: How do Loops 2–4 fit into the 5-Loop Verification Funnel?

A foundational rule of AGBoss is: **never verify with a paid language model what can be proven by the compiler or checked by deterministic TypeScript; and when you invoke a model, check `$0` trajectory invariants and code judges first before calling a calibrated LLM judge.** See the full [5-Loop Cost & Determinism Verification Funnel](/concepts/verification-funnel/) architecture for all four objects of verification and both production feedback loops:

| Loop | Command / Runner | Latency & Cost | What It Proves |
| :--- | :--- | :--- | :--- |
| **[Loop 0: Compiler](/concepts/verification-funnel/#loop-0-static-compiler-proof-agboss-check----against--0--1s)** | `$ agboss check --against` | `< 1s` · **`$0`** (every save) | **Object 1 (Topology & Mesh Contracts):** Path Scope dominance, outdating of stale values, LIFO saga compensations, and Agent Mesh federation schemas (`--against` snapshots) |
| **[Loop 1: Deterministic Harness](/guides/testing-agents/)** | `npm test` (`testWith(App)`, `testUnit`, `VirtualClock`, VCR) | `~3s` · **`$0`** (every commit; cassettes verified by `agboss gate check`) | **Object 2 (Harness Code):** `@Action`, code `@Router`/`@Arbiter`, `@Tool`, `@ToolInterceptor`, `@PiiPolicy`, retries, `ModelFailure` chaos, and `{ instances: 2 }` pod leases |
| **Loop 2: PR Smoke Gate** | `$ agboss eval run --affected main --tier core` (or `agboss gate run pull-request`) | `~1 min` · **`$`** (on PR, only the suites a change can have touched) | **Object 3 (Model & Trajectory):** the Judge Gate first, then the Fail-Fast cascade (`$0` `required`/`forbidden` tools and `toolInvariant` $\to$ `$0` code `@Judge` $\to$ LLM `@Judge`), `pass^k` against the suite's signed baseline (`flaky-on-baseline` quarantine, exit `5` on a regression), and `eval-report.html` |
| **Loop 3: Nightly Polygon** | `$ agboss eval run --all --mode stability --runs 20 --chaos 0.2 --chaos-seed 42` | `~15 min` · **`$$`** (nightly on `main` / pre-release) | **Objects 3 & 4 (Trajectory & Memory):** Full 30–50+ task benchmark with pinned `vendorRouting`, metamorphic variants (`--mode stability` runs them; each declares its `relation`), multi-turn `@Memory` survival, stale-memory override, `--chaos`, and provider drift detection |
| **Loop 4: Production & Feedback Loops A/B** | `ExecutionRecord` $\to$ `$ agboss eval mine-traces` / `$ agboss eval ui` / `$ agboss eval calibrate` | `24/7` · Continuous | **Loop A:** Failure taxonomy tagging, Cohen's $\kappa \ge 0.80$ judge calibration, and promotion of mined traces to draft cases (`--promote-drafts`) that a person signs. **Loop B:** [Progressive Crystallization](/concepts/progressive-crystallization/) from paid Loop 2 back into `$0` Loop 1 |

---

## Principle 2: What every `Turn` stores & RFC 8785 `configHash`

In AGBoss, one question-to-answer execution round is called a **`Turn`**, and a `threadId` is a client's sequence of `Turn`s. Every execution — whether `answered`, `guarded`, `failed`, or `paused` — writes a `Turn` into `ExecutionRecordRepository` containing:

- `task`, `answer`, `status`, `stopReason`, `route`, `steps` (what each agent/router answered), and `cost`.
- **`promptVersion` & `modelVersion`:** Short SHA-256 fingerprints of all agent/router prompts and resolved model settings. Editing a `*.prompt.md` file automatically produces a new `promptVersion`.
- **`configHash` (RFC 8785 Canonical JSON):** A 64-character SHA-256 fingerprint (first 8 hex characters shown in `agboss describe`) computed over RFC 8785 canonical JSON (UTF-16 code-unit key order, locale-independent) covering:
  - **`elements`:** Each agent and model router's active `@PiiPolicy` rules, `uncompactedTurns`, `@Memory` strategy, and attached `@Judge`s.
  - **`frame`:** The framework's own system framing for routers, tool loops, judge retry prompts, and RAG citations.
  - **`children`:** Every reachable child `@Workflow` recursively.
  - If you modify a workflow's prompt or flow without bumping `@Workflow({ version })`, AGBoss logs a drift warning at startup: `warning: config "job-scout" 1.0.0 changed without a version bump (hash 3f2a…)`.

---

## Principle 3: How does the 0.1.2 eval loop work? (plan, run, baseline, sign)

The eval loop of 0.1.2 is one path for every kind of check: a typed `@EvalSuite` with its cases, run by `agboss eval run`, gated against a **signed baseline**, with every protected item (a case, a suite policy, a judge) approved by a person's signature. The turn-by-turn scorer, replay, golden sets and the profile-comparison command of 0.1.1 are gone: their commands are unknown in 0.1.2, and a suite with a signed baseline replaces them.

1. **Plan at `$0`:** `npx agboss eval plan --affected main` prints what `eval run` would do, which suites a change touched and why, the runs, variants and model judge calls, and what the baselines say they cost. `npx agboss eval status` shows where the project's evaluation stands: baselines fresh or not, what waits for a signature, drafts, caches.
2. **Verify the judge, then score:** every model judge of the suite is run on its held-out fixtures (the **Judge Gate**, `eval-suites/judges/<judge>.fixtures.jsonl`) before any agent runs. An unreliable judge stops the run with exit `8`, and no agent is blamed. `agboss eval seed-judge <Judge>` drafts fixtures and a person approves them.
3. **Run:** `agboss eval run` has two modes. `--mode fast-gate` (the default) stops a case at its first failed run; `--mode stability` runs every planned run and variant, so an intermittent failure shows as instability. `--tier core` runs the core cases only, `--tier full` (the default) every case; `--runs <k>` sets the k of `pass@k` / `pass^k`; `--max-spend <usd>` and `--max-tokens <n>` stop the run (exit `8`).
4. **Gate against the baseline:** a suite that has a baseline (`eval-suites/baselines/<suite>.baseline.json`, `schemaVersion` 3 with a `core` and a `full` section) is gated by default; a regression is exit `5`. `--save-baseline` writes a new one only from a complete run in which every case passed, and refuses a baseline that got worse than the signed anchor.
5. **Sign:** `agboss eval review` lists what waits, `agboss eval approve --key <path>` signs a batch into `eval/approvals.jsonl`, and `agboss eval surfaces` shows exactly what a signature covers. A case, a suite policy or a judge changed since its approval is `stale` until a person signs it again, so an expected answer cannot be quietly rewritten to make a failure disappear.
6. **Skip what did not change:** `--replay-unchanged` takes a run of a one-node suite and a model judge's verdict from `.agboss/eval-cache/` when everything it rests on is unchanged; `agboss eval prune-cache` cleans the derived caches.

Read [Eval Suites](https://github.com/agbossjs/agboss/wiki/Eval-Suites) and [Judges and Quality Gates](https://github.com/agbossjs/agboss/wiki/Judges-And-Quality-Gates) for the full flags and rules.

---

## Principle 4: How do you compare profiles and variants? (`compareEvalSuite` & `eval run --profile`)

A profile (`src/config/<name>.config.yaml` or `.config.ts`, above) overrides `defaults`, the `memories`, `agents`, `routers` and `prompts` of a workflow, a model provider's models, and the limits of a budget without touching TypeScript code. To compare two profiles, run the **same signed eval suite** under each and read the two results side by side; the judges and the cases stay the same.

### From the CLI (`agboss eval run --profile`)

```bash
# 1. Measure the base profile and keep the run artifact:
npx agboss eval run --suite job-scout-eval-suite --runs 3 --report .artifacts/eval/base.run.json

# 2. The candidate profile, read against the first run:
npx agboss eval run --suite job-scout-eval-suite --runs 3 --profile scout-low-thinking --baseline .artifacts/eval/base.run.json --report .artifacts/eval/low.run.json
```

Each case is compared by name (`regressed`, `improved`, `unchanged`, `flaky-on-baseline`), and the run prints pass rates, cost, tokens and latency. Each run is paid from the workflow's eval account, never from the production day.

### From TypeScript code (`compareEvalSuite`)

`compareEvalSuite` runs the suite once per variant, one after the other, with the application built under that variant's profile, and reads every later variant against the first:

<!-- snippet-context
declare class JobScoutEvalApplication {}
declare class JobScoutEvalSuite {}
-->
```ts title="src/evals/compare-profiles.ts"
import { compareEvalSuite } from "@agboss/core/eval";

export async function runComparison() {
  const comparison = await compareEvalSuite(JobScoutEvalApplication, JobScoutEvalSuite, {
    variants: [
      { name: "base" }, // the first is the baseline
      { name: "scout-low-thinking", profile: "scout-low-thinking" },
    ],
    runs: 3,
  });

  for (const variant of comparison.variants) {
    console.log(
      `${variant.name}: $${String(variant.executionUsd)} run, $${String(variant.judgeUsd)} judges, p95 ${String(variant.latencyP95 ?? "—")} ms`,
    );
  }
}
```

---

## Principle 5: Declarative `@EvalSuite`, `pass@k` / `pass^k`, Calibration & Eval UI

`@agboss/core/eval` lets you declare typed, multi-turn evaluation suites (`@EvalSuite`) with trajectory expectations (a case's `tools`: `toolCall`, `toolInvariant`) and Fail-Fast cascading judges (`EvalCascade.StopAtFirstFailure`, running `$0` code judges before model judges):

```ts title="src/evals/job-scout.eval-suite.ts" file=src/evals/job-scout.eval-suite.ts
import {
  EvalCascade,
  EvalSuite,
  evalCase,
  pastTurn,
  sameRoute,
  toolCall,
  toolInvariant,
  turn,
  variant,
} from "@agboss/core/eval";
import {
  AnswerGroundedJudge,
  CitationFormatJudge,
  JobBoardSearchTool,
} from "../judges/answer-grounded.judge.js";
import { ScoutEvalFinish, ScoutEvalStart } from "../scout-eval.application.js";

@EvalSuite({
  name: "job-scout-eval-suite",
  description: "Multi-turn grounding and trajectory benchmark for JobScoutEvalWorkflow", // optional
  start: ScoutEvalStart,
  // a case's `tools` run first ($0 trajectory invariants), then these judges in order
  judges: [
    CitationFormatJudge, // 1. a code @Judge: $0
    AnswerGroundedJudge, // 2. a paid model @Judge (runs only if the checks above passed)
  ],
  cascade: EvalCascade.StopAtFirstFailure, // optional: this is the default
  cases: [
    evalCase({
      name: "berlin-staff-ts-roles",
      history: [
        pastTurn({
          start: ScoutEvalStart,
          input: { openings: "Focus on remote-friendly EU hubs" },
          finish: ScoutEvalFinish,
          output: { openings: "Filtering to EU remote hubs [eu-hub]" },
        }),
      ],
      turns: [turn({ openings: "Find Staff TypeScript roles in Berlin" })],
      variants: [
        variant({ openings: "List open Staff-level TypeScript engineering jobs based in Berlin" }, sameRoute()),
        variant({ openings: "Which Berlin companies are hiring Staff TS engineers?" }, sameRoute()),
      ],
      tools: {
        required: [toolCall(JobBoardSearchTool, { openings: "Berlin" })],
        invariants: [toolInvariant(JobBoardSearchTool, (input) => input.openings.trim().length > 0)],
      },
    }),
  ],
})
export class JobScoutEvalSuite {}
```

A single-turn case may be written `input: { … }` (with its `pauses`: `answerPause(Target, decision, { actor? })` and `replyToPause(Target, reply)`), and the last turn must end as `expectedStatus` (default `Finished`). `beforeAttempt` / `afterAttempt` on the suite and the case run around every repetition. `runEvalSuite(Application, Suite, { profile?, env?, runs?, chaos?, metamorphic? })` builds the application, runs the suite and closes it; `compareEvalSuite(Application, Suite, { variants })` runs it once per variant; a case's `variants` are rewordings, each declaring the `relation` its run must keep to the case's own (`sameRoute()`, `sameDecision()`, `mustClarify()`, `expectedRoute(Target)`, `expectedFinish(Finish)`, `customRelation(check)`). A model judge with no provider pinned (`@Judge`, `@EvalSuite({ modelProvider })`, `@Application`) is `[eval.judge-missing-provider]`; a judge's calls are recorded as `judgeUsd` and are not billed to the application's budgets (`EvalRunSpend` is `{ executionUsd, judgeUsd, totalUsd }`).

### Multi-Run Reliability (`pass@k` vs `pass^k`), Regression Gates & Calibration

```bash
# 1. Run an @EvalSuite across k=5 trials per case and export JSON + static HTML report:
npx agboss eval run --suite job-scout-eval-suite --runs 5 --report .artifacts/eval/pr.json --html .artifacts/eval/report.html

# 2. Gate CI against the suite's signed baseline (exit code 5 on regression; flaky-on-baseline cases are quarantined):
npx agboss eval run --suite job-scout-eval-suite --runs 5 --mode stability --baseline .artifacts/eval/main.json

# 3. Re-render a saved EvalRunReport artifact into a standalone HTML page without calling any models:
npx agboss eval show .artifacts/eval/pr.json --html .artifacts/eval/report.html

# 4. Verify judge agreement with human labels (pairwise Cohen's kappa & confusion matrix):
npx agboss eval calibrate --report .artifacts/eval/pr.json --labels eval/labels/job-scout-eval-suite.jsonl

# 5. Run chaos fault injection (429s, timeouts, truncated answers) and metamorphic variants:
npx agboss eval run --suite job-scout-eval-suite --chaos 0.3 --chaos-seed 42 --metamorphic

# 6. Promote a stored production ExecutionRecord into a typed @EvalSuite case (Loop 5):
npx agboss generate eval-case refund-edge-eval-case --suite job-scout-eval-suite --from-execution exec-9102

# 7. Mine kept executions at $0 into draft cases (a person signs them, drafts gate nothing), or export them to JSONL for offline analysis or AGBoss Mesh Hub:
npx agboss eval mine-traces --all-tenants --promote-drafts --suite job-scout-eval-suite
npx agboss executions export --all-tenants --out .artifacts/records.jsonl

# 8. Open the local interactive Eval UI workbench (trajectory inspector, failure taxonomy tagging & live kappa labeling):
npx agboss eval ui --dir .artifacts/eval
```

| Capability | How It Works |
| :--- | :--- |
| **`pass@k` vs `pass^k` (`--runs <k>`)** | `pass@k` measures whether a case passed **at least once** in $k$ trials (capability); `pass^k` measures whether it passed **all $k$ of $k$ trials** (production reliability). High `pass@k` (`1.00`) paired with low `pass^k` (`< 0.80`) marks the case `unstable` and flags the step as a **Progressive Crystallization candidate**. |
| **Baseline Regression Gate (`--baseline`, `--save-baseline`)** | Compares every case against the suite's baseline (or the report JSON you name) and exits `5` on a new failure; a suite that has a baseline is gated by default (`--no-baseline` skips it). Any case whose baseline had `0 < pass^k < 1` is marked `flaky-on-baseline` (`CaseComparison.FlakyOnBaseline`) and quarantined so baseline noise never blocks unrelated pull requests. |
| **Judge Calibration (`eval calibrate` & Cohen's $\kappa$)** | Computes pairwise **Cohen's kappa ($\kappa$)**, a confusion matrix (`TP`, `FP`, `TN`, `FN`), disagreements, and per-metric rubrics between each `@Judge` and human `EvalLabel` JSONL annotations (`eval/labels/<suite>.jsonl`). Also warns with `[judge.same-model-family]` when a model judge shares the evaluated agent's model family. |
| **Chaos (`--chaos <rate> --chaos-seed <n>`) & Metamorphic (`--metamorphic`)** | `--chaos` injects transient provider faults (`429`, timeouts, truncated answers) below `ProviderFetch` to verify retry and `.onError()` resilience; `--metamorphic` runs case `variants` and verifies that each reworded run keeps the `relation` the variant declares; it is on by default with `--mode stability`. |
| **Production Flywheel (`eval mine-traces --promote-drafts`, `generate eval-case --from-execution` & `executions export`)** | Reads an `ExecutionRecord` from `ExecutionHistoryRepository` (`SqliteExecutionHistoryRepository`), turns its conversation history, input, and required tool calls into a typed `evalCase(...)` in your `@EvalSuite`, and exports JSONL records (`agboss executions export`) for offline auditing and `agboss hub`. |
| **HTML Report (`eval show --html`) & Interactive Workbench (`eval ui`)** | Generates a self-contained single-file HTML report for CI artifacts (`eval run --html` or `eval show <run.json> --html`), or launches a local web workbench (`127.0.0.1`) to inspect multi-turn trajectories, tag failure modes, label runs with live $\kappa$ recalculation, and promote production traces into `@EvalSuite` cases. |

---

## Standalone Executable Proof: [`03-support-refund-desk`](https://github.com/agbossjs/agboss-examples/tree/main/03-support-refund-desk)

Inspect **[`03-support-refund-desk`](https://github.com/agbossjs/agboss-examples/tree/main/03-support-refund-desk)** in [`agbossjs/agboss-examples`](https://github.com/agbossjs/agboss-examples) for a complete runnable `@EvalSuite` (`src/eval-suites/refund-desk.eval-suite.ts`), compact git-diff-friendly baseline (`eval/baseline/main-baseline.json`), human label calibration (`eval/human-labels/refund-desk-eval-suite.jsonl`), and PII-safe `generate eval-case` promotion (see [17 Verified Examples](/examples/verified-examples/)).
