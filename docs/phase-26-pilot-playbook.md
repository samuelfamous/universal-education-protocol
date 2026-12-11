# Phase 26 — First Independent Institutional Pilot Playbook

## Scope Freeze Rule
Internal protocol feature expansion is frozen during Phase 26 unless an external institutional pilot exposes a concrete security, interoperability, or governance gap.

## Workstreams & Verification Mapping

| Workstream | Outcome | Verification Command |
| :--- | :--- | :--- |
| **26.1 Partner Acquisition** | Signed pilot agreement with an external school, university, or EdTech provider | `npm run pilot:25:intake` |
| **26.2 Independent Deployment** | Customer-controlled runtime, `0700`/`0600` SQLite permissions, WAL mode, 6 append-only triggers, verified backups | `npm run pilot:25:verify` |
| **26.3 IdP & SIS Integration** | Live HTTPS OIDC IdP discovery and conformant SIS endpoint | `npm run pilot:25:verify` |
| **26.4 Live Exchange** | Governed, auditable record exchange with zero unapproved PII leakage | `npm run pilot:26:evaluate` |
| **26.5 Security Validation** | Tenant isolation, authority boundaries, suspension, recovery, and incident drills | `npm run pilot:26:evaluate` |
| **26.6 Value Measurement** | Measured time saved, manual steps eliminated, integration hours, >= 99.0% reliability, >= 4.0/5 satisfaction | `npm run pilot:26:evaluate` |
| **26.7 Independent Acceptance** | Authorized external steward sign-off (non-self-approved) | `npm run pilot:26:evaluate` |

## Decision Rule
- **`GO`**: All 7 workstreams verified with independent sign-off and demonstrated value.
- **`CONDITIONAL_GO`**: Workstreams `26.1`–`26.5` verified in production/staging, with `26.6` or `26.7` evidence pending.
- **`NO_GO`**: Security/isolation failure, self-approval, insecure endpoints, or unverified value.
