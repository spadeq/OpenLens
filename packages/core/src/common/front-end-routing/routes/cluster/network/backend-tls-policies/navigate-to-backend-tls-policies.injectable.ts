/**
 * Copyright (c) OpenLens Maintainers. All rights reserved.
 * Licensed under MIT License. See LICENSE in root directory for more information.
 */
import { getInjectable } from "@ogre-tools/injectable";
import backendTLSPoliciesRouteInjectable from "./backend-tls-policies-route.injectable";
import { navigateToRouteInjectionToken } from "../../../../navigate-to-route-injection-token";

const navigateToBackendTLSPoliciesInjectable = getInjectable({
  id: "navigate-to-backend-tls-policies",

  instantiate: (di) => {
    const navigateToRoute = di.inject(navigateToRouteInjectionToken);
    const route = di.inject(backendTLSPoliciesRouteInjectable);

    return () => navigateToRoute(route);
  },
});

export default navigateToBackendTLSPoliciesInjectable;
