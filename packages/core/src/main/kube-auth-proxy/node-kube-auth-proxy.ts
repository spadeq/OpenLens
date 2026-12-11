/**
 * Copyright (c) OpenLens Maintainers. All rights reserved.
 * Licensed under MIT License. See LICENSE in root directory for more information.
 */

import https from "https";
import http from "http";
import net from "net";
import tls from "tls";
import type { Socket } from "net";
import type { IncomingMessage, ServerResponse } from "http";
import type { ConnectionOptions } from "tls";
import { KubeConfig } from "@kubernetes/client-node";
import type { Logger } from "@openlens/logger";

/**
 * A Node/TypeScript replacement for the bundled lens-k8s-proxy Go binary.
 *
 * The Go binary is a thin shell around `kubectl proxy`: it serves HTTPS on a
 * random loopback port, strips the random API prefix, forwards everything to
 * the cluster's API server using the credentials from KUBECONFIG (rewriting
 * the Authorization header), and tunnels HTTP upgrades (SPDY for
 * exec/attach/port-forward, websockets) end-to-end.
 *
 * This implementation does the same in-process, so the app has one less
 * bundled binary and one less process to spawn per cluster. Authentication
 * is delegated to @kubernetes/client-node (KubeConfig.applyToHTTPSOptions),
 * which covers what a native k8s setup needs: bearer tokens, client
 * certificates, basic auth, and generic client.authentication.k8s.io exec
 * plugins. Cloud-vendor auth plugins are intentionally out of scope.
 */

export interface NodeKubeAuthProxyCertificate {
  cert: string;
  private: string;
}

export interface NodeKubeAuthProxyOptions {
  kubeconfigPath: string;
  contextName?: string;
  apiPrefix: string;
  certificate: NodeKubeAuthProxyCertificate;
  logger: Logger;
  onConnectionUpdate?: (update: { level: "info" | "error"; message: string }) => void;
}

export interface NodeKubeAuthProxyHandle {
  readonly apiPrefix: string;
  readonly port: number;
  start: () => Promise<void>;
  stop: () => void;
}

/** Hop-by-hop headers must not be forwarded verbatim in either direction. */
const hopByHopHeaders = new Set([
  "connection",
  "keep-alive",
  "proxy-authenticate",
  "proxy-authorization",
  "te",
  "trailer",
  "transfer-encoding",
  "upgrade",
]);

const withoutHopByHop = (headers: Record<string, string | string[] | undefined>): Record<string, string | string[] | undefined> => {
  const result: Record<string, string | string[] | undefined> = {};

  for (const [header, value] of Object.entries(headers)) {
    if (!hopByHopHeaders.has(header.toLowerCase())) {
      result[header] = value;
    }
  }

  return result;
};

const dropHeader = (headers: Record<string, unknown>, ...names: string[]): void => {
  for (const name of names) {
    for (const key of Object.keys(headers)) {
      if (key.toLowerCase() === name) {
        delete headers[key];
      }
    }
  }
};

export const createNodeKubeAuthProxy = (options: NodeKubeAuthProxyOptions): NodeKubeAuthProxyHandle => {
  const { apiPrefix, kubeconfigPath, contextName, logger } = options;
  const onConnectionUpdate = options.onConnectionUpdate ?? (() => undefined);

  let kubeConfig: KubeConfig | undefined;
  let server: https.Server | undefined;
  let upstreamAgent: https.Agent | undefined;
  let upstreamPort = 0;

  const reportError = (message: string): void => {
    logger.error(`[KUBE-AUTH]: ${message}`);

    onConnectionUpdate({ level: "error", message });
  };

  const loadKubeConfig = (): KubeConfig => {
    const config = new KubeConfig();

    config.loadFromFile(kubeconfigPath);

    if (contextName) {
      config.setCurrentContext(contextName);
    }

    return config;
  };

  /**
   * Builds the TLS/authentication options for one upstream request using the
   * credentials from the kubeconfig (token, client certs, basic auth and
   * exec plugins). The Authorization header set here overrides whatever the
   * client sent (never forwarded), mirroring kubectl proxy behaviour.
   */
  const applyUpstreamOptions = async (requestOptions: https.RequestOptions): Promise<void> => {
    const kubeConfigToApply = kubeConfig ?? (kubeConfig = loadKubeConfig());

    await kubeConfigToApply.applyToHTTPSOptions(requestOptions as never);

    const { auth } = requestOptions as { auth?: string };

    if (auth && !(requestOptions.headers as Record<string, unknown>)?.Authorization) {
      (requestOptions.headers as Record<string, string>).Authorization = `Basic ${Buffer.from(auth).toString("base64")}`;
    }
  };

  const forwardRequest = async (req: IncomingMessage, res: ServerResponse): Promise<void> => {
    const requestPath = req.url ?? "/";

    if (!requestPath.startsWith(apiPrefix)) {
      res.writeHead(404).end("404 page not found");

      return;
    }

    const clusterUrl = new URL(kubeConfig?.getCurrentCluster()?.server ?? "");
    const upstreamPath = requestPath.slice(apiPrefix.length) || "/";
    const headers = withoutHopByHop({ ...req.headers });

    dropHeader(headers, "host", "authorization", "expect");

    headers.host = clusterUrl.host;

    const isHttps = clusterUrl.protocol === "https:";
    const requestOptions: https.RequestOptions = {
      method: req.method,
      path: upstreamPath,
      headers,
      agent: upstreamAgent,
    };

    try {
      await applyUpstreamOptions(requestOptions);
    } catch (error) {
      reportError(`Failed to apply kubeconfig authentication: ${String(error)}`);
      res.writeHead(500).end();

      return;
    }

    const request = (isHttps ? https : http).request({
      ...requestOptions,
      protocol: clusterUrl.protocol,
      hostname: clusterUrl.hostname,
      port: clusterUrl.port,
    }, upstreamResponse => {
      const responseHeaders = withoutHopByHop({ ...upstreamResponse.headers });

      res.writeHead(upstreamResponse.statusCode ?? 502, responseHeaders);
      upstreamResponse.pipe(res);
      upstreamResponse.on("error", () => res.end());
    });

    request.on("error", error => {
      logger.warn(`[KUBE-AUTH]: request to the API server failed: ${error.message}`);

      if (!res.headersSent) {
        res.writeHead(502).end(`Failed to reach the API server: ${error.message}`);
      } else {
        res.end();
      }
    });

    req.pipe(request);
    req.on("aborted", () => request.destroy());
    res.on("close", () => request.destroy());
  };

  /**
   * Upgrade requests (exec/attach/port-forward SPDY streams, websockets)
   * cannot be proxied with http.request: after the 101 the raw byte streams
   * must be spliced together, so the request is replayed verbatim onto a
   * socket to the API server (TLS for https clusters, plain TCP otherwise).
   */
  const tunnelUpgrade = async (req: IncomingMessage, socket: Socket, head: Buffer): Promise<void> => {
    const requestPath = req.url ?? "/";

    if (!requestPath.startsWith(apiPrefix)) {
      socket.end("HTTP/1.1 404 Not Found\r\n\r\n");

      return;
    }

    const clusterUrl = new URL(kubeConfig?.getCurrentCluster()?.server ?? "");
    const upstreamPath = requestPath.slice(apiPrefix.length) || "/";
    const isHttps = clusterUrl.protocol === "https:";

    const authHeaders: Record<string, string> = {};

    // applyToHTTPSOptions mutates the object it receives, so the resolved
    // TLS options (ca/cert/key/rejectUnauthorized/servername) and the
    // Authorization header are read back from the stub it was applied to.
    const connectionStub: Record<string, unknown> = {
      host: clusterUrl.hostname,
      port: Number(clusterUrl.port) || 443,
      headers: authHeaders,
    };

    try {
      await applyUpstreamOptions(connectionStub as never);

      const { ca, cert, key, rejectUnauthorized, servername } = connectionStub as unknown as ConnectionOptions & { rejectUnauthorized?: boolean };

    const writeUpgradeHead = (): void => {
      upstreamSocket.write(`${req.method} ${upstreamPath} HTTP/1.1\r\n`);
      upstreamSocket.write(`Host: ${clusterUrl.host}\r\n`);

      for (const [header, value] of pairUp(req.rawHeaders)) {
        const lowered = header.toLowerCase();

        // The upgrade request is replayed verbatim: hop-by-hop headers like
        // Connection/Upgrade MUST be kept here or the API server would treat
        // the request as a normal one and answer 200 instead of 101.
        if (lowered === "host" || lowered === "authorization") {
          continue;
        }

        upstreamSocket.write(`${header}: ${value}\r\n`);
      }

      const authorization = authHeaders.Authorization;

      if (authorization) {
        upstreamSocket.write(`Authorization: ${authorization}\r\n`);
      }

      upstreamSocket.write("\r\n");

      if (head.length) {
        upstreamSocket.write(head);
      }
    };

    const upstreamSocket: Socket = isHttps
      ? tls.connect({
        host: clusterUrl.hostname,
        port: Number(clusterUrl.port) || 443,
        ca,
        cert,
        key,
        rejectUnauthorized,
        servername,
      }, writeUpgradeHead)
      : net.connect({
        host: clusterUrl.hostname,
        port: Number(clusterUrl.port) || 80,
      }, writeUpgradeHead);

      upstreamSocket.setKeepAlive(true);
      socket.setKeepAlive(true);
      upstreamSocket.setTimeout(0);
      socket.setTimeout(0);

      upstreamSocket.on("data", chunk => socket.write(chunk));
      upstreamSocket.on("end", () => socket.end());
      upstreamSocket.on("error", (error: Error) => {
        logger.warn(`[KUBE-AUTH]: upgrade tunnel to the API server failed: ${error.message}`);
        socket.end();
      });

      socket.on("data", (chunk: Buffer) => upstreamSocket.write(chunk));
      socket.on("end", () => upstreamSocket.end());
      socket.on("error", () => upstreamSocket.end());
    } catch (error) {
      reportError(`Failed to apply kubeconfig authentication: ${String(error)}`);
      socket.end();
    }
  };

  return {
    apiPrefix,

    get port() {
      return upstreamPort;
    },

    async start() {
      if (server) {
        return;
      }

      kubeConfig = loadKubeConfig();

      const clusterServer = kubeConfig.getCurrentCluster()?.server;

      if (!clusterServer) {
        throw new Error(`Kubeconfig ${kubeconfigPath} has no server for the current context`);
      }

      new URL(clusterServer); // validate the server URL early

      upstreamAgent = new https.Agent({ keepAlive: true });

      server = https.createServer({
        cert: options.certificate.cert,
        key: options.certificate.private,
      }, (req, res) => {
        void forwardRequest(req, res);
      });

      server.on("upgrade", (req, socket, head) => {
        void tunnelUpgrade(req, socket as Socket, head);
      });

      server.on("clientError", (_error, socket) => {
        socket.end("HTTP/1.1 400 Bad Request\r\n\r\n");
      });

      await new Promise<void>((resolve, reject) => {
        const listenErrorHandler = (error: Error) => {
          server?.off("listening", listenHandler);
          reject(error);
        };
        const listenHandler = () => {
          server?.off("error", listenErrorHandler);

          const address = server?.address();

          if (!address || typeof address === "string") {
            reject(new Error("Failed to determine the auth proxy port"));

            return;
          }

          upstreamPort = address.port;
          resolve();
        };

        server?.once("error", listenErrorHandler);
        server?.once("listening", listenHandler);
        server?.listen(0, "127.0.0.1");
      });

      logger.info(`[KUBE-AUTH-PROXY]: listening on 127.0.0.1:${upstreamPort}`);
      onConnectionUpdate({ level: "info", message: "Authentication proxy started" });
    },

    stop() {
      if (!server) {
        return;
      }

      logger.debug("[KUBE-AUTH]: stopping local proxy");

      try {
        server.close();
        upstreamAgent?.destroy();
      } catch {
        // best effort
      }

      server = undefined;
      upstreamAgent = undefined;
      upstreamPort = 0;
    },
  };
};

const pairUp = (rawHeaders: string[]): Array<[string, string]> => {
  const pairs: Array<[string, string]> = [];

  for (let index = 0; index < rawHeaders.length; index += 2) {
    pairs.push([rawHeaders[index], rawHeaders[index + 1] ?? ""]);
  }

  return pairs;
};
