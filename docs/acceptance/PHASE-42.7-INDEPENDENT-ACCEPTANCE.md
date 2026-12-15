# Phase 42.7 — Independent Institutional Acceptance

**Implementation status:** Verification gate implemented; targeted engineering tests passing.
**Acceptance decision:** `PENDING_INDEPENDENT_EVIDENCE`
**Baseline commit:** `13184ab`
**CLI runner:** `npm run verify:wave42-7 -- --input <acceptance-evidence.json>`
**Implementation:** `scripts/verify-phase42-acceptance.mjs` · `scripts/verify-phase42-partner-handoff.mjs`

## Scope implemented (42.7.1–42.7.7)

1. **42.7.1 — Independent Review Package:** Architecture, security, deployment, protocol conformance, data governance, and safeguarding documentation assembled.
2. **42.7.2 — Independent Institutional Deployment:** Reproducible installation verification (`npm run verify:deployment`) and clean-room SQLite deployment rehearsal (Wave 42.2).
3. **42.7.3 — Complete Institutional Workflow Acceptance:** Verification requirements cover all 15 canonical domains and 12 product capability areas, together with cross-domain workflows.
4. **42.7.4 — Security and Governance Acceptance:** Verification requirements cover independent authorization review, tenant/institution isolation, privacy and data ownership, audit integrity, child safeguarding, and failure recovery.
5. **42.7.5 — Real-Device and Offline Acceptance:** Simulated and contract-test hardware evidence cannot qualify as physical-device acceptance.
6. **42.7.6 — Independent Cryptographic Signoff:** The gate verifies external institutional signoff using Ed25519, including the challenge, tenant, institution, evidence digest, and self-approval restrictions.
7. **42.7.7 — Final Institutional Readiness Decision:** The evaluator produces `GO_CONTROLLED_PILOT` or `HOLD_PENDING_INDEPENDENT_EVIDENCE`, together with scope, operational ownership, conditions, residual risks, and evidence digest.

Implementation of these checks does not itself establish that a real institution has completed or passed them.

## CLI execution

The CLI requires an explicitly selected tenant and institution scope.

Fish-compatible example:

```fish
env PHASE42_TENANT_ID="your-tenant-id" \
    PHASE42_INSTITUTION_ID="your-institution-id" \
    PHASE42_EVIDENCE_TRUST_STORE="/absolute/path/to/evidence-trust-store.json" \
    npm run verify:wave42-7 -- --input "/absolute/path/to/acceptance-evidence.json"
```

Required environment variables:

- `PHASE42_TENANT_ID`: tenant scope selected by the operator.
- `PHASE42_INSTITUTION_ID`: institution scope selected by the operator.

Evidence trust configuration:

- `PHASE42_EVIDENCE_TRUST_STORE`: path to the trusted evidence-verification key store. Without trusted keys, signed evidence cannot be independently verified.

The standalone acceptance and handoff CLIs do not authenticate an operator, establish a trusted institutional authority, provide a durable replay store, or inject a live OIDC verifier. They are diagnostic and fail-closed tools; they cannot independently complete the partner-handoff trust boundary or issue a pilot decision. A trusted server-side composition root must provide those dependencies before a live acceptance workflow can evaluate the handoff.

The CLI exits nonzero when evaluation fails, required scope is missing, input cannot be parsed, or the decision is not `GO_CONTROLLED_PILOT`.

### Security boundary and limitations

The evaluator binds tenant and institution scope, evaluation time, the partner packet location, institutional trust authority, OIDC verifier, and challenge-consumption callback outside the caller-provided evidence payload. The partner verifier cannot be configured through fields in the evidence JSON.

Partner handoff verification requires all of the following trusted dependencies:

- An institution-specific Ed25519 authority key bound to the exact `tenantId`, `institutionId`, `institutionDomain`, `keyId`, authorized `allowedOfficerIds`, and non-empty `allowedRoles`.
- A separate Ed25519 receipt-signing key identified by `receiptKeyId` and `receiptPublicKeyPem` for the five Wave 42 receipts. The verifier checks the expected Wave 42.1–42.5 claim fields as well as each signature.
- A trusted OIDC issuer and audience (`oidcIssuerUrl` and `oidcAudience`) matching the packet manifest. The issuer/audience are not accepted from the packet as trust anchors.
- A live OIDC verifier that checks the expected issuer, audience, challenge nonce, JWT key type and algorithm, token time claims, and subject.
- An atomic durable challenge-consumption implementation. The callback must persist the nonce and reject a second consumption across process restarts and concurrent verifier instances. An in-memory set is suitable only for isolated tests, not production.

The evaluator exports `computePhase42AcceptanceEvidenceDigest(...)` so the trusted evidence-preparation workflow can compute the exact digest before the external officer signs. The same tenant/institution scope, evidence trust store, and handoff trust-authority configuration must be supplied when computing the digest as when evaluating it. The digest binds the tenant and institution, evidence trust-store digest, all four signed stage records, each verified artifact manifest and the exact supplied artifact bytes, the signed institutional journey, review-package claims, workflow claims, security and safeguarding claims, offline/low-data claims, and readiness conditions. The attestation must carry this digest in `acceptanceEvidenceDigest`; the signature covers it together with the partner packet's `evidenceBundleDigest`. Any later evidence or control change requires a new signoff.

The handoff verifier returns `HANDOFF_VERIFIED_PENDING_PHASE42_ACCEPTANCE`; it never grants a pilot decision. Only the Phase 42 acceptance evaluator can produce its technical gate result.

The OIDC verifier requires a unique `kid`, algorithm/key-type binding, signature-use/key-operation checks, issuer, audience, nonce, subject, expiration, issued-at, and not-before validation. It rejects redirects, enforces response-size and timeout limits, requires JSON responses, and restricts JWKS to the issuer origin. These application checks should be paired with deployment-level outbound network restrictions; they are not a substitute for network egress controls or DNS-rebinding protection.

The CLI obtains its scope from environment variables. These variables select the scope; they do not authenticate the operator or independently establish that the operator is authorized to act for that institution.

Accordingly:

- Run the CLI only in a controlled operator environment.
- Verify the operator's authority and the selected institutional scope through the applicable organizational process.
- Do not treat caller-provided evidence fields as authorization.
- Do not expose the evaluator factory to untrusted request handlers.
- Any future live application integration must derive scope from authenticated and authorized server-side context.
- A CLI result is not a substitute for institutional approval, regulatory authorization, or operational readiness.

### Decision interpretation

`HOLD_PENDING_INDEPENDENT_EVIDENCE` means the required evidence or verification conditions have not all been satisfied.

`GO_CONTROLLED_PILOT` is a technical gate result only when every required verification succeeds. It must not be interpreted as automatic legal, regulatory, institutional, or safeguarding authorization.

The current project acceptance state remains:

`PENDING_INDEPENDENT_EVIDENCE`

No real institutional acceptance should be claimed until the required evidence has been independently obtained and verified.
