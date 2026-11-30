# Contributing to REVIV

## Development Workflow
1. Install dependencies: `pnpm install`
2. Run tests: `pnpm test`
3. Run lint / build: `pnpm build`

## Code Standards
- Strict TypeScript types across packages.
- All state transitions must adhere to `ExecutionStateMachine`.
- Any external side effects must declare side effect safety categories.
- New features must include tests under `test/`.
