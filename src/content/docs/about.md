---
title: About AGBoss
description: "AGBoss is HarnessDSL, a typed language for agent harnesses embedded in TypeScript and compiled to LangGraph. Who maintains the Apache-2.0 packages, how the project is organized, and how to contribute."
---

**AGBoss** is **HarnessDSL**: a typed language for agent harnesses, embedded in TypeScript and compiled to [LangGraph](https://www.langchain.com/langgraph). Its compiler (`agboss check`) rejects a harness that would break in production before any model is called, and its runtime keeps its guarantees under failure. It is published under Apache-2.0 as ten npm packages at 0.1.3: `@agboss/core`, `@agboss/cli`, `@agboss/langfuse`, `@agboss/postgres`, `@agboss/mongodb`, `@agboss/redis`, `@agboss/mysql`, `@agboss/github`, `@agboss/telegram` and `@agboss/slack`. The name expands to Agent Graph Builder Open Source System. In HarnessDSL, `*.workflow.ts` `flow` chains and contract decorators declare narrow `@Dto` handoffs, Path Scope, quorums, and `compensateWith` / `committedBy` sagas.

It is designed for Senior, Staff, and Principal engineers and CTOs who build multi-agent systems scaling to hundreds of nodes with AI coding agents (Codex, Cursor, Windsurf, Copilot, Gemini CLI, Claude Code) and require compile-time guarantees, predictable token economics, and zero vendor lock-in.

## Why AGBoss & HarnessDSL (HDSL) exist

Engineering teams building production multi-agent systems face a fundamental architectural gap:

1. **Raw graph libraries are too unconstrained for AI coding agents at scale.** When a coding agent modifies a 50-node graph built around a shared mutable state bag (`Annotation.Root`) and arbitrary `(state) => string` edges, it cannot statically prove which upstream fields are populated, whether a review loop is reading stale state from a previous iteration, or whether an error branch bypassed a mandatory rollback action.
2. **Hosted agent SaaS platforms break enterprise data perimeters.** Routing proprietary prompts, customer PII, and durable execution state through a third-party cloud creates compliance blockers and vendor lock-in.

**AGBoss** (the framework, static compiler, and runtime) and its built-in **HarnessDSL (`HDSL`)** grammar solve both problems by bringing the compiler rigor of distributed-systems engineering and structured application frameworks directly into your Node.js 22.16+ backend through [7 architectural principles](/concepts/architecture/):

- **Computational Role Segregation:** Distinct, single-responsibility decorators (`@Agent`, `@Router`, `@Arbiter`, `@Action`, `@Tool`, `@ToolInterceptor`) replace monolithic "god agents".
- **Path-Scoped SSA Dataflow:** Every workflow path (`*.workflow.ts`) is verified by `agboss check`, which generates `.agboss/types.d.ts` with narrowed `Tracked<Dto, Producer>` inputs and rejects missing (`[input.missing-on-path]`), dead (`[flow.unused-output]`), or stale (`[input.outdated-on-path]`) state at build time.
- **Canonical Topology Isomorphism:** A strict 1-to-1 mapping between graph topology and code formatting (`in-degree = 1` inline chain, `in-degree >= 2` top-level `agent()`/`router()`/`action()` entry, one chained call per line) eliminates merge conflicts and structural entropy.
- **Prompt Prefix Cache Invariance:** Static system prompt verification (`[prompt.input-in-instructions]`) and deterministic HMAC pseudonymization (`PiiAction.tokenize()`) preserve LLM KV-cache hit rates across turns while keeping raw PII out of external model providers.
- **Transactional LIFO Sagas & Idempotency:** Compensatable `@Action` nodes (`compensateWith`, `committedBy`) and deterministic `step.idempotencyKey` propagation guarantee clean rollback across errors, quorum `Surplus` aborts, and budget cutoffs.
- **Zero-Leakage DI & 4-Stage Scaling:** Class-inheritance DI inside a single `@Application` root scales seamlessly from in-memory unit/integration tests (`testWith(App)`, `testAgent` for one agent, `testUnit` for every single-purpose component) to SQLite WAL, PostgreSQL and MongoDB durability (`@DatabaseStorage`) and multi-pod 30-second execution lease handoff.
- **Progressive Crystallization & Built-in Coding Skills:** Content-addressed revision snapshots (`agboss describe --json` with `configHash`, `promptHash`, `schemaHash`) let teams crystallize settled `DecidedBy.Model` paths into deterministic `DecidedBy.Code` and `@Action` nodes, while `AGENTS.md` and three offline-synced skills (`agboss` with 13 reference modules, `agboss-pipeline` and `agboss-evolve`) keep every coding agent aligned with the compiler.

## How AGBoss relates to LangGraph

AGBoss complements LangGraph rather than replacing it. Every `@Workflow` compiles down to a standard `@langchain/langgraph` state graph, and each `@Agent` runs its tool-calling loop as a compiled subgraph. You can inspect any AGBoss workflow in LangGraph Studio while keeping strict TypeScript DTO boundaries, constructor dependency injection, and built-in FinOps accounting.

## Open-source governance and licensing

The entire AGBoss framework (`@agboss/core`), CLI (`@agboss/cli`), documentation verification suite, and built-in AI coding skills (`AGENTS.md`, `CLAUDE.md`, and `.agents/skills/`) are published under the [Apache License 2.0](https://github.com/agbossjs/agboss/blob/main/LICENSE).

| Component | Package / Location | License | Purpose |
| --- | --- | --- | --- |
| Core runtime | `@agboss/core` | Apache-2.0 | Decorators, HarnessDSL (`HDSL`) flow syntax, DI container, FinOps, PII, SQLite stores, `@agboss/core/testing`, `@agboss/core/eval`, offline skills (`skills/agboss/`, `skills/agboss-pipeline/`, `skills/agboss-evolve/`) |
| Command-Line Interface | `@agboss/cli` | Apache-2.0 | `agboss create`, `generate`, `check`, `describe`, `chat`, `run`, `eval`, `gate`, `build`, `holds`, `snapshots`, `erase`, `skills` |
| Reference Examples | `examples/flow-patterns` (in the framework repository, not published to npm), [17 examples in `agbossjs/agboss-examples`](https://github.com/agbossjs/agboss-examples) | Apache-2.0 | End-to-end multi-agent workflows and flow pattern blueprints |
| Documentation Site | [agboss.dev](https://agboss.dev) | Apache-2.0 | Compiler-checked guides, API reference, `/llms.txt`, and `/llms-full.txt` |
