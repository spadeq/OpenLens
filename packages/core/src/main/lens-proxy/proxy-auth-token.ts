/**
 * Copyright (c) OpenLens Maintainers. All rights reserved.
 * Licensed under MIT License. See LICENSE in root directory for more information.
 */
import crypto from "crypto";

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
