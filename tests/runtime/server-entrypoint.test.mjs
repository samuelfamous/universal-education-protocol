import assert from "node:assert/strict";
import { spawn } from "node:child_process";
import { once } from "node:events";
import { createServer } from "node:net";
import { setTimeout as delay } from "node:timers/promises";
import test from "node:test";

import { fileURLToPath } from "node:url";

const SERVER_PATH = fileURLToPath(
  new URL("../../src/server.mjs", import.meta.url)
);

async function reservePort() {
  const server = createServer();

  await new Promise((resolve, reject) => {
    server.once("error", reject);
    server.listen(0, "127.0.0.1", resolve);
  });

  const address = server.address();
  await new Promise((resolve, reject) => {
    server.close((error) => error ? reject(error) : resolve());
  });

  return address.port;
}

async function waitForHealth(port, child) {
  const deadline = Date.now() + 5000;

  while (Date.now() < deadline) {
    if (child.exitCode !== null) {
      throw new Error("Backend exited before becoming healthy");
    }

    try {
      const response = await fetch(
        `http://127.0.0.1:${port}/health/live`
      );

      if (response.ok) {
        return response;
      }
    } catch {
      await delay(50);
    }
  }

  throw new Error("Backend did not become healthy within five seconds");
}

test("executable backend starts, serves health, and shuts down gracefully", async () => {
  const port = await reservePort();

  const child = spawn(
    process.execPath,
    [SERVER_PATH],
    {
      env: {
        ...process.env,
        HOST: "127.0.0.1",
        PORT: String(port),
        NODE_ENV: "test"
      },
      stdio: ["ignore", "pipe", "pipe"]
    }
  );

  let stdout = "";
  let stderr = "";

  child.stdout.setEncoding("utf8");
  child.stderr.setEncoding("utf8");

  child.stdout.on("data", (chunk) => {
    stdout += chunk;
  });

  child.stderr.on("data", (chunk) => {
    stderr += chunk;
  });

  try {
    const response = await waitForHealth(port, child);
    const body = await response.json();

    assert.equal(response.status, 200);
    assert.equal(body.status, "ok");
    assert.equal(body.data.live, true);
    assert.equal(typeof body.request_id, "string");

    child.kill("SIGTERM");

    const [code, signal] = await Promise.race([
      once(child, "exit"),
      delay(5000).then(() => {
        throw new Error("Backend did not exit after SIGTERM");
      })
    ]);

    assert.equal(code, 0, stderr);
    assert.equal(signal, null);
    assert.match(stdout, /UEP backend listening/);
    assert.match(stdout, /Received SIGTERM; shutting down/);
  } finally {
    if (child.exitCode === null && child.signalCode === null) {
      child.kill("SIGKILL");
      await once(child, "exit");
    }
  }
});
