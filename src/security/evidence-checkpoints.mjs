// Evidence checkpoints for hash-chained records (threat model G-03).
//
// Safeguarding case events and security incident entries are hash chains.
// A chain shows that no single entry was edited, but someone who controls the
// database could rewrite or shorten a whole chain and recompute every hash.
// A checkpoint records each chain's length and head hash at a moment, with a
// digest over the whole checkpoint. Later, any rewrite or truncation of a
// checkpointed chain is detected against it.
//
// A checkpoint only protects anything if it is held somewhere the database
// owner cannot change. Who that anchoring authority is remains an open
// governance decision, so no authority is assumed here: publishing needs an
// anchor adapter supplied by configuration, and without one it is refused.
// A publish whose outcome is unknown is reported as INDETERMINATE, never as
// anchored, and is not retried automatically.
import { createHash } from "node:crypto";

export const CHECKPOINT_FINDING = Object.freeze({
  CHAIN_MISSING: "CHAIN_MISSING",
  CHAIN_TRUNCATED: "CHAIN_TRUNCATED",
  CHAIN_REWRITTEN: "CHAIN_REWRITTEN",
  CHAIN_BROKEN: "CHAIN_BROKEN",
});

const HEX64 = /^[0-9a-f]{64}$/;

function requireText(value, label) {
  if (typeof value !== "string" || value.trim() === "") throw new Error(`INVALID_INPUT: ${label} is required.`);
  return value.trim();
}

function canonical(value) {
  if (Array.isArray(value)) return `[${value.map(canonical).join(",")}]`;
  if (value && typeof value === "object") return `{${Object.keys(value).sort().map((k) => `${JSON.stringify(k)}:${canonical(value[k])}`).join(",")}}`;
  return JSON.stringify(value ?? null);
}

function bodyOf(checkpoint) {
  return {
    checkpoint_id: checkpoint.checkpoint_id,
    created_at: checkpoint.created_at,
    created_by: checkpoint.created_by,
    chains: checkpoint.chains.map((c) => ({ chain_class: c.chain_class, chain_id: c.chain_id, length: c.length, head_hash: c.head_hash })),
  };
}

function digestOf(checkpoint) {
  return createHash("sha256").update(canonical(bodyOf(checkpoint))).digest("hex");
}

function wellFormed(checkpoint) {
  if (!checkpoint || typeof checkpoint !== "object" || !Array.isArray(checkpoint.chains)) return false;
  if (typeof checkpoint.checkpoint_id !== "string" || typeof checkpoint.digest !== "string") return false;
  return checkpoint.chains.every((c) => c && typeof c.chain_class === "string" && typeof c.chain_id === "string"
    && Number.isInteger(c.length) && c.length >= 0 && typeof c.head_hash === "string" && HEX64.test(c.head_hash));
}

export function createEvidenceCheckpointService({ sources = [], anchor = null, now = () => Date.now() } = {}) {
  if (!Array.isArray(sources) || sources.length === 0) throw new Error("INVALID_INPUT: at least one evidence chain source is required.");
  const classes = new Map();
  for (const s of sources) {
    const chainClass = requireText(s?.chain_class, "source.chain_class");
    if (classes.has(chainClass)) throw new Error(`INVALID_INPUT: duplicate chain class ${chainClass}.`);
    if (typeof s?.service?.listEvidenceChainHeads !== "function" || typeof s?.service?.evidenceHashAt !== "function") {
      throw new Error(`INVALID_INPUT: source ${chainClass} cannot list evidence chain heads.`);
    }
    classes.set(chainClass, s.service);
  }

  async function currentHeads(context) {
    const all = [];
    for (const [chainClass, service] of classes) {
      for (const h of await service.listEvidenceChainHeads({ context })) all.push({ chain_class: chainClass, ...h });
    }
    return all.sort((a, b) => (a.chain_class + "\u0000" + a.chain_id).localeCompare(b.chain_class + "\u0000" + b.chain_id));
  }

  return Object.freeze({
    // Records every chain's head. A chain that is already broken is never
    // checkpointed, because that would record a damaged state as a baseline.
    async createCheckpoint({ context, checkpointId }) {
      const id = requireText(checkpointId, "checkpointId");
      const createdBy = requireText(context?.actor_ref, "context.actor_ref");
      const heads = await currentHeads(context);
      const broken = heads.filter((h) => !h.intact);
      if (broken.length > 0) {
        throw new Error(`EVIDENCE_CHAIN_BROKEN: ${broken.map((b) => `${b.chain_class}/${b.chain_id}@${b.broken_at_sequence}`).join(", ")}`);
      }
      const checkpoint = {
        checkpoint_id: id,
        created_at: new Date(now()).toISOString(),
        created_by: createdBy,
        chains: heads.map((h) => Object.freeze({ chain_class: h.chain_class, chain_id: h.chain_id, length: h.length, head_hash: h.head_hash })),
      };
      return Object.freeze({ ...checkpoint, chains: Object.freeze(checkpoint.chains), digest: digestOf(checkpoint), anchored: false });
    },

    async publishCheckpoint({ checkpoint }) {
      if (!wellFormed(checkpoint) || digestOf(checkpoint) !== checkpoint.digest) throw new Error("CHECKPOINT_TAMPERED: the checkpoint does not match its digest.");
      if (!anchor || typeof anchor.publish !== "function" || typeof anchor.authority_ref !== "string" || anchor.authority_ref.trim() === "") {
        throw new Error("ANCHOR_AUTHORITY_NOT_CONFIGURED: no anchoring authority has been decided (threat model G-03).");
      }
      let receipt;
      try {
        receipt = await anchor.publish({ checkpoint_id: checkpoint.checkpoint_id, digest: checkpoint.digest, body: bodyOf(checkpoint) });
      } catch (err) {
        return Object.freeze({ checkpoint_id: checkpoint.checkpoint_id, status: "INDETERMINATE", anchored: false, authority_ref: anchor.authority_ref, reason: err instanceof Error ? err.message : "publish_error" });
      }
      if (!receipt || typeof receipt.receipt_ref !== "string" || receipt.receipt_ref.trim() === "" || receipt.digest !== checkpoint.digest) {
        return Object.freeze({ checkpoint_id: checkpoint.checkpoint_id, status: "INDETERMINATE", anchored: false, authority_ref: anchor.authority_ref, reason: "ANCHOR_RECEIPT_MISSING_OR_MISMATCHED" });
      }
      return Object.freeze({ checkpoint_id: checkpoint.checkpoint_id, status: "ANCHORED", anchored: true, authority_ref: anchor.authority_ref, receipt_ref: receipt.receipt_ref });
    },

    // Compares today's chains with a checkpoint. Chains created after the
    // checkpoint are not covered by it, and are listed as such.
    async verifyAgainstCheckpoint({ context, checkpoint }) {
      if (!wellFormed(checkpoint) || digestOf(checkpoint) !== checkpoint.digest) {
        return Object.freeze({ status: "CHECKPOINT_TAMPERED", findings: Object.freeze([]), not_covered: Object.freeze([]) });
      }
      const heads = await currentHeads(context);
      const key = (c) => `${c.chain_class}\u0000${c.chain_id}`;
      const byKey = new Map(heads.map((h) => [key(h), h]));
      const findings = [];
      for (const c of checkpoint.chains) {
        const service = classes.get(c.chain_class);
        const cur = byKey.get(key(c));
        const ref = { chain_class: c.chain_class, chain_id: c.chain_id };
        if (!service || !cur) { if (c.length > 0) findings.push({ ...ref, finding: CHECKPOINT_FINDING.CHAIN_MISSING }); continue; }
        if (!cur.intact) findings.push({ ...ref, finding: CHECKPOINT_FINDING.CHAIN_BROKEN, at_sequence: cur.broken_at_sequence });
        if (cur.length < c.length) { findings.push({ ...ref, finding: CHECKPOINT_FINDING.CHAIN_TRUNCATED, checkpoint_length: c.length, current_length: cur.length }); continue; }
        if (c.length > 0) {
          const atHash = await service.evidenceHashAt({ context, chainId: c.chain_id, sequence: c.length });
          if (atHash !== c.head_hash) findings.push({ ...ref, finding: CHECKPOINT_FINDING.CHAIN_REWRITTEN, at_sequence: c.length });
        }
      }
      const covered = new Set(checkpoint.chains.map(key));
      const notCovered = heads.filter((h) => !covered.has(key(h))).map((h) => Object.freeze({ chain_class: h.chain_class, chain_id: h.chain_id }));
      return Object.freeze({
        status: findings.length === 0 ? "CONSISTENT" : "INCONSISTENT",
        checkpoint_id: checkpoint.checkpoint_id,
        findings: Object.freeze(findings.map((f) => Object.freeze(f))),
        not_covered: Object.freeze(notCovered),
        note: "Consistency only means something if this checkpoint was held outside the data store's control.",
      });
    },
  });
}
