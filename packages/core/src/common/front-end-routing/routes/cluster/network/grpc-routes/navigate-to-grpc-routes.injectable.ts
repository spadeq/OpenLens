/**
 * Copyright (c) OpenLens Maintainers. All rights reserved.
 * Licensed under MIT License. See LICENSE in root directory for more information.
 */
import { getInjectable } from "@ogre-tools/injectable";
import grpcRoutesRouteInjectable from "./grpc-routes-route.injectable";
import { navigateToRouteInjectionToken } from "../../../../navigate-to-route-injection-token";

const navigateToGRPCRoutesInjectable = getInjectable({
  id: "navigate-to-grpc-routes",

  instantiate: (di) => {
    const navigateToRoute = di.inject(navigateToRouteInjectionToken);
    const route = di.inject(grpcRoutesRouteInjectable);

    return () => navigateToRoute(route);
  },
});

export default navigateToGRPCRoutesInjectable;
