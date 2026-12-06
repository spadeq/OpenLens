/**
 * Copyright (c) OpenLens Maintainers. All rights reserved.
 * Licensed under MIT License. See LICENSE in root directory for more information.
 */
import { getInjectable } from "@ogre-tools/injectable";
import { computed } from "mobx";
import tcpRoutesRouteInjectable from "../../../common/front-end-routing/routes/cluster/network/tcp-routes/tcp-routes-route.injectable";
import { gatewayApiSidebarItemId } from "../network-gateway-api-shared/gateway-api-sidebar-group.injectable";
import { sidebarItemsInjectionToken } from "../layout/sidebar-items.injectable";
import routeIsActiveInjectable from "../../routes/route-is-active.injectable";
import navigateToTCPRoutesInjectable from "../../../common/front-end-routing/routes/cluster/network/tcp-routes/navigate-to-tcp-routes.injectable";

const tcpRoutesSidebarItemsInjectable = getInjectable({
  id: "tcp-routes-sidebar-items",

  instantiate: (di) => {
    const route = di.inject(tcpRoutesRouteInjectable);
    const navigateToTCPRoutes = di.inject(navigateToTCPRoutesInjectable);
    const routeIsActive = di.inject(routeIsActiveInjectable, route);

    return computed(() => [
      {
        id: "tcp-routes",
        parentId: gatewayApiSidebarItemId,
        title: "TCP Routes",
        onClick: navigateToTCPRoutes,
        isActive: routeIsActive,
        isVisible: route.isEnabled,
        orderNumber: 80,
      },
    ]);
  },

  injectionToken: sidebarItemsInjectionToken,
});

export default tcpRoutesSidebarItemsInjectable;
