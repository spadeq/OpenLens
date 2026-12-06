/**
 * Copyright (c) OpenLens Maintainers. All rights reserved.
 * Licensed under MIT License. See LICENSE in root directory for more information.
 */
import { getInjectable } from "@ogre-tools/injectable";
import { computed } from "mobx";
import gatewayClassesRouteInjectable from "../../../common/front-end-routing/routes/cluster/network/gateway-classes/gateway-classes-route.injectable";
import { gatewayApiSidebarItemId } from "../network-gateway-api-shared/gateway-api-sidebar-group.injectable";
import { sidebarItemsInjectionToken } from "../layout/sidebar-items.injectable";
import routeIsActiveInjectable from "../../routes/route-is-active.injectable";
import navigateToGatewayClassesInjectable from "../../../common/front-end-routing/routes/cluster/network/gateway-classes/navigate-to-gateway-classes.injectable";

const gatewayClassesSidebarItemsInjectable = getInjectable({
  id: "gateway-classes-sidebar-items",

  instantiate: (di) => {
    const route = di.inject(gatewayClassesRouteInjectable);
    const navigateToGatewayClasses = di.inject(navigateToGatewayClassesInjectable);
    const routeIsActive = di.inject(routeIsActiveInjectable, route);

    return computed(() => [
      {
        id: "gateway-classes",
        parentId: gatewayApiSidebarItemId,
        title: "Gateway Classes",
        onClick: navigateToGatewayClasses,
        isActive: routeIsActive,
        isVisible: route.isEnabled,
        orderNumber: 10,
      },
    ]);
  },

  injectionToken: sidebarItemsInjectionToken,
});

export default gatewayClassesSidebarItemsInjectable;
