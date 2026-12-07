/**
 * Copyright (c) OpenLens Maintainers. All rights reserved.
 * Licensed under MIT License. See LICENSE in root directory for more information.
 */
import { getInjectable } from "@ogre-tools/injectable";
import crypto from "crypto";
import type { VerifyProxyAuthToken } from "./lens-proxy";
import lensProxyAuthTokenInjectable from "./lens-proxy-auth-token.injectable";

const verifyProxyAuthTokenInjectable = getInjectable({
  id: "verify-proxy-auth-token",
  instantiate: (di): VerifyProxyAuthToken => {
    const getToken = di.inject(lensProxyAuthTokenInjectable);

    return async (req) => {
      const expected = await getToken();

      if (!expected) {
        return false;
      }

      const presented = req.headers["x-lens-auth-token"];

      if (typeof presented !== "string" || presented.length !== expected.length) {
        return false;
      }

      return crypto.timingSafeEqual(Buffer.from(expected), Buffer.from(presented));
    };
  },
});

export default verifyProxyAuthTokenInjectable;
