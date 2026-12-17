# Phase 42 sign-off rehearsal

> **REHEARSAL ONLY.** This exercise uses a test institution and test keys. It is not independent sign-off, it produces nothing that can be submitted as evidence, and real Phase 42 acceptance stays `PENDING_INDEPENDENT_EVIDENCE`.

## Why

There is no partner institution yet. The rehearsal proves that the sign-off machinery works end to end, so that when a partner arrives the only open items are the ones only they can supply.

## Run it

```sh
node scripts/phase42-signoff-rehearsal.mjs
node --test tests/governance/phase42-signoff-rehearsal.test.mjs
```

The report is written to `artifacts/phase42-rehearsal/REHEARSAL-ONLY-report-<time>.json` (gitignored, mode `0600`).

## What it does

All checks use the production verifiers (`verify-phase42-acceptance.mjs`, `verify-phase42-institutional-journey.mjs`, `verify-phase42-partner-handoff.mjs`) without modification.

| Check | Expected result |
| :--- | :--- |
| Evidence ladder, one stage at a time | Engineering, then deployment, then external connectivity, then operational resilience verify in order |
| Institutional journey (15 domains, 12 capability areas, 7 workflows) | Signature and coverage verify |
| Full 42.7 evaluation with every control satisfied | **HOLD**, and the only reason is `42_7_2_handoff_packet_missing` |
| Tampered artifact bytes | Rejected |
| Same evidence with no trust store configured (today's real setup) | Rejected |
| Same evidence presented for another institution | Rejected |
| Evaluation 31 minutes later | Rejected (rehearsal evidence expires after 30 minutes) |
| Synthetic handoff packet through the real handoff verifier | Refused |

## Why a rehearsal can never count as sign-off

- **Test scope.** The tenant and institution IDs are `REHEARSAL_TEST_TENANT_000` and `REHEARSAL_TEST_INSTITUTION_000`. The banner and the `rehearsalOnly`, `countsAsIndependentSignoff: false` and `usableAsEvidence: false` flags appear in every report and in every signed claim.
- **Throwaway keys.** A new Ed25519 key pair is generated in memory on every run and never written to disk. The report records only key IDs (prefixed `REHEARSAL-`) and public-key fingerprints. No one can re-sign or extend the output afterwards.
- **No trust is configured.** The rehearsal trust store lives only inside the process. It never touches `PHASE42_EVIDENCE_TRUST_STORE`, the database's evidence authorizations or the `your-campus` workspace.
- **No partner packet.** The handoff generator refuses test domains for institution-specific packets, and the verifier refuses synthetic packets. The rehearsal does not work around either, so the final decision always stays HOLD.

## What a real sign-off still needs

1. A real partner institution's tenant and institution IDs.
2. An institution-specific handoff packet, generated with `npm run handoff:generate` when the partner is ready (the challenge expires 15 minutes after generation).
3. Ed25519 public keys from the institution's officer and the independent verifier, added to the trust store (see `PHASE42-TRUST-STORE-SETUP.md`).
4. Real stage evidence produced at the institution and signed by those external keys.
5. The officer's signature over `04-external-institutional-signoff-attestation.json`, verified server-side with live OIDC and replay protection.
