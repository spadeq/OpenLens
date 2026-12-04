/**
 * Copyright (c) OpenLens Maintainers. All rights reserved.
 * Licensed under MIT License. See LICENSE in root directory for more information.
 */

// Dev runner: waits for the webpack dev-server (renderer) to accept connections
// before launching Electron, so the main process never races the renderer build.
// Used by nodemon via the "dev-run" script (nodemon restarts this whenever
// static/build/main.js is rebuilt).

const net = require("net");
const { spawn } = require("child_process");

const port = Number(process.env.WEBPACK_DEV_SERVER_PORT) || 9191;
// The dev-server may bind to either stack depending on its host option;
// probe IPv4 first, then IPv6.
const hosts = ["127.0.0.1", "::1"];
const timeoutMs = Number(process.env.DEV_RUN_WAIT_TIMEOUT) || 120_000;
const pollMs = 500;

const canConnect = (host) =>
  new Promise((resolve) => {
    const socket = net.connect(port, host);

    socket.once("connect", () => {
      socket.destroy();
      resolve(true);
    });
    socket.once("error", () => resolve(false));
  });

const sleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms));

(async () => {
  const deadline = Date.now() + timeoutMs;

  process.stdout.write(`[dev-run] waiting for webpack dev-server on port ${port}...\n`);

  const isUp = async () => {
    for (const host of hosts) {
      if (await canConnect(host)) {
        return host;
      }
    }

    return null;
  };

  let host = await isUp();

  while (!host) {
    if (Date.now() > deadline) {
      process.stderr.write(`[dev-run] dev-server did not start on port ${port} within ${timeoutMs / 1000}s, giving up.\n`);
      process.exit(1);
    }

    await sleep(pollMs);
    host = await isUp();
  }

  process.stdout.write(`[dev-run] dev-server ready on ${host}:${port}, launching electron...\n`);

  const electronArgs = ["--remote-debugging-port=9223", "--inspect", "."];
  const child = spawn(
    require("electron"),
    electronArgs,
    {
      cwd: __dirname + "/..",
      stdio: "inherit",
      env: process.env,
      shell: process.platform === "win32",
    },
  );

  for (const signal of ["SIGINT", "SIGTERM"]) {
    process.on(signal, () => child.kill(signal));
  }

  child.on("exit", (code, signal) => process.exit(code ?? (signal ? 1 : 0)));
})();
