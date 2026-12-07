const SENSITIVE_KEY_PATTERN = /(?:authorization|bearer|token|secret|password|passwd|private[_-]?key|api[_-]?key|credential|cookie|session)/i;
const JWT_PATTERN = /\beyJ[A-Za-z0-9_-]{8,}\.[A-Za-z0-9_-]{8,}\.[A-Za-z0-9_-]{8,}\b/g;
const BEARER_PATTERN = /\bBearer\s+[A-Za-z0-9._~+\/-]+=*/gi;
const URL_CREDENTIALS_PATTERN = /(https?:\/\/)([^\s/@]+)@/gi;
const URL_QUERY_PATTERN = /(https?:\/\/[^\s?#]+)\?[^\s#]*/gi;

export function sanitizeDiagnosticMessage(input, fallback = "Diagnostic error") {
  if (typeof input !== "string" || input.trim().length === 0) {
    return fallback;
  }
  return input
    .replace(BEARER_PATTERN, "Bearer [REDACTED]")
    .replace(JWT_PATTERN, "[REDACTED_JWT]")
    .replace(URL_CREDENTIALS_PATTERN, "$1[REDACTED]@")
    .replace(URL_QUERY_PATTERN, "$1?[REDACTED]")
    .slice(0, 512);
}

export function redactSensitiveValue(value, depth = 0) {
  if (depth > 8) {
    return "[TRUNCATED]";
  }
  if (typeof value === "string") {
    return sanitizeDiagnosticMessage(value, "");
  }
  if (value === null || typeof value !== "object") {
    return value;
  }
  if (Array.isArray(value)) {
    return Object.freeze(value.map((item) => redactSensitiveValue(item, depth + 1)));
  }
  const output = {};
  for (const [key, entry] of Object.entries(value)) {
    if (SENSITIVE_KEY_PATTERN.test(key)) {
      output[key] = "[REDACTED]";
    } else {
      output[key] = redactSensitiveValue(entry, depth + 1);
    }
  }
  return Object.freeze(output);
}
