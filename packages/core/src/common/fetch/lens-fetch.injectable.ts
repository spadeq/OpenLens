/**
 * Copyright (c) OpenLens Maintainers. All rights reserved.
 * Licensed under MIT License. See LICENSE in root directory for more information.
 */
import { getInjectable } from "@ogre-tools/injectable";
import { Agent } from "https";
import type { RequestInit, Response } from "@openlens/node-fetch";
import lensProxyPortInjectable from "../../main/lens-proxy/lens-proxy-port.injectable";
import lensProxyCertificateInjectable from "../certificate/lens-proxy-certificate.injectable";
import { getLensProxyAuthTokenInjectionToken } from "./lens-proxy-auth-token.injectable";
import fetch from "@openlens/node-fetch";

export type LensRequestInit = Omit<RequestInit, "agent">;

export type LensFetch = (pathnameAndQuery: string, init?: LensRequestInit) => Promise<Response>;

const lensFetchInjectable = getInjectable({
  id: "lens-fetch",
  instantiate: (di): LensFetch => {
    const lensProxyPort = di.inject(lensProxyPortInjectable);
    const lensProxyCertificate = di.inject(lensProxyCertificateInjectable);
    const getLensProxyAuthToken = di.inject(getLensProxyAuthTokenInjectionToken);

    return async (pathnameAndQuery, init = {}) => {
      const agent = new Agent({
        ca: lensProxyCertificate.get().cert,
      });

      const lensProxyAuthToken = await getLensProxyAuthToken();

      return fetch(`https://127.0.0.1:${lensProxyPort.get()}${pathnameAndQuery}`, {
        ...init,
        agent,
        headers: {
          ...init.headers,
          ...(lensProxyAuthToken ? { "x-lens-auth-token": lensProxyAuthToken } : {}),
        },
      });
    };
  },
  causesSideEffects: true,
});

export default lensFetchInjectable;
