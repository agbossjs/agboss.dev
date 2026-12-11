---
title: Environments, Secrets & Units
description: Configure an application's settings with defineEnv, env(), secret(), per-profile values via configureEnv, and explicit unit types (usd, seconds, minutes, hours).
---

An application's settings are one `defineEnv` dictionary in a `*.env.ts` file next to the application: `env(...)` and `secret(...)` references to process variables, read once when the application starts. The values of a deployment are a profile that overrides them with `configureEnv`; there is no environment contract class and no per-environment file.

Workflows and components never read `process.env` (the `agboss/no-process-env` lint rule rejects it); they take the resolved values as a dependency.

## Declare the variables with `defineEnv`

`defineEnv` declares typed references to the process's variables in one frozen dictionary. A reference is a name, a parser and an optional default, not a value. A missing or unparsable variable fails the start with `ConfigError.Environment`, every problem at once, naming the variable and the key and never a value. The readers are `env` (text, same as `env.text`), `env.integer`, `env.number`, `env.boolean`, `env.duration` (`30d`, `24h`), `env.ttl` (`forever`), `env.bytes` (`64kb`, `10mb`) and `env.usd`, each with `{ default }` and `.optional("VAR")` (unset is `undefined`), plus `secret` and `secret.optional`.

```ts title="src/app.env.ts" file=src/app.env.ts
import { defineEnv, env, secret } from "@agboss/core";

export const appEnv = defineEnv({
  port: env.integer("PORT", { default: 8080 }),
  debug: env.boolean("DEBUG", { default: false }),
  apiKey: secret("SUPPORT_API_KEY"),
  webhookUrl: env.optional("WEBHOOK_URL"),
});
```

A reference can stand directly in a decorator option (a storage driver's `path`, a provider's `baseUrl`). The dictionary is also a dependency token: `deps: [appEnv]` injects `InferEnv<typeof appEnv>`, resolved once per container.

```ts title="src/services/support-config.service.ts" file=src/services/support-config.service.ts
import { Injectable, type InferEnv } from "@agboss/core";
import { appEnv } from "../app.env.js";

@Injectable({ deps: [appEnv] })
export class SupportConfigService {
  constructor(private readonly settings: InferEnv<typeof appEnv>) {}

  listenPort(): number {
    return this.settings.port;
  }
}
```

## Secrets

`secret("VAR")` resolves to a `Secret` that prints as `***` in `String()`, `JSON.stringify()`, `util.inspect`, logs and traces; call `.reveal()` only to hand the value to a wire client. A secret has no default and no literal, and it comes only from its process variable: a profile that sets one is refused. Model provider keys and storage driver connections are references of the driver (`secret("OPENROUTER_API_KEY")`), read when the application starts, not keys of your `defineEnv`.

## Profiles: values per deployment

A profile is a file `src/config/<name>.config.ts` next to the application file; `configureEnv(appEnv, overrides)` sets keys of the dictionary, and a key it leaves out is read from the process.

<!-- snippet-context
import { defineEnv, env } from "@agboss/core";
const appEnv = defineEnv({
  port: env.integer("PORT", { default: 8080 }),
  debug: env.boolean("DEBUG", { default: false }),
});
// @snippet
-->

```ts
import { configureEnv, defineConfig } from "@agboss/core";

export default defineConfig({
  env: configureEnv(appEnv, { port: 3000, debug: true }),
});
```

- `createApp(App, { profile: "prod" })` selects a profile (`"prod,economy"` or a list layers left to right; the default is `dev`), and `processEnv` supplies the variable map. `createApp` has no `env` option. The CLI takes `--profile`.
- `testWith(App)` runs on the `test` profile, so a test never reaches dev's addresses. `testWith(App, { env: configureEnv(appEnv, { port: 0 }) })` overrides a few values for one test; the `env` option takes only `configureEnv(...)` overrides, one or a list.
- `agboss check` needs no variable and no secret, and lists the process variables the application needs by name; `agboss gate check <trigger>` fails (`[environment.missing-variable]`, exit 7) on a required one that is unset.

## Why AGBoss requires explicit unit factories (`@agboss/core/units`)

Raw numbers in configuration are a major source of production bugs (confusing `30` seconds with `30` milliseconds, or passing negative/NaN floats as dollar budgets). Every timeout, TTL, retention window, and dollar amount in AGBoss uses branded unit factories from `@agboss/core/units`:

| Factory | Return Type | Validation & Usage |
| :--- | :--- | :--- |
| `usd(amount)` | `Usd` | Verifies finite `amount >= 0`; used in `@Budget.maxSpend()`, `SpendRecorder.record()`, and `replyWith(..., { cost })`. |
| `seconds(n)` | `Milliseconds` | Converts non-negative seconds to branded `Milliseconds` (`timeout`, `shutdownTimeout`, quorum `deadline`). |
| `minutes(n)` | `Milliseconds` | Converts non-negative minutes to branded `Milliseconds` (model provider `timeout`, circuit breaker cooldowns). |
| `hours(n)` | `Milliseconds` | Converts non-negative hours to branded `Milliseconds` (`retention: { pauseRecords: hours(24) }`, long quorum deadlines). |
