/**
 * Copyright (c) OpenLens Maintainers. All rights reserved.
 * Licensed under MIT License. See LICENSE in root directory for more information.
 */
import { getInjectable } from "@ogre-tools/injectable";
import listenerSetsRouteInjectable from "./listener-sets-route.injectable";
import { navigateToRouteInjectionToken } from "../../../../navigate-to-route-injection-token";

const navigateToListenerSetsInjectable = getInjectable({
  id: "navigate-to-listener-sets",

  instantiate: (di) => {
    const navigateToRoute = di.inject(navigateToRouteInjectionToken);
    const route = di.inject(listenerSetsRouteInjectable);

    return () => navigateToRoute(route);
  },
});

export default navigateToListenerSetsInjectable;
