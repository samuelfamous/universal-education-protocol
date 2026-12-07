import canonicalize from "canonicalize";

export const EVENT_IDENTITY_PROFILE = Object.freeze({
  JCS_V1: "uep-event-identity-jcs-v1"
});

const IDENTITY_FIELDS = Object.freeze([
  "event_id",
  "event_type",
  "schema_version",
  "record_scope",
  "tenant_id",
  "origin_institution_id",
  "record_owner_institution_id",
  "platform_system_scope",
  "actor_institution_context",
  "subject_ref",
  "target_resource_ref",
  "target_record_owner_institution_id",
  "actor_ref",
  "source_device_ref",
  "occurred_at",
  "recorded_at",
  "device_sequence",
  "causation_id",
  "authorization_context_ref",
  "integrity_metadata",
  "provenance_metadata",
  "clock_quality",
  "payload"
]);

function isPlainObject(value) {
  if (value === null || typeof value !== "object" || Array.isArray(value)) {
    return false;
  }

  const prototype = Object.getPrototypeOf(value);
  return prototype === Object.prototype || prototype === null;
}

function assertDataObjectProperties(value, path) {
  if (!isPlainObject(value)) {
    throw new TypeError(path + " must be a plain object containing JSON data.");
  }

  for (const key of Reflect.ownKeys(value)) {
    if (typeof key !== "string") {
      throw new TypeError(path + " contains symbol properties.");
    }

    const descriptor = Object.getOwnPropertyDescriptor(value, key);

    if (
      descriptor === undefined ||
      !descriptor.enumerable ||
      !Object.hasOwn(descriptor, "value")
    ) {
      throw new TypeError(
        path + "." + key + " must be an enumerable data property."
      );
    }
  }
}

function cloneJsonValue(value, path, ancestors = new WeakSet()) {
  if (
    value === null ||
    typeof value === "string" ||
    typeof value === "boolean"
  ) {
    return value;
  }

  if (typeof value === "number") {
    if (!Number.isFinite(value)) {
      throw new TypeError(path + " contains a non-finite number.");
    }
    return value;
  }

  if (typeof value !== "object") {
    throw new TypeError(path + " contains a value that is not valid JSON data.");
  }

  if (ancestors.has(value)) {
    throw new TypeError(path + " contains a circular reference.");
  }

  ancestors.add(value);

  try {
    if (Array.isArray(value)) {
      if (Object.getOwnPropertySymbols(value).length > 0) {
        throw new TypeError(path + " contains symbol properties.");
      }

      const ownKeys = Reflect.ownKeys(value);

      for (const key of ownKeys) {
        if (key === "length") {
          continue;
        }

        if (
          typeof key !== "string" ||
          !/^(0|[1-9][0-9]*)$/.test(key) ||
          Number(key) >= value.length ||
          Number(key) > 4294967294
        ) {
          throw new TypeError(
            path + " contains an unsupported array property."
          );
        }

        const descriptor = Object.getOwnPropertyDescriptor(value, key);

        if (
          descriptor === undefined ||
          !descriptor.enumerable ||
          !Object.hasOwn(descriptor, "value")
        ) {
          throw new TypeError(
            path + "[" + key + "] must be an enumerable data property."
          );
        }
      }

      const result = [];

      for (let index = 0; index < value.length; index += 1) {
        const descriptor = Object.getOwnPropertyDescriptor(
          value,
          String(index)
        );

        if (descriptor === undefined) {
          throw new TypeError(path + " contains a sparse array.");
        }

        result.push(
          cloneJsonValue(
            descriptor.value,
            path + "[" + index + "]",
            ancestors
          )
        );
      }

      return result;
    }

    assertDataObjectProperties(value, path);

    const result = {};

    for (const key of Reflect.ownKeys(value)) {
      const descriptor = Object.getOwnPropertyDescriptor(value, key);

      Object.defineProperty(result, key, {
        value: cloneJsonValue(
          descriptor.value,
          path + "." + key,
          ancestors
        ),
        enumerable: true,
        configurable: true,
        writable: true
      });
    }

    return result;
  } finally {
    ancestors.delete(value);
  }
}

function deepFreeze(value) {
  if (value === null || typeof value !== "object" || Object.isFrozen(value)) {
    return value;
  }

  for (const child of Object.values(value)) {
    deepFreeze(child);
  }

  return Object.freeze(value);
}

/**
 * Creates deterministic event identity content using the UEP JCS v1 profile.
 *
 * The profile binds domain content and supplied integrity/provenance evidence
 * into the same identity comparison. It does not authenticate those claims,
 * establish ownership, authorize an actor, or accept an event.
 */
export function canonicalizeEventIdentity(
  event,
  profile = EVENT_IDENTITY_PROFILE.JCS_V1
) {
  if (profile !== EVENT_IDENTITY_PROFILE.JCS_V1) {
    throw new Error("Unsupported event identity profile: " + String(profile));
  }

  assertDataObjectProperties(event, "Event");

  const eventId = Object.getOwnPropertyDescriptor(event, "event_id");

  if (
    eventId === undefined ||
    typeof eventId.value !== "string" ||
    eventId.value.trim().length === 0
  ) {
    throw new TypeError("Event requires a non-empty event_id.");
  }

  const projection = {};

  for (const field of IDENTITY_FIELDS) {
    const descriptor = Object.getOwnPropertyDescriptor(event, field);

    if (descriptor !== undefined) {
      Object.defineProperty(projection, field, {
        value: cloneJsonValue(descriptor.value, field),
        enumerable: true,
        configurable: true,
        writable: true
      });
    }
  }

  let canonicalContent;

  try {
    canonicalContent = canonicalize({
      identity_profile: profile,
      event: projection
    });
  } catch (error) {
    throw new TypeError(
      "Event cannot be canonicalized under RFC 8785: " + error.message
    );
  }

  if (typeof canonicalContent !== "string") {
    throw new TypeError(
      "Event did not produce valid RFC 8785 canonical content."
    );
  }

  return deepFreeze({
    identity_profile: profile,
    canonical_content: canonicalContent,
    identity_projection: projection
  });
}
