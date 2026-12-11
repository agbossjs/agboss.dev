---
title: What's New in 0.1.2 & Upgrading from 0.1.1
description: What AGBoss 0.1.2 changes against 0.1.1 - declared effects on every tool and action, wall-clock and token bounds, a build manifest, the language / compatibility / project-gate split of the CLI, the signed eval loop, resume across a deployment, erasure - and the order to migrate an application and its stores.
---

AGBoss `0.1.2` is the release that makes the harness's guarantees **checkable end to end**. Before `0.1.2` a tool could say nothing about what a repeat of its call does, an action could wait forever and a model call could run without a ceiling; now each of these is declared, and `agboss check` refuses a harness that leaves it out. The release keeps the `0.1.1` flow grammar, DTOs, providers and storage; what it breaks is listed on this page. The documentation of the previous release stays available at [0.1.1 docs](/0.1.1/), and the version selector in the header switches between versions.

Like `0.1.1`, `0.1.2` is a **clean slate**: there is no compatibility layer, no deprecated alias and no codemod. A removed name does not compile, and a stored row written in an old shape is refused, never guessed. `npx agboss check` names every rule an old shape breaks with a stable code, and `agboss explain <code>` says what to do. Migrate in this order: the components first (the compiler guides you), then limits, then the CLI calls and CI, then your stores.

## What 0.1.2 adds

- **Declared effects**: every `@Tool` and `@Action` says what a repeat of its call does with `effect` (`"read-only"`, `"idempotent"` or `"at-least-once"` with a `reason`), and a service, port, token, `@McpServer` or `@A2AAgent` says what it does. `agboss check` verifies each tool and action against what it reaches through `deps`. See [`@Tool`](/reference/tool/) and [`@Action`](/reference/action/).
- **Bounded steps and models**: every action and code step has a wall-clock `timeout` from the cascade, every model call has an output ceiling and a bounded thinking, a component that asks its own model declares `maxModelCalls`, and a streamed answer has a total ceiling (`maxStreamDuration`). See [`@ModelProvider`](/reference/model-provider/) and [FinOps & providers](/guides/finops-and-providers/).
- **A build is a manifest**: `agboss build` writes `agboss.manifest.json`, and a start verifies it where a signers root is set.
- **Three layers of checking**: `agboss check` is the language, `agboss check --against` is compatibility with earlier `describe --json` snapshots, and `agboss gate check` / `agboss gate run <trigger>` is the project gate over `gates.yaml`, with one exit-code table for CI. See the [CLI reference](/cli/).
- **A signed eval loop**: `@EvalSuite` with a baseline, cohorts and Pareto budgets, the Judge Gate that verifies a model judge on held-out fixtures before it scores, an approval ledger signed by a person, an attested replay cache for pull requests, `agboss eval plan`, `status`, `coverage`, `mine-traces`, `seed`, `variants`, `calibrate`. See [Evaluation & profiles](/guides/evaluation-and-profiles/).
- **Resume across a deployment**: a paused or recovering execution crosses a deployment when its state is provably compatible (a prompt edit does not strand it), an execution the framework cannot continue is **held** instead of failed (`app.listHeld`, `app.liftHold`, `app.cancelHeld`, `agboss holds`), and `@Application({ deployment })` sets the liveness interval and scale to zero. See [Persistence & recovery](/guides/persistence-and-recovery/).
- **Privacy**: `app.eraseData` erases by tenant, owner or thread behind the cancel fence, an actor can be anonymised, and a checkpoint is sealed at rest under the PII key. See [Security & PII](/guides/security-and-pii/).
- **Testing**: `testAgent(Agent)` runs one agent through its real visit, `testUnit(Rag, { documents })` and `toMatchRetrieval` check a retrieval, and `agboss generate` writes draft tests.
- **An agent-friendly CLI**: every command describes itself (`agboss help --json`), fails in data (`error.code`, `error.exitCode`, `nextCommand`) and `agboss describe` lists the effects and allowances of every component.
- **Six packages at one version**: `@agboss/core`, `@agboss/cli`, `@agboss/langfuse`, `@agboss/postgres`, `@agboss/mongodb` and `@agboss/redis`.

## Removed names and their replacements

### Components and limits

| 0.1.1 | 0.1.2 |
| :--- | :--- |
| `@Tool({ readOnly: true })` | `effect: "read-only"` |
| a tool or action with no statement | `effect: "read-only"`, `effect: "idempotent"` or `effect: "at-least-once", reason: "..."` (`[effect.undeclared]`) |
| an `@Action` with no timeout | `timeout: seconds(30)` on the action, or `defaults: { actions: { timeout } }` on the `@Workflow` or `@Application` (`[limits.timeout-required]`); the same for a code `@Router`, `@Arbiter`, `@Judge` and guardrail |
| `Reasoning.modelDecides()`, `Reasoning.on({})`, `thinking: "default"` and the effort strings of a profile's `thinking` | `Reasoning.off()`, `Reasoning.on({ budget: { tokens }, effort? })`, or `Reasoning.on({ effort })` for a model whose `maxTokens` bounds completion and thinking together (OpenAI `o3` / `gpt-5`, Gemini 3, OpenRouter); a profile's `thinking` is `"none"`, `{ budgetTokens }` or a `Reasoning` value (`[limits.reasoning-unbounded]`) |
| `TokenLimit.ModelMax`, `DEFAULT_MAX_TOKENS`, an unset `maxTokens` | a whole `maxTokens` from the cascade: the component, `defaults.models.maxTokens` on the `@Workflow` or the `@Application` (`[limits.max-tokens-required]`) |
| a chat `@ModelProvider` with no stream bound | `maxStreamDuration: minutes(5)` (a `DecisionsDriver` provider takes none) |
| a code judge, arbiter or tool that asks its own model | `maxModelCalls` (`[limits.max-model-calls-required]`) |
| `JudgeModel`, `ArbiterModel` | `JudgeChatModel` / `JudgeDecisionModel`, `ArbiterChatModel` / `ArbiterDecisionModel` |
| `ComponentKind.FileMasker` (`"file-masker"`) | `ComponentKind.FileRedactor` (`"file-redactor"`) |
| `ApprovalRecord.by` holding an actor id | the fixed label `"an approver"`; the actor id stays in the pause's own records |

### CLI

| 0.1.1 | 0.1.2 |
| :--- | :--- |
| the commands `eval score`, `replay`, `golden add` and `compare` of the CLI | an `@EvalSuite` with its signed baseline and `agboss eval run`; `agboss eval mine-traces --promote-drafts` for drafts from real traffic; `agboss eval run --profile <name>` or `compareEvalSuite(App, Suite, { variants })` to compare configurations |
| `check --strict` | `agboss check`, and `language: { warnings: error }` in `gates.yaml` for `agboss gate run <trigger>` |
| `check --models` | `agboss gate check <trigger> --models` |
| `check --cassettes` | `agboss gate check <trigger> --cassettes`, or `cassettes: {}` in `gates.yaml` |
| `check --federation` | `agboss check --against <path>`, repeatable (exit `6`, not `3`) |
| `check --prompts` | `agboss check` (prompts were always checked) |
| the skills synced by every `agboss check` | `agboss check --sync-only` (and `postinstall`) |
| `AGBOSS_SIGNERS_MINIMUM_SEQUENCE`, `AGBOSS_SIGNERS_HEAD` | `AGBOSS_SIGNERS_CHECKPOINT=<seq>:<recordHash>` |

Exit codes now tell CI which layer failed: `3` language, `6` compatibility, `7` project gate, `4` conflict, `5` quality, `8` an eval a judge, a budget or a holdout blocked. Read `error.code` and `error.exitCode` of a `--json` envelope, not its message.

### Eval

| 0.1.1 | 0.1.2 |
| :--- | :--- |
| `compareProfiles`, `ProfileComparison`, `ProfileReport`, `PairwiseResult`, `evaluate`, `replay`, `goldenFromRecent` | removed; judge quality with an `@EvalSuite`, compare with `compareEvalSuite` from `@agboss/core/eval` |
| a variant of an eval case with no relation | every variant declares the `relation` its run has to the case's |
| `tools` of a multi-turn case judged on the last turn | judged on every turn: a `forbidden` call in any turn fails the run |
| a retrieval check in a case and a retrieval check in a test | one `RetrievalExpectation` for `evalCase({ retrieval })` and `expect(run).toMatchRetrieval(...)` |
| a version 1 VCR cassette | re-record it once with `AGBOSS_VCR_MODE=record npm test` |

## The stores: stop the old version first

A durable store has its own upgrade step, and the upgrade is **not rolling**: stop every instance of the old version, run `npx agboss migrate db` (it refuses while execution leases are live, unless you pass `--allow-live-leases`; the PostgreSQL and MongoDB packages also ship their own `migrate` commands), then start the new version.

`0.1.2` changes the store contracts, and `0.1.1` data is **not migrated**:

- The SQLite schema is a new version: a `0.1.1` file is refused (`StoreError.SchemaMissing`) and must be recreated.
- A tree's marks (cancel, stop, external pause, erasure) have a row of their own, `agboss_tree_fences`.
- `ExecutionRecordRepository` drops the turn-scoring methods and the config snapshots and gains a build store; `ExecutionHistoryRepository.query(search)` replaces the two period finders and pages by a keyset; `PausedExecutionRepository` gains the poll of a pause; `ExecutionLeaseRepository` gains the erasure state.
- `LeaseCheck.WithoutDoubleChargeProtection` needs a non-empty `leaseCheckReason`.

A store of your own, `@agboss/postgres`, `@agboss/mongodb` and `@agboss/redis` implement the new methods; the contract suites in `@agboss/core/testing/contracts` prove them. See [Persistence & recovery](/guides/persistence-and-recovery/) and the [Wiki's Your own store](https://github.com/agbossjs/agboss/wiki/Your-own-store).

## Warnings that are errors now

Three warnings a guarantee rests on are errors: `[flow.committer-unreachable]` (a `committedBy` no path reaches), `[limits.max-steps-below-worst-case]` (a hand-set `maxSteps` below the worst case of the flow) and `[a2a.unpriced-foreign-peer]` (an `@A2AAgent` that is no AGBoss application and has no `costPerCall`; set `usd(0)` for a free peer). A limit's handler also cannot spend through the `deps` of its actions (`[graph.limit-handler-uses-model]`).

## Where to read next

- [Quick start](/getting-started/quick-start/) for a `0.1.2` project from scratch.
- [Guarantees](/guarantees/) for what the runtime keeps under failure and the check that proves each one.
- [Changelog](/changelog/) for the release summary, and the [CLI reference](/cli/) for the three layers.
- The full list of changes, one entry per pull request, is the [Wiki's Changelog](https://github.com/agbossjs/agboss/wiki/Changelog).
