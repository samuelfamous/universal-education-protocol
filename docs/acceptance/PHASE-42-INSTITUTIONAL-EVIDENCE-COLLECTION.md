# Phase 42 Institutional Evidence Collection Workspace

## Purpose

`scripts/phase42-institutional-evidence-workspace.mjs` creates a tenant- and institution-scoped collection workspace for a real institutional evidence exercise. It makes the evidence inventory and submission expectations actionable without manufacturing evidence or changing the acceptance decision.

## Generate a workspace

From the repository root, run:

~~~fish
node scripts/phase42-institutional-evidence-workspace.mjs \
  --tenant-id "tenant-your-organization" \
  --institution-id "institution-your-campus" \
  --institution-name "Your Institution Name" \
  --out-dir "artifacts/phase42/institutional-evidence/your-campus" \
  --validity-hours 72
~~~

The command refuses to overwrite an existing output directory. Choose a new destination for each request. On POSIX systems, the workspace directory is created with mode `0700` and generated files with mode `0600`.

## Generated contents

- `request.json`: immutable request identity, scope, expiry, stage inventory, and required coverage.
- `submission-template.json`: a blank, fail-closed submission structure.
- `evidence-checklist.md`: stage-by-stage evidence and independent review instructions.
- `workspace-manifest.json`: SHA-256 digests of the generated templates only.
- `README.md`: handling and decision-boundary notes.
- One directory per evidence stage for institution-supplied artifacts.

## Evidence requirements

The workspace requests the existing Phase 42 stage inventory:

- Engineering foundation: `engineering-baseline-evidence.json`.
- Deployment: `clean-install-evidence.json` and `device-hardware-evidence.json`.
- External connectivity: `live-integration-evidence.json`.
- Operational resilience: `resilience-and-signoff-evidence.json`.
- Cross-cutting: `institutional-journey-evidence.json`.

Each stage also requires its signed `attestation.json`. The institutional journey must substantiate all 15 canonical domains, 12 capability areas, at least 7 cross-domain workflows, shared authority, tenant/institution isolation, and reconciled reporting. Offline-first and low-data behavior must be demonstrated under real conditions.

## Security and governance boundary

This command generates templates only. It does not run an institutional test, verify an artifact, validate a signature, configure a trust anchor, consume a replay-protection challenge, approve an institution, or authorize a pilot. The manifest hashes only the generated templates and must never be described as an evidence digest.

Institutional and independent-verifier private keys must remain under their owners' control and must never be copied into this workspace. Use the repository's existing Phase 42 evidence-attestation, institutional-journey, and partner-handoff signing formats. Submit completed evidence through an approved secure channel. The existing trusted verifier and acceptance evaluator remain authoritative; independent acceptance stays `PENDING_INDEPENDENT_EVIDENCE` until genuine external evidence passes those checks.

## Test

~~~fish
node --test tests/governance/phase42-institutional-evidence-workspace.test.mjs
~~~
