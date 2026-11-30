-- ====================================================================
-- REVIV — Agent Recovery Infrastructure Database Schema
-- Migration 001: Initial Schema
-- ====================================================================

-- Enable pgcrypto for UUID generation if needed
CREATE EXTENSION IF NOT EXISTS "pgcrypto";

-- 1. Tenants (Multi-tenant boundary)
CREATE TABLE IF NOT EXISTS tenants (
    id VARCHAR(64) PRIMARY KEY,
    name VARCHAR(255) NOT NULL,
    slug VARCHAR(64) NOT NULL UNIQUE,
    status VARCHAR(32) NOT NULL DEFAULT 'ACTIVE',
    retention_days INT NOT NULL DEFAULT 90,
    max_concurrent_executions INT NOT NULL DEFAULT 100,
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

-- 2. Users & Memberships
CREATE TABLE IF NOT EXISTS users (
    id VARCHAR(64) PRIMARY KEY,
    email VARCHAR(255) NOT NULL UNIQUE,
    name VARCHAR(255) NOT NULL,
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS memberships (
    id VARCHAR(64) PRIMARY KEY,
    tenant_id VARCHAR(64) NOT NULL REFERENCES tenants(id) ON DELETE CASCADE,
    user_id VARCHAR(64) NOT NULL REFERENCES users(id) ON DELETE CASCADE,
    role VARCHAR(32) NOT NULL DEFAULT 'OPERATOR', -- OWNER, ADMIN, OPERATOR, VIEWER
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    UNIQUE(tenant_id, user_id)
);

-- 3. API Credentials
CREATE TABLE IF NOT EXISTS api_credentials (
    id VARCHAR(64) PRIMARY KEY,
    tenant_id VARCHAR(64) NOT NULL REFERENCES tenants(id) ON DELETE CASCADE,
    name VARCHAR(255) NOT NULL,
    key_prefix VARCHAR(16) NOT NULL,
    hashed_secret VARCHAR(128) NOT NULL,
    scopes JSONB NOT NULL DEFAULT '["mcp:read", "mcp:write"]'::jsonb,
    last_used_at TIMESTAMPTZ,
    expires_at TIMESTAMPTZ,
    revoked BOOLEAN NOT NULL DEFAULT FALSE,
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);
CREATE INDEX IF NOT EXISTS idx_api_cred_lookup ON api_credentials(tenant_id, key_prefix) WHERE revoked = FALSE;

-- 4. Workflow Definitions & Versions
CREATE TABLE IF NOT EXISTS workflow_definitions (
    id VARCHAR(64) PRIMARY KEY,
    tenant_id VARCHAR(64) NOT NULL REFERENCES tenants(id) ON DELETE CASCADE,
    name VARCHAR(255) NOT NULL,
    description TEXT,
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    UNIQUE(tenant_id, name)
);

CREATE TABLE IF NOT EXISTS workflow_versions (
    id VARCHAR(64) PRIMARY KEY,
    workflow_id VARCHAR(64) NOT NULL REFERENCES workflow_definitions(id) ON DELETE CASCADE,
    version VARCHAR(32) NOT NULL,
    state_schema_version VARCHAR(32) NOT NULL DEFAULT '1.0',
    definition JSONB NOT NULL,
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    UNIQUE(workflow_id, version)
);

-- 5. Executions
CREATE TABLE IF NOT EXISTS executions (
    id VARCHAR(64) PRIMARY KEY,
    tenant_id VARCHAR(64) NOT NULL REFERENCES tenants(id) ON DELETE CASCADE,
    workflow_id VARCHAR(64) NOT NULL,
    workflow_version VARCHAR(32) NOT NULL DEFAULT '1.0.0',
    state_schema_version VARCHAR(32) NOT NULL DEFAULT '1.0',
    correlation_id VARCHAR(128) NOT NULL,
    state VARCHAR(32) NOT NULL DEFAULT 'CREATED',
    state_version INT NOT NULL DEFAULT 1, -- Optimistic concurrency lock
    current_step_number INT NOT NULL DEFAULT 0,
    total_steps INT,
    retry_count INT NOT NULL DEFAULT 0,
    max_retries INT NOT NULL DEFAULT 3,
    current_state_snapshot JSONB NOT NULL DEFAULT '{}'::jsonb,
    latest_checkpoint_id VARCHAR(64),
    failure_reason TEXT,
    failure_category VARCHAR(64),
    started_at TIMESTAMPTZ,
    completed_at TIMESTAMPTZ,
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);
CREATE INDEX IF NOT EXISTS idx_executions_tenant_state ON executions(tenant_id, state);
CREATE INDEX IF NOT EXISTS idx_executions_correlation ON executions(tenant_id, correlation_id);

-- 6. Execution Steps
CREATE TABLE IF NOT EXISTS execution_steps (
    id VARCHAR(64) PRIMARY KEY,
    execution_id VARCHAR(64) NOT NULL REFERENCES executions(id) ON DELETE CASCADE,
    tenant_id VARCHAR(64) NOT NULL REFERENCES tenants(id) ON DELETE CASCADE,
    step_number INT NOT NULL,
    step_name VARCHAR(255) NOT NULL,
    tool_name VARCHAR(255),
    status VARCHAR(32) NOT NULL DEFAULT 'PENDING',
    side_effect_type VARCHAR(32) NOT NULL DEFAULT 'READ_ONLY',
    idempotency_key VARCHAR(255),
    external_operation_id VARCHAR(255),
    input_payload JSONB NOT NULL DEFAULT '{}'::jsonb,
    output_result JSONB,
    error_message TEXT,
    error_details JSONB,
    failure_category VARCHAR(64),
    retry_count INT NOT NULL DEFAULT 0,
    max_retries INT NOT NULL DEFAULT 3,
    operation_state VARCHAR(32) NOT NULL DEFAULT 'PENDING',
    started_at TIMESTAMPTZ,
    completed_at TIMESTAMPTZ,
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    UNIQUE(execution_id, step_number)
);
CREATE INDEX IF NOT EXISTS idx_steps_execution ON execution_steps(execution_id, step_number);

-- 7. Execution Events Journal (Append-Only)
CREATE TABLE IF NOT EXISTS execution_events (
    id VARCHAR(64) PRIMARY KEY,
    tenant_id VARCHAR(64) NOT NULL REFERENCES tenants(id) ON DELETE CASCADE,
    execution_id VARCHAR(64) NOT NULL REFERENCES executions(id) ON DELETE CASCADE,
    workflow_id VARCHAR(64) NOT NULL,
    event_seq INT NOT NULL,
    event_type VARCHAR(64) NOT NULL,
    correlation_id VARCHAR(128) NOT NULL,
    payload JSONB NOT NULL DEFAULT '{}'::jsonb,
    metadata JSONB,
    timestamp TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    UNIQUE(execution_id, event_seq)
);
CREATE INDEX IF NOT EXISTS idx_events_timeline ON execution_events(execution_id, event_seq ASC);

-- 8. Checkpoints
CREATE TABLE IF NOT EXISTS checkpoints (
    id VARCHAR(64) PRIMARY KEY,
    execution_id VARCHAR(64) NOT NULL REFERENCES executions(id) ON DELETE CASCADE,
    tenant_id VARCHAR(64) NOT NULL REFERENCES tenants(id) ON DELETE CASCADE,
    checkpoint_number INT NOT NULL,
    workflow_version VARCHAR(32) NOT NULL,
    state_schema_version VARCHAR(32) NOT NULL,
    state_hash VARCHAR(64) NOT NULL,
    workflow_state JSONB NOT NULL,
    completed_step_ids JSONB NOT NULL DEFAULT '[]'::jsonb,
    last_completed_step_number INT NOT NULL,
    metadata JSONB,
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    UNIQUE(execution_id, checkpoint_number)
);
CREATE INDEX IF NOT EXISTS idx_checkpoints_exec ON checkpoints(execution_id, checkpoint_number DESC);

-- 9. Operation Idempotency
CREATE TABLE IF NOT EXISTS operation_idempotency (
    id VARCHAR(64) PRIMARY KEY,
    tenant_id VARCHAR(64) NOT NULL REFERENCES tenants(id) ON DELETE CASCADE,
    idempotency_key VARCHAR(255) NOT NULL,
    execution_id VARCHAR(64) NOT NULL REFERENCES executions(id) ON DELETE CASCADE,
    step_id VARCHAR(64) NOT NULL REFERENCES execution_steps(id) ON DELETE CASCADE,
    operation_name VARCHAR(255) NOT NULL,
    operation_state VARCHAR(32) NOT NULL DEFAULT 'EXECUTING',
    request_hash VARCHAR(64) NOT NULL,
    response_payload JSONB,
    locked_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    expires_at TIMESTAMPTZ NOT NULL,
    reconciliation_required BOOLEAN NOT NULL DEFAULT FALSE,
    reconciliation_handler VARCHAR(255),
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    UNIQUE(tenant_id, idempotency_key)
);
CREATE INDEX IF NOT EXISTS idx_idempotency_lookup ON operation_idempotency(tenant_id, idempotency_key);

-- 10. Recovery Plans & Actions
CREATE TABLE IF NOT EXISTS recovery_plans (
    id VARCHAR(64) PRIMARY KEY,
    tenant_id VARCHAR(64) NOT NULL REFERENCES tenants(id) ON DELETE CASCADE,
    execution_id VARCHAR(64) NOT NULL REFERENCES executions(id) ON DELETE CASCADE,
    failure_category VARCHAR(64) NOT NULL,
    recommended_strategy VARCHAR(64) NOT NULL,
    confidence NUMERIC(3,2) NOT NULL,
    explanation TEXT NOT NULL,
    is_permitted BOOLEAN NOT NULL DEFAULT TRUE,
    blocking_reasons JSONB NOT NULL DEFAULT '[]'::jsonb,
    checkpoint_to_resume_id VARCHAR(64),
    completed_steps JSONB NOT NULL DEFAULT '[]'::jsonb,
    failed_steps JSONB NOT NULL DEFAULT '[]'::jsonb,
    pending_steps JSONB NOT NULL DEFAULT '[]'::jsonb,
    requires_human_approval BOOLEAN NOT NULL DEFAULT FALSE,
    estimated_retry_count INT NOT NULL DEFAULT 1,
    remaining_retry_budget INT NOT NULL DEFAULT 0,
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS recovery_actions (
    id VARCHAR(64) PRIMARY KEY,
    recovery_plan_id VARCHAR(64) NOT NULL REFERENCES recovery_plans(id) ON DELETE CASCADE,
    action_type VARCHAR(64) NOT NULL,
    step_id VARCHAR(64),
    checkpoint_id VARCHAR(64),
    target_state VARCHAR(32),
    reason TEXT NOT NULL,
    is_dangerous BOOLEAN NOT NULL DEFAULT FALSE,
    requires_approval BOOLEAN NOT NULL DEFAULT FALSE,
    estimated_risk VARCHAR(16) NOT NULL DEFAULT 'LOW',
    parameters JSONB,
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

-- 11. Compensation Handlers
CREATE TABLE IF NOT EXISTS compensation_handlers (
    id VARCHAR(64) PRIMARY KEY,
    tenant_id VARCHAR(64) NOT NULL REFERENCES tenants(id) ON DELETE CASCADE,
    execution_id VARCHAR(64) NOT NULL REFERENCES executions(id) ON DELETE CASCADE,
    step_id VARCHAR(64) NOT NULL REFERENCES execution_steps(id) ON DELETE CASCADE,
    step_number INT NOT NULL,
    action_name VARCHAR(255) NOT NULL,
    handler_type VARCHAR(64) NOT NULL,
    target_endpoint_or_tool VARCHAR(255) NOT NULL,
    compensation_payload JSONB NOT NULL DEFAULT '{}'::jsonb,
    status VARCHAR(32) NOT NULL DEFAULT 'PENDING',
    executed_at TIMESTAMPTZ,
    error_details TEXT,
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);
CREATE INDEX IF NOT EXISTS idx_compensation_exec ON compensation_handlers(execution_id, step_number DESC);

-- 12. Approval Requests
CREATE TABLE IF NOT EXISTS approval_requests (
    id VARCHAR(64) PRIMARY KEY,
    tenant_id VARCHAR(64) NOT NULL REFERENCES tenants(id) ON DELETE CASCADE,
    execution_id VARCHAR(64) NOT NULL REFERENCES executions(id) ON DELETE CASCADE,
    recovery_plan_id VARCHAR(64),
    step_id VARCHAR(64),
    requested_by VARCHAR(255) NOT NULL,
    action_type VARCHAR(64) NOT NULL,
    description TEXT NOT NULL,
    risk_level VARCHAR(16) NOT NULL DEFAULT 'MEDIUM',
    status VARCHAR(32) NOT NULL DEFAULT 'PENDING',
    reviewed_by VARCHAR(255),
    reviewed_at TIMESTAMPTZ,
    review_comment TEXT,
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);
CREATE INDEX IF NOT EXISTS idx_approvals_tenant_pending ON approval_requests(tenant_id, status) WHERE status = 'PENDING';

-- 13. Execution Policies
CREATE TABLE IF NOT EXISTS execution_policies (
    id VARCHAR(64) PRIMARY KEY,
    tenant_id VARCHAR(64) NOT NULL REFERENCES tenants(id) ON DELETE CASCADE,
    workflow_id VARCHAR(64),
    max_retries INT NOT NULL DEFAULT 3,
    initial_backoff_ms INT NOT NULL DEFAULT 1000,
    max_backoff_ms INT NOT NULL DEFAULT 30000,
    backoff_multiplier NUMERIC(3,2) NOT NULL DEFAULT 2.0,
    jitter_ratio NUMERIC(3,2) NOT NULL DEFAULT 0.2,
    step_timeout_seconds INT NOT NULL DEFAULT 60,
    circuit_breaker_threshold INT NOT NULL DEFAULT 5,
    circuit_breaker_reset_seconds INT NOT NULL DEFAULT 300,
    require_approval_for_non_idempotent_retry BOOLEAN NOT NULL DEFAULT TRUE,
    require_approval_for_irreversible_actions BOOLEAN NOT NULL DEFAULT TRUE,
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    UNIQUE(tenant_id, workflow_id)
);

-- 14. Audit Logs
CREATE TABLE IF NOT EXISTS audit_logs (
    id VARCHAR(64) PRIMARY KEY,
    tenant_id VARCHAR(64) NOT NULL REFERENCES tenants(id) ON DELETE CASCADE,
    actor_id VARCHAR(255) NOT NULL,
    actor_type VARCHAR(64) NOT NULL, -- USER, MCP_CLIENT, SYSTEM, WORKER
    action VARCHAR(255) NOT NULL,
    resource_type VARCHAR(64) NOT NULL,
    resource_id VARCHAR(64) NOT NULL,
    details JSONB NOT NULL DEFAULT '{}'::jsonb,
    ip_address VARCHAR(45),
    timestamp TIMESTAMPTZ NOT NULL DEFAULT NOW()
);
CREATE INDEX IF NOT EXISTS idx_audit_logs ON audit_logs(tenant_id, timestamp DESC);

-- 15. Usage Records
CREATE TABLE IF NOT EXISTS usage_records (
    id VARCHAR(64) PRIMARY KEY,
    tenant_id VARCHAR(64) NOT NULL REFERENCES tenants(id) ON DELETE CASCADE,
    metric_name VARCHAR(64) NOT NULL,
    quantity INT NOT NULL DEFAULT 1,
    recorded_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);
CREATE INDEX IF NOT EXISTS idx_usage_metric ON usage_records(tenant_id, metric_name, recorded_at);
