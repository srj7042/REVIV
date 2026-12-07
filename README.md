# REVIV — AGENT RECOVERY MCP
> **"When AI agents fail, recover the work — not restart everything."**

REVIV is an industrial-grade Agent Recovery Infrastructure platform exposed natively through the **Model Context Protocol (MCP)**, high-performance **REST APIs**, and an enterprise **SaaS Observability Dashboard**.

AI agents execute multi-step workflows across LLMs, APIs, databases, browsers, and external services. When an execution fails midway (rate limit, network timeout, downstream 500 error, or worker crash), systems often lose state, repeat completed operations, duplicate side effects, or require manual intervention.

REVIV acts as an active, controlled recovery orchestrator between AI agents and execution infrastructure:
- **Durable Event Journal**: Complete, append-only, strictly monotonic event log for every state transition, tool call, and result.
- **Cryptographic Checkpoints**: SHA-256 state snapshots enabling deterministic, side-effect safe workflow resumes.
- **Mathematical State Machine**: Enforces valid transitions and rejects invalid state leaps.
- **Evidence-Based Failure Classification**: Evaluates errors into 10 structured categories with confidence scoring.
- **Idempotency & Crash-Window Safety**: Prevents duplicate executions of non-idempotent operations. Detects crashes during external API calls and flags them for reconciliation.
- **Saga-Style Compensations**: Registers and executes compensating handlers in reverse order (LIFO) for clean rollbacks.
- **Human-in-the-Loop Approval Gates**: Quarantines dangerous or irreversible operations until authorized by an operator.

---

## Architecture Overview

```
             AI AGENT (Claude Code / Cursor / Custom Agent)
                                   |
                                   v
                         REVIV MCP SERVER
                     (18 Tools / Resources / Prompts)
                                   |
                 +-----------------+-----------------+
                 |                                   |
                 v                                   v
           Stdio Transport                 Streamable HTTP Transport
           (Local Dev CLI)                      (Remote Cloud)
                 |                                   |
                 +-----------------+-----------------+
                                   |
                                   v
                     REVIV EXECUTION CONTROL PLANE
       +-------------------------------------------------------+
       | • Execution Journal        • Checkpoint Engine         |
       | • State Machine            • Failure Classifier        |
       | • Recovery Planner         • Idempotency Registry      |
       | • Compensation Manager     • Policy Engine             |
       +-------------------------------------------------------+
                                   |
                                   v
                   STORAGE LAYER (IRevivRepository)
         (In-Memory Store active; PostgreSQL schema & Docker ready)
                                   |
            +----------------------+----------------------+
            |                                             |
            v                                             v
     REST API (/api/v1)                          SAAS DASHBOARD
   • OpenAPI 3.1 Documentation               • Real-Time Event Timeline
   • Tenant Scoping & Auth                   • Recovery Center & Approvals
   • Mutation Idempotency                    • Checkpoint State Explorer
```

---

## 18 MCP Tools Reference

REVIV exposes 18 standardized MCP tools over stdio and Streamable HTTP:

| MCP Tool | Description | Side Effect Safety |
| :--- | :--- | :--- |
| `create_execution` | Instantiate workflow execution with initial state. | Idempotent Write |
| `start_execution` | Transition execution to `RUNNING`. | State Transition |
| `record_step` | Record tool invocation; verifies idempotency registry. | Crash-Window Protected |
| `record_step_result` | Record output or failure; classifies failures automatically. | State Transition |
| `create_checkpoint` | Create durable SHA-256 hashed state snapshot. | Idempotent Write |
| `get_execution` | Retrieve live execution status and state snapshot. | Read Only |
| `get_execution_timeline` | Retrieve chronological event log and steps. | Read Only |
| `classify_failure` | Categorize error into 10 failure classes with confidence. | Read Only |
| `analyze_recovery` | Generate recovery plan evaluating budget and checkpoints. | Read Only |
| `retry_step` | Retry failed step subject to policy and backoff. | State Transition |
| `resume_execution` | Resume execution from verified compatible checkpoint. | State Transition |
| `approve_recovery` | Operator authorization for dangerous recovery action. | High Risk / Approval |
| `reject_recovery` | Reject proposed recovery plan; marks execution failed. | State Transition |
| `cancel_execution` | Abort active execution. | Terminal |
| `register_compensation` | Register Saga compensating handler for step rollback. | Idempotent Write |
| `execute_compensation` | Execute registered compensations in reverse LIFO sequence. | Compensating |
| `reconcile_operation` | Resolve crash window by verifying external provider status. | Reconciliation |
| `get_recovery_metrics` | Retrieve recovery success rate, MTTR, and failure taxonomy. | Read Only |

---

## Quickstart & Local Setup

### 1. Prerequisites
- Node.js v20+ or v22+
- `pnpm` (`npm install -g pnpm`)
- Docker & Docker Compose (for PostgreSQL/Redis in production)

### 2. Installation & Build
```bash
git clone https://github.com/surajjaiswal/REVIV.git
cd REVIV

# Install all workspace dependencies
pnpm install

# Run comprehensive test suite (Unit, Integration, Critical Scenarios)
pnpm test

# Build all packages (Core, DB, MCP Server, REST API, Dashboard)
pnpm build
```

### 3. Connect to Claude Code / MCP Clients
Add REVIV to your MCP configuration (`~/.claude.json` or project `.mcp.json`):

```json
{
  "mcpServers": {
    "reviv": {
      "command": "node",
      "args": ["/absolute/path/to/REVIV/packages/mcp-server/dist/bin/cli.js"],
      "env": {
        "REVIV_TENANT_ID": "default-tenant"
      }
    }
  }
}
```

### 4. Run REST API & Dashboard
```bash
# Start REST API on port 8000
pnpm --filter @reviv/api start

# Start SaaS Dashboard on port 3000
pnpm --filter @reviv/dashboard dev
```

Visit the SaaS Dashboard at `http://localhost:3000` to inspect live execution graphs, approve recovery actions, and review cryptographic checkpoints.

---

## Docker Deployment

To launch the full production stack with PostgreSQL, Redis, REST API, MCP Server, and Dashboard:

```bash
docker-compose up --build
```
- REST API: `http://localhost:8000`
- OpenAPI Documentation: `http://localhost:8000/api/v1/docs/openapi.json`
- Remote MCP SSE Server: `http://localhost:3001/sse`
- SaaS Recovery Dashboard: `http://localhost:3000`

---

## Implementation Status & Roadmap

- **Implemented & Tested**:
  - `@reviv/core`: 12-state deterministic state machine, SHA-256 checkpoint engine, 10-category failure classifier, idempotency & crash-window manager, Saga compensation manager, and `RevivExecutionCoordinator`.
  - `@reviv/db`: `IRevivRepository` interface, `RevivMemoryStore` (default runtime store), and normalized PostgreSQL schema (`packages/db/src/migrations/001_initial_schema.sql`).
  - `@reviv/mcp-server`: Official TypeScript MCP SDK server with 18 tools, 3 resources, and 2 prompts over stdio and HTTP/SSE.
  - `@reviv/api`: Express REST API (`/api/v1/...`), tenant scoping middleware, and OpenAPI 3.1 spec.
  - `@reviv/dashboard`: Vite + React + Tailwind dark-theme observability UI.
- **Planned / Next**:
  - PostgreSQL repository implementation (`PostgresRevivRepository`) wired into `getRepository()` when `DATABASE_URL` is provided.
  - Redis / BullMQ background retry & reconciliation workers.
  - OAuth 2.1 authorization server integration for remote MCP deployments.
