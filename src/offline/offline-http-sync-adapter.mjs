function requireNonEmpty(value, name) {
  if (typeof value !== "string" || value.trim().length === 0) {
    throw new TypeError(`${name} must be a non-empty string.`);
  }
  return value.trim();
}

export function createOfflineHttpSyncAdapter({
  baseUrl,
  getAccessToken,
  fetchImpl = globalThis.fetch,
  dispositionVerifier = null
}) {
  let normalizedBaseUrl = requireNonEmpty(baseUrl, "baseUrl"); while (normalizedBaseUrl.endsWith("/")) normalizedBaseUrl = normalizedBaseUrl.slice(0, -1);
  if (typeof getAccessToken !== "function") {
    throw new TypeError("getAccessToken must be a function.");
  }
  if (typeof fetchImpl !== "function") {
    throw new TypeError("fetchImpl must be a function.");
  }

  async function authorizedFetch(path, { method = "GET", body = undefined } = {}) {
    const token = await getAccessToken();
    if (typeof token !== "string" || token.trim().length === 0) {
      const err = new Error("Missing bearer access token for offline HTTP synchronization.");
      err.code = "AUTHORIZATION_DENIED";
      err.status = 401;
      err.retryable = false;
      throw err;
    }

    const response = await fetchImpl(`${normalizedBaseUrl}${path}`, {
      method,
      headers: {
        Authorization: `Bearer ${token.trim()}`,
        ...(body !== undefined ? { "Content-Type": "application/json" } : {})
      },
      ...(body !== undefined ? { body: JSON.stringify(body) } : {})
    });

    let parsed = null;
    try {
      parsed = await response.json();
    } catch {
      parsed = null;
    }

    if (!response.ok) {
      const serverCode = parsed?.error?.code ?? "";
      const err = new Error(parsed?.error?.message ?? `HTTP ${response.status} from offline sync endpoint`);
      err.status = response.status;
      if (serverCode === "device_revoked" || serverCode === "DEVICE_REVOKED") {
        err.code = "DEVICE_REVOKED";
        err.retryable = false;
      } else if (response.status === 401 || response.status === 403) {
        err.code = "AUTHORIZATION_DENIED";
        err.retryable = false;
      } else if (response.status === 400 || response.status === 422) {
        err.code = "SCHEMA_VALIDATION_FAILED";
        err.retryable = false;
      } else {
        err.code = "TRANSPORT_OR_SUBMISSION_FAILURE";
        err.retryable = true;
      }
      throw err;
    }

    return parsed;
  }

  async function submitAuthorizedEvent({
    command_envelope,
    event,
    trusted_scope,
    authorization_evidence,
    received_at
  }) {
    const payload = await authorizedFetch("/api/v1/offline/sync/batch", {
      method: "POST",
      body: {
        items: [
          {
            command_envelope,
            event,
            trusted_scope,
            authorization_evidence,
            received_at
          }
        ]
      }
    });

    const first = Array.isArray(payload?.data?.results) ? payload.data.results[0] : payload?.data;
    if (!first || typeof first !== "object") {
      throw new Error("Malformed response from /api/v1/offline/sync/batch");
    }
    return first;
  }

  async function fetchDispositionProofs({ tenantId, institutionId, submissionIds = [] }) {
    const params = new URLSearchParams({
      tenantId: requireNonEmpty(tenantId, "tenantId"),
      institutionId: requireNonEmpty(institutionId, "institutionId")
    });
    if (Array.isArray(submissionIds) && submissionIds.length > 0) {
      params.set("submissionIds", submissionIds.join(","));
    }
    const payload = await authorizedFetch(`/api/v1/offline/dispositions?${params.toString()}`, {
      method: "GET"
    });
    return Array.isArray(payload?.data?.dispositions) ? payload.data.dispositions : [];
  }

  async function verifyServerDisposition(params) {
    if (dispositionVerifier && typeof dispositionVerifier.verifyDisposition === "function") {
      return dispositionVerifier.verifyDisposition(params);
    }
    if (typeof dispositionVerifier === "function") {
      return dispositionVerifier(params);
    }
    return Object.freeze({
      verified: false,
      reason: "No cryptographic dispositionVerifier configured on offline HTTP sync adapter."
    });
  }

  async function publishContinuityHandoff(handoff) {
    const payload = await authorizedFetch("/api/v1/offline/continuity/handoffs", {
      method: "POST",
      body: { handoff }
    });
    return payload?.data ?? null;
  }

  async function confirmContinuityAcceptance({ handoff, targetScope }) {
    const payload = await authorizedFetch("/api/v1/offline/continuity/accept", {
      method: "POST",
      body: { handoff, targetScope }
    });
    return payload?.data ?? null;
  }

  return Object.freeze({
    submitAuthorizedEvent,
    fetchDispositionProofs,
    verifyServerDisposition,
    publishContinuityHandoff,
    confirmContinuityAcceptance
  });
}
