import { createServerRuntime } from "./runtime/server-runtime.mjs";
import { sanitizeDiagnosticMessage } from "./security/diagnostic-sanitizer.mjs";

let runtime;
try {
  runtime = createServerRuntime();
} catch (error) {
  process.stderr.write(
    `UEP backend configuration failed: ${sanitizeDiagnosticMessage(error?.message, "Invalid configuration")}\n`
  );
  process.exit(1);
}

let shutdownPromise = null;

async function shutdown(signal, exitCode = 0) {
  if (shutdownPromise !== null) {
    return shutdownPromise;
  }

  shutdownPromise = (async () => {
    process.stdout.write(`Received ${signal}; shutting down\n`);

    try {
      await runtime.stop();
      process.exitCode = exitCode;
    } catch (error) {
      process.stderr.write(
        `Runtime shutdown failed: ${sanitizeDiagnosticMessage(error?.message, "Shutdown error")}\n`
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
    `Uncaught runtime exception: ${sanitizeDiagnosticMessage(error?.message, "Fatal runtime error")}\n`
  );
  void shutdown("uncaughtException", 1);
});

process.once("unhandledRejection", (reason) => {
  const message = reason instanceof Error ? reason.message : String(reason ?? "Unhandled rejection");
  process.stderr.write(
    `Unhandled runtime rejection: ${sanitizeDiagnosticMessage(message, "Unhandled rejection")}\n`
  );
  void shutdown("unhandledRejection", 1);
});

try {
  const address = await runtime.start();

  process.stdout.write(
    `UEP backend listening on ${address.address}:${address.port}\n`
  );
} catch (error) {
  process.stderr.write(
    `UEP backend startup failed: ${sanitizeDiagnosticMessage(error?.message, "Startup failed")}\n`
  );

  process.exitCode = 1;
}
