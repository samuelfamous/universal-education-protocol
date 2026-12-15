# OmniEd — Independent Institutional Acceptance Playbook

Phase numbers below are canonical. For the legacy wave 42.1–42.5 receipt keys, commands and environment names, see `PHASE-42-NUMBERING-AND-COMMANDS.md`. Generate the handoff packet only when the partner is ready to act: its challenge expires 15 minutes after generation.

## Stage 1: Generate Partner Handoff Packet (OmniEd Engineering)
```sh
npm run handoff:generate -- --out-dir ./partner-handoff --tenant-id <TENANT_ID> --institution-id <INSTITUTION_ID> --institution-name "<NAME>" --institution-domain <DOMAIN> --oidc-issuer-url <HTTPS_OIDC_ISSUER>
```

## Stage 1b: Deployment and Real-Device Evidence
- Partner provisions the host per `INSTITUTIONAL-DEPLOYMENT-RUNBOOK.md` and runs `npm run verify:deployment`.
- Execute `npm run verify:wave42-3 -- --require-real-device` on target pilot hardware for the hardware keystore receipt (legacy wave 42.3, stage `DEPLOYMENT`).

## Stage 2: Live Institutional Connectivity (Phase 42.5)
- Partner configures real OIDC issuer + JWKS and test SIS endpoint.
- Execute `npm run verify:wave42-5 -- --input ./wave42-5-input.json` to produce a credential-free connectivity evidence record.

## Stage 3: Operational Resilience & Low-Data Acceptance (Phase 42.6)
- Execute backup/restore drill (`npm run release:drill`), upgrade safety check, incident preservation drill, offline multi-device workflow, and metered-network Android test.
- Execute `npm run verify:wave42-6 -- --input ./wave42-6-input.json`.

## Stage 4: Independent Cryptographic Signoff & Final Readiness Decision (Phase 42.7)
- External institutional compliance/registrar officer signs `04-external-institutional-signoff-attestation.json` with their Ed25519 key (no developer self-approval permitted).
- Execute `npm run verify:wave42-7 -- --input ./wave42-7-input.json` to evaluate the 5-level evidence ladder and record the final readiness decision.
