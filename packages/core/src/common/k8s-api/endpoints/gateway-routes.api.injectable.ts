/**
 * Copyright (c) OpenLens Maintainers. All rights reserved.
 * Licensed under MIT License. See LICENSE in root directory for more information.
 */

import { getInjectable } from "@ogre-tools/injectable";
import assert from "assert";
import { storesAndApisCanBeCreatedInjectionToken } from "../stores-apis-can-be-created.token";
import { GRPCRouteApi, HTTPRouteApi, TCPRouteApi, TLSRouteApi, UDPRouteApi } from "./gateway-routes.api";
import { kubeApiInjectionToken } from "../kube-api/kube-api-injection-token";
import { loggerInjectionToken } from "@openlens/logger";
import maybeKubeApiInjectable from "../maybe-kube-api.injectable";

const httpRouteApiInjectable = getInjectable({
  id: "http-route-api",
  instantiate: (di) => {
    assert(di.inject(storesAndApisCanBeCreatedInjectionToken), "httpRouteApi is only available in certain environments");

    return new HTTPRouteApi({
      logger: di.inject(loggerInjectionToken),
      maybeKubeApi: di.inject(maybeKubeApiInjectable),
    });
  },

  injectionToken: kubeApiInjectionToken,
});

const grpcRouteApiInjectable = getInjectable({
  id: "grpc-route-api",
  instantiate: (di) => {
    assert(di.inject(storesAndApisCanBeCreatedInjectionToken), "grpcRouteApi is only available in certain environments");

    return new GRPCRouteApi({
      logger: di.inject(loggerInjectionToken),
      maybeKubeApi: di.inject(maybeKubeApiInjectable),
    });
  },

  injectionToken: kubeApiInjectionToken,
});

const tcpRouteApiInjectable = getInjectable({
  id: "tcp-route-api",
  instantiate: (di) => {
    assert(di.inject(storesAndApisCanBeCreatedInjectionToken), "tcpRouteApi is only available in certain environments");

    return new TCPRouteApi({
      logger: di.inject(loggerInjectionToken),
      maybeKubeApi: di.inject(maybeKubeApiInjectable),
    });
  },

  injectionToken: kubeApiInjectionToken,
});

const udpRouteApiInjectable = getInjectable({
  id: "udp-route-api",
  instantiate: (di) => {
    assert(di.inject(storesAndApisCanBeCreatedInjectionToken), "udpRouteApi is only available in certain environments");

    return new UDPRouteApi({
      logger: di.inject(loggerInjectionToken),
      maybeKubeApi: di.inject(maybeKubeApiInjectable),
    });
  },

  injectionToken: kubeApiInjectionToken,
});

const tlsRouteApiInjectable = getInjectable({
  id: "tls-route-api",
  instantiate: (di) => {
    assert(di.inject(storesAndApisCanBeCreatedInjectionToken), "tlsRouteApi is only available in certain environments");

    return new TLSRouteApi({
      logger: di.inject(loggerInjectionToken),
      maybeKubeApi: di.inject(maybeKubeApiInjectable),
    });
  },

  injectionToken: kubeApiInjectionToken,
});

export {
  httpRouteApiInjectable,
  grpcRouteApiInjectable,
  tcpRouteApiInjectable,
  udpRouteApiInjectable,
  tlsRouteApiInjectable,
};
