---
title: Changelog & Release Notes
description: Release history, architectural milestones, and npm package versioning (@agboss/core, @agboss/cli, @agboss/langfuse, @agboss/postgres, @agboss/mongodb, @agboss/redis, @agboss/mysql, @agboss/github, @agboss/telegram, @agboss/slack) for AGBoss, HarnessDSL for agent harnesses.
---

This page tracks releases and architectural milestones of the AGBoss framework. Every TypeScript snippet of the current documentation pages is compiled against the released packages by `check:docs` in CI, except the few short excerpts marked as such (the Feature Explorer's snippets are excerpts too).

## What is in AGBoss `v0.1.3` (Latest Release)

> **Release status:** all ten packages — `@agboss/core`, `@agboss/cli`, `@agboss/langfuse`, `@agboss/postgres`, `@agboss/mongodb`, `@agboss/redis`, `@agboss/mysql`, `@agboss/github`, `@agboss/telegram` and `@agboss/slack` — are published at `0.1.3` on the public npm registry (`registry.npmjs.org`) under the `latest` dist-tag.

AGBoss is organized as ten Apache 2.0 packages — `@agboss/core` (the core runtime, decorators, **HarnessDSL (`HDSL`)** flow syntax, SQLite stores, testing harness, and bundled coding-agent skills), `@agboss/cli` (the `agboss` CLI), `@agboss/langfuse` (Langfuse tracing), the stores `@agboss/postgres`, `@agboss/mongodb`, `@agboss/redis` and `@agboss/mysql`, and the pause channels `@agboss/github`, `@agboss/telegram` and `@agboss/slack`. Key capabilities in `v0.1.3` include:

`0.1.3` removes no name and needs no codemod, and its entries each state their migration in the [`CHANGELOG.md`](https://github.com/agbossjs/agboss/blob/v0.1.3/CHANGELOG.md) of the `v0.1.3` tag. The few that need a step: re-generate an earlier `agboss generate openapi` client with `--force`; a store of your own accepts the third argument of `ExecutionLeaseRepository.requestCancel`; a retrieval source that injected `Embeddings` to embed the query reads `options.queryVector` instead; and every workflow's `configHash` changes once on upgrade, because the agent loop's frame texts changed. The entry-by-entry history is the [Wiki's Changelog](https://github.com/agbossjs/agboss/wiki/Changelog). The migration from 0.1.1 is [What's new in 0.1.2](/upgrading-to-0-1-2/).

| Area | What `0.1.3` ships |
| :--- | :--- |
| **Models and embeddings** | `AnthropicDriver`, `GeminiDriver` and `VertexGeminiDriver` call Anthropic's and Google's own APIs with no SDK, under the provider's timeout, retry policy, rate limit and breaker; `ModelKind.Embeddings` with `OpenAiCompatibleEmbeddingsDriver`, `GeminiEmbeddingsDriver` and `VertexGeminiEmbeddingsDriver`, the injectable `Embeddings`, and `@Rag({ embeddingModel, dimensions })` (#1517, #1518, #1519) |
| **Knowledge bases** | `@Rag({ retrieval })` retrieves by words, by meaning or both fused (`fuseRetrievals`, `CompositeHybridRagSource`; `PostgresHybridRagSource` in `@agboss/postgres/rag` for full text plus pgvector), and `agboss check` refuses a retrieval a source does not serve (`[rag.unsupported-capability]`) (#1551) |
| **Channels** | the pause channels `@agboss/github`, `@agboss/telegram` and `@agboss/slack`; a channel's `poll()` can say who answered (`ChannelOutcome.decided(value, { actor })`, `ChannelOutcome.replied`), and `channelTransportContract` is the published suite of a channel package (#1520) |
| **Agent loops** | `loopPolicy` spin protection (`LimitError.ToolSpin`), trusted mid-loop guidance with `ToolRefusal.of` and `withToolGuide`, and audited operator steering with `app.steer` and `agboss steer` (#1525, #1527, #1529) |
| **Held executions** | a per-reason `holdPolicy`: a tree is lifted only onto a build proven to continue it, every hold is escalated, an opt-in `ttl` cancels with the full undo; a cancel is bound to the hold it was decided on (#1552) |
| **Evaluation and cost** | `agboss gate run model-switch`, a spend limit per period and gate notifications (#726); `agboss eval matrix --profiles` (#1476); `agboss eval shadow-replay` (#1477); `agboss eval triage` (#1558); expected cost and latency by percentile with `app.executionExpectations` and `agboss executions stats` (#1550) |
| **Generated code** | `agboss generate openapi` writes clients and tools that pass the effect, timeout and test gates of 0.1.2 (#1526) |
| **Packages** | `@agboss/mysql`, `@agboss/github`, `@agboss/telegram` and `@agboss/slack` are new; `@agboss/langfuse`, `@agboss/postgres`, `@agboss/mongodb` and `@agboss/redis` are released with the core at `0.1.3` |

## Package naming and version history

AGBoss publishes the official scoped [`@agboss/core`](https://www.npmjs.com/package/@agboss/core), [`@agboss/cli`](https://www.npmjs.com/package/@agboss/cli), [`@agboss/langfuse`](https://www.npmjs.com/package/@agboss/langfuse), [`@agboss/postgres`](https://www.npmjs.com/package/@agboss/postgres), [`@agboss/mongodb`](https://www.npmjs.com/package/@agboss/mongodb), [`@agboss/redis`](https://www.npmjs.com/package/@agboss/redis), [`@agboss/mysql`](https://www.npmjs.com/package/@agboss/mysql), [`@agboss/github`](https://www.npmjs.com/package/@agboss/github), [`@agboss/telegram`](https://www.npmjs.com/package/@agboss/telegram) and [`@agboss/slack`](https://www.npmjs.com/package/@agboss/slack) packages under the `agboss` npm organization on `registry.npmjs.org`:

- **`0.1.3` (Latest Published Release):** Native Anthropic and Gemini drivers, embeddings and hybrid retrieval, the GitHub, Telegram and Slack pause channels, spin protection and steering for agent loops, hold policy, and the last eval gates, for all ten packages on `registry.npmjs.org`; it removes no name of `0.1.2`.
- **`0.1.2` (Previous Release):** Declared effects, bounded steps and models, a build manifest, the signed eval loop and resume across a deployment; a breaking release with no compatibility layer; see [What's new in 0.1.2](/upgrading-to-0-1-2/).
- **`0.0.1` (Historical npm Placeholder):** Initial package-name reservation published during repository setup; superseded by `0.1.0`, `0.1.1`, `0.1.2` and `0.1.3`.
- **`0.1.1` (Earlier Release):** The API rework of `@agboss/core` and `@agboss/cli`, a hard break from `0.1.0` with no compatibility layer; its docs are archived at [/0.1.1/](/0.1.1/).
- **`0.1.0` (First Release):** First public release of the framework and the CLI; its API is not supported by `0.1.3`; its docs are archived at [/0.1.0/](/0.1.0/).

When upgrading from earlier pre-release layouts that imported deprecated subpath entry points such as `@agboss/core/graph` or `@agboss/core/router`, run `npx agboss migrate imports` to rewrite imports to the canonical entry points (`@agboss/core`, `@agboss/core/dto`, `@agboss/core/models`, `@agboss/core/units`, `@agboss/core/stores`, `@agboss/core/rag`, `@agboss/core/mcp`, `@agboss/core/a2a`, `@agboss/core/describe`, `@agboss/core/testing`, `@agboss/core/eval`, `@agboss/core/eslint`). It does not rewrite the 0.1.2 changes, which have no codemod.
