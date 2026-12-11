# Phase 32.4 — HTTP Endpoints & Runtime Composition Wiring

Status: WIRED INTO APPLICATION COMPOSITION, SERVER RUNTIME & HTTP APPLICATION

## Endpoints & Wiring

- **Route**: `/api/v1/records/exchanges` (`POST` for `create` and `transition` commands; `GET` with `tenantId`, `institutionId`, and `exchangeId` query parameters for audit inspection).
- **Authentication & Composition**: Enforces `authenticateRequest` (`401` when unauthenticated), resolves external OIDC subject/issuer to canonical `actor_ref` via `identityAuthorityRepository.resolveActorByExternalIdentity`, and executes through `createAuthorizedRecordsExchangeService` wired in `src/runtime/application-composition.mjs` and forwarded by `src/runtime/server-runtime.mjs`.
