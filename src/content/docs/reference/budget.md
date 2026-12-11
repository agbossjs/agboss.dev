---
title: "@Budget"
description: Complete API reference for the @Budget decorator in AGBoss — Application, Tenant, and Execution spend scopes, BudgetPeriod, and CostLedgerRepository.
---

The `@Budget` decorator (`budgets/*.budget.ts`) defines a FinOps ceiling in dollars (`maxSpend`) and/or tokens (`maxTokens`) registered in `@Application({ budgets })` or attached to a workflow with `@Workflow({ budget })`. Budgets are checked before the first step of an execution and reconciled after every model call and `SpendRecorder.record()` entry across three hierarchical scopes: **`BudgetScope.Application`**, **`BudgetScope.Tenant`**, and **`BudgetScope.Execution`**.

## Complete `@Budget` example across all 3 scopes

```ts title="src/budgets/support.budgets.ts" file=src/budgets/support.budgets.ts
import {
  Budget,
  BudgetPeriod,
  BudgetScope,
  ExecutionContext,
  TenantContext,
  type BudgetHandler,
} from "@agboss/core";
import { Text } from "@agboss/core/dto";
import { usd, type Usd } from "@agboss/core/units";
import { DeepResearchWorkflow } from "../workflows/support.workflow.js";

export class SupportTenantContext extends TenantContext {
  @Text()
  planTier!: string;
}

// 1. Application-wide daily cap:
@Budget({
  name: "application-daily-budget",
  scope: BudgetScope.Application,
  period: BudgetPeriod.Day,
})
export class ApplicationDailyBudget implements BudgetHandler {
  maxSpend(): Usd {
    return usd(100);
  }
}

// 2. Per-tenant daily cap (reads dynamic limit from TenantContext or a billing service):
@Budget({
  name: "tenant-daily-budget",
  scope: BudgetScope.Tenant,
  period: BudgetPeriod.Day,
  deps: [SupportTenantContext],
})
export class TenantDailyBudget implements BudgetHandler {
  constructor(private readonly tenant: SupportTenantContext) {}

  maxSpend(): Usd {
    return this.tenant.weight > 1 ? usd(25) : usd(5);
  }
}

// 3. Default per-execution cap (plus a higher cap for a specific heavy workflow):
@Budget({
  name: "default-execution-budget",
  scope: BudgetScope.Execution,
  deps: [ExecutionContext],
})
export class DefaultExecutionBudget implements BudgetHandler {
  constructor(private readonly executionContext: ExecutionContext) {}

  maxSpend(): Usd {
    void this.executionContext.executionId;
    return usd(0.15);
  }
}

@Budget({
  name: "deep-research-execution-budget",
  scope: BudgetScope.Execution,
  workflow: DeepResearchWorkflow,
})
export class DeepResearchExecutionBudget implements BudgetHandler {
  maxSpend(): Usd {
    return usd(1.5);
  }
}
```

```ts title="src/support.application.ts" file=src/support.application.ts
import { Application, secret } from "@agboss/core";
import { ModelCost, ModelProvider, OpenRouterDriver } from "@agboss/core/models";
import { minutes } from "@agboss/core/units";
import {
  ApplicationDailyBudget,
  DeepResearchExecutionBudget,
  DefaultExecutionBudget,
  SupportTenantContext,
  TenantDailyBudget,
} from "./budgets/support.budgets.js";
import { DeepResearchWorkflow, SupportWorkflow } from "./workflows/support.workflow.js";

@ModelProvider({
  name: "support-model-provider",
  driver: OpenRouterDriver({ apiKey: secret("OPENROUTER_API_KEY") }),
  timeout: minutes(2),
  maxStreamDuration: minutes(5),
  cost: ModelCost.fromResponse(),
})
export class SupportModelProvider {}

@Application({
  name: "support-application",
  version: "1.0.0",
  defaults: { models: { maxTokens: 4096 } },
  tenantContext: SupportTenantContext,
  workflows: [SupportWorkflow, DeepResearchWorkflow],
  budgets: [
    ApplicationDailyBudget,
    TenantDailyBudget,
    DefaultExecutionBudget,
    DeepResearchExecutionBudget,
  ],
  modelProvider: SupportModelProvider,
  providers: [SupportModelProvider],
})
export class SupportApplication {}
```

<!--
```ts file=src/workflows/support.workflow.ts
import { Agent, Workflow, WorkflowFinish, WorkflowStart, onStart, inline, Ttl } from "@agboss/core";
import { WorkflowFinishTextDto, WorkflowStartTextDto } from "@agboss/core/dto";

@WorkflowStart({ name: "support-workflow-start", description: "Start", input: WorkflowStartTextDto })
export class SupportStart {}

@WorkflowStart({ name: "research-workflow-start", description: "Research start", input: WorkflowStartTextDto })
export class ResearchStart {}

@WorkflowFinish({ name: "support-workflow-finish", description: "Finish", output: WorkflowFinishTextDto })
export class SupportFinish {}

@Agent({ name: "support-agent", description: "Support", model: "moonshotai/kimi-k2.6", prompt: inline("Help.") })
export class SupportAgent {}

@Workflow({
  name: "support-workflow",
  version: "1.0.0",
  historyTtl: Ttl.Forever,
  flow: [
    onStart(SupportStart)
      .toAgent(SupportAgent)
      .toFinish(SupportFinish),
  ],
})
export class SupportWorkflow {}

@Workflow({
  name: "deep-research-workflow",
  version: "1.0.0",
  historyTtl: Ttl.Forever,
  flow: [
    onStart(ResearchStart)
      .toAgent(SupportAgent)
      .toFinish(SupportFinish),
  ],
})
export class DeepResearchWorkflow {}
```
-->

```ts title="test/budget-cap.test.ts" file=test/budget-cap.test.ts
import { expect } from "vitest";
import { LimitError } from "@agboss/core";
import { replyWith, testWith } from "@agboss/core/testing";
import { usd } from "@agboss/core/units";
import { SupportApplication } from "../src/support.application.js";
import { SupportAgent, SupportStart } from "../src/workflows/support.workflow.js";

const test = testWith(SupportApplication);

test("halts execution when simulated spend exceeds DefaultExecutionBudget", async ({ app, mockModel }) => {
  mockModel(SupportAgent).thenReturn(
    replyWith("Expensive turn", { cost: usd(1.25) }),
  );
  await expect(
    app.execute(
      SupportStart,
      { text: "Analyze all logs" },
      { tenant: { tenantId: "acme", weight: 1, planTier: "pro" } },
    ),
  ).rejects.toThrow(LimitError.Budget);
});
```

## What options does `@Budget` accept?

Every `@Budget` limits something in exactly one place: constants in the decorator (`maxSpend`, `maxTokens`, or `defineEnv` values such as `env.usd(…)` / `env.integer(…)`), a `maxSpend()` method (`BudgetHandler`), or a `limit()` method returning `{ maxSpend?, maxTokens? }` (`[budget.missing-limit]`, `[budget.conflicting-limit]`). Its `name` ends with `-budget`. Both caps are enforced and each fails closed; a `$0` call with tokens (an unpriced CLI or local model) is written to the ledger and counted by `maxTokens`:

| Option | Applies To | Type | Required | Description |
| :--- | :--- | :--- | :--- | :--- |
| `name` | All scopes | `string` | Yes | Unique kebab-case identifier ending with `-budget` (e.g., `"tenant-daily-budget"`). |
| `scope` | All scopes | `BudgetScope` | Yes | `BudgetScope.Application`, `BudgetScope.Tenant`, or `BudgetScope.Execution`. |
| `period` | `Application` & `Tenant` | `BudgetPeriod` | Yes | UTC accounting window: `BudgetPeriod.Day`, `BudgetPeriod.Week`, or `BudgetPeriod.Month`. Forbidden on `BudgetScope.Execution`. |
| `workflow` | `Execution` | `Class` | No | Optional `@Workflow` class this execution cap applies to; omit to set the default cap for all root executions. `@Workflow({ budget })` attaches a budget to one workflow without listing it in the application. |
| `maxSpend` | All scopes | `Usd \| EnvRef<Usd>` | One of three | A dollar cap, constant in the decorator. |
| `maxTokens` | All scopes | `number \| EnvRef<number>` | One of three | A token cap, counted over every model call of the window. |
| `description` | All scopes | `string` | No | Summary for `agboss describe`. |
| `deps` | All scopes | `readonly Token[]` | No | Constructor dependencies (a `defineEnv` dictionary, `TenantContext`, `ExecutionContext`, or `@Injectable` billing services) for a `maxSpend()` / `limit()` method. |

## What related entities work with `@Budget`?

| Related Entity | Import Path | Purpose |
| :--- | :--- | :--- |
| `BudgetHandler` | `"@agboss/core"` | Interface for a `@Budget` class whose limit is computed (`maxSpend(): Usd \| Promise<Usd>`); `limit(): BudgetLimit` is the form for dollars and tokens. |
| `BudgetScope` & `BudgetPeriod` | `"@agboss/core"` | Enums specifying what is capped (`Application`, `Tenant`, `Execution`) and over which UTC period (`Day`, `Week`, `Month`). |
| `usd(amount)` & `Usd` | `"@agboss/core/units"` | Exact monetary unit factory required for all budget caps and spend reporting. |
| `LimitError.Budget` & `LimitError.Budget` | `"@agboss/core"` | Carry `unit` (`BudgetUnit.Usd` or `Tokens`), `maxSpend?`, `spent`, `maxTokens?` and `usedTokens`. A counter is keyed by the budget's name, scope key and period — never by a workflow — so workflows sharing one budget share one cap. |
| `SpendRecorder` | `"@agboss/core"` | Injected into `@Tool` and `@Action` classes via `deps: [SpendRecorder]` to count paid external API calls toward `@Budget` caps. |
| `CostLedgerRepository` & `SqliteCostLedgerRepository` | `"@agboss/core"` | Atomic multi-instance ledger storing period and execution spend counters; required in production. |
| `LimitError.Budget` | `"@agboss/core"` | Thrown when a pre-call reservation or post-call spend exceeds any active `@Budget` ceiling. |
