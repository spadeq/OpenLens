/**
 * Copyright (c) OpenLens Maintainers. All rights reserved.
 * Licensed under MIT License. See LICENSE in root directory for more information.
 */
import { getInjectable } from "@ogre-tools/injectable";
import { computed } from "mobx";
import grpcRoutesRouteInjectable from "../../../common/front-end-routing/routes/cluster/network/grpc-routes/grpc-routes-route.injectable";
import { gatewayApiSidebarItemId } from "../network-gateway-api-shared/gateway-api-sidebar-group.injectable";
import { sidebarItemsInjectionToken } from "../layout/sidebar-items.injectable";
import routeIsActiveInjectable from "../../routes/route-is-active.injectable";
import navigateToGRPCRoutesInjectable from "../../../common/front-end-routing/routes/cluster/network/grpc-routes/navigate-to-grpc-routes.injectable";

const grpcRoutesSidebarItemsInjectable = getInjectable({
  id: "grpc-routes-sidebar-items",

  instantiate: (di) => {
    const route = di.inject(grpcRoutesRouteInjectable);
    const navigateToGRPCRoutes = di.inject(navigateToGRPCRoutesInjectable);
    const routeIsActive = di.inject(routeIsActiveInjectable, route);

    return computed(() => [
      {
        id: "grpc-routes",
        parentId: gatewayApiSidebarItemId,
        title: "gRPC Routes",
        onClick: navigateToGRPCRoutes,
        isActive: routeIsActive,
        isVisible: route.isEnabled,
        orderNumber: 50,
      },
    ]);
  },

  injectionToken: sidebarItemsInjectionToken,
});

export default grpcRoutesSidebarItemsInjectable;
