# Phase 42 evidence trust store: what it takes to configure

## What it does today

`npm run release:gate` step 7 reads `PHASE42_EVIDENCE_TRUST_STORE`. When it is unset the gate reports `evidenceTrustStatus: TRUST_STORE_NOT_CONFIGURED`.

Configuring it changes **only** `evidenceTrustStatus` (to `TRUST_STORE_STRUCTURALLY_VALIDATED`) and `evidenceTrustKeyCount`. The gate still reports `releaseClassification: ENGINEERING_VALIDATION_PASSED_PENDING_SIGNED_EVIDENCE` and `independentAcceptanceStatus: PENDING_INDEPENDENT_EVIDENCE`, by design (`scripts/release-gate.mjs`, around line 962). Acceptance moves only when `npm run verify:wave42-7` checks real signed stage evidence against these keys.

## File format

`PHASE42_EVIDENCE_TRUST_STORE` holds either a path to a JSON file or the JSON itself:

```json
{
  "keys": [
    {
      "keyId": "<unique id for this key>",
      "verifierId": "<who holds the private key: the institution's officer or the independent verifier>",
      "allowedStages": ["ENGINEERING_FOUNDATION", "DEPLOYMENT", "EXTERNAL_CONNECTIVITY", "OPERATIONAL_RESILIENCE", "INSTITUTIONAL_JOURNEY"],
      "scopes": [{ "tenantId": "<real tenant id>", "institutionId": "<real institution id>" }],
      "publicKeyPem": "-----BEGIN PUBLIC KEY-----\n...\n-----END PUBLIC KEY-----\n",
      "notBefore": "2026-12-15T00:00:00Z",
      "notAfter": "2027-06-15T00:00:00Z"
    }
  ]
}
```

Rules the gate enforces: at least one key; unique `keyId`; `verifierId` present; `allowedStages` non-empty, unique, from the five stages above; each scope has exactly `tenantId` and `institutionId`, no duplicates; `publicKeyPem` must be **Ed25519**; optional `notBefore`, `notAfter`, `revokedAt` are strict UTC and the key must be inside its window and not revoked. Any violation makes the gate throw.

## What is needed from people, not code

1. **A real institution and tenant id.** The current `your-campus` workspace uses `tenant-your-organization` / `institution-your-campus`, which are template values. A trust-store scope must use the real ids.
2. **Public keys from the signers.** Each signer (the institution's authorized officer, and any independent verifier) generates their own Ed25519 key pair and sends **only the public key PEM** over a channel you can authenticate, for example a call where they read back the fingerprint. Their private keys never come to OmniEd or this repo. Example the signer runs on their side: `openssl genpkey -algorithm ed25519 -out officer.key && openssl pkey -in officer.key -pubout -out officer.pub.pem`.
3. **A decision on which stages each key may sign.** Least privilege: an institutional officer usually signs `EXTERNAL_CONNECTIVITY`, `OPERATIONAL_RESILIENCE` and `INSTITUTIONAL_JOURNEY`; the independent verifier signs the rest.
4. **A protected location.** Store the file outside the repo (for example `/etc/omnied/phase42-trust-store.json`, mode `0600`), since `artifacts/` and `var/` are gitignored but still on the dev machine. Then `export PHASE42_EVIDENCE_TRUST_STORE=/etc/omnied/phase42-trust-store.json`.

## Server-side authority (in progress)

The uncommitted `src/security/phase42-institutional-evidence-trust-store.mjs` and `src/persistence/sqlite-institutional-evidence-authorization.mjs` resolve trusted Ed25519 evidence keys from signed, persisted authorization records (`authorization_ref`, `allowed_stages`, an `authorization_envelope`) rather than from the environment. Once that lands, the env-var file is a release-gate check only, and the persisted authorizations are what `verify:wave42-7` trusts. Both must list the same keys.

## What not to do

Do not generate a key pair here and sign the evidence ourselves to make the gate go green. That would be self-approval, which the verifiers reject (`selfApproved`, `internalAuthorSignoff`) and which would misrepresent synthetic evidence as institutional.
