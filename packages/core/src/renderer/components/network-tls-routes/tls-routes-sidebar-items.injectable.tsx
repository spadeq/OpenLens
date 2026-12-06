/**
 * Copyright (c) OpenLens Maintainers. All rights reserved.
 * Licensed under MIT License. See LICENSE in root directory for more information.
 */
import { getInjectable } from "@ogre-tools/injectable";
import { computed } from "mobx";
import tlsRoutesRouteInjectable from "../../../common/front-end-routing/routes/cluster/network/tls-routes/tls-routes-route.injectable";
import { gatewayApiSidebarItemId } from "../network-gateway-api-shared/gateway-api-sidebar-group.injectable";
import { sidebarItemsInjectionToken } from "../layout/sidebar-items.injectable";
import routeIsActiveInjectable from "../../routes/route-is-active.injectable";
import navigateToTLSRoutesInjectable from "../../../common/front-end-routing/routes/cluster/network/tls-routes/navigate-to-tls-routes.injectable";

const tlsRoutesSidebarItemsInjectable = getInjectable({
  id: "tls-routes-sidebar-items",

  instantiate: (di) => {
    const route = di.inject(tlsRoutesRouteInjectable);
    const navigateToTLSRoutes = di.inject(navigateToTLSRoutesInjectable);
    const routeIsActive = di.inject(routeIsActiveInjectable, route);

    return computed(() => [
      {
        id: "tls-routes",
        parentId: gatewayApiSidebarItemId,
        title: "TLS Routes",
        onClick: navigateToTLSRoutes,
        isActive: routeIsActive,
        isVisible: route.isEnabled,
        orderNumber: 90,
      },
    ]);
  },

  injectionToken: sidebarItemsInjectionToken,
});

export default tlsRoutesSidebarItemsInjectable;
