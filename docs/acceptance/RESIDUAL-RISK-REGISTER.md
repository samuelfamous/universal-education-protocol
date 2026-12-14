# OmniEd — Phase 42 Residual Risk Register

| Risk ID | Risk Description | Severity | Mitigation & Control | Owner | Target Resolution |
| :--- | :--- | :--- | :--- | :--- | :--- |
| **RR-42-01** | No external institution has yet completed live OIDC/SIS connectivity against production endpoints. | Medium | `verify:wave42-5` fails closed to `PENDING_LIVE_INSTITUTIONAL_ENDPOINT` until real endpoints are verified. | Partner Institution IT & OmniEd Integration Lead | Controlled Pilot Phase 1 |
| **RR-42-02** | Physical modest Android device battery/storage telemetry relies on adapter/simulation tests until pilot hardware deployment. | Medium | `verify:wave42-6` and `42.7.5` explicitly exclude simulated hardware bridges from physical acceptance. | Partner Institution Operations & OmniEd Mobile/Edge Lead | Controlled Pilot Phase 1 |
| **RR-42-03** | Independent institutional cryptographic signoff is currently `PENDING_INDEPENDENT_EVIDENCE`. | Low (Governed) | `release:gate` and `verify:wave42-7` block self-approval and hold `GO_CONTROLLED_PILOT` until external Ed25519 signoff. | External Institutional Compliance Officer | Pilot Gate Signoff |
| **RR-42-04** | Offline authority snapshot staleness during multi-day connectivity blackouts. | Low (Governed) | Monotonic high-water mark clock rollback guard and dual-reviewer hold for child safeguarding actions. | Institutional Safeguarding Officer | Ongoing Operational Policy |
