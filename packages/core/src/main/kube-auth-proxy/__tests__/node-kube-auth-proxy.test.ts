/**
 * Copyright (c) OpenLens Maintainers. All rights reserved.
 * Licensed under MIT License. See LICENSE in root directory for more information.
 */

import fs from "fs";
import https from "https";
import os from "os";
import path from "path";
import tls from "tls";
import { generate } from "selfsigned";
import type { IncomingHttpHeaders, IncomingMessage, ServerResponse } from "http";
import { createNodeKubeAuthProxy } from "../node-kube-auth-proxy";
import type { NodeKubeAuthProxyHandle } from "../node-kube-auth-proxy";
import type { Logger } from "@openlens/logger";

jest.setTimeout(20000);

const fakeLogger: Logger = {
  debug: jest.fn(),
  error: jest.fn(),
  info: jest.fn(),
  warn: jest.fn(),
} as unknown as Logger;

interface RecordedRequest {
  method?: string;
  url?: string;
  authorization?: string;
  host?: string;
  body: string;
}

interface TestHarness {
  proxy: NodeKubeAuthProxyHandle;
  upstreamRequests: RecordedRequest[];
  upstreamPort: number;
  kubeconfigDir: string;
}

const upstreamCertificate = generate(
  [
    { name: "commonName", value: "localhost" },
  ],
  {
    keySize: 2048,
    algorithm: "sha256",
    days: 1,
    extensions: [
      { name: "basicConstraints", cA: true },
      {
        name: "subjectAltName", altNames: [
          { type: 2, value: "localhost" },
          { type: 7, ip: "127.0.0.1" },
        ],
      },
    ],
  },
);

const proxyCertificate = generate(
  [
    { name: "commonName", value: "localhost" },
  ],
  {
    keySize: 2048,
    algorithm: "sha256",
    days: 1,
    extensions: [
      { name: "basicConstraints", cA: true },
      {
        name: "subjectAltName", altNames: [
          { type: 2, value: "localhost" },
          { type: 7, ip: "127.0.0.1" },
        ],
      },
    ],
  },
);

const startUpstream = async (): Promise<{ server: https.Server; port: number; requests: RecordedRequest[] }> => {
  const requests: RecordedRequest[] = [];

  const handler = (req: IncomingMessage, res: ServerResponse): void => {
    const chunks: Buffer[] = [];

    req.on("data", chunk => chunks.push(chunk));
    req.on("end", () => {
      requests.push({
        method: req.method,
        url: req.url,
        authorization: req.headers.authorization,
        host: req.headers.host,
        body: Buffer.concat(chunks).toString(),
      });

      if (req.headers["x-force-status"]) {
        res.writeHead(Number(req.headers["x-force-status"]), { "x-upstream": "yes", "x-custom-header": "custom-value" });
        res.end("custom-status-response");

        return;
      }

      res.writeHead(200, { "x-upstream": "yes", "content-type": "application/json" });
      res.end("upstream-response");
    });
  };

  const server = https.createServer({
    cert: upstreamCertificate.cert,
    key: upstreamCertificate.private,
  }, handler);

  server.on("upgrade", (req, socket, head) => {
    requests.push({
      method: req.method,
      url: req.url,
      authorization: req.headers.authorization,
      host: req.headers.host,
      body: Buffer.concat([head]).toString(),
    });

    socket.write("HTTP/1.1 101 Switching Protocols\r\nConnection: Upgrade\r\nUpgrade: websocket\r\n\r\n");
    socket.write("hello-from-upstream");
    socket.on("data", chunk => socket.write(chunk));
  });

  await new Promise<void>(resolve => server.listen(0, "127.0.0.1", resolve));

  const address = server.address();

  if (!address || typeof address === "string") {
    throw new Error("failed to determine the upstream port");
  }

  return { server, port: address.port, requests };
};

interface KubeconfigUser {
  token?: string;
  username?: string;
  password?: string;
}

const writeKubeconfig = (dir: string, upstreamPort: number, user: KubeconfigUser): string => {
  const kubeconfigPath = path.join(dir, "kubeconfig");

  const userBlock = user.token
    ? `token: ${user.token}`
    : `username: ${user.username}\n    password: ${user.password}`;

  fs.writeFileSync(kubeconfigPath, `
apiVersion: v1
clusters:
- name: fake
  cluster:
    server: https://127.0.0.1:${upstreamPort}
    insecure-skip-tls-verify: true
contexts:
- name: fake
  context:
    cluster: fake
    user: fake
current-context: fake
kind: Config
users:
- name: fake
  user:
    ${userBlock}
`);

  return kubeconfigPath;
};

const requestThroughProxy = (proxyPort: number, requestPath: string, options: { method?: string; body?: string; headers?: Record<string, string> } = {}): Promise<{ status: number; headers: IncomingHttpHeaders; body: string }> => new Promise((resolve, reject) => {
  const request = https.request({
    host: "127.0.0.1",
    port: proxyPort,
    path: requestPath,
    method: options.method ?? "GET",
    headers: options.headers,
    rejectUnauthorized: false,
  }, response => {
    const chunks: Buffer[] = [];

    response.on("data", chunk => chunks.push(chunk));
    response.on("end", () => resolve({
      status: response.statusCode ?? 0,
      headers: response.headers,
      body: Buffer.concat(chunks).toString(),
    }));
  });

  request.on("error", reject);

  if (options.body) {
    request.write(options.body);
  }

  request.end();
});

describe("node kube auth proxy", () => {
  let upstream: Awaited<ReturnType<typeof startUpstream>>;
  let harness: TestHarness;

  beforeEach(async () => {
    upstream = await startUpstream();
  });

  afterEach(async () => {
    harness?.proxy.stop();

    await new Promise<void>(resolve => upstream.server.close(() => resolve()));
    (upstream.server as unknown as { closeAllConnections?: () => void }).closeAllConnections?.();

    if (harness?.kubeconfigDir) {
      fs.rmSync(harness.kubeconfigDir, { recursive: true, force: true });
    }
  });

  describe("with a token-based kubeconfig", () => {
    beforeEach(async () => {
      const kubeconfigDir = fs.mkdtempSync(path.join(os.tmpdir(), "node-kube-auth-proxy-token-"));
      const kubeconfigPath = writeKubeconfig(kubeconfigDir, upstream.port, { token: "some-auth-token" });

      const proxy = createNodeKubeAuthProxy({
        kubeconfigPath,
        apiPrefix: "/test-prefix",
        certificate: {
          cert: proxyCertificate.cert,
          private: proxyCertificate.private,
        },
        logger: fakeLogger,
      });

      await proxy.start();

      harness = {
        proxy,
        upstreamRequests: upstream.requests,
        upstreamPort: upstream.port,
        kubeconfigDir,
      };
    });

    it("forwards GET requests to the cluster API server with the kubeconfig token", async () => {
      const response = await requestThroughProxy(harness.proxy.port, "/test-prefix/api/v1/some-resource");

      expect(response.status).toBe(200);
      expect(response.body).toBe("upstream-response");
      expect(response.headers["x-upstream"]).toBe("yes");

      const forwarded = upstream.requests.at(-1);

      expect(forwarded?.method).toBe("GET");
      expect(forwarded?.url).toBe("/api/v1/some-resource");
      expect(forwarded?.authorization).toBe("Bearer some-auth-token");
      expect(forwarded?.host).toBe(`127.0.0.1:${upstream.port}`);
    });

    it("responds 404 for paths outside the api prefix", async () => {
      const response = await requestThroughProxy(harness.proxy.port, "/not-the-prefix/api/v1/some-resource");

      expect(response.status).toBe(404);
      expect(upstream.requests).toHaveLength(0);
    });

    it("passes through status codes and custom headers", async () => {
      const response = await requestThroughProxy(harness.proxy.port, "/test-prefix/api/v1/custom", {
        headers: { "x-force-status": "418" },
      });

      expect(response.status).toBe(418);
      expect(response.headers["x-upstream"]).toBe("yes");
      expect(response.headers["x-custom-header"]).toBe("custom-value");
      expect(response.body).toBe("custom-status-response");
    });

    it("forwards request bodies", async () => {
      const response = await requestThroughProxy(harness.proxy.port, "/test-prefix/api/v1/create", {
        method: "POST",
        body: "some-request-body",
      });

      expect(response.status).toBe(200);

      const forwarded = upstream.requests.at(-1);

      expect(forwarded?.method).toBe("POST");
      expect(forwarded?.body).toBe("some-request-body");
    });

    it("tunnels HTTP upgrades end to end (exec/attach/port-forward)", async () => {
      const socket = tls.connect({
        host: "127.0.0.1",
        port: harness.proxy.port,
        rejectUnauthorized: false,
      });

      await new Promise<void>(resolve => socket.once("secureConnect", resolve));

      const response = await new Promise<string>(resolve => {
        let received = "";

        socket.on("data", chunk => {
          received += chunk.toString();

          if (received.includes("echo-from-client")) {
            resolve(received);
          }
        });

        socket.write(`GET /test-prefix/upgrade-target HTTP/1.1\r\nHost: 127.0.0.1:${upstream.port}\r\nConnection: Upgrade\r\nUpgrade: websocket\r\n\r\n`);

        setTimeout(() => {
          socket.write("echo-from-client");
        }, 100);
      });

      expect(response).toContain("HTTP/1.1 101 Switching Protocols");
      expect(response).toContain("hello-from-upstream");
      expect(response).toContain("echo-from-client");

      socket.end();

      const forwarded = upstream.requests.at(-1);

      expect(forwarded?.url).toBe("/upgrade-target");
      expect(forwarded?.authorization).toBe("Bearer some-auth-token");
    });
  });

  describe("with a basic-auth kubeconfig", () => {
    beforeEach(async () => {
      const kubeconfigDir = fs.mkdtempSync(path.join(os.tmpdir(), "node-kube-auth-proxy-basic-"));
      const kubeconfigPath = writeKubeconfig(kubeconfigDir, upstream.port, { username: "some-user", password: "some-pass" });

      const proxy = createNodeKubeAuthProxy({
        kubeconfigPath,
        apiPrefix: "/test-prefix",
        certificate: {
          cert: proxyCertificate.cert,
          private: proxyCertificate.private,
        },
        logger: fakeLogger,
      });

      await proxy.start();

      harness = {
        proxy,
        upstreamRequests: upstream.requests,
        upstreamPort: upstream.port,
        kubeconfigDir,
      };
    });

    it("sends the basic auth credentials as an Authorization header", async () => {
      const response = await requestThroughProxy(harness.proxy.port, "/test-prefix/api/v1/some-resource");

      expect(response.status).toBe(200);

      const forwarded = upstream.requests.at(-1);

      expect(forwarded?.authorization).toBe(`Basic ${Buffer.from("some-user:some-pass").toString("base64")}`);
    });
  });

  describe("startup failures", () => {
    it("throws when the kubeconfig has no server for the current context", async () => {
      const kubeconfigDir = fs.mkdtempSync(path.join(os.tmpdir(), "node-kube-auth-proxy-empty-"));
      const kubeconfigPath = path.join(kubeconfigDir, "kubeconfig");

      fs.writeFileSync(kubeconfigPath, `
apiVersion: v1
kind: Config
clusters: []
users: []
contexts: []
current-context: missing
`);

      const proxy = createNodeKubeAuthProxy({
        kubeconfigPath,
        apiPrefix: "/test-prefix",
        certificate: {
          cert: proxyCertificate.cert,
          private: proxyCertificate.private,
        },
        logger: fakeLogger,
      });

      await expect(proxy.start()).rejects.toThrow("no server for the current context");

      fs.rmSync(kubeconfigDir, { recursive: true, force: true });
    });
  });
});
