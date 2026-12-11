---
title: AI-Assisted Engineering & Coding Skills (AGENTS.md)
description: "How AGBoss keeps AI coding agents (Codex, Cursor, Windsurf, Copilot, Claude Code) in sync via AGENTS.md, .agboss/types.d.ts, and offline skill modules."
---

In modern engineering teams, Senior, Staff, and Principal engineers rarely type multi-agent boilerplate by hand. Instead, they act as **systems architects** who specify domain boundaries, DTO contracts, and failure invariants while **AI coding agents — OpenAI Codex, Cursor, Windsurf, GitHub Copilot, Gemini CLI, Cline, Aider, or Claude Code —** generate and refactor the implementation.

However, pre-trained coding models do not know AGBoss or **HarnessDSL** out of the box. Left unguided, they fall back to legacy orchestration habits: shared mutable state bags, `new MyDto()` instantiation, raw numbers instead of `seconds()` / `usd()`, `as any` casts, or multi-call lines in `*.workflow.ts` that fail Path Scope compilation.

AGBoss solves this in a **tool-agnostic, cross-agent way** by bundling an authoritative, compiler-verified **AI Skill Suite** (`AGENTS.md` + three skills, the main one with 13 progressive-disclosure reference modules) directly inside the `@agboss/core` npm package and automatically keeping the reference modules in sync with your installed framework version.

---

## How coding agents verify graphs in practice

Every rule in `AGENTS.md` and the 13 skill reference modules maps directly to a compile-time check in `agboss check` and a deterministic offline test in `@agboss/core/testing`. When your coding agent scaffolds or edits a workflow, it validates the graph and runs a deterministic Vitest test in milliseconds:

<!-- snippet-context
import { Budget, BudgetPeriod, BudgetScope, type BudgetHandler } from "@agboss/core";
import { usd, type Usd } from "@agboss/core/units";
@Budget({ name: "triage-app-budget", scope: BudgetScope.Application, period: BudgetPeriod.Day })
export class TriageAppBudget implements BudgetHandler { maxSpend(): Usd { return usd(50); } }
@Budget({ name: "triage-tenant-budget", scope: BudgetScope.Tenant, period: BudgetPeriod.Day })
export class TriageTenantBudget implements BudgetHandler { maxSpend(): Usd { return usd(5); } }
@Budget({ name: "triage-exec-budget", scope: BudgetScope.Execution })
export class TriageExecBudget implements BudgetHandler { maxSpend(): Usd { return usd(0.5); } }
// @snippet
-->
```ts title="src/triage/triage.workflow.ts" file=src/triage/triage.workflow.ts
import {
  Action,
  Agent,
  Application,
  DecidedBy,
  Router,
  Workflow,
  WorkflowFinish,
  WorkflowStart,
  onStart,
  toAction,
  toAgent,
  type ActionHandler,
  type InputOf,
  type OutputOf,
  type Route,
  type RouterHandler,
  inline,
  secret,
  Ttl,
} from "@agboss/core";
import { Integer, Text } from "@agboss/core/dto";
import { ModelCost, ModelProvider, OpenRouterDriver } from "@agboss/core/models";
import { minutes, seconds } from "@agboss/core/units";

// the application names its model provider: there is no built-in one
@ModelProvider({
  name: "triage-model-provider",
  description: "OpenRouter for the escalation agent",
  driver: OpenRouterDriver({ apiKey: secret("OPENROUTER_API_KEY") }),
  timeout: minutes(2),
  maxStreamDuration: minutes(5),
  cost: ModelCost.fromResponse(),
})
export class TriageModelProvider {}

export class TicketDto {
  @Text({ prompt: "Support ticket ID" })
  ticketId!: string;

  @Integer({ min: 1, max: 5, prompt: "Priority 1 (low) to 5 (critical)" })
  priority!: number;
}

export class ResolutionDto {
  @Text({ prompt: "Resolution summary" })
  summary!: string;
}

@WorkflowStart({
  name: "ticket-workflow-start",
  description: "Accepts an incoming support ticket",
  input: TicketDto,
})
export class TicketStart {}

@WorkflowFinish({
  name: "ticket-workflow-finish",
  description: "Returns the ticket resolution",
  output: ResolutionDto,
})
export class TicketFinish {}

@Agent({
  name: "escalation-agent",
  description: "Drafts an incident response for high-priority tickets",
  prompt: inline("Draft an immediate escalation plan for the critical ticket."),
  model: "moonshotai/kimi-k2.6",
  input: { ticket: TicketDto },
  output: ResolutionDto,
})
export class EscalationAgent {}

@Action({
  name: "auto-ack-action",
  description: "Acknowledges standard-priority tickets deterministically",
  effect: "at-least-once",
  reason: "a repeat of this step is harmless in this example",
  timeout: seconds(30),
  input: { ticket: TicketDto },
  output: ResolutionDto,
})
export class AutoAckAction implements ActionHandler<AutoAckAction> {
  execute(input: InputOf<AutoAckAction>): OutputOf<AutoAckAction> {
    return { summary: `Auto-acknowledged ${input.ticket.ticketId}` };
  }
}

@Router({
  name: "priority-router",
  description: "Routes critical tickets to EscalationAgent and others to AutoAckAction",
  decidedBy: DecidedBy.Code,
  timeout: seconds(5), // code the workflow runs has a wall-clock bound, no built-in default
  input: { ticket: TicketDto },
  routes: [EscalationAgent, AutoAckAction],
})
export class PriorityRouter implements RouterHandler<PriorityRouter> {
  route(input: InputOf<PriorityRouter>): Route<PriorityRouter> {
    return input.ticket.priority >= 4 ? EscalationAgent : AutoAckAction;
  }
}

@Workflow({
  name: "ticket-triage-workflow",
  version: "1.0.0",
  historyTtl: Ttl.Forever,
  flow: [
    onStart(TicketStart)
      .toRouter(PriorityRouter)
      .onRoute(
        toAgent(EscalationAgent)
          .toFinish(TicketFinish),
      )
      .onRoute(
        toAction(AutoAckAction)
          .toFinish(TicketFinish),
      ),
  ],
})
export class TicketTriageWorkflow {}

@Application({
  name: "ticket-triage-application",
  version: "1.0.0",
  defaults: { models: { maxTokens: 4096 } },
  workflows: [TicketTriageWorkflow],
  modelProvider: TriageModelProvider,
  providers: [TriageModelProvider],
  budgets: [TriageAppBudget, TriageTenantBudget, TriageExecBudget],
})
export class TicketTriageApplication {}
```

```ts title="test/triage.workflow.test.ts" file=test/triage.workflow.test.ts
import { expect } from "vitest";
import { replyWith, testUnit, testWith } from "@agboss/core/testing";
import {
  AutoAckAction,
  EscalationAgent,
  PriorityRouter,
  ResolutionDto,
  TicketStart,
  TicketTriageApplication,
} from "../src/triage/triage.workflow.js";

const test = testWith(TicketTriageApplication);

test("routes critical tickets to EscalationAgent and unit-tests PriorityRouter", async ({
  app,
  mockModel,
}) => {
  const runRouter = testUnit(PriorityRouter);
  const { output: selectedRoute } = await runRouter({
    ticket: { ticketId: "T-500", priority: 5 }, // a plain DTO literal, tracked by default
  });
  expect(selectedRoute).toBe(EscalationAgent);

  mockModel(EscalationAgent).thenReturn(
    replyWith(ResolutionDto, { summary: "Paged on-call SRE for T-500" }),
  );

  const result = await app.execute(TicketStart, {
    ticketId: "T-500",
    priority: 5,
  });
  expect(result.output).toEqual({ summary: "Paged on-call SRE for T-500" });

  const lowPriority = await app.execute(TicketStart, {
    ticketId: "T-100",
    priority: 2,
  });
  expect(lowPriority.output).toEqual({
    summary: "Auto-acknowledged T-100",
  });
  expect(AutoAckAction).toBeDefined();
});
```

---

## How universal skills are scaffolded and synced

When you scaffold a new project with [`agboss create`](/cli/):

```bash
cd /tmp && npm exec --yes --package=@agboss/cli@0.1.1 -- agboss create my-app --yes
```

AGBoss sets up a two-tier, tool-agnostic instruction architecture in your repository:

### 1. Universal `AGENTS.md` Entrypoint (Codex, Cursor, Windsurf, Copilot, Gemini, Aider, Claude)

`agboss create` generates two files in your repository root that are **committed to Git** and **created only once** (never overwritten by subsequent upgrades or syncs):

- **`AGENTS.md` (Universal Standard):** The open cross-agent standard read natively by **OpenAI Codex, Cursor, Windsurf, GitHub Copilot, Gemini CLI, Cline, Roo Code, and Aider**. It contains your project-specific architectural rules and a progressive-disclosure routing table pointing to the 13 framework reference modules. Because AGBoss never overwrites `AGENTS.md`, your team can freely append domain-specific conventions or links for your preferred IDE/agent.
- **`CLAUDE.md` (1-Line Bridge):** A single-line pointer file (`@AGENTS.md`) so Claude Code loads the exact same `AGENTS.md` instructions without duplicating a single rule.

### 2. Offline-Synced Progressive-Disclosure Reference Modules

Why not dump all 50 pages of framework documentation directly into `AGENTS.md`? Because loading 50 pages of docs on every prompt bloats your coding agent's context window and degrades code quality.

Instead, the 13 modular reference guides live inside `node_modules/@agboss/core/skills/agboss/` (shipped offline inside the `@agboss/core` npm package) and are automatically synced into `.agents/skills/agboss/` (the one committed copy, which `AGENTS.md` points to so Cursor, Codex, Windsurf, Copilot, and Gemini CLI read the exact same markdown files on demand; `.claude/skills/agboss` is a local link to it for Claude Code). `@agboss/core` ships one folder per skill (`agboss`, `agboss-pipeline`, `agboss-evolve`) and the sync writes each to `.agents/skills/<name>/`:

```text
my-app/
├── AGENTS.md                                          # Committed once — universal entrypoint (Codex, Cursor, Windsurf, Copilot, Gemini, Aider)
├── CLAUDE.md                                          # Committed once — 1-line `@AGENTS.md` bridge for Claude Code
├── .agboss/
│   └── types.d.ts                                     # Gitignored — generated Path Scope & Tracked<Dto, P> types
└── .agents/
    └── skills/
        ├── agboss-pipeline/                           # Verification, eval and CI gating playbooks
        ├── agboss-evolve/                             # Day-2+ operations playbooks
        └── agboss/                                    # Committed — offline-synced from the installed `@agboss/core` package
            ├── SKILL.md                               # Root dispatcher & 10 non-negotiable invariants
            ├── .agboss-skills.json                    # Synced package version, revision & a sha256 per file
            └── references/
                ├── 01-composition-and-architecture.md
                ├── 02-flow-dsl-all-combinations.md
                ├── 03-components-di-and-lifecycle.md
                ├── 04-mcp-and-a2a.md
                ├── 05-channels-and-human-in-the-loop.md
                ├── 06-finops-providers-and-queues.md
                ├── 07-guardrails-pii-and-security.md
                ├── 08-observability-and-tracing.md
                ├── 09-persistence-k8s-and-deploy.md
                ├── 10-testing-vcr-and-evals.md
                ├── 11-cli-studio-and-error-catalog.md
                ├── 12-end-to-end-recipes.md
                └── 13-migrating-from-langgraph.md
```

Why is the skill directory committed, and how does it stay current?
- **Zero version drift across upgrades:** Every time you upgrade `@agboss/core`, `npm install` runs `agboss check --sync-only` (the `postinstall` script), which compares the installed `@agboss/core` version with each skill's `.agboss-skills.json` and updates the files in place. `npx agboss skills sync` does the same on demand and `npx agboss skills status` shows what a sync would do without writing anything. A newer compatible revision already on disk is kept, and folders of your own skills in `.agents/skills/` are never touched.
- **One copy every coding agent reads:** `.agents/skills/<name>/` is the single committed copy; `.claude/skills/<name>` is a local link to it, made on each machine (and gitignored). Accidental local edits to synced skill files are detected (`[skills.local-edit]`) and restored to match the installed runtime.
- **100% offline & supply-chain safe:** `agboss check` never makes network calls to download instructions that steer coding agents; skills always match the exact version of `@agboss/core` installed in `node_modules`.

### Two more skills: `agboss-pipeline` and `agboss-evolve`

Beside the reference modules, two procedural skills carry playbooks for the work around the code:

- **`agboss-pipeline`:** verification, eval, Judge Gate, human approval hand-off and CI gating from Day 0 through release (static gates, seeding and approvals, eval gating and rollout, CI blueprints and attestation). Open it when running checks, fixing a red gate, or configuring CI.
- **`agboss-evolve`:** Day-2+ operations of a live application (production readiness and erasure, trace mining and judge-first recalibration, graph refactoring and framework holds, dataset migrations and retirement, model upgrades and prompt diets).

### Opting out of auto-sync

For environments that prefer not to write synced skill files into the workspace, disable skill syncing in `package.json` (your coding agent can still read `node_modules/@agboss/core/skills/agboss/` directly):

```json
{
  "name": "my-app",
  "agboss": {
    "application": "src/my-app.application.ts",
    "skills": false
  }
}
```

---

## Inside the 13 modular skill references

`AGENTS.md` and `SKILL.md` act as a **context-efficient router**. They define the 10 core invariants and instruct your coding agent (whether Cursor, Codex, Windsurf, Copilot, Gemini CLI, or Claude Code) to open only the specific `references/01..13` file relevant to the current task:

| Reference File | Loaded By Coding Agent When… | Key Contracts Covered |
| :--- | :--- | :--- |
| `SKILL.md` | Starting any task in an AGBoss repository | 10 core invariants, CLI workflow (`generate -> check -> describe -> test`), ban on `as any` / `new Dto()` / component state, 1-call-per-line rule |
| `01-composition-and-architecture.md` | Designing workflows, splitting graphs, or authoring DTOs | `@Agent` vs `@Action` vs `@Tool`, `DecidedBy.Code` vs `DecidedBy.Model`, `@Text`/`@Integer`/`@Bool`/`@OneOf`/`@List`/`@Nested`, narrow DTOs vs God DTOs |
| `02-flow-dsl-all-combinations.md` | Writing or editing `*.workflow.ts` flow paths & error handlers | `onStart()`, `.onRoute()`, `.toOneOf()`, `historyOf()`, `.inParallel()`, `.forEachItem()`, `.joinQuorum()`, `toWorkflow(() => Self)`, `.onError()` hierarchy |
| `03-components-di-and-lifecycle.md` | Implementing components, DI services, lifecycle hooks, or the application's `defineEnv` settings | `@Application`, class-inheritance DI, `OnInit -> OnStart -> OnStop -> OnDestroy`, `ExecutionContext`, `SpendRecorder`, `JudgeChatModel` / `JudgeDecisionModel`, `@ToolInterceptor`, `@Memory`, `defineEnv`, `secret()`, `env()`, `seconds()`, `usd()` |
| `04-mcp-and-a2a.md` | Integrating external MCP servers, A2A remote agents, or Agent Mesh | `@McpServer`, `@McpEndpoint`, `connectMcp`, `@A2AAgent`, `@A2AEndpoint`, `a2aHttpListener` (`authenticator`), `MeshEnvelope` (the `https://agboss.dev/a2a/mesh/v1` extension), `$ agboss check --against` |
| `05-channels-and-human-in-the-loop.md` | Adding human approvals, pauses, or webhook resume endpoints | `@ToolApproval`, `@ExternalTask`, `@ChannelInterpreter`, `@Channel`, `ChannelOutcome.awaitReply()`, `onPauseClosed()`, `result.pending`, `app.resume({ pauseId, reply })` |
| `06-finops-providers-and-queues.md` | Configuring budgets, model providers, rate limits, or circuit breakers | `@Budget` (`Application`, `Tenant`, `Execution`), `@ModelProvider` (`OpenRouterProvider`, `ModelProviderHandler`), `PromptCaching`, `QueueBalancingStrategy.TenantRoundRobin`, shared 429 cooldowns |
| `07-guardrails-pii-and-security.md` | Implementing input/output guardrails (model or code) or PII masking | `@InputGuardrail`, `@OutputGuardrail`, `GuardrailHandler`, `GuardrailDecision`, `@PiiPolicy`, deterministic HMAC `PiiAction.tokenize()` |
| `08-observability-and-tracing.md` | Writing `@Observer` hooks, inspecting `result.record`, or Langfuse | `@Observer` with a method per hook (`onExecutionEnd`, `onSpend`, `onValuesOutdated`, `onQuorumDecided`), `result.record.pauses`, `scripts/langfuse.sh` |
| `09-persistence-k8s-and-deploy.md` | Configuring SQLite/Postgres stores, leases, or Kubernetes probes | `@DatabaseStorage` / `@ClusterStorage` / `@ObjectStorage` and their drivers (`SqliteDriver`, `PostgresDriver`, `MongoDriver`, `RedisDriver`), 30s execution leases, `SIGTERM` drain, `@HealthCheck`, `checkLiveness()`, `checkReadiness()`, `configHash` rollouts |
| `10-testing-vcr-and-evals.md` | Writing unit tests, trajectory assertions, `@EvalSuite`, or baselines | `testWith(App, { instances: 2, concurrency: TestConcurrency.inOrder([...]) })`, `toHaveCalledTools`, `toHaveToolCallMatching`, `VirtualClock`, `testUnit` (one runner for every unit kind), `@EvalSuite` (`pass@k` / `pass^k`, Cohen's $\kappa$) |
| `11-cli-studio-and-error-catalog.md` | Running CLI commands or fixing `[rule.code]` compiler diagnostics | Complete catalog of `[flow.*]`, `[graph.*]`, `[input.*]`, `[router.*]`, `[di.*]`, `[environment.*]`, `[prompt.*]`, and `[judge.*]` diagnostics with before/after fixes |
| `12-end-to-end-recipes.md` | Scaffolding a complete multi-file feature from scratch | 4 complete multi-file blueprints: review loops with `{ about }`, parallel quorums with `@Channel`, MCP + A2A agents, and multi-tenant Kubernetes apps |
| `13-migrating-from-langgraph.md` | Migrating an existing raw LangGraph (`StateGraph` / `Annotation.Root`) codebase to AGBoss | 3-step migration playbook: decomposing `StateAnnotation` into a read/write matrix and narrow `@Dto` classes, 1-to-1 primitive translation table, and uncovering latent LangGraph bugs via `npx agboss check` |

---

## Inside `13-migrating-from-langgraph.md`: The 3-Step LangGraph Migration Playbook

When an engineer or coding agent migrates an existing raw LangGraph (`StateGraph`, `Annotation.Root`) service to AGBoss, `13-migrating-from-langgraph.md` guides a deterministic 3-step transformation:

1. **Step 1 — Decompose `StateAnnotation` via a Read/Write Matrix into narrow `@Dto` classes:**
   Instead of a single 30-field optional `Annotation.Root({...})` state bag where every node can read or overwrite any field, the agent builds a node-by-node read/write matrix and extracts cohesive, non-optional `@Dto` classes (`OrderQueryDto`, `PolicyVerdictDto`, `RefundReceiptDto`) governed by [Path Scope](/concepts/path-scope/).
2. **Step 2 — 1-to-1 Primitive Translation Table:**

| Raw LangGraph Construct | AGBoss Equivalent |
| :--- | :--- |
| `new StateGraph(StateAnnotation).addNode("x", fn)` | [`@Agent`](/reference/agent/) (LLM turn) or [`@Action`](/reference/action/) (deterministic TypeScript with `compensateWith`) |
| `addConditionalEdges("x", routerFn, map)` | [`@Router`](/reference/router/) (`DecidedBy.Code` or `DecidedBy.Model`) + `.onRoute(...)` or `.toOneOf([...])` |
| `new Send("worker", item)` map-reduce | `.inParallel([...])` (fixed fan-out) or `.forEachItem(...)` (one branch per list item) with `maxItems`, `maxConcurrency`, and `.join()` / `.joinQuorum()` |
| `interrupt(payload)` + `Command({ resume })` | [`@ToolApproval` / `@ExternalTask`](/reference/channel/) + a `@Channel` returning `ChannelOutcome.awaitReply()` + two-phase `app.resume({ pauseId, decision })` |
| `PostgresSaver` / `SqliteSaver` checkpointer | [`@DatabaseStorage`](/guides/persistence-and-recovery/) (checkpoints, leases and the other stores come from its driver) |

3. **Step 3 — Expose hidden bugs in the legacy graph with `npx agboss check`:**
   Running `npx agboss check` on the migrated topology immediately catches latent bugs that raw LangGraph only surfaces in production: branches where a downstream node read a field that was never populated (`[input.missing-on-path]`), review loops where an agent read a stale draft from 2 iterations ago (`[input.outdated-on-path]`), side-effecting nodes lacking rollback handlers (`[flow.uncompensated-action]`), and dead state writes (`[flow.unused-output]`). For a complete runnable side-by-side comparison (`before-langgraph/support.graph.ts` vs `after-agboss/src/`), inspect **[`07-langgraph-migration`](https://github.com/agbossjs/agboss-examples/tree/main/07-langgraph-migration)** in [`agbossjs/agboss-examples`](https://github.com/agbossjs/agboss-examples).

---

## Closed-loop workflow for any coding agent

Because every rule in the skill suite corresponds to a deterministic check in `agboss check` and `tsc`, any coding agent operates inside a tight, self-correcting feedback loop:

1. **Scaffold with CLI generators:** The coding agent runs `npx agboss generate agent reviewer --workflow src/offer/offer.workflow.ts` (or `router`, `arbiter`, `tool`, `mcp`, `rag`, `openapi`) to create properly named files and wire imports without boilerplate typos.
2. **Compile Path Scope & generate `.agboss/types.d.ts`:** The agent runs `npx agboss check`. If a path is missing an upstream DTO (`[input.missing-on-path]`), reads a stale loop value (`[input.outdated-on-path]`), or interpolates an input into a system prompt (`[prompt.input-in-instructions]`), `agboss check` outputs the exact `[rule.code]` diagnostic.
3. **Typecheck narrowed `Tracked<Dto, P>` contracts:** With `.agboss/types.d.ts` updated, `npm run typecheck` (`tsc --noEmit`) verifies every `@Action`, `@Router`, and `@WorkflowFinish` handler against the exact upstream producer union.
4. **Verify deterministically offline:** The agent writes isolated unit tests (`testUnit`) and full workflow tests (`testWith(App)`) and runs `npm test` in milliseconds with zero network calls.
5. **CI documentation guarantee (`check:docs`):** Inside the `agboss` repository itself, `npm run check:docs` compiles every TypeScript snippet in the skill references and documentation against the built framework, ensuring the skills given to your coding agent can never drift from the actual TypeScript API.
