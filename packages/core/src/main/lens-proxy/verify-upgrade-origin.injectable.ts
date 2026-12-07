/**
 * Copyright (c) OpenLens Maintainers. All rights reserved.
 * Licensed under MIT License. See LICENSE in root directory for more information.
 */
import { getInjectable } from "@ogre-tools/injectable";
import type { VerifyUpgradeOrigin } from "./lens-proxy";

/**
 * Validates the `Origin` header of websocket upgrade requests: the renderer
 * lives on `lens.app` (or `{clusterId}.lens.app`) on the same port as the
 * request itself. Anything else is a cross-origin attempt (e.g. a malicious
 * local webpage doing CSWSH).
 */
const verifyUpgradeOriginInjectable = getInjectable({
  id: "verify-upgrade-origin",
  instantiate: (): VerifyUpgradeOrigin => (req) => {
    const { origin } = req.headers;

    if (!origin) {
      // non-browser clients (or tooling without Origin) are still required
      // to pass the auth token check
      return true;
    }

    try {
      const parsed = new URL(origin);
      const host = req.headers.host ?? "";
      const [, requestPort] = host.split(":");

      return (parsed.hostname === "lens.app" || parsed.hostname.endsWith(".lens.app") || parsed.hostname === "localhost")
        && parsed.port === requestPort;
    } catch {
      return false;
    }
  },
});

export default verifyUpgradeOriginInjectable;
