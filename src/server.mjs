import { createServerRuntime } from "./runtime/server-runtime.mjs";

const runtime = createServerRuntime();

let shutdownPromise = null;

async function shutdown(signal) {
  if (shutdownPromise !== null) {
    return shutdownPromise;
  }

  shutdownPromise = (async () => {
    process.stdout.write(`Received ${signal}; shutting down
`);

    try {
      await runtime.stop();
      process.exitCode = 0;
    } catch (error) {
      process.stderr.write(
        `Runtime shutdown failed: ${error.message}
`
      );
      process.exitCode = 1;
    }
  })();

  return shutdownPromise;
}

process.once("SIGINT", () => {
  void shutdown("SIGINT");
});

process.once("SIGTERM", () => {
  void shutdown("SIGTERM");
});

try {
  const address = await runtime.start();

  process.stdout.write(
    `UEP backend listening on ${address.address}:${address.port}
`
  );
} catch (error) {
  process.stderr.write(
    `UEP backend startup failed: ${error.message}
`
  );

  process.exitCode = 1;
}
