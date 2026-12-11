---
title: Error Handling & Rollback (.onError)
description: Handle step failures, review-loop visit limits, quorum deadlines, and transactional rollbacks in AGBoss using .onError(), and LIFO sagas.
---

Production workflows interact with unreliable external systems, rate-limited APIs, and bounded review loops that can fail mid-flight. AGBoss makes failure recovery explicit in **HarnessDSL (`HDSL`)** `@Workflow({ flow })` chains via `.onError(ErrorClass, sidePath)` on individual steps and `.onError(ErrorClass, sidePath)` on parallel joins, keeping compensation logic type-checked and unit-tested alongside the happy path.

## How `.onError()` chains compensation steps in a workflow path

Instead of hidden automatic rollbacks that guess how to undo a side effect, you attach `.onError(ErrorClass, sidePath)` directly after the `@Action`, `@Agent`, or `@Router` that can throw. The compensation side path has full Path Scope access to DTOs produced by earlier steps (such as a `StockReservationDto` needed to release reserved inventory):

<!-- snippet-context
import {
  CarrierError,
  NotifyFinanceTeamAction,
  OrderFailedWorkflowFinish,
  OrderRequestDto,
  OrderShippedDto,
  OrderWorkflowFinish,
  OrderWorkflowStart,
  PaymentProviderError,
  RefundCardAction,
  ReleaseStockAction,
  ReserveStockAction,
  ShipOrderAction,
  StockReservationDto,
} from "./order.components.js";
-->
```ts title="src/order.workflow.ts" file=order.workflow.ts
import { Workflow, onStart, toAction, Ttl } from "@agboss/core";

@Workflow({
  name: "order-workflow",
  version: "1.0.0",
  historyTtl: Ttl.Forever,
  flow: [
    onStart(OrderWorkflowStart)
      .toAction(ReserveStockAction)
      .toAction(ShipOrderAction)
      .onError(
        CarrierError,
        toAction(RefundCardAction)
          .onError(
            PaymentProviderError,
            toAction(NotifyFinanceTeamAction)
              .toFinish(OrderFailedWorkflowFinish),
          )
          .toAction(ReleaseStockAction)
          .toFinish(OrderFailedWorkflowFinish),
      )
      .toFinish(OrderWorkflowFinish),
  ],
})
export class OrderWorkflow {}
```

```ts title="src/order.components.ts" file=order.components.ts
import { Action, WorkflowFinish, WorkflowStart, type ActionHandler, type InputOf, type OutputOf, inline } from "@agboss/core";
import { Text } from "@agboss/core/dto";
import { seconds } from "@agboss/core/units";

export class OrderRequestDto {
  @Text({ prompt: "order id" })
  orderId!: string;
}
export class StockReservationDto {
  @Text({ prompt: "reservation id" })
  reservationId!: string;
}
export class OrderShippedDto {
  @Text({ prompt: "tracking number" })
  trackingNumber!: string;
}
export class CarrierError extends Error {}
export class PaymentProviderError extends Error {}

@WorkflowStart({ name: "order-workflow-start", description: "Order request", input: OrderRequestDto })
export class OrderWorkflowStart {}

@WorkflowFinish({ name: "order-workflow-finish", description: "Order shipped", output: OrderShippedDto })
export class OrderWorkflowFinish {}

@WorkflowFinish({ name: "order-failed-workflow-finish", description: "Order failed", output: OrderRequestDto })
export class OrderFailedWorkflowFinish {}

@Action({
  name: "reserve-stock-action",
  description: "Reserves stock",
  effect: "at-least-once",
  reason: "the service takes the call's idempotency key, so a repeat is one effect",
  timeout: seconds(30),
  input: { order: OrderRequestDto },
  output: StockReservationDto,
})
export class ReserveStockAction implements ActionHandler<ReserveStockAction> {
  execute(input: InputOf<ReserveStockAction>): Promise<OutputOf<ReserveStockAction>> {
    return Promise.resolve({ reservationId: `res-${input.order.orderId}` });
  }
}

@Action({
  name: "ship-order-action",
  description: "Books carrier shipment",
  effect: "at-least-once",
  reason: "the service takes the call's idempotency key, so a repeat is one effect",
  timeout: seconds(30),
  input: { reservation: StockReservationDto },
  output: OrderShippedDto,
})
export class ShipOrderAction implements ActionHandler<ShipOrderAction> {
  execute(input: InputOf<ShipOrderAction>): Promise<OutputOf<ShipOrderAction>> {
    return Promise.resolve({ trackingNumber: `trk-${input.reservation.reservationId}` });
  }
}

@Action({
  name: "refund-card-action",
  description: "Refunds card charge",
  effect: "at-least-once",
  reason: "the service takes the call's idempotency key, so a repeat is one effect",
  timeout: seconds(30),
  input: { order: OrderRequestDto },
})
export class RefundCardAction implements ActionHandler<RefundCardAction> {
  execute(_input: InputOf<RefundCardAction>): Promise<void> {
    return Promise.resolve();
  }
}

@Action({
  name: "release-stock-action",
  description: "Releases reserved stock",
  effect: "at-least-once",
  reason: "a repeat of this step is harmless in this example",
  timeout: seconds(30),
  input: { reservation: StockReservationDto },
})
export class ReleaseStockAction implements ActionHandler<ReleaseStockAction> {
  execute(_input: InputOf<ReleaseStockAction>): Promise<void> {
    return Promise.resolve();
  }
}

@Action({
  name: "notify-finance-team-action",
  description: "Alerts finance when refund fails",
  effect: "at-least-once",
  reason: "a repeat of this step is harmless in this example",
  timeout: seconds(30),
  input: { order: OrderRequestDto },
})
export class NotifyFinanceTeamAction implements ActionHandler<NotifyFinanceTeamAction> {
  execute(_input: InputOf<NotifyFinanceTeamAction>): Promise<void> {
    return Promise.resolve();
  }
}
```

<!-- snippet-context
import { Budget, BudgetPeriod, BudgetScope, type BudgetHandler } from "@agboss/core";
import { usd, type Usd } from "@agboss/core/units";
@Budget({ name: "order-app-budget", scope: BudgetScope.Application, period: BudgetPeriod.Day })
export class OrderAppBudget implements BudgetHandler { maxSpend(): Usd { return usd(50); } }
@Budget({ name: "order-tenant-budget", scope: BudgetScope.Tenant, period: BudgetPeriod.Day })
export class OrderTenantBudget implements BudgetHandler { maxSpend(): Usd { return usd(5); } }
@Budget({ name: "order-exec-budget", scope: BudgetScope.Execution })
export class OrderExecBudget implements BudgetHandler { maxSpend(): Usd { return usd(0.5); } }
// @snippet
-->
```ts title="test/order.workflow.test.ts" file=order.workflow.test.ts
import { Application } from "@agboss/core";
import { expect } from "vitest";
import { testWith } from "@agboss/core/testing";
import { OrderWorkflow } from "./order.workflow.js";
import { OrderWorkflowFinish, OrderWorkflowStart } from "./order.components.js";

@Application({
  name: "order-application",
  version: "1.0.0",
  workflows: [OrderWorkflow],
  budgets: [OrderAppBudget, OrderTenantBudget, OrderExecBudget],
})
export class OrderApplication {}

const test = testWith(OrderApplication);

test("reserves stock and ships order on the happy path", async ({ app }) => {
  const result = await app.execute(OrderWorkflowStart, { orderId: "ORD-42" });
  expect(result.finish).toBe(OrderWorkflowFinish);
  expect(result.output).toEqual({ trackingNumber: "trk-res-ORD-42" });
});
```

## What error classes can `.onError()` catch?

| Error Class | Where It Attaches | When It Fires |
| :--- | :--- | :--- |
| Custom `Error` subclass (e.g. `CarrierError`) | `.onError(CarrierError, ...)` after `@Action` / `@Router` | When the step throws `CarrierError` (or an `StepError.Action` wrapping it in `cause`) |
| `StepError.Child` | `.onError(StepError.Child, ...)` after `.toWorkflow(Child)` | When a child workflow execution fails without reaching one of its `@WorkflowFinish` nodes |
| `LimitError.Visits` | `.onError(LimitError.Visits, ...)` | When an `@Agent` or `@Router` in a review loop exceeds its `maxVisits` ceiling |
| `LimitError.Budget` / `LimitError.Steps` / `LimitError.Depth` / `LimitError` | `.onError(LimitError, ...)` | When an execution or step limit is exceeded. **Note (`[graph.limit-handler-uses-model]`):** side paths catching limit errors may only run deterministic `@Action` and `DecidedBy.Code` `@Router` steps — invoking an `@Agent` or `DecidedBy.Model` `@Router` inside a limit handler is rejected at assembly time. |
| `StepError` | `.onError(StepError, ...)` after `.join()` | When one or more parallel branches fail during `.inParallel([...])` or `.forEachItem(...)` |
| `StepError.QuorumNotReached` | `.onError(StepError.QuorumNotReached, ...)` after `.joinQuorum()` / `.joinQuorumGroups()` | When too many branches fail or the quorum `deadline` expires before the quorum is satisfied |

## How error matching and checkpoint recovery work

- **Most-specific class matching:** A step may declare multiple `.onError(...)` handlers; the framework matches the thrown error (and its `.cause` chain) against the most specific subclass in the prototype hierarchy. Duplicate handlers for the same error class on one step fail assembly (`[flow.duplicate-error-handler]`).
- **Durable across checkpoints:** The failure record (`lastError` with error code, message, and failed node name) is persisted in workflow state so a side path that pauses for human intervention resumes cleanly.

## How do declarative transactional sagas (`compensateWith` & `committedBy`) and automatic LIFO unwinding work?

Manual `.onError(...)` chains only catch step failures along normal graph edges — they do not run when an execution or parallel branch is externally aborted by `app.cancel(threadId)`, a sibling branch's failure, quorum `BranchVerdict.Surplus`, or a limit error (`LimitError.Budget`, `LimitError.Steps`, `LimitError.Depth`).

AGBoss solves both static rollback completeness and runtime external aborts with declarative compensation contracts on `@Action`:

1. **Declarative `@Action` saga options:**
   - `compensateWith: WithdrawOfferAction` declares the deterministic `@Action` that reverses this action's external side effect. Its `input` must be satisfiable from the Path Scope immediately after the compensated action completes (verified at assembly; otherwise fails with `[action.invalid-compensator-input]`).
   - `committedBy: ConfirmOfferAction` (optional) marks the commit boundary: once `ConfirmOfferAction` completes, the earlier action is finalized and will no longer be rolled back on subsequent errors or cancellations.
2. **Static saga verification in `agboss check` (`[flow.uncompensated-action]`):**
   - Every error path (`.onError` / `.onJoinError`) after an uncommitted compensatable `@Action` that reaches a `@WorkflowFinish` before passing through `committedBy` must execute `compensateWith` on that path. If any error branch bypasses the compensator, `agboss check` fails assembly with `[flow.uncompensated-action]`.
   - `agboss describe` and `agboss describe --json` include `compensateWith` and `committedBy` metadata on action nodes.
3. **Automatic runtime LIFO unwinding on external abort:**
   - Whenever an `@Action` with `compensateWith` completes, the runtime checkpoints an uncommitted compensation entry `(stepId, action, outputDto, compensator)`.
   - If the execution or branch is aborted before `committedBy` (via `app.cancel(threadId)`, a sibling branch's failure, quorum `Surplus`, or `LimitError.Budget`), the runtime automatically executes all uncommitted compensators in **reverse completion order (LIFO)** using a live cleanup signal bounded by `@Application({ compensationTimeout: seconds(15) })`.
   - If a worker pod crashes mid-rollback, the recovering instance resumes the remaining uncompensated entries idempotently using deterministic `step.idempotencyKey` values.

<!--
```ts file=src/actions/offer.contracts.ts
import { Action, type ActionHandler, type InputOf } from "@agboss/core";
import { Text } from "@agboss/core/dto";
import { seconds } from "@agboss/core/units";

export class OfferDraftDto {
  @Text()
  role!: string;
}

export class RegisteredOfferDto {
  @Text()
  offerId!: string;
  @Text()
  role!: string;
}

@Action({
  name: "confirm-offer-action",
  description: "Commits the provisional ATS offer",
  effect: "at-least-once",
  reason: "a repeat of this step is harmless in this example",
  timeout: seconds(30),
  input: { offer: RegisteredOfferDto },
})
export class ConfirmOfferAction implements ActionHandler<ConfirmOfferAction> {
  execute(_input: InputOf<ConfirmOfferAction>): Promise<void> {
    return Promise.resolve();
  }
}
```
-->
<!-- snippet-context
import { StepError, Workflow, WorkflowFinish, WorkflowStart, onStart, toAction, Ttl } from "@agboss/core";
import { ConfirmOfferAction, OfferDraftDto, RegisteredOfferDto } from "./offer.contracts.js";
// @snippet
@WorkflowStart({ name: "offer-saga-workflow-start", description: "Start", input: OfferDraftDto })
export class OfferSagaStart {}
@WorkflowFinish({ name: "offer-saga-workflow-finish", description: "Finish", output: RegisteredOfferDto })
export class OfferSagaFinish {}
@Workflow({
  name: "offer-saga-workflow",
  version: "1.0.0",
  historyTtl: Ttl.Forever,
  flow: [
    onStart(OfferSagaStart)
      .toAction(RegisterOfferAction)
      .toAction(ConfirmOfferAction)
      .onError(
        StepError.Action,
        toAction(WithdrawOfferAction)
          .toFinish(OfferSagaFinish),
      )
      .toFinish(OfferSagaFinish),
  ],
})
export class OfferSagaWorkflow {}
-->
```ts title="src/actions/register-offer.action.ts" file=src/actions/register-offer.action.ts
import { Action, ExecutionContext, type ActionHandler, type InputOf, type OutputOf } from "@agboss/core";
import { WithdrawOfferAction } from "./withdraw-offer.action.js";
import { seconds } from "@agboss/core/units";

@Action({
  name: "register-offer-action",
  description: "Creates a provisional offer in the external ATS; rolled back by WithdrawOfferAction",
  effect: "at-least-once",
  reason: "a repeat of this step is harmless in this example",
  timeout: seconds(30),
  input: { draft: OfferDraftDto },
  output: RegisteredOfferDto,
  compensateWith: WithdrawOfferAction,
  committedBy: ConfirmOfferAction,
  deps: [ExecutionContext],
})
export class RegisterOfferAction implements ActionHandler<RegisterOfferAction> {
  constructor(private readonly executionContext: ExecutionContext) {}

  async execute(input: InputOf<RegisterOfferAction>): Promise<OutputOf<RegisterOfferAction>> {
    return {
      offerId: `ats_${this.executionContext.step.idempotencyKey}`,
      role: input.draft.role,
    };
  }
}
```

<!-- snippet-context
import { RegisteredOfferDto } from "./offer.contracts.js";
// @snippet
-->
```ts title="src/actions/withdraw-offer.action.ts" file=src/actions/withdraw-offer.action.ts
import { Action, ExecutionContext, type ActionHandler, type InputOf } from "@agboss/core";
import { seconds } from "@agboss/core/units";

@Action({
  name: "withdraw-offer-action",
  description: "Revokes the provisional ATS offer under a live compensationTimeout cleanup signal",
  effect: "idempotent",
  timeout: seconds(30),
  input: { offer: RegisteredOfferDto },
  deps: [ExecutionContext],
})
export class WithdrawOfferAction implements ActionHandler<WithdrawOfferAction> {
  constructor(private readonly executionContext: ExecutionContext) {}

  async execute(input: InputOf<WithdrawOfferAction>): Promise<void> {
    void input.offer.offerId;
    void this.executionContext.signal;
  }
}
```

```ts title="test/offer-saga.test.ts" file=test/offer-saga.test.ts
import { expect, it } from "vitest";
import { testUnit } from "@agboss/core/testing";
import {
  OfferSagaStart,
  RegisterOfferAction,
} from "../src/actions/register-offer.action.js";
import { WithdrawOfferAction } from "../src/actions/withdraw-offer.action.js";

it("executes RegisterOfferAction and compensates with WithdrawOfferAction", async () => {
  const runRegister = testUnit(RegisterOfferAction);
  const { output } = await runRegister({
    draft: { role: "Principal Distributed Systems Engineer" }, // a plain DTO literal, tracked by default
  });
  expect(output.role).toBe("Principal Distributed Systems Engineer");

  const runWithdraw = testUnit(WithdrawOfferAction);
  await runWithdraw({
    offer: output, // Metadata.with(output, { createdBy: RegisterOfferAction }) states a producer
  });
});
```

---

## Standalone Executable Proofs

- **[`04-travel-booking-saga`](https://github.com/agbossjs/agboss-examples/tree/main/04-travel-booking-saga)** and **[`02-path-scope-proof`](https://github.com/agbossjs/agboss-examples/tree/main/02-path-scope-proof)** (`cases/04-uncompensated-action`) in [`agbossjs/agboss-examples`](https://github.com/agbossjs/agboss-examples): Runnable proofs of reverse-order LIFO compensation across `payment-saga`, `budget-saga`, `quorum-saga`, and `hitl-hold-saga`, idempotent external ledgers (`step.idempotencyKey`), and crash-safe SQLite WAL recovery (see [17 Verified Examples](/examples/verified-examples/)).
- **[Showcase: Distributed Agent Recovery (`agbossjs/distributed-agent-recovery`)](/examples/distributed-agent-recovery/):** Multi-process distributed release pipeline ([GitHub](https://github.com/agbossjs/distributed-agent-recovery)) combining `LockReleaseCandidateAction` (`compensateWith: CompensateReleaseCandidateAction`) with `.onError(...)` AI root-cause recovery planning (`ReleaseRecoveryPlannerAgent`), checkpoint takeover, and two-layer zombie worker lease fencing.
