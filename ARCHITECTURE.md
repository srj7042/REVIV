# REVIV — System Architecture & Recovery Semantics

## 1. Execution Lifecycle & State Machine

The REVIV state machine is mathematically closed and deterministic. Transitions are strictly validated against `ALLOWED_TRANSITIONS`:

```
               [CREATED]
                   |
                   v
                [READY]
                   |
                   v
              +->[RUNNING]<---------------+
              |    |   |                  |
   (Resume)   |    |   +->[PAUSED]        |
              |    |         |            |
              |    |         v            |
              |    +->[WAITING_APPROVAL]  |
              |    |         |            |
              |    |         v            |
              |    +--->[RECOVERING]------+
              |    |         |
              |    |         v
              |    +--->[NEEDS_RECONCILIATION]
              |    |
              |    +--->[FAILED]
              |    |
              |    +--->[COMPLETED] (Terminal)
              |
              +---------[COMPENSATING] -> [COMPENSATED] (Terminal)
```

### Transition Invariants
1. **No Stale Re-execution**: Terminal states (`COMPLETED`, `CANCELLED`, `COMPENSATED`) cannot transition to any active state.
2. **Crash Window Isolation**: If a step was executing when an external timeout occurred, state transitions to `NEEDS_RECONCILIATION`. Retrying is blocked until reconciled or authorized by human approval.
3. **Optimistic Concurrency Control**: All state updates verify `state_version`. If a concurrent worker updated the state in the interim, the operation throws a `ConcurrencyConflictError`.

---

## 2. Idempotency & Side-Effect Safety Model

REVIV categorizes all external tool operations into four safety tiers:

1. **`READ_ONLY`**:
   - Safe to retry unconditionally.
   - Examples: `database_query`, `read_file`, `web_search`.
2. **`IDEMPOTENT_WRITE`**:
   - Safe to retry if and only if the provider-level or REVIV idempotency key is preserved.
   - Examples: `PUT /resources/{id}`, `create_stripe_charge` with `Idempotency-Key`.
3. **`NON_IDEMPOTENT_WRITE`**:
   - High risk. If interrupted in the crash window, automatic replay may cause double billing or duplicate records.
   - Behavior: Enters `NEEDS_RECONCILIATION`. Requires explicit status check or operator authorization.
4. **`IRREVERSIBLE`**:
   - External operations that cannot be rolled back via API (e.g. sending real-world emails, wiring non-refundable funds).
   - Requires registered `CompensationHandler` and human-in-the-loop approval before recovery.

---

## 3. Cryptographic Checkpointing Engine

Checkpoints capture an immutable snapshot of workflow state.

```
Snapshot Object -> Canonical JSON (Sorted Keys) -> SHA-256 Digest -> Checkpoint Record
```

Before resuming from a checkpoint, REVIV verifies:
1. **Cryptographic Integrity**: Recomputes SHA-256 hash of `workflow_state` and compares with stored `state_hash`. If tampered, resume is rejected.
2. **Schema Compatibility**: Verifies `state_schema_version` matches target execution version.
3. **Workflow Compatibility**: Verifies major semantic version parity between checkpoint and target workflow definition.

---

## 4. Failure Classification Taxonomy

Failures are categorized into 10 deterministic classes:

| Category | Typical Signatures | Automatic Retry Permitted? |
| :--- | :--- | :--- |
| `RATE_LIMIT` | HTTP 429, `quota exceeded`, `throttled` | Yes (Exponential backoff + retry-after) |
| `TRANSIENT_NETWORK` | `ECONNRESET`, `ENOTFOUND`, 502, 503 | Yes (Exponential backoff with jitter) |
| `TIMEOUT` | HTTP 408, 504, `ETIMEDOUT`, deadline exceeded | Yes (Subject to crash-window check) |
| `EXTERNAL_SERVICE_ERROR`| HTTP 500, `internal server error` | Yes (Bounded retry) |
| `AUTHENTICATION` | HTTP 401, `token expired`, `bad credentials` | **No** (Escalate to operator) |
| `AUTHORIZATION` | HTTP 403, `forbidden`, `permission denied` | **No** (Escalate to operator) |
| `INVALID_TOOL_ARGUMENTS`| HTTP 400, 422, `validation error`, Zod error | **No** (Caller input fix required) |
| `RESOURCE_EXHAUSTION` | `out of memory`, heap exhausted, token limit | **No** (Escalate to operator) |
| `APPLICATION_LOGIC_ERROR`| `NullPointer`, `TypeError`, invariant failed | **No** (Code fix required) |
| `UNKNOWN` | Unrecognized error strings | **No** (Strict safety default) |

---

## 5. Saga Compensation Order

When a workflow encounters an unrecoverable failure and rollback is requested, REVIV executes registered `CompensationHandler`s in strict reverse chronological order (LIFO):

```
Step 1: Reserve Hotel (Compensate: Cancel Hotel)
Step 2: Reserve Rental Car (Compensate: Cancel Car)
Step 3: Book Flight (FAILS)

Rollback Flow:
  1. Execute Cancel Car (Step 2 rollback)
  2. Execute Cancel Hotel (Step 1 rollback)
  3. Mark Execution COMPENSATED
```
