---
title: CLI Reference
description: Complete reference for the agboss CLI (@agboss/cli) — project scaffolding, component generators, the language check, the project gate, interactive chat, and evaluation.
---

The [`@agboss/cli`](https://www.npmjs.com/package/@agboss/cli) package (paired with the [`@agboss/core`](https://www.npmjs.com/package/@agboss/core) runtime) provides the `agboss` command-line interface for scaffolding projects (`agboss create`), generating and wiring components (`agboss generate`), generating `.agboss/types.d.ts` and checking the language (`agboss check`), the project gate (`agboss gate`), inspecting workflows (`agboss describe`), running interactive or one-shot turns (`agboss chat`, `agboss run`), and evaluating the application with signed baselines (`agboss eval`).

## How to scaffold projects and generate components

Create a new project interactively or via flags in CI with `npm exec --yes --package=@agboss/cli@0.1.2 -- agboss create` (short alias `agboss c`):

```bash
npm exec --yes --package=@agboss/cli@0.1.2 -- agboss create my-app
cd my-app
npm install
npm exec --yes --package=@agboss/cli@0.1.2 -- agboss c support-desk --yes --agents "triage:Sorts requests,answerer:Answers questions" --tools "answerer:search_orders" --mcp filesystem:/path/to/docs --rag notes --skip-install
```

Generate components into an existing workflow module with `agboss generate` (alias `agboss g`) using their full names (including kind suffix) or single-letter/short kind aliases (`a` = `agent`, `r` = `router`, `t` = `tool`, `ar` = `arbiter`, `m` = `mcp`, `oa` = `openapi`, `w` = `workflow`, `ws` = `workflow-start`, `wf` = `workflow-finish`, `ec` = `eval-case`; also `rag`, `action`, `service`, `channel`, `guardrail`, `pii-policy`, `judge` and `eval-suite`, and `agboss g test --missing` for draft tests). The CLI enforces a strict **`1 class = 1 file`** layout, placing each `@Workflow` in `src/workflows/<workflow-name>/` alongside its `@WorkflowStart` and `@WorkflowFinish` files, prompt-capable components (`@Agent`, `@Router`, `@Judge`, `@Arbiter`, `@Memory`, `@InputGuardrail` / `@OutputGuardrail`) in their own component subdirectory (`src/<kind-plural>/<name>/<name>.<kind>.ts` + `<name>.prompt.md`), and all DTOs flat in `src/dto/<name>.dto.ts`:

```bash
agboss g a billing-agent --workflow support-desk-workflow --description "Handles invoices"
agboss g r escalation-router --workflow support-desk-workflow
agboss g t refund-tool --workflow support-desk-workflow --agent billing-agent
agboss g ar quorum-arbiter --workflow support-desk-workflow
agboss g m tickets-mcp --workflow support-desk-workflow --command tickets-mcp --tool search-tool --agent billing-agent
agboss g rag policies-rag --workflow support-desk-workflow --folder policies --agent billing-agent
agboss g oa pets --url ./pets.yaml --workflow support-desk-workflow --agent billing-agent
agboss g w onboarding-workflow
agboss g ec refund-edge-eval-case --suite support-desk-eval-suite --from-execution exec-9102
```

### Standard `1 class = 1 file` project layout

```text
src/
├── <app>.application.ts
├── config/
│   ├── app.env.ts                    # defineEnv: the application's process variables
│   └── test.config.ts                # profile: configureEnv overrides tests run on
├── dto/                              # All *Dto contracts (1 DTO class = 1 file)
│   └── <name>.dto.ts
├── agents/<name>/                    # Group A: prompt-capable components (always in subfolder)
│   ├── <name>.agent.ts
│   └── <name>.prompt.md
├── routers/<name>/
│   ├── <name>.router.ts
│   └── <name>.prompt.md              # (when DecidedBy.Model)
├── judges/<name>/
│   ├── <name>.judge.ts
│   └── <name>.prompt.md
├── arbiters/<name>/
│   ├── <name>.arbiter.ts
│   └── <name>.prompt.md
├── memories/<name>/
│   ├── <name>.memory.ts
│   └── <name>.prompt.md
├── guardrails/<name>/
│   ├── <name>.guardrail.ts
│   └── <name>.prompt.md
├── channels/                         # Pause targets, channels and interpreters
│   ├── <name>.tool-approval.ts       # or <name>.external-task.ts
│   ├── <name>.channel.ts
│   ├── <name>.channel-interpreter.ts
│   └── <name>.prompt.md              # (for a model interpreter)
├── workflows/<workflow-name>/        # Each workflow folder owns its starts & finishes
│   ├── <workflow-name>.workflow.ts
│   ├── <start-name>.workflow-start.ts
│   └── <finish-name>.workflow-finish.ts
├── tools/                            # Group B: flat inside their kind folder (1 class = 1 file)
│   └── <name>.tool.ts
├── actions/
│   └── <name>.action.ts
├── interceptors/
│   └── <name>.interceptor.ts
├── services/
│   └── <name>.service.ts
├── observers/
│   └── <name>.observer.ts
├── storages/
│   └── <name>.database-storage.ts
├── pii-policies/
│   └── <name>.pii-policy.ts
├── rag/
│   └── <name>.rag.ts
├── retrievers/
│   └── <name>.retriever.ts
├── mcp/
│   ├── <name>.mcp-server.ts
│   └── <name>.mcp-endpoint.ts
├── a2a/
│   ├── <name>.a2a-agent.ts
│   ├── <name>.a2a-endpoint.ts
│   └── <name>.http-authenticator.ts
├── model-providers/
│   └── <name>.model-provider.ts
├── budgets/
│   └── <name>.budget.ts
├── health-checks/
│   └── <name>.health-check.ts
└── eval-suites/
    └── <name>.eval-suite.ts
```

## All `agboss` CLI commands

| Command | What It Does |
| :--- | :--- |
| `agboss create <name>` (`agboss c`) | Scaffolds a new AGBoss project with `@agboss/core` (`dependencies`), `@agboss/cli` (`devDependencies`), `@Application`, workflow, a `defineEnv` settings file and a test profile, `eslint.config.js` (`@agboss/core/eslint`), `.agboss/types.d.ts`, `AGENTS.md`, `CLAUDE.md`, the AI coding skills, and Vitest tests |
| `agboss generate <kind> <name>` (`agboss g`) | Generates and wires a `workflow`, `workflow-start`, `workflow-finish`, `agent`, `router`, `arbiter`, `tool`, `action`, `service`, `channel`, `guardrail`, `pii-policy`, `judge`, `eval-suite`, `mcp`, `rag`, `openapi` client, or `eval-case` (`--from-execution <executionId>`); `agboss generate test (<src-file>… \| --missing)` writes draft tests |
| `agboss check [--application <path>] [--profile <list>]` | **The language** (a pure function of the source: no git, no network, no `process.env`): writes `.agboss/types.d.ts` and validates all flow, assembly, settings, profile, eval-suite and prompt rules without calling models. Exit `3` on an error |
| `agboss check --against <path>` (repeatable) | The compatibility layer: the declared contracts against `agboss describe --json` snapshots of other builds or neighbouring services (`[federation.*]`, exit `6`) |
| `agboss check --sync-only` | Writes the project skills and the types and checks nothing (what `postinstall` runs) |
| `agboss gate check <trigger>` / `agboss gate run <trigger>` | The project gate by `gates.yaml` (`pull-request`, `protected`, `release`, `schedule`): static checks of the repository and the process (`check`, with `--models` and `--cassettes`), or every stage the trigger declares in CI (`run`), exit `7` on a gate failure |
| `agboss build` | Writes `agboss.manifest.json` beside the build output (source digests, per-profile configuration, models and prompts); `gate run` attests it |
| `agboss signers` / `agboss holdout` | The signers' registry (an append-only chain with a pinned first record) behind approvals, and the custody of hidden eval cases |
| `agboss explain <code>` | What an assembly rule, check code or error code means, and how to fix it |
| `agboss dev` / `agboss studio` | Watches `src/` to regenerate `.agboss/types.d.ts` on save (`dev`), or launches LangGraph Studio for every workflow and child subgraph (`studio`) |
| `agboss describe [--application <path>]` | Prints paths, node inputs by producer, `historyOf` limits, model → provider resolution, budgets, and step limits |
| `agboss describe --json` | Exports the full declarative revision snapshot (`snapshotHash`; per workflow `configHash`, `limits`, `effects`, `resumeContracts`, `@Action` `compensateWith` / `committedBy` links, per-agent `promptHash`, per-DTO `schemaHash`; and `application.contracts.imports` / `exports`) |
| `agboss chat` / `agboss run` | Starts an interactive terminal chat (`--thread`, `--profile`) or executes a single task on the `@Application` and prints the output and spend summary |
| `agboss eval run [--suite <name> \| --all \| --affected [<base-ref>]]` | Runs an `@EvalSuite`: `--tier <core\|full>`, `--runs <k>` (`pass@k` and `pass^k`), `--mode <fast-gate\|stability>`, `--baseline <run.json>` / `--no-baseline` (a suite is gated against its signed baseline; exit `5` on a regression), `--save-baseline`, `--report <run.json>`, `--html <report.html>`, `--chaos <rate> --chaos-seed <n>`, `--metamorphic`, `--replay-unchanged`, `--max-spend <usd>` and `--max-tokens <n>` (exit `8`) |
| `agboss eval plan` / `status` / `coverage` | At $0: what `eval run` would do and cost, where the project's evaluation stands, and which workflow nodes an approved case ran and checked |
| `agboss eval surfaces` / `review` / `approve` / `deprecate` | The protected surfaces a signature covers, what waits for a signature, signing a batch (`--key <path>`) into `eval/approvals.jsonl`, and signed retirements |
| `agboss eval seed` / `variants` / `seed-judge` / `extract-cases` / `migrate-cases` | Draft cases, DTO-validated paraphrase and counterfactual variants, judge fixtures, JSONL datasets; drafts gate nothing until a person signs them |
| `agboss eval mine-traces` / `score-traces` / `find-provenance` | Mines kept executions at $0 into draft cases (`--promote-drafts`), scores them against the suites' checks, and finds the files that name an erased execution |
| `agboss eval calibrate` / `rescore-baseline` / `prune-cache` | Computes pairwise **Cohen's kappa ($\kappa$)**, confusion matrices and disagreements between `@Judge` verdicts and human `EvalLabel` annotations; rescored baselines for changed judges; cleans the derived caches |
| `agboss eval show <run.json> [--html <file>]` / `agboss eval diff` / `agboss eval ui` | Re-renders a saved run, compares two runs or baselines of one suite, or launches the local interactive Eval UI workbench (`127.0.0.1`) |
| `agboss executions export` | Exports the application's kept execution records (`retention.executionRecords`) as masked JSON Lines (`--tenant <id>` or exactly `--all-tenants`, `--since`, `--until`) to `--out <file.jsonl>`; the 0.1.0 name of this command is gone |
| `agboss hub show <path...> [--html <file>]` / `agboss hub ui <path...>` | Stitches `describe --json` snapshots, `.jsonl` execution records, and eval reports into the **AGBoss Mesh Hub** (Global Agent Mesh Graph, Cross-Service Execution Trees, Progressive Crystallization Radar, and Blast Radius) as a static HTML page or local UI server (`127.0.0.1`) |
| `agboss rag index` | Builds or updates `@Rag` knowledge-base indexes |
| `agboss migrate imports` | Rewrites imports from deprecated sub-entries to current AGBoss entries |
| `agboss erase` / `agboss holds` / `agboss snapshots` | Erases a tenant's, owner's or thread's data behind the cancel fence, lists and lifts framework holds, exports resume snapshots and activates a build for rollback |
| `agboss migrate db [--allow-live-leases]` | Brings the application's `@DatabaseStorage` database to the build's schema (the driver's `migrate`); it refuses while execution leases are live, so stop the old version first |
| `agboss skills sync` / `agboss skills status` | Makes `.agents/skills/<name>/` equal to every skill of the installed `@agboss/core` (keeping a newer compatible revision), or shows the CLI, core and skills versions and what a sync would do (writes nothing) |
| `agboss --version` (`-v`) | The versions of the CLI, `@agboss/core` and the skills on disk (`--json`: `{ cliVersion, coreVersion, skills }`) |
| `agboss help [<command> [<subcommand>]] [--json]` | Lists the commands by group, `agboss help <domain>` (`eval`, `gate`, …) the verbs of one, or describes one command; every command takes `--json` (one envelope on stdout), `--quiet` and `--debug` |

## Key static analyzer diagnostics (`agboss check`)

`agboss check` is the language: it verifies structural, dataflow, security, and governance invariants before a single token is spent, and prints the same verdict on every machine. What depends on the repository, git or the process (cassettes, signers, missing variables, `--models`) belongs to the project gate, `agboss gate check <trigger>` / `agboss gate run <trigger>`, configured in `gates.yaml` (see the [Judges and Quality Gates](https://github.com/agbossjs/agboss/wiki/Judges-And-Quality-Gates) and [CI](https://github.com/agbossjs/agboss/wiki/CI) wiki pages).

| Rule Code | What It Catches |
| :--- | :--- |
| `[name.kind-suffix]` | A decorated component's `name` option (`"-agent"`, `"-budget"`, `"-tool-interceptor"`) or its TypeScript class identifier (`*Agent`, `*Budget`, `*ToolInterceptor`) is missing its kind suffix. |
| `[input.missing-on-path]` & `[input.outdated-on-path]` | A downstream node reads a DTO that is not produced on every incoming branch or was invalidated by a review loop (`OutdatedReason.Replaced` / `BuiltFromReplaced`) without being re-produced. |
| `[flow.uncompensated-action]` & `[graph.limit-handler-uses-model]` | A side-effecting `@Action` lacks `compensateWith` / `committedBy`, or a resource-limit `.onError()` handler routes to an LLM node instead of a deterministic `@Action` / `@WorkflowFinish`. |
| `[prompt.input-in-instructions]` | Runtime `input` fields are interpolated into `prompt` / `promptUrls` (which would break LLM KV prefix caching). |
| `[memory.conflicting-compaction]` & `[memory.invalid-setting]` | A `@Memory` sets `compaction` in its decorator and also defines `compact(input)`, or has an invalid `ttl`, `turnsBetweenCompactions`, `summaryQueueLength` or `summaryMaxTokens` (or a summary on a decision model). |
| `[guardrail.missing-handler]` & `[tool-interceptor.missing-handler]` | A code guardrail omits `check(text)`, or a `@ToolInterceptor` implements neither `BeforeToolCall` nor `AfterToolCall`. |
| `[model-provider.both-modes]` | A `@ModelProvider` mixes HTTP `baseUrl` / `apiKey` options with a custom `ModelProviderHandler.complete(request)` implementation. |
| `[vcr.stale-cassette]` (`agboss gate check`) & `[judge.same-model-family]` | A VCR cassette's recorded `promptHash` / `schemaHash` no longer matches current code, or a model `@Judge` uses the same model family as the judged `@Agent`. |
| `[application.in-memory-child-queue]` & `[application.isolated-worker-invalid]` | A child launched with `ChildPlacement.AnyWorker` on the built-in in-memory child queue (a warning), or a `ChildPlacement.IsolatedWorker` child without `@Application({ isolatedWorker })`, with an `entry` that is no file URL or absolute path, or on the in-memory queue no other process reaches. |
| `[federation.incompatible-schema]` & `[federation.missing-target]` | Cross-service `@A2AAgent` / `@McpServer` DTO schemas drifted from the producer's `@A2AEndpoint` / `@McpEndpoint` `schemaHash` in `agboss describe --json`. |

## Exporting a declarative revision snapshot with `agboss describe --json`

Running `agboss describe --json --application <path>` dumps the complete machine-readable anatomy (`{ snapshotFormatVersion, snapshotHash, application, workflows[] }`, each workflow with its own `schemas`) of an application revision without booting model providers:

- **Application & graph topology (`configHash`):** Deterministic hash of the workflow graph, `starts`, `finishes`, `edges`, `onError` handlers, `maxConcurrentSteps`, `compensationTimeout`, and versioned child workflow registrations (`[ChildWorkflowV1, ChildWorkflowV2]`) so sleeping pauses can be verified and resumed across rolling releases.
- **Component & saga metadata (`promptHash`, `schemaHash`, `compensateWith`, `committedBy`):** Full configuration of every `@Agent`, `@Router`, `@Arbiter`, `@Action`, and `@Tool` in `workflows[].nodes[]`, including individual SHA-256 `promptHash` and `schemaHash` fingerprints and saga compensation edges.
- **DTO schema registry & trace join keys:** Every DTO class, field decorator (`@Text`, `@Integer`, `@Float`, `@Enum`, `@List`), constraint, and `schemaHash` in `workflows[].schemas` joins directly against runtime `ExecutionRecord` (`WorkflowRecord.configHash`), `ComponentRecord` (`{ name, kind, promptHash, schemaHash }`), and `StepRecord` (`{ toolLoopIteration, validationAttempts, branch: { verdict, status } }`) spans in Langfuse / OpenTelemetry to measure real branch, tool, and DTO field coverage.

## AI coding-agent skills and machine-readable docs

AGBoss is built for Senior/Staff engineers steering AI coding agents (OpenAI Codex, Cursor, Windsurf, GitHub Copilot, Gemini CLI, Aider, and Claude Code):

- **Universal project entrypoints (`AGENTS.md` & `CLAUDE.md`):** `agboss create <name>` generates root `AGENTS.md` and a one-line `CLAUDE.md` (`@AGENTS.md`) once and commits them to Git. They are never overwritten, allowing you to add project-specific domain rules alongside the AGBoss skill routing table.
- **Offline skill suite (`SKILL.md` + `references/01..13.md`):** Bundled directly inside the `@agboss/core` npm package (`node_modules/@agboss/core/skills/agboss/`) and automatically synced into `.agents/skills/agboss/` (committed; `.claude/skills/agboss` is a local link to it) (`SKILL.md`, `references/01-composition-and-architecture.md` .. `13-migrating-from-langgraph.md`, and `.agboss-skills.json`) whenever `npm install` (`"postinstall"`, which runs `agboss check --sync-only`) or `agboss skills sync` runs; `agboss skills status` shows what a sync would do. Opt out anytime via `"agboss": { "skills": false }` in `package.json`. See [AI-Assisted Engineering & Coding Skills](/concepts/ai-coding-skills/) for the full architecture.
- **Machine-readable documentation:** Every documentation page on `agboss.dev` is published in [`/llms.txt`](/llms.txt) and [`/llms-full.txt`](/llms-full.txt) for instant context ingestion.
