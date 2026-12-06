/**
 * Copyright (c) OpenLens Maintainers. All rights reserved.
 * Licensed under MIT License. See LICENSE in root directory for more information.
 */
import { getInjectable } from "@ogre-tools/injectable";
import { computed } from "mobx";
import referenceGrantsRouteInjectable from "../../../common/front-end-routing/routes/cluster/network/reference-grants/reference-grants-route.injectable";
import { gatewayApiSidebarItemId } from "../network-gateway-api-shared/gateway-api-sidebar-group.injectable";
import { sidebarItemsInjectionToken } from "../layout/sidebar-items.injectable";
import routeIsActiveInjectable from "../../routes/route-is-active.injectable";
import navigateToReferenceGrantsInjectable from "../../../common/front-end-routing/routes/cluster/network/reference-grants/navigate-to-reference-grants.injectable";

const referenceGrantsSidebarItemsInjectable = getInjectable({
  id: "reference-grants-sidebar-items",

  instantiate: (di) => {
    const route = di.inject(referenceGrantsRouteInjectable);
    const navigateToReferenceGrants = di.inject(navigateToReferenceGrantsInjectable);
    const routeIsActive = di.inject(routeIsActiveInjectable, route);

    return computed(() => [
      {
        id: "reference-grants",
        parentId: gatewayApiSidebarItemId,
        title: "Reference Grants",
        onClick: navigateToReferenceGrants,
        isActive: routeIsActive,
        isVisible: route.isEnabled,
        orderNumber: 70,
      },
    ]);
  },

  injectionToken: sidebarItemsInjectionToken,
});

export default referenceGrantsSidebarItemsInjectable;
