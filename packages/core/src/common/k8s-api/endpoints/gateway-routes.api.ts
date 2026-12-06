/**
 * Copyright (c) OpenLens Maintainers. All rights reserved.
 * Licensed under MIT License. See LICENSE in root directory for more information.
 */

import type { GRPCRouteData, HTTPRouteData, L4RouteData } from "@openlens/kube-object";
import { GRPCRoute, HTTPRoute, TCPRoute, TLSRoute, UDPRoute } from "@openlens/kube-object";
import type { DerivedKubeApiOptions, KubeApiDependencies } from "../kube-api";
import { KubeApi } from "../kube-api";

export class HTTPRouteApi extends KubeApi<HTTPRoute, HTTPRouteData> {
  constructor(deps: KubeApiDependencies, opts: DerivedKubeApiOptions = {}) {
    super(deps, {
      objectConstructor: HTTPRoute,
      ...opts,
    });
  }
}

export class GRPCRouteApi extends KubeApi<GRPCRoute, GRPCRouteData> {
  constructor(deps: KubeApiDependencies, opts: DerivedKubeApiOptions = {}) {
    super(deps, {
      objectConstructor: GRPCRoute,
      ...opts,
    });
  }
}

export class TCPRouteApi extends KubeApi<TCPRoute, L4RouteData> {
  constructor(deps: KubeApiDependencies, opts: DerivedKubeApiOptions = {}) {
    super(deps, {
      objectConstructor: TCPRoute,
      ...opts,
    });
  }
}

export class UDPRouteApi extends KubeApi<UDPRoute, L4RouteData> {
  constructor(deps: KubeApiDependencies, opts: DerivedKubeApiOptions = {}) {
    super(deps, {
      objectConstructor: UDPRoute,
      ...opts,
    });
  }
}

export class TLSRouteApi extends KubeApi<TLSRoute, L4RouteData> {
  constructor(deps: KubeApiDependencies, opts: DerivedKubeApiOptions = {}) {
    super(deps, {
      objectConstructor: TLSRoute,
      ...opts,
    });
  }
}
