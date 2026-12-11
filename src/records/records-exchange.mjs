const EXCHANGE_STATES = Object.freeze([
  "RECEIVED",
  "VALIDATING",
  "VERIFIED",
  "EVALUATION_PENDING",
  "COMPLETED",
  "REJECTED",
  "QUARANTINED"
]);

const TRANSITIONS = Object.freeze({
  RECEIVED: ["VALIDATING", "QUARANTINED"],
  VALIDATING: ["VERIFIED", "REJECTED", "QUARANTINED"],
  VERIFIED: ["EVALUATION_PENDING", "QUARANTINED"],
  EVALUATION_PENDING: ["COMPLETED", "REJECTED", "QUARANTINED"],
  COMPLETED: [],
  REJECTED: [],
  QUARANTINED: []
});

const TERMINAL_STATES = new Set(["COMPLETED", "REJECTED", "QUARANTINED"]);

function requiredString(value, name) {
  if (typeof value !== "string" || value.trim().length === 0) {
    throw new TypeError(name + " must be a non-empty string");
  }
  return value.trim();
}

function freeze(value) {
  if (value && typeof value === "object" && !Object.isFrozen(value)) {
    Object.freeze(value);
    for (const child of Object.values(value)) freeze(child);
  }
  return value;
}

function snapshot(value) {
  return freeze(structuredClone(value));
}

function stablePayload(exchange) {
  return JSON.stringify({
    tenantId: exchange.tenantId,
    issuerInstitutionId: exchange.issuerInstitutionId,
    recipientInstitutionId: exchange.recipientInstitutionId,
    recordReference: exchange.recordReference,
    recordType: exchange.recordType,
    purpose: exchange.purpose
  });
}

export class ExchangeConflictError extends Error {
  constructor(message) {
    super(message);
    this.name = "ExchangeConflictError";
    this.statusCode = 409;
  }
}

export class ExchangeNotFoundError extends Error {
  constructor(message) {
    super(message);
    this.name = "ExchangeNotFoundError";
    this.statusCode = 404;
  }
}

export class InvalidExchangeTransitionError extends Error {
  constructor(from, to) {
    super("Exchange transition " + from + " -> " + to + " is not permitted");
    this.name = "InvalidExchangeTransitionError";
    this.statusCode = 422;
  }
}

export function validateExchangeRequest(input) {
  if (!input || typeof input !== "object" || Array.isArray(input)) {
    throw new TypeError("exchange request must be an object");
  }

  const tenantId = requiredString(input.tenantId, "tenantId");
  const issuerInstitutionId = requiredString(
    input.issuerInstitutionId,
    "issuerInstitutionId"
  );
  const recipientInstitutionId = requiredString(
    input.recipientInstitutionId,
    "recipientInstitutionId"
  );
  const recordReference = requiredString(
    input.recordReference,
    "recordReference"
  );
  const recordType = requiredString(input.recordType, "recordType");
  const purpose = requiredString(input.purpose, "purpose");
  const idempotencyKey = requiredString(
    input.idempotencyKey,
    "idempotencyKey"
  );

  if (issuerInstitutionId === recipientInstitutionId) {
    throw new TypeError("issuer and recipient must be different institutions");
  }

  if (!/^[A-Z][A-Z0-9_]{1,63}$/.test(recordType)) {
    throw new TypeError("recordType must be a stable uppercase identifier");
  }

  if (recordReference.length > 256) {
    throw new TypeError("recordReference exceeds 256 characters");
  }

  if (idempotencyKey.length > 128) {
    throw new TypeError("idempotencyKey exceeds 128 characters");
  }

  // Record references must not contain student names, email addresses,
  // dates of birth, government identifiers, or academic record payloads.
  if (/@/.test(recordReference)) {
    throw new TypeError("recordReference must not contain an email address");
  }

  return snapshot({
    tenantId,
    issuerInstitutionId,
    recipientInstitutionId,
    recordReference,
    recordType,
    purpose,
    idempotencyKey
  });
}

export function createInMemoryRecordsExchangeRepository() {
  const exchanges = new Map();
  const idempotency = new Map();
  const events = [];

  function appendEvent(exchange, eventType, actor, details = {}) {
    const event = snapshot({
      eventId: "evt_" + (events.length + 1),
      exchangeId: exchange.exchangeId,
      tenantId: exchange.tenantId,
      eventType,
      fromState: exchange.state,
      toState: exchange.state,
      actor,
      occurredAt: new Date().toISOString(),
      details
    });
    events.push(event);
    return event;
  }

  return Object.freeze({
    create(input) {
      const request = validateExchangeRequest(input);
      const key = request.tenantId + ":" + request.idempotencyKey;
      const existingId = idempotency.get(key);

      if (existingId) {
        const existing = exchanges.get(existingId);
        if (stablePayload(existing) !== stablePayload(request)) {
          throw new ExchangeConflictError(
            "idempotency key was already used for a different exchange"
          );
        }
        return snapshot(existing);
      }

      const exchangeId = "ex_" + (exchanges.size + 1);
      const now = new Date().toISOString();

      const exchange = {
        exchangeId,
        ...request,
        state: "RECEIVED",
        version: 1,
        createdAt: now,
        updatedAt: now
      };

      exchanges.set(exchangeId, exchange);
      idempotency.set(key, exchangeId);
      appendEvent(exchange, "EXCHANGE_RECEIVED", "SYSTEM");

      return snapshot(exchange);
    },

    transition({ exchangeId, tenantId, expectedVersion, nextState, actor, reason }) {
      const id = requiredString(exchangeId, "exchangeId");
      const tenant = requiredString(tenantId, "tenantId");
      const actingPrincipal = requiredString(actor, "actor");

      if (!EXCHANGE_STATES.includes(nextState)) {
        throw new TypeError("unsupported exchange state");
      }

      const exchange = exchanges.get(id);

      if (!exchange || exchange.tenantId !== tenant) {
        throw new ExchangeNotFoundError("exchange not found");
      }

      if (exchange.version !== expectedVersion) {
        throw new ExchangeConflictError("exchange version conflict");
      }

      if (!TRANSITIONS[exchange.state].includes(nextState)) {
        throw new InvalidExchangeTransitionError(exchange.state, nextState);
      }

      const previousState = exchange.state;
      exchange.state = nextState;
      exchange.version += 1;
      exchange.updatedAt = new Date().toISOString();

      const event = snapshot({
        eventId: "evt_" + (events.length + 1),
        exchangeId: exchange.exchangeId,
        tenantId: exchange.tenantId,
        eventType: "EXCHANGE_STATE_CHANGED",
        fromState: previousState,
        toState: nextState,
        actor: actingPrincipal,
        reason: reason ?? null,
        occurredAt: exchange.updatedAt,
        version: exchange.version
      });

      events.push(event);
      return snapshot(exchange);
    },

    get(exchangeId, tenantId) {
      const exchange = exchanges.get(exchangeId);
      if (!exchange || exchange.tenantId !== tenantId) {
        throw new ExchangeNotFoundError("exchange not found");
      }
      return snapshot(exchange);
    },

    listEvents(exchangeId, tenantId) {
      const exchange = exchanges.get(exchangeId);
      if (!exchange || exchange.tenantId !== tenantId) {
        throw new ExchangeNotFoundError("exchange not found");
      }

      return snapshot(
        events.filter(event => event.exchangeId === exchangeId)
      );
    },

    getCapabilities() {
      return snapshot({
        storage: "IN_MEMORY_REFERENCE_ONLY",
        durable: false,
        authorizationEnforced: false,
        productionReady: false,
        terminalStates: [...TERMINAL_STATES]
      });
    }
  });
}

export const RECORDS_EXCHANGE_STATES = EXCHANGE_STATES;
