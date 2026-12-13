# Phase 37: Governed Domain Runtime & Offline Bridge Architecture (Phases 37.1–37.6)

## Overview

Phase 37 establishes the governed OmniEd domain runtime on top of the Universal Education Protocol (UEP) trust boundary and the device-local SQLite offline journal. Every domain registers an explicit, fail-closed contract declaring its dependencies, command/query/event capabilities, owned data namespaces, institutional policy scope, execution modes, and lifecycle/health probes.

## Module Inventory

| Phase | Module | Responsibility |
| :--- | :--- | :--- |
| **37.1** | `src/domain/domain-registry.mjs` | Deterministic domain registration, duplicate `domain_id` rejection, contract schema validation, dependency graph validation, cycle detection, and namespace collision prevention. |
| **37.2** | `src/domain/domain-lifecycle-manager.mjs` | Topological startup ordering, reverse-order shutdown, reverse-order rollback on partial startup failure, and isolation between critical and non-critical domain readiness. |
| **37.3** | `src/domain/domain-dispatcher.mjs` | Command, query, and event dispatch with required-field validation, fail-closed UEP authorization before handler execution, and online/offline authority parity. |
| **37.4** | `src/domain/domain-data-boundary.mjs` | Strict namespace ownership enforcement, cross-domain write blocking, UEP-gated cross-domain reads, tenant/institution scope isolation, and authority forgery rejection. |
| **37.5** | `src/domain/cross-domain-workflow-orchestrator.mjs` | Sequential cross-domain workflow execution with deterministic output chaining, mode honesty, and reverse-order compensating rollback on downstream denial. |
| **37.6** | `src/domain/omnied-domain-platform.mjs` | Top-level OmniEd domain platform facade bridging offline domain commands into the SQLite local action journal (`QUEUED`), gating sync on critical-domain readiness, and reconciling server dispositions (`PENDING` -> `ACCEPTED`). |

## Core Architectural Invariants

1. **Fail-Closed Registration & Dependencies:** Domains cannot register duplicate IDs, undeclared dependencies, dependency cycles, or overlapping data namespaces.
2. **Deterministic Startup & Rollback:** Domains initialize strictly in topological dependency order; if any domain fails startup, previously initialized domains roll back in reverse order.
3. **Authority Parity & Provisional Offline Capture:** Offline domain commands pass the exact same contract, namespace, and UEP authorization checks as online commands, persist into the SQLite journal with `authoritative_acceptance: false`, and remain provisional until UEP server synchronization and verified disposition reconciliation complete.
4. **Sync Readiness Gate:** `synchronizeOfflineActions()` refuses to transmit queued offline actions if any domain marked `critical_for_platform_readiness` reports unready or unhealthy.
