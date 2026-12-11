---
title: Introduction
description: "AGBoss is HarnessDSL: a typed language for agent harnesses, embedded in TypeScript and compiled to LangGraph. Its compiler rejects a harness that would break in production before any model is called; its runtime keeps its guarantees when things fail."
slug: 0.1.1/getting-started/introduction
---

**AGBoss** is **HarnessDSL**: a typed language for agent harnesses, embedded in TypeScript and compiled to [LangGraph](https://www.langchain.com/langgraph). Verified before they run. Correct when things go wrong. Built to evolve for years.

A harness is everything around the model: the agents, routers, actions and tools, the paths between them, the budgets, the human approvals and the rollback when a step fails. In AGBoss you write it as typed decorator classes and flow paths. The compiler, `agboss check`, rejects a harness that would break in production before any model is called. The runtime keeps its guarantees under failure, and tests that break it on purpose prove them.

AGBoss 0.1.1 is published on npm as six Apache-2.0 packages:

| Package | Role | Where it goes |
| :--- | :--- | :--- |
| [`@agboss/core`](https://www.npmjs.com/package/@agboss/core) | Runtime: decorators, flow engine, dependency injection, testing, budgets, PII policies | `dependencies` |
| [`@agboss/cli`](https://www.npmjs.com/package/@agboss/cli) | Compiler (`agboss check`), project scaffolder (`agboss create`), code generator, dev tools | `devDependencies` |
| [`@agboss/langfuse`](https://www.npmjs.com/package/@agboss/langfuse) | Langfuse tracing: `LangfuseTracer`, an adapter for `createApp({ tracerProvider })` | `dependencies` |
| [`@agboss/postgres`](https://www.npmjs.com/package/@agboss/postgres) | PostgreSQL stores shared by several instances | `dependencies` |
| [`@agboss/mongodb`](https://www.npmjs.com/package/@agboss/mongodb) | MongoDB stores shared by several instances | `dependencies` |
| [`@agboss/redis`](https://www.npmjs.com/package/@agboss/redis) | Redis stores for leases, the child work queue and rate limits | `dependencies` |

The brand name expands to Agent Graph Builder Open Source System.

## What is AGBoss?

AGBoss is a language embedded in TypeScript, not a separate syntax. A harness is a set of decorated classes (`@Agent`, `@Router`, `@Arbiter`, `@Action`, `@Tool`, `@Budget`, `@PiiPolicy`) assembled by one `@Application` through constructor dependency injection. Paths between them are written in the flow DSL, one chained call per line:

```text
onStart(ChatWorkflowStart)
  .toRouter(MainRouter)
  .onRoute(toAgent(SupportAgent).toFinish(ChatWorkflowFinish))
```

`agboss check` reads those paths and the DTO classes that cross them. It reports every violation at once, with a stable code, before any model call: an input no path provides (`[input.missing-on-path]`), a value read after it was renewed (`[input.outdated-on-path]`), a side-effecting action with no compensation (`[flow.uncompensated-action]`). It also writes `.agboss/types.d.ts`, so every path and `app.execute` are typed.

At run time, declared compensation unwinds in LIFO order, budgets stop spend before a call, PII is masked at the model boundary, human approvals are two-phase pauses, and several instances share work through execution leases. [Guarantees](/0.1.1/guarantees/) lists each guarantee with its boundary and the check that proves it.

## How is it different from LangGraph?

LangGraph is the graph runtime and checkpointing engine. AGBoss compiles to it: every `@Workflow` becomes a LangGraph `StateGraph`, and each agent runs its tool loop as a subgraph, so you can open a workflow in LangGraph Studio.

The difference is what is checked and who owns the guarantees. A raw LangGraph graph shares one mutable state object and connects nodes by string edges, so a missing input or a stale loop value fails at run time. In AGBoss, each node declares typed input and output DTOs, the compiler checks every path, and compensation, budgets, pauses and leases are declared on components and tested, not hand-built per graph. See [Path Scope](/0.1.1/concepts/path-scope/) and [Architecture](/0.1.1/concepts/architecture/).

## What do I need to run it?

- Node.js 22.16 or newer and TypeScript.
- A model provider you declare yourself. AGBoss has no built-in provider and no default one: list a `@ModelProvider` (for example an OpenRouter or OpenAI-compatible driver) in `@Application({ providers })`. The API key is a `secret("...")` reference in the application's `defineEnv`, never a literal.
- No database for a first run: with no `storage`, records live in memory. For several instances, add `@agboss/postgres` or `@agboss/mongodb`, and `@agboss/redis` for coordination.
- No API key for tests: `testWith(Application)` from `@agboss/core/testing` runs the whole application offline with scripted models.

## Where do I start?

1. Scaffold a project: `npm exec --yes --package=@agboss/cli@0.1.1 -- agboss create my-app`, then `cd my-app && npm install`. The install runs `agboss check` and unpacks reference guides for your AI coding agent into `.claude/skills/agboss/`.
2. Follow the [Quick start](/0.1.1/getting-started/quick-start/), or see [Installation](/0.1.1/getting-started/installation/) to add AGBoss to an existing project.
3. Run the standalone applications in [`agbossjs/agboss-examples`](https://github.com/agbossjs/agboss-examples), described in the [Examples guide](/0.1.1/examples/verified-examples/).
4. Coming from 0.1.0? Read [What's new in 0.1.1](/0.1.1/upgrading-to-0-1-1/). 0.1.1 is a hard break with no 0.1.0 compatibility.
5. Read how to [test agents](/0.1.1/guides/testing-agents/) with `testWith` and `testUnit`, and the [Architecture](/0.1.1/concepts/architecture/) overview.
