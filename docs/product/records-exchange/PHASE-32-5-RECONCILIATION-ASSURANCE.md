# Phase 32.5 — Records Reconciliation Assurance

## Overview
Phase 32.5 exposes deterministic record reconciliation evaluation, exception classification, append-only SQLite persistence, and authenticated HTTP endpoints through the existing Institutional Console runtime.

## HTTP API Contract
- POST /api/v1/records/reconciliation/cases — Evaluate and create a reconciliation case (201 on execution).
- GET /api/v1/records/reconciliation/cases/:id — Inspect a reconciliation case within authorized scope (200 on execution).
- GET /api/v1/records/reconciliation/cases/:id/history — Inspect immutable evidence and decision history (200 on execution).
- POST /api/v1/records/reconciliation/cases/:id/decisions — Submit an authorized human decision (200 on execution).
