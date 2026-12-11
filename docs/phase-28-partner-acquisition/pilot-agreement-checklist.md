# Pilot Agreement & Boundary Checklist (Workstreams 28.5 & 28.6)

Before launching a controlled pilot, both OmniEd and the participating institution must confirm every item below:

- [ ] **Institutional Autonomy:** Institution retains sole ownership of its records, identity provider, and institutional authority.
- [ ] **Non-Replacement Guarantee:** Pilot operates alongside existing SIS infrastructure without migration or lock-in.
- [ ] **Deployment Control:** Runtime environment, SQLite storage (`0700`/`0600` permissions, WAL mode, append-only triggers), and backups are controlled by the institution or its approved operator.
- [ ] **Data & Privacy Basis:** Pilot starts with synthetic or explicitly approved non-PII/governed test records; zero unapproved PII transmission.
- [ ] **Security & Incident Protocol:** Tenant isolation, suspension drills, and incident escalation contacts are documented prior to exchange.
- [ ] **Baseline Measurement Agreement:** Pre-pilot verification completion time and manual step counts are recorded before live exchange begins.
- [ ] **Clean Exit & Teardown:** Institution can suspend participation, export its audit history, and decommission its instance at any time without penalty.
