/**
 * Copyright (c) OpenLens Maintainers. All rights reserved.
 * Licensed under MIT License. See LICENSE in root directory for more information.
 */
import { getInjectable } from "@ogre-tools/injectable";
import { computed } from "mobx";
import listenerSetsRouteInjectable from "../../../common/front-end-routing/routes/cluster/network/listener-sets/listener-sets-route.injectable";
import { gatewayApiSidebarItemId } from "../network-gateway-api-shared/gateway-api-sidebar-group.injectable";
import { sidebarItemsInjectionToken } from "../layout/sidebar-items.injectable";
import routeIsActiveInjectable from "../../routes/route-is-active.injectable";
import navigateToListenerSetsInjectable from "../../../common/front-end-routing/routes/cluster/network/listener-sets/navigate-to-listener-sets.injectable";

const listenerSetsSidebarItemsInjectable = getInjectable({
  id: "listener-sets-sidebar-items",

  instantiate: (di) => {
    const route = di.inject(listenerSetsRouteInjectable);
    const navigateToListenerSets = di.inject(navigateToListenerSetsInjectable);
    const routeIsActive = di.inject(routeIsActiveInjectable, route);

    return computed(() => [
      {
        id: "listener-sets",
        parentId: gatewayApiSidebarItemId,
        title: "Listener Sets",
        onClick: navigateToListenerSets,
        isActive: routeIsActive,
        isVisible: route.isEnabled,
        orderNumber: 60,
      },
    ]);
  },

  injectionToken: sidebarItemsInjectionToken,
});

export default listenerSetsSidebarItemsInjectable;
