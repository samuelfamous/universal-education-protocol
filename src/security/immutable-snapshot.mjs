const INVALID_SNAPSHOT = "Security boundary input must contain only JSON-compatible data.";

function isPlainObject(value) {
  if (value === null || typeof value !== "object") {
    return false;
  }

  const prototype = Object.getPrototypeOf(value);

  return prototype === Object.prototype || prototype === null;
}

function snapshotValue(value, ancestors) {
  if (
    value === null ||
    typeof value === "string" ||
    typeof value === "boolean"
  ) {
    return value;
  }

  if (typeof value === "number") {
    if (!Number.isFinite(value)) {
      throw new TypeError(INVALID_SNAPSHOT);
    }

    return value;
  }

  if (typeof value !== "object") {
    throw new TypeError(INVALID_SNAPSHOT);
  }

  if (ancestors.has(value)) {
    throw new TypeError(INVALID_SNAPSHOT);
  }

  ancestors.add(value);

  try {
    if (Array.isArray(value)) {
      const ownKeys = Reflect.ownKeys(value);

      if (
        ownKeys.some(
          key =>
            typeof key === "symbol" ||
            (key !== "length" &&
              !(
                typeof key === "string" &&
                /^(0|[1-9]d*)$/.test(key) &&
                Number(key) < value.length
              ))
        )
      ) {
        throw new TypeError(INVALID_SNAPSHOT);
      }

      const result = [];

      for (let index = 0; index < value.length; index += 1) {
        if (!Object.hasOwn(value, index)) {
          throw new TypeError(INVALID_SNAPSHOT);
        }

        const descriptor = Object.getOwnPropertyDescriptor(value, String(index));

        if (!descriptor || !Object.hasOwn(descriptor, "value")) {
          throw new TypeError(INVALID_SNAPSHOT);
        }

        result.push(snapshotValue(descriptor.value, ancestors));
      }

      return Object.freeze(result);
    }

    if (!isPlainObject(value)) {
      throw new TypeError(INVALID_SNAPSHOT);
    }

    const result = Object.create(null);

    for (const key of Reflect.ownKeys(value)) {
      if (typeof key !== "string") {
        throw new TypeError(INVALID_SNAPSHOT);
      }

      const descriptor = Object.getOwnPropertyDescriptor(value, key);

      if (
        !descriptor ||
        !Object.hasOwn(descriptor, "value") ||
        descriptor.get !== undefined ||
        descriptor.set !== undefined
      ) {
        throw new TypeError(INVALID_SNAPSHOT);
      }

      Object.defineProperty(result, key, {
        configurable: false,
        enumerable: true,
        writable: false,
        value: snapshotValue(descriptor.value, ancestors)
      });
    }

    return Object.freeze(result);
  } finally {
    ancestors.delete(value);
  }
}

/**
 * Creates an isolated, deeply immutable snapshot of JSON-compatible data.
 *
 * Rejects:
 * - functions, symbols, bigint, undefined
 * - non-finite numbers
 * - dates, maps, sets, class instances and other non-plain objects
 * - cyclic references
 * - sparse arrays
 * - accessors and symbol properties
 *
 * Does not freeze or otherwise modify the caller's original object.
 */
export function createImmutableSnapshot(value) {
  return snapshotValue(value, new WeakSet());
}
