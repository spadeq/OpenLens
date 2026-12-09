/**
 * Copyright (c) OpenLens Maintainers. All rights reserved.
 * Licensed under MIT License. See LICENSE in root directory for more information.
 */
import crypto from "crypto";
import type { IncomingHttpHeaders } from "http";

/**
 * Compares the expected lens-proxy auth token against the token presented by
 * a request, in a timing-safe way. The presented token may come from either
 * the "x-lens-auth-token" header (regular HTTP requests) or the "auth" query
 * parameter (WebSocket upgrade requests, which cannot set custom headers).
 */
export const isValidProxyAuthToken = (expected: string, presented: string | undefined | null): boolean => {
  if (!expected) {
    return false;
  }

  if (typeof presented !== "string" || presented.length !== expected.length) {
    return false;
  }

  return crypto.timingSafeEqual(Buffer.from(expected), Buffer.from(presented));
};

/**
 * Collects all locations where a client may present the lens-proxy auth
 * token, in priority order:
 *
 * - the "x-lens-auth-token" header (regular HTTP requests from the renderer);
 * - an "Authorization: Bearer <token>" header (kubectl and other subprocesses
 *   configured through the proxy kubeconfig, which cannot set custom
 *   headers; kubeconfig user `token` produces this);
 * - the "auth" query parameter (WebSocket upgrade requests, which cannot set
 *   custom headers with the browser WebSocket API, see terminal-api.ts).
 */
export const extractProxyAuthTokens = (headers: IncomingHttpHeaders, url: string | undefined): string[] => {
  const tokens: string[] = [];

  const headerToken = headers["x-lens-auth-token"];
  const headerTokenString = Array.isArray(headerToken) ? headerToken[0] : headerToken;

  if (headerTokenString) {
    tokens.push(headerTokenString);
  }

  const authorization = headers["authorization"];
  const authorizationString = Array.isArray(authorization) ? authorization[0] : authorization;

  if (authorizationString?.startsWith("Bearer ")) {
    tokens.push(authorizationString.slice("Bearer ".length).trim());
  }

  const queryToken = url
    ? new URL(url, "https://lens.app").searchParams.get("auth")
    : null;

  if (queryToken) {
    tokens.push(queryToken);
  }

  return tokens;
};
