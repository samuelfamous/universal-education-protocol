// Membership write-through to the identity authority (item 95).
//
// The identity authority's institution_memberships table decides whether a
// signed-in person is accepted for an institution (request-scoped identity,
// item 84). The identity and institutions slice keeps its own membership
// record with roles and history. Without write-through, a revocation recorded
// by the slice left the person's access in place. This writer applies the
// slice's membership status to the authority inside one authority transaction,
// and the slice calls it inside its own transaction, so a failure on either
// side leaves both unchanged.
//
// What it changes and what it does not:
//   - ACTIVE makes the institution membership active, and adds an active
//     tenant membership if the person has none. It grants no authorization
//     role: roles are granted through the authorization role system, never by
//     a domain membership record.
//   - SUSPENDED suspends the institution membership.
//   - ENDED and REVOKED end the institution membership and revoke the person's
//     institution-scoped role assignments there, as federation deprovisioning
//     does.
//   - INVITED gives no access. An existing authority membership is suspended.
//   - The person must already be known to the authority (an actor row), and
//     the institution must belong to the tenant. Otherwise the change is
//     refused: a domain record cannot create identities.
//   - Each change advances the tenant's authority revision when the tenant
//     has one, so fenced authority readers see that access changed.

import { randomUUID } from "node:crypto";

const AUTHORITY_STATUS = Object.freeze({
  ACTIVE: "active",
  SUSPENDED: "suspended",
  ENDED: "ended",
  REVOKED: "ended",
  INVITED: "suspended",
});

function nonEmpty(value) {
  return typeof value === "string" && value.trim().length > 0;
}

export function createSqliteMembershipAuthorityWriter(database, { now = () => new Date().toISOString() } = {}) {
  if (!database || typeof database.prepare !== "function" || typeof database.exec !== "function") {
    throw new TypeError("MEMBERSHIP_AUTHORITY_DATABASE_REQUIRED: a SQLite database is required.");
  }

  function applyMembershipStatus({ tenant_id, institution_id, actor_ref, status }) {
    if (!nonEmpty(tenant_id) || !nonEmpty(institution_id) || !nonEmpty(actor_ref)) {
      throw new TypeError("MEMBERSHIP_AUTHORITY_INVALID: tenant_id, institution_id and actor_ref are required.");
    }
    if (!Object.hasOwn(AUTHORITY_STATUS, status)) {
      throw new Error(`MEMBERSHIP_AUTHORITY_INVALID: unknown membership status ${status}.`);
    }
    const target = AUTHORITY_STATUS[status];
    const timestamp = now();
    database.exec("BEGIN IMMEDIATE");
    try {
      const actor = database.prepare("SELECT actor_ref FROM actors WHERE actor_ref = ?").get(actor_ref);
      if (!actor) throw new Error(`MEMBERSHIP_AUTHORITY_ACTOR_UNKNOWN: ${actor_ref} is not known to the identity authority.`);
      const link = database.prepare("SELECT status FROM tenant_institutions WHERE tenant_id = ? AND institution_id = ?").get(tenant_id, institution_id);
      if (!link) throw new Error(`MEMBERSHIP_AUTHORITY_INSTITUTION_UNKNOWN: ${institution_id} does not belong to tenant ${tenant_id}.`);

      const existing = database.prepare(
        "SELECT membership_ref, status FROM institution_memberships WHERE tenant_id = ? AND institution_id = ? AND actor_ref = ?"
      ).get(tenant_id, institution_id, actor_ref);

      if (!existing) {
        if (target === "active") {
          database.prepare(`
            INSERT INTO institution_memberships (membership_ref, tenant_id, institution_id, actor_ref, status, created_at, updated_at)
            VALUES (?, ?, ?, ?, 'active', ?, ?)
          `).run(`im-${randomUUID()}`, tenant_id, institution_id, actor_ref, timestamp, timestamp);
        }
        // Nothing to take away when the person was never a member.
      } else if (existing.status !== target) {
        database.prepare(
          "UPDATE institution_memberships SET status = ?, updated_at = ? WHERE membership_ref = ?"
        ).run(target, timestamp, existing.membership_ref);
      }

      if (target === "active") {
        const tenantMember = database.prepare(
          "SELECT tenant_membership_ref FROM tenant_memberships WHERE tenant_id = ? AND actor_ref = ? AND status = 'active'"
        ).get(tenant_id, actor_ref);
        if (!tenantMember) {
          database.prepare(`
            INSERT INTO tenant_memberships (tenant_membership_ref, tenant_id, actor_ref, status, valid_from, valid_until, created_at, updated_at)
            VALUES (?, ?, ?, 'active', ?, NULL, ?, ?)
          `).run(`tm-${randomUUID()}`, tenant_id, actor_ref, timestamp, timestamp, timestamp);
        }
      }

      if (status === "ENDED" || status === "REVOKED") {
        database.prepare(`
          UPDATE authorization_role_assignments SET status = 'revoked', updated_at = ?
          WHERE tenant_id = ? AND institution_id = ? AND actor_ref = ? AND scope_type = 'institution' AND status = 'active'
        `).run(timestamp, tenant_id, institution_id, actor_ref);
      }

      database.prepare("UPDATE tenant_authority_revisions SET revision = revision + 1, updated_at = ? WHERE tenant_id = ?").run(timestamp, tenant_id);
      const row = database.prepare(
        "SELECT status FROM institution_memberships WHERE tenant_id = ? AND institution_id = ? AND actor_ref = ?"
      ).get(tenant_id, institution_id, actor_ref);
      database.exec("COMMIT");
      return Object.freeze({ tenant_id, institution_id, actor_ref, authority_status: row?.status ?? "none" });
    } catch (err) {
      try { database.exec("ROLLBACK"); } catch { /* the transaction is already closed */ }
      throw err;
    }
  }

  return Object.freeze({ applyMembershipStatus });
}
