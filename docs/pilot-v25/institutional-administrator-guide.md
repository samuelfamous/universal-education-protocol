# Institutional Administrator Guide (Phase 25.1)

- **Scoped Permissions Only:** Institutional administrators are bound to a single `(tenantId, institutionId)` and granted explicit permissions (`institution.admin.configure`, `record.issue`, `record.verify`).
- **Credential & Key Hygiene:** Rotate OIDC/adapter credentials promptly, never embed secrets in logs or scripts, and report suspected compromise immediately to trigger institutional suspension.
- **Verification Lookups:** Submit verification requests with `issuerInstitutionId`, `recordId`, and optional `expectedDigest`; inspect the returned verification attestation and `evidenceRef`.
