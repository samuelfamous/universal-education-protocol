import { createServerRuntime } from "./runtime/server-runtime.mjs";
import { sanitizeDiagnosticMessage } from "./security/diagnostic-sanitizer.mjs";

if (typeof process.umask === "function") {
  process.umask(0o077);
}

const backupDirectory =
  typeof process.env.UEP_BACKUP_DIR === "string" && process.env.UEP_BACKUP_DIR.trim().length > 0
    ? process.env.UEP_BACKUP_DIR.trim()
    : null;

let runtime;
try {
  runtime = createServerRuntime({
    ...(backupDirectory !== null
      ? { operationalMonitorOptions: { backupDirectory } }
      : {})
  });
} catch (error) {
  process.stderr.write(
    `UEP backend configuration failed: ${sanitizeDiagnosticMessage(error?.message, "Invalid configuration")}
`
  );
  process.exit(1);
}

let shutdownPromise = null;

async function shutdown(signal, exitCode = 0) {
  if (shutdownPromise !== null) {
    return shutdownPromise;
  }

  shutdownPromise = (async () => {
    process.stdout.write(`Received ${signal}; shutting down
`);

    try {
      await runtime.stop();
      process.exitCode = exitCode;
    } catch (error) {
      process.stderr.write(
        `Runtime shutdown failed: ${sanitizeDiagnosticMessage(error?.message, "Shutdown error")}
`
      );
      process.exitCode = 1;
    }
  })();

  return shutdownPromise;
}

process.once("SIGINT", () => {
  void shutdown("SIGINT", 0);
});

process.once("SIGTERM", () => {
  void shutdown("SIGTERM", 0);
});

process.once("uncaughtException", (error) => {
  process.stderr.write(
    `Uncaught runtime exception: ${sanitizeDiagnosticMessage(error?.message, "Fatal runtime error")}
`
  );
  void shutdown("uncaughtException", 1);
});

process.once("unhandledRejection", (reason) => {
  const message = reason instanceof Error ? reason.message : String(reason ?? "Unhandled rejection");
  process.stderr.write(
    `Unhandled runtime rejection: ${sanitizeDiagnosticMessage(message, "Unhandled rejection")}
`
  );
  void shutdown("unhandledRejection", 1);
});

try {
  const address = await runtime.start();

  process.stdout.write(
    `UEP backend listening on ${address.address}:${address.port}
`
  );
} catch (error) {
  process.stderr.write(
    `UEP backend startup failed: ${sanitizeDiagnosticMessage(error?.message, "Startup failed")}
`
  );

  process.exitCode = 1;
}
