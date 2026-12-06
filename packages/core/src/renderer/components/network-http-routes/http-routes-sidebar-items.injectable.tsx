/**
 * Copyright (c) OpenLens Maintainers. All rights reserved.
 * Licensed under MIT License. See LICENSE in root directory for more information.
 */
import { getInjectable } from "@ogre-tools/injectable";
import { computed } from "mobx";
import httpRoutesRouteInjectable from "../../../common/front-end-routing/routes/cluster/network/http-routes/http-routes-route.injectable";
import { gatewayApiSidebarItemId } from "../network-gateway-api-shared/gateway-api-sidebar-group.injectable";
import { sidebarItemsInjectionToken } from "../layout/sidebar-items.injectable";
import routeIsActiveInjectable from "../../routes/route-is-active.injectable";
import navigateToHTTPRoutesInjectable from "../../../common/front-end-routing/routes/cluster/network/http-routes/navigate-to-http-routes.injectable";

const httpRoutesSidebarItemsInjectable = getInjectable({
  id: "http-routes-sidebar-items",

  instantiate: (di) => {
    const route = di.inject(httpRoutesRouteInjectable);
    const navigateToHTTPRoutes = di.inject(navigateToHTTPRoutesInjectable);
    const routeIsActive = di.inject(routeIsActiveInjectable, route);

    return computed(() => [
      {
        id: "http-routes",
        parentId: gatewayApiSidebarItemId,
        title: "HTTP Routes",
        onClick: navigateToHTTPRoutes,
        isActive: routeIsActive,
        isVisible: route.isEnabled,
        orderNumber: 30,
      },
    ]);
  },

  injectionToken: sidebarItemsInjectionToken,
});

export default httpRoutesSidebarItemsInjectable;
