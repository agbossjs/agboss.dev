---
title: Changelog & Release Notes
description: Release history, architectural milestones, and npm package versioning (@agboss/core, @agboss/cli, @agboss/langfuse, @agboss/postgres, @agboss/mongodb, @agboss/redis) for AGBoss, HarnessDSL for agent harnesses.
---

This page tracks releases and architectural milestones of the AGBoss framework. Every TypeScript snippet of the current documentation pages is compiled against the released packages by `check:docs` in CI, except the few short excerpts marked as such (the Feature Explorer's snippets are excerpts too).

## What is in AGBoss `v0.1.2` (Latest Release)

> **Release status:** all six packages — `@agboss/core`, `@agboss/cli`, `@agboss/langfuse`, `@agboss/postgres`, `@agboss/mongodb` and `@agboss/redis` — are published at `0.1.2` on the public npm registry (`registry.npmjs.org`) under the `latest` dist-tag.

AGBoss is organized as six Apache 2.0 packages — `@agboss/core` (the core runtime, decorators, **HarnessDSL (`HDSL`)** flow syntax, SQLite stores, testing harness, and bundled coding-agent skills), `@agboss/cli` (the `agboss` CLI), `@agboss/langfuse` (Langfuse tracing) and the stores `@agboss/postgres`, `@agboss/mongodb` and `@agboss/redis`. Key capabilities in `v0.1.2` include:

`0.1.2` is a **breaking release** (before 1.0 a minor release may break the API): there is no compatibility layer and no deprecation alias. Read [What's new in 0.1.2](/upgrading-to-0-1-2/) for the removed names, their replacements and the migration order. The entry-by-entry history is the [Wiki's Changelog](https://github.com/agbossjs/agboss/wiki/Changelog), and the summary of each release is [`CHANGELOG.md`](https://github.com/agbossjs/agboss/blob/main/CHANGELOG.md) in the repository.

| Area | What `0.1.2` ships |
| :--- | :--- |
| **Declared effects** | `effect` (`"read-only"`, `"idempotent"`, `"at-least-once"` with a `reason`) on every `@Tool` and `@Action`; services, ports, tokens, `@McpServer` and `@A2AAgent` declare what they do (`"pure"`, `"reads"`, `"writes-idempotent"`, `"writes-db"`, `"writes-external"`); `agboss check` verifies the statement against what a class reaches, and the runtime refuses an unprotected write before the service runs |
| **Bounded steps and models** | a wall-clock `timeout` for every action and code step from the cascade (`StepError.CodeTimeout`); `maxTokens` and bounded thinking (`Reasoning.on({ budget })`, or `Reasoning.on({ effort })` where `maxTokens` bounds completion and thinking together) on every model call; `maxModelCalls` for a component that asks its own model; `maxStreamDuration` for a streamed answer; `JudgeChatModel` / `JudgeDecisionModel` and `ArbiterChatModel` / `ArbiterDecisionModel` checked at assembly |
| **Three layers of checks** | `agboss check` is the language; `agboss check --against` is compatibility with earlier `describe --json` snapshots; `agboss gate check` and `agboss gate run <trigger>` are the project gate over `gates.yaml`; one exit-code table tells CI which layer failed |
| **Builds and deployments** | `agboss build` writes a manifest that start verifies; a paused or recovering execution crosses a deployment when its state is provably compatible; an execution the framework cannot continue is held, not failed (`app.listHeld`, `app.liftHold`, `app.cancelHeld`); `@Application({ deployment })` |
| **Evaluation** | `@EvalSuite` with a timestamp-free baseline, cohorts and Pareto budgets; the Judge Gate for model judges; an approval ledger signed by a person; an attested replay cache for pull requests; `agboss eval plan`, `status`, `coverage`, `mine-traces`, `seed`, `variants`, `calibrate`; the turn-by-turn scorer, goldens and `compare` are gone |
| **Privacy** | `app.eraseData` by tenant, owner or thread; actor anonymisation; a checkpoint sealed at rest under the PII key; an application's SQLite file is private by default |
| **Testing** | `testAgent(Agent)` through the agent's real visit, `testUnit(Rag, { documents })` and `toMatchRetrieval`, `agboss generate` draft tests, headless `agboss run --pause`; mutation testing runs on a schedule, not in a pull request |
| **For coding agents** | `agboss help --json`, errors in data, `agboss describe` with the effects and allowances of every component, and the bundled skills `agboss`, `agboss-pipeline` and `agboss-evolve` |
| **Packages** | `@agboss/langfuse`, `@agboss/postgres`, `@agboss/mongodb` and `@agboss/redis` are released with the core at `0.1.2` |

## Package naming and version history

AGBoss publishes the official scoped [`@agboss/core`](https://www.npmjs.com/package/@agboss/core), [`@agboss/cli`](https://www.npmjs.com/package/@agboss/cli), [`@agboss/langfuse`](https://www.npmjs.com/package/@agboss/langfuse), [`@agboss/postgres`](https://www.npmjs.com/package/@agboss/postgres), [`@agboss/mongodb`](https://www.npmjs.com/package/@agboss/mongodb) and [`@agboss/redis`](https://www.npmjs.com/package/@agboss/redis) packages under the `agboss` npm organization on `registry.npmjs.org`:

- **`0.1.2` (Latest Published Release):** Declared effects, bounded steps and models, a build manifest, the signed eval loop and resume across a deployment, for all six packages on `registry.npmjs.org`; a breaking release with no compatibility layer; see [What's new in 0.1.2](/upgrading-to-0-1-2/).
- **`0.0.1` (Historical npm Placeholder):** Initial package-name reservation published during repository setup; superseded by `0.1.0`, `0.1.1` and `0.1.2`.
- **`0.1.1` (Previous Release):** The API rework of `@agboss/core` and `@agboss/cli`, a hard break from `0.1.0` with no compatibility layer; its docs are archived at [/0.1.1/](/0.1.1/).
- **`0.1.0` (First Release):** First public release of the framework and the CLI; its API is not supported by `0.1.2`; its docs are archived at [/0.1.0/](/0.1.0/).

When upgrading from earlier pre-release layouts that imported deprecated subpath entry points such as `@agboss/core/graph` or `@agboss/core/router`, run `npx agboss migrate imports` to rewrite imports to the canonical entry points (`@agboss/core`, `@agboss/core/dto`, `@agboss/core/models`, `@agboss/core/units`, `@agboss/core/stores`, `@agboss/core/rag`, `@agboss/core/mcp`, `@agboss/core/a2a`, `@agboss/core/describe`, `@agboss/core/testing`, `@agboss/core/eval`, `@agboss/core/eslint`). It does not rewrite the 0.1.2 changes, which have no codemod.
