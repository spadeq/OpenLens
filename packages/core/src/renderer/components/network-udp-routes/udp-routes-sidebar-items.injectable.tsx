/**
 * Copyright (c) OpenLens Maintainers. All rights reserved.
 * Licensed under MIT License. See LICENSE in root directory for more information.
 */
import { getInjectable } from "@ogre-tools/injectable";
import { computed } from "mobx";
import udpRoutesRouteInjectable from "../../../common/front-end-routing/routes/cluster/network/udp-routes/udp-routes-route.injectable";
import { gatewayApiSidebarItemId } from "../network-gateway-api-shared/gateway-api-sidebar-group.injectable";
import { sidebarItemsInjectionToken } from "../layout/sidebar-items.injectable";
import routeIsActiveInjectable from "../../routes/route-is-active.injectable";
import navigateToUDPRoutesInjectable from "../../../common/front-end-routing/routes/cluster/network/udp-routes/navigate-to-udp-routes.injectable";

const udpRoutesSidebarItemsInjectable = getInjectable({
  id: "udp-routes-sidebar-items",

  instantiate: (di) => {
    const route = di.inject(udpRoutesRouteInjectable);
    const navigateToUDPRoutes = di.inject(navigateToUDPRoutesInjectable);
    const routeIsActive = di.inject(routeIsActiveInjectable, route);

    return computed(() => [
      {
        id: "udp-routes",
        parentId: gatewayApiSidebarItemId,
        title: "UDP Routes",
        onClick: navigateToUDPRoutes,
        isActive: routeIsActive,
        isVisible: route.isEnabled,
        orderNumber: 100,
      },
    ]);
  },

  injectionToken: sidebarItemsInjectionToken,
});

export default udpRoutesSidebarItemsInjectable;
