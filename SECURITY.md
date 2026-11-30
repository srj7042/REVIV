# REVIV Security Policy

## Multi-Tenant Security & Isolation
- All database operations are strictly isolated by `tenantId`.
- Access across tenant boundaries is rejected with not found / permission errors.
- API keys are hashed with SHA-256 before persistence; plaintext keys are never stored.

## Safe Execution Boundary
- REVIV does not expose unrestricted shell execution, arbitrary SQL, or arbitrary dynamic code evaluation via MCP.
- Dangerous or irreversible operations require explicit human authorization (`requireApprovalForNonIdempotentRetry`, `requireApprovalForIrreversibleActions`).

## Crash-Window Protections
- Operations interrupted during external execution enter `NEEDS_RECONCILIATION`.
- Re-execution is blocked until a reconciliation handler or an authorized operator confirms external status.

## Reporting Vulnerabilities
To report a security issue, please contact security@reviv.infra.
