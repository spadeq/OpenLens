/**
 * Copyright (c) OpenLens Maintainers. All rights reserved.
 * Licensed under MIT License. See LICENSE in root directory for more information.
 */
import { getInjectable } from "@ogre-tools/injectable";
import type { VerifyProxyAuthToken } from "./lens-proxy";
import lensProxyAuthTokenInjectable from "./lens-proxy-auth-token.injectable";
import { extractProxyAuthTokens, isValidProxyAuthToken } from "./proxy-auth-token";

const verifyProxyAuthTokenInjectable = getInjectable({
  id: "verify-proxy-auth-token",
  instantiate: (di): VerifyProxyAuthToken => {
    const getToken = di.inject(lensProxyAuthTokenInjectable);

    return async (req) => {
      const expected = await getToken();

      if (!expected) {
        return false;
      }

      /**
       * Regular HTTP requests carry the token in a header. WebSocket upgrade
       * requests (e.g. terminal / node shell) cannot set custom headers with
       * the browser WebSocket API, so the renderer passes the token as an
       * "auth" query parameter instead (see terminal-api.ts). kubectl and
       * other subprocesses configured through the proxy kubeconfig present
       * it as an "Authorization: Bearer" header.
       */
      return extractProxyAuthTokens(req.headers, req.url)
        .some(presented => isValidProxyAuthToken(expected, presented));
    };
  },
});

export default verifyProxyAuthTokenInjectable;
