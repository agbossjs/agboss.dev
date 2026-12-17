---
title: Installation
description: "Install the AGBoss TypeScript runtime (@agboss/core) and static compiler (@agboss/cli) in a new or existing Node.js 22.16+ project with auto-synced AI coding skills."
---

Installing AGBoss gives you the lightweight production runtime (`@agboss/core`), focused subpath entries (`@agboss/core/dto`, `@agboss/core/units`, `@agboss/core/models`, `@agboss/core/testing`, `@agboss/core/eval`, `@agboss/core/mcp`, `@agboss/core/rag`, `@agboss/core/a2a`, `@agboss/core/stores`, `@agboss/core/eslint`), 13 bundled AI coding-agent reference modules (`node_modules/@agboss/core/skills/agboss/`), and the `@agboss/cli` static compiler and developer toolkit (`agboss`). Importing `@agboss/core` has zero side effects: tracing, MCP, and SQLite load only when an application uses them.

> **Current Release (`v0.1.3`):** `@agboss/core@0.1.3` and `@agboss/cli@0.1.3` are published on the public npm registry (`registry.npmjs.org`), together with `@agboss/langfuse`, `@agboss/postgres`, `@agboss/mongodb`, `@agboss/redis`, `@agboss/mysql`, `@agboss/github`, `@agboss/telegram` and `@agboss/slack` at the same version. Scaffold a new project with `npx --yes --package=@agboss/cli agboss create my-app` or explore the 17 verified examples in [`agbossjs/agboss-examples`](https://github.com/agbossjs/agboss-examples).

## Option 1: Create a new project (`npx --yes --package=@agboss/cli agboss create my-app`)

The fastest way to start a new project from scratch is with `npx --yes --package=@agboss/cli agboss create` (or `npm exec --yes --package=@agboss/cli -- agboss create`, short alias `agboss c`):

```bash
npx --yes --package=@agboss/cli agboss create my-app
cd my-app
npm install
```

What happens when you run these three commands:

1. **Pre-wired `package.json` (`@agboss/core` + `@agboss/cli`):** `npx --yes --package=@agboss/cli agboss create my-app` creates a ready-to-run TypeScript project where `package.json` already places `@agboss/core` in `dependencies` and `@agboss/cli` in `devDependencies`, alongside committed `AGENTS.md` and `CLAUDE.md` (`@AGENTS.md`) files.
2. **Automatic `postinstall` types & skill unpacking:** When you run `npm install`, the `"postinstall": "agboss check --sync-only"` hook (it checks nothing, it only writes):
   - Generates **`.agboss/types.d.ts`** so TypeScript immediately knows the Path Scope input of every node (`Tracked<Dto, Producer>`), `app.execute`, and test scripts.
   - Unpacks the **version-matched skills of the bundle** (`agboss` with `SKILL.md` + `references/01..13`, including `13-migrating-from-langgraph.md`, `agboss-pipeline` and `agboss-evolve`) into `.agents/skills/<name>/`, linked from `.claude/skills/<name>`, so Claude Code, Cursor, Codex, Windsurf, and Copilot write idiomatic AGBoss `0.1.3` code from the first prompt (`npx agboss skills status` shows what is installed, `npx agboss skills sync` brings it up to date).
3. **Interactive or non-interactive scaffolding:** Pass `--yes` and component flags directly in scripts or CI:

```bash
npx --yes --package=@agboss/cli agboss create support-desk --yes --agents "triage:Sorts requests,answerer:Answers questions" --tools "answerer:search_orders"
```

Every scaffolded project also includes:
- **Typed workflow skeleton & settings:** `@WorkflowStart`, `@Router`, `@Agent` classes with `*.prompt.md` files, `@WorkflowFinish`, `@Application`, and `src/config/` (a `defineEnv` file `app.env.ts` and a `test` profile; add `prod.config.ts` and others as you need them).
- **Pre-configured ESLint flat config (`eslint.config.js` via `@agboss/core/eslint`):** Enforces `agboss/no-component-state` (stateless singleton components), `agboss/no-direct-time` (using injected `Clock` instead of `Date.now()` / `setTimeout`), and `FLOW_CHAIN_RULE` (`@stylistic/newline-per-chained-call` — one chained method call per line in `*.workflow.ts`):

```ts title="eslint.config.ts"
import { agbossPlugin, FLOW_CHAIN_RULE } from "@agboss/core/eslint";

export default [
  {
    plugins: { agboss: agbossPlugin },
    rules: {
      "agboss/no-component-state": "error",
      "agboss/no-direct-time": "error",
    },
  },
  {
    files: ["**/*.workflow.ts"],
    rules: {
      ...FLOW_CHAIN_RULE,
    },
  },
];
```

## Option 2: Add AGBoss to an existing project (why there are two packages)

To add AGBoss to an existing Node.js 22.16+ service or monorepo, install the runtime and the CLI in three steps:

```bash
npm install @agboss/core
npm install -D @agboss/cli
npx agboss check
```

### Why is AGBoss split into `@agboss/core` and `@agboss/cli`?

| Package | Where It Belongs | What It Contains & Why |
| :--- | :--- | :--- |
| **[`@agboss/core`](https://www.npmjs.com/package/@agboss/core)** | `dependencies` | **Lightweight production runtime** shipped into your Docker / Kubernetes container image: decorators (`@Application`, `@Workflow`, `@Agent`, `@Action`, `@Router`, `@Arbiter`, `@Tool`, `@Budget`, `@PiiPolicy`, `@ToolApproval`, `@Channel`), execution graph engine, DI container, storage (`@DatabaseStorage` with the built-in in-memory and `SqliteDriver` drivers), subpath entries (`@agboss/core/dto`, `@agboss/core/units`, `@agboss/core/models`, `@agboss/core/testing`, `@agboss/core/eval`, `@agboss/core/mcp`, `@agboss/core/rag`, `@agboss/core/a2a`, `@agboss/core/stores`, `@agboss/core/eslint`), and the bundled AI coding skills (`skills/agboss/`). |
| **[`@agboss/cli`](https://www.npmjs.com/package/@agboss/cli)** | `devDependencies` | **Developer & CI toolchain** kept out of production container images: the static graph compiler (`agboss check`, `agboss check --against` for compatibility), the project gate (`agboss gate check` / `agboss gate run`, with `--models` and `--cassettes`), the build manifest (`agboss build`), code generator (`agboss generate`), watch-mode compiler (`agboss dev`), LangGraph Studio bridge (`agboss studio`), and local visual UI servers (`agboss eval ui`, `agboss hub ui`, `agboss eval show --html`, `agboss hub show --html`). |

Point `"agboss": { "application": "src/my-app.application.ts" }` in your `package.json`, then scaffold and wire components using `agboss generate` (alias `agboss g`) by their full names (including kind suffix):

```bash
npx agboss g agent billing-agent --workflow support-desk-workflow --description "Handles invoices"
npx agboss g tool refund-tool --workflow support-desk-workflow --agent billing-agent
npx agboss g openapi pets --url ./pets.yaml --workflow support-desk-workflow --agent billing-agent
```

## How do I verify my installation?

Run `agboss check` to generate `.agboss/types.d.ts` and statically verify every flow path, DTO handoff, `defineEnv` declaration, and prompt file offline without making any LLM calls (it reads no `.env` and no process variable; a missing variable is the project gate's, `agboss gate check <trigger>`). The skills are synced by `postinstall` (`agboss check --sync-only`) or `npx agboss skills sync`:

```bash
npx agboss check
```

Continue to the [Quick start](/getting-started/quick-start/) to build and execute your first workflow.
