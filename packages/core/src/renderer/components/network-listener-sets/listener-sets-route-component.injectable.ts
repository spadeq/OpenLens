/**
 * Copyright (c) OpenLens Maintainers. All rights reserved.
 * Licensed under MIT License. See LICENSE in root directory for more information.
 */
import { getInjectable } from "@ogre-tools/injectable";
import { ListenerSets } from ".";
import listenerSetsRouteInjectable from "../../../common/front-end-routing/routes/cluster/network/listener-sets/listener-sets-route.injectable";
import { routeSpecificComponentInjectionToken } from "../../routes/route-specific-component-injection-token";

const listenerSetsRouteComponentInjectable = getInjectable({
  id: "listener-sets-route-component",

  instantiate: (di) => ({
    route: di.inject(listenerSetsRouteInjectable),
    Component: ListenerSets,
  }),

  injectionToken: routeSpecificComponentInjectionToken,
});

export default listenerSetsRouteComponentInjectable;
