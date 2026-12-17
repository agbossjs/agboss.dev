#!/usr/bin/env node
/**
 * Switches `agboss.dev` deterministically between `--pre-release` (`v0.1.3-rc`,
 * `isPublishedToRegistry: false`) and `--published` (`v0.1.3`, `isPublishedToRegistry: true`)
 * across `src/config/release.ts`, homepage frontmatter, quickstart/installation callouts,
 * changelog, and security policy.
 *
 * Usage:
 *   npm run release:mode -- --published
 *   npm run release:mode -- --pre-release
 */
import assert from "node:assert/strict";
import { readFileSync, writeFileSync } from "node:fs";
import { dirname, join, resolve } from "node:path";
import { fileURLToPath } from "node:url";

const DEFAULT_ROOT = resolve(dirname(fileURLToPath(import.meta.url)), "..");
const argv = process.argv.slice(2);
const wantPublished = argv.includes("--published");
const wantPreRelease = argv.includes("--pre-release");
const rootIdx = argv.indexOf("--root");
const ROOT = rootIdx !== -1 && argv[rootIdx + 1] ? resolve(argv[rootIdx + 1]) : DEFAULT_ROOT;

if ((wantPublished && wantPreRelease) || (!wantPublished && !wantPreRelease)) {
  console.error("Usage: node scripts/set-release-mode.mjs <--published | --pre-release> [--root <dir>]");
  process.exit(1);
}

const TRANSFORMS = [
  {
    file: "src/config/release.ts",
    preRelease: [
      "\tisPublishedToRegistry: false,",
      "\tdisplayVersion: 'v0.1.3-rc',",
      "\treleaseChannelLabel: 'pre-release',",
      "\tsoftwareVersion: '0.1.3-rc',",
    ].join("\n"),
    published: [
      "\tisPublishedToRegistry: true,",
      "\tdisplayVersion: 'v0.1.3',",
      "\treleaseChannelLabel: 'latest',",
      "\tsoftwareVersion: '0.1.3',",
    ].join("\n"),
  },
  {
    file: "src/content/docs/getting-started/installation.md",
    preRelease:
      "> **Pre-Release Status (`v0.1.3-rc`):** The current repository source in [`agbossjs/agboss`](https://github.com/agbossjs/agboss) targets **`0.1.3` (`v0.1.3-rc` pre-release)**. On the public npm registry (`registry.npmjs.org`), `@agboss/core@0.0.1` and `@agboss/cli@0.0.1` are currently initial placeholder packages while `0.1.3` completes pre-release verification. Until `0.1.3` is published to npm, run the examples via [`agbossjs/agboss-examples`](https://github.com/agbossjs/agboss-examples) (`node ./scripts/pack-framework.mjs && node ./scripts/install-packed.mjs`) or pack local tarballs from [`agbossjs/agboss`](https://github.com/agbossjs/agboss) (`npm run build && npm pack --workspaces`).",
    published:
      "> **Current Release (`v0.1.3`):** `@agboss/core@0.1.3` and `@agboss/cli@0.1.3` are published on the public npm registry (`registry.npmjs.org`), together with `@agboss/langfuse`, `@agboss/postgres`, `@agboss/mongodb`, `@agboss/redis`, `@agboss/mysql`, `@agboss/github`, `@agboss/telegram` and `@agboss/slack` at the same version. Scaffold a new project with `npx --yes --package=@agboss/cli agboss create my-app` or explore the 17 verified examples in [`agbossjs/agboss-examples`](https://github.com/agbossjs/agboss-examples).",
  },
  {
    file: "src/content/docs/getting-started/quick-start.md",
    preRelease:
      "> **Pre-Release Status (`v0.1.3-rc`):** The current repository source in [`agbossjs/agboss`](https://github.com/agbossjs/agboss) targets **`0.1.3` (`v0.1.3-rc`)**, while `@agboss/core@0.0.1` and `@agboss/cli@0.0.1` on `registry.npmjs.org` are initial placeholder packages. To run a verified starter today before `0.1.3` is published to npm, clone [`agbossjs/agboss-examples`](https://github.com/agbossjs/agboss-examples) (`node ./scripts/pack-framework.mjs && node ./scripts/install-packed.mjs && cd 01-hello-agboss`) or install local tarballs packed from [`agbossjs/agboss`](https://github.com/agbossjs/agboss).",
    published:
      "> **Current Release (`v0.1.3`):** `@agboss/core@0.1.3` and `@agboss/cli@0.1.3` are published on `registry.npmjs.org`. Run `npx --yes --package=@agboss/cli agboss create my-app` to scaffold a new project or clone [`agbossjs/agboss-examples`](https://github.com/agbossjs/agboss-examples) (`cd 01-hello-agboss && npm install`) to run the verified starter.",
  },
  {
    file: "src/content/docs/changelog.md",
    preRelease: [
      "## What is in AGBoss `v0.1.3-rc` (Pre-Release Source)",
      "",
      "> **Release status notice:** The current repository source targets **`0.1.3` (`v0.1.3-rc` pre-release)**. On the public npm registry (`registry.npmjs.org`), `@agboss/core@0.0.1` and `@agboss/cli@0.0.1` are currently initial placeholder packages while `0.1.3` completes pre-release verification. Until `0.1.3` is published to npm, build and pack tarballs from [`github.com/agbossjs/agboss`](https://github.com/agbossjs/agboss) (`make check && npm pack --workspaces`).",
      "",
      "AGBoss is organized as ten Apache 2.0 packages — `@agboss/core` (the core runtime, decorators, **HarnessDSL (`HDSL`)** flow syntax, SQLite stores, testing harness, and bundled coding-agent skills), `@agboss/cli` (the `agboss` CLI), `@agboss/langfuse` (Langfuse tracing), the stores `@agboss/postgres`, `@agboss/mongodb`, `@agboss/redis` and `@agboss/mysql`, and the pause channels `@agboss/github`, `@agboss/telegram` and `@agboss/slack`. Key capabilities in `v0.1.3-rc` include:",
    ].join("\n"),
    published: [
      "## What is in AGBoss `v0.1.3` (Latest Release)",
      "",
      "> **Release status:** all ten packages — `@agboss/core`, `@agboss/cli`, `@agboss/langfuse`, `@agboss/postgres`, `@agboss/mongodb`, `@agboss/redis`, `@agboss/mysql`, `@agboss/github`, `@agboss/telegram` and `@agboss/slack` — are published at `0.1.3` on the public npm registry (`registry.npmjs.org`) under the `latest` dist-tag.",
      "",
      "AGBoss is organized as ten Apache 2.0 packages — `@agboss/core` (the core runtime, decorators, **HarnessDSL (`HDSL`)** flow syntax, SQLite stores, testing harness, and bundled coding-agent skills), `@agboss/cli` (the `agboss` CLI), `@agboss/langfuse` (Langfuse tracing), the stores `@agboss/postgres`, `@agboss/mongodb`, `@agboss/redis` and `@agboss/mysql`, and the pause channels `@agboss/github`, `@agboss/telegram` and `@agboss/slack`. Key capabilities in `v0.1.3` include:",
    ].join("\n"),
  },
  {
    file: "src/content/docs/changelog.md",
    preRelease: [
      "- **`0.1.3-rc` (Current Pre-Release in Source):** The 0.1.3 framework and CLI implementation on `main` in [`agbossjs/agboss`](https://github.com/agbossjs/agboss), verified against the 17-project executable proof suite in [`agbossjs/agboss-examples`](https://github.com/agbossjs/agboss-examples).",
      "- **`0.0.1` (Published npm Placeholder):** Initial package-name reservation currently published on `registry.npmjs.org`. Do not depend on `0.0.1` for application development; use packed `0.1.3` tarballs from source until `0.1.3` is published; `0.1.0` is an older API.",
    ].join("\n"),
    published: [
      "- **`0.1.3` (Latest Published Release):** Native Anthropic and Gemini drivers, embeddings and hybrid retrieval, the GitHub, Telegram and Slack pause channels, spin protection and steering for agent loops, hold policy, and the last eval gates, for all ten packages on `registry.npmjs.org`; it removes no name of `0.1.2`.",
      "- **`0.1.2` (Previous Release):** Declared effects, bounded steps and models, a build manifest, the signed eval loop and resume across a deployment; a breaking release with no compatibility layer; see [What's new in 0.1.2](/upgrading-to-0-1-2/).",
      "- **`0.0.1` (Historical npm Placeholder):** Initial package-name reservation published during repository setup; superseded by `0.1.0`, `0.1.1`, `0.1.2` and `0.1.3`.",
    ].join("\n"),
  },
  {
    file: "src/content/docs/community.mdx",
    preRelease: "See what is in v0.1.3-rc and what is currently in progress.",
    published: "See what shipped in v0.1.3 and what is currently in progress.",
  },
  {
    file: "src/content/docs/examples/verified-examples.md",
    preRelease:
      "> **Pre-Release Setup (`v0.1.3-rc`):** From the [`agbossjs/agboss-examples`](https://github.com/agbossjs/agboss-examples) repository root, run `node ./scripts/pack-framework.mjs && node ./scripts/install-packed.mjs` once to build and install the `0.1.3` release-candidate tarballs into all 7 projects before running per-project commands.",
    published:
      "> **Setup (`v0.1.3`):** `@agboss/core@0.1.3` and `@agboss/cli@0.1.3` are published on `registry.npmjs.org`. Run `npm install` inside any example directory (or `node ./scripts/install-published.mjs --live-registry --version 0.1.3` from the [`agbossjs/agboss-examples`](https://github.com/agbossjs/agboss-examples) repository root) before running per-project commands.",
  },
  {
    file: "SECURITY.md",
    preRelease: "| `0.1.3-rc` (pre-release) | Yes |",
    published: "| `0.1.3` (latest) | Yes |",
  },
];

for (const item of TRANSFORMS) {
  const absPath = join(ROOT, item.file);
  const current = readFileSync(absPath, "utf8");
  const from = wantPublished ? item.preRelease : item.published;
  const to = wantPublished ? item.published : item.preRelease;

  if (current.includes(to)) {
    continue;
  }
  assert.equal(
    current.includes(from),
    true,
    `Expected snippet not found in ${item.file} when switching to ${wantPublished ? "published" : "pre-release"} mode.`,
  );
  writeFileSync(absPath, current.replace(from, to), "utf8");
}

console.log(
  `[release:mode] Switched agboss.dev to ${wantPublished ? "PUBLISHED (v0.1.3 / latest)" : "PRE-RELEASE (v0.1.3-rc / pre-release)"} mode.`,
);
