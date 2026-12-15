// Stage 8.4 human authority boundaries.
//
// One definition of an automated actor, used by every protected decision:
// AI models, bots, extensions, services and system processes may assist, but
// they never make a decision that needs human or institutional authority.
// An actor counts as automated if its declared type or its reference prefix
// says so; an actor that does not declare a type is treated as a person only
// when its reference carries none of these prefixes.

const AUTOMATED_ACTOR_TYPES = new Set(["AI", "AI_MODEL", "AUTOMATED", "EXTENSION", "SERVICE", "SYSTEM", "BOT"]);
const AUTOMATED_REF_PREFIX = /^(ai|model|bot|extension|service|system|auto):/i;

export function isAutomatedActor(actor) {
  if (typeof actor === "string") return AUTOMATED_REF_PREFIX.test(actor.trim());
  const ref = String(actor?.actor_ref ?? actor?.actor_id ?? "").trim();
  const type = String(actor?.actor_type ?? "").trim().toUpperCase();
  return AUTOMATED_ACTOR_TYPES.has(type) || AUTOMATED_REF_PREFIX.test(ref);
}

// Throws `${code}: ...` when the actor is automated.
export function assertHumanAuthority(actor, operationLabel, code = "HUMAN_AUTHORITY_REQUIRED") {
  if (isAutomatedActor(actor)) {
    throw new Error(`${code}: AI or automated actors cannot perform ${operationLabel}; an accountable person must.`);
  }
}
