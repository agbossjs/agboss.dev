---
title: "@HealthCheck & Pod Lifecycle"
description: Reference for @HealthCheck, app.checkLiveness(), app.checkReadiness(), graceful SIGTERM pod shutdown, and 4-stage lifecycle hooks in AGBoss.
---

AGBoss applications running in Kubernetes or multi-instance worker clusters expose liveness and readiness health probes via `await app.checkLiveness()` and `await app.checkReadiness()`, register custom dependency probes with `@HealthCheck`, and coordinate graceful `SIGTERM` / `SIGINT` lease handoff through the 4-stage container lifecycle (`OnInit`, `OnStart`, `OnStop`, `OnDestroy`).

## Complete `@HealthCheck`, Liveness, and Readiness example

```ts title="src/health/claims-api.health-check.ts" file=src/health/claims-api.health-check.ts
import {
  HealthCheck,
  HealthCheckResult,
  Injectable,
  type HealthCheckContext,
  type OnDestroy,
  type OnInit,
  type OnStart,
  type OnStop,
} from "@agboss/core";
import { seconds } from "@agboss/core/units";

@Injectable()
export class ClaimsApiService implements OnInit, OnStart, OnStop, OnDestroy {
  private ready = false;

  onInit(): void {
    // 1. Runs in topological dependency order during createApp(): opens its own connection
    this.ready = true; // a field is wired only in the constructor or onInit / onReady / onBeforeDestroy / onDestroy ([state.instance-field])
  }

  onStart(): void {
    // 2. Runs after all onInit() hooks complete, before the first execution
  }

  onStop(): void {
    // 3. Runs in reverse topological order on app.close() / SIGTERM: stop taking work
  }

  onDestroy(): void {
    // 4. Final cleanup after active execution leases are released
    this.ready = false;
  }

  ping(): Promise<boolean> {
    return Promise.resolve(this.ready);
  }
}

// name and timeout are optional: the class name in kebab-case, seconds(5)
@HealthCheck({
  timeout: seconds(2),
  deps: [ClaimsApiService],
})
export class ClaimsApiHealthCheck {
  constructor(private readonly claimsApiService: ClaimsApiService) {}

  // sync or async; ctx.signal aborts when the check passes its timeout
  async check(_ctx?: HealthCheckContext): Promise<HealthCheckResult> {
    return (await this.claimsApiService.ping())
      ? HealthCheckResult.healthy()
      : HealthCheckResult.degraded("claims API warming up");
  }
}
```

<!--
```ts file=src/worker.database-storage.ts
import { DatabaseStorage, SqliteDriver } from "@agboss/core";
import { hours } from "@agboss/core/units";

@DatabaseStorage({
  name: "worker-database-storage",
  driver: SqliteDriver.inMemory(),
  auditLogTtl: hours(24),
  ledgerEntriesTtl: hours(24),
})
export class WorkerDatabaseStorage {}
```
```ts file=src/worker-ping.workflow.ts
import { Budget, BudgetPeriod, BudgetScope, Workflow, WorkflowFinish, WorkflowStart, onStart, type BudgetHandler, Ttl } from "@agboss/core";
import { WorkflowStartTextDto } from "@agboss/core/dto";
import { usd, type Usd } from "@agboss/core/units";

@WorkflowStart({ name: "worker-ping-workflow-start", description: "Start", input: WorkflowStartTextDto })
export class WorkerPingStart {}
@WorkflowFinish({ name: "worker-ping-workflow-finish", description: "Finish", output: WorkflowStartTextDto })
export class WorkerPingFinish {}

@Workflow({
  name: "worker-ping-workflow",
  version: "1.0.0",
  historyTtl: Ttl.Forever,
  flow: [
    onStart(WorkerPingStart)
      .toFinish(WorkerPingFinish),
  ],
})
export class WorkerPingWorkflow {}

@Budget({ name: "worker-app-budget", scope: BudgetScope.Application, period: BudgetPeriod.Day })
export class WorkerAppBudget implements BudgetHandler { maxSpend(): Usd { return usd(50); } }
@Budget({ name: "worker-tenant-budget", scope: BudgetScope.Tenant, period: BudgetPeriod.Day })
export class WorkerTenantBudget implements BudgetHandler { maxSpend(): Usd { return usd(5); } }
@Budget({ name: "worker-exec-budget", scope: BudgetScope.Execution })
export class WorkerExecBudget implements BudgetHandler { maxSpend(): Usd { return usd(0.5); } }
```
-->

```ts title="src/worker-cluster.application.ts" file=src/worker-cluster.application.ts
import { Application } from "@agboss/core";
import { hours, seconds } from "@agboss/core/units";
import { WorkerDatabaseStorage } from "./worker.database-storage.js";
import { ClaimsApiHealthCheck, ClaimsApiService } from "./health/claims-api.health-check.js";
import {
  WorkerAppBudget,
  WorkerExecBudget,
  WorkerPingWorkflow,
  WorkerTenantBudget,
} from "./worker-ping.workflow.js";

@Application({
  name: "worker-cluster-application",
  version: "1.0.0",
  workflows: [WorkerPingWorkflow],
  storage: WorkerDatabaseStorage, // checkpoints, records, pauses, ledger, leases, trees and rate limits
  providers: [ClaimsApiService],
  healthChecks: [ClaimsApiHealthCheck],
  budgets: [WorkerAppBudget, WorkerTenantBudget, WorkerExecBudget],
  executionLimits: {
    maxConcurrentSteps: 32,
    compensationTimeout: seconds(15),
    shutdownTimeout: seconds(25),
  },
  retention: { pauseRecords: hours(24) },
})
export class WorkerClusterApplication {}
```

```ts title="src/main.ts" file=src/main.ts
import { createServer } from "node:http";
import { createApp, type HealthReport } from "@agboss/core";
import { WorkerClusterApplication } from "./worker-cluster.application.js";

export async function startProbeServer(): Promise<void> {
  const app = await createApp(WorkerClusterApplication, { profile: "prod" });

  createServer((req, res) => {
    const probe: Promise<HealthReport> | undefined =
      req.url === "/livez"
        ? app.checkLiveness()
        : req.url === "/readyz"
          ? app.checkReadiness()
          : undefined;

    if (probe !== undefined) {
      void probe.then((report) => {
        const ok = req.url === "/livez" ? report.isAlive : report.isReady; // isBusy: a full instance is not ready
        res.writeHead(ok ? 200 : 503, {
          "content-type": "application/json",
        });
        res.end(JSON.stringify(report));
      });
    }
  });
}
```

```ts title="test/claims-api.health-check.test.ts" file=test/claims-api.health-check.test.ts
import { expect } from "vitest";
import { HealthStatus } from "@agboss/core";
import { testWith } from "@agboss/core/testing";
import { WorkerClusterApplication } from "../src/worker-cluster.application.js";

const test = testWith(WorkerClusterApplication);

test("reports Healthy on checkLiveness and checkReadiness after startup", async ({ app }) => {
  const liveness = await app.checkLiveness();
  const readiness = await app.checkReadiness();

  expect(liveness.status).toBe(HealthStatus.Healthy);
  expect(readiness.status).toBe(HealthStatus.Healthy);
});
```

## What options does `@HealthCheck` accept?

A `@HealthCheck` class has a `check(ctx?: HealthCheckContext)` method (sync or async, no `implements` needed) and is registered in `@Application({ healthChecks })` (`[health.not-a-health-check]`, `[health.duplicate-name]`). `@HealthCheck()` with no options is valid:

| Option | Type | Required | Description |
| :--- | :--- | :--- | :--- |
| `name` | `string` | No | Unique kebab-case identifier (default: the class name in kebab-case, `CrmHealthCheck` becomes `crm-health-check`; the `-health-check` suffix is no longer required). |
| `timeout` | `Milliseconds` | No | Maximum duration `check()` may take (`seconds(5)` by default); if exceeded or thrown, the component reports `HealthStatus.Unhealthy`, and `ctx.signal` aborts. |
| `deps` | `readonly Token[]` | No | Constructor dependencies injected by the application container and verified against the constructor signature. |

## How `app.checkLiveness()` and `app.checkReadiness()` work

Both `app.checkLiveness()` and `app.checkReadiness()` resolve to a `HealthReport { status, isAlive, isReady, isBusy, components }` and never reject. The top-level `status` is the worst status across all checked components (`HealthStatus.Healthy`, `HealthStatus.Degraded`, or `HealthStatus.Unhealthy`). Map a readiness probe to `report.isReady` (200, else 503) and a liveness probe to `report.isAlive`:

| Probe | Checked Components (`HealthComponentKind`) | Behavior |
| :--- | :--- | :--- |
| **`app.checkLiveness()`** | `Application` (`"application"`), `RecoveryLoop` (`"recovery-loop"`), `PauseTimers` (`"pause-timers"`) | Performs zero external I/O. Reports `Unhealthy` once `app.close()` begins (`stopping`) or if the 30-second recovery sweep has not completed within 90 seconds; a stale tick of the pause timers is reported as `pause-timers`. |
| **`app.checkReadiness()`** | Liveness components + `Storage` (`"storage"`), `ModelProvider` (`"model-provider"`), `HealthCheck` (`"health-check"`), `HeldExecutions` (`"held-executions"`), `Build` (`"build"`) | Calls `ping()` on every configured repository (`seconds(2)` timeout), checks every `@ModelProvider` circuit breaker (open breaker -> `Degraded`), and runs every `@HealthCheck` under its own `timeout`. `held-executions` is `Degraded` while the framework holds any execution it could not safely continue (`app.listHeld`, `app.liftHold`). `build` is `Degraded` when the application started unattested on purpose (`AGBOSS_UNATTESTED_START_REASON`). |

`HealthComponentKind` also has `PackageProvenance` (`"package-provenance"`).

An instance with no free step slot (`executionLimits.maxConcurrentSteps`) is `isBusy` — and not `isReady` — while `status` stays what its components say: a `Degraded` component is no longer hidden by a full queue, and a `Degraded` instance is still ready. The 0.1.0 `step-slots` component is gone.

Custom `@HealthCheck` classes return branded results built exclusively with `HealthCheckResult.healthy()`, `HealthCheckResult.degraded(reason)`, or `HealthCheckResult.unhealthy(reason)` — the reason is a plain string (a `Degraded` instance continues serving traffic while signaling reduced capacity).

## Pod lifecycle and concurrency settings reference

| Setting / Hook | Where Configured | Default | Purpose |
| :--- | :--- | :--- | :--- |
| `healthChecks` | `@Application` | `[]` | `@HealthCheck` classes executed by `await app.checkReadiness()` under their configured `timeout`. |
| `executionLimits.maxConcurrentSteps` | `@Application` | Unbounded | Maximum concurrent agent, router, and action steps on this pod (`[limits.max-concurrent-steps-invalid]`). When all slots are busy, `checkReadiness()` reports `isBusy` and not `isReady`. |
| `executionLimits.shutdownTimeout` | `@Application` | `seconds(25)` | Grace period on `app.close()` / `SIGTERM` before interrupting active executions and releasing their 30s leases (`< kubernetes terminationGracePeriodSeconds`); it also bounds `onInterrupted` cleanups. |
| `executionLimits.compensationTimeout` | `@Application` | `seconds(15)` | Clean-up deadline per automatic `@Action({ compensateWith })` rollback step. |
| `retention.pauseRecords` | `@Application` | `hours(24)` | How long resolved (`Taken`, `Cancelled`) pause records are retained in `PausedExecutionRepository` so duplicate webhook clicks receive `PauseError.Closed`. |
| `OnInit` / `OnStart` / `OnStop` / `OnDestroy` | `@Injectable()` providers | — | Deterministic 4-stage startup and reverse-topological shutdown hooks. |
