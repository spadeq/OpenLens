/**
 * Copyright (c) OpenLens Maintainers. All rights reserved.
 * Licensed under MIT License. See LICENSE in root directory for more information.
 */
import { getInjectable } from "@ogre-tools/injectable";
import httpRoutesRouteInjectable from "./http-routes-route.injectable";
import { navigateToRouteInjectionToken } from "../../../../navigate-to-route-injection-token";

const navigateToHTTPRoutesInjectable = getInjectable({
  id: "navigate-to-http-routes",

  instantiate: (di) => {
    const navigateToRoute = di.inject(navigateToRouteInjectionToken);
    const route = di.inject(httpRoutesRouteInjectable);

    return () => navigateToRoute(route);
  },
});

export default navigateToHTTPRoutesInjectable;
