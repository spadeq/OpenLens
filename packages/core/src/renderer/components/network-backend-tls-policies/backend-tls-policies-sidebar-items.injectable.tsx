/**
 * Copyright (c) OpenLens Maintainers. All rights reserved.
 * Licensed under MIT License. See LICENSE in root directory for more information.
 */
import { getInjectable } from "@ogre-tools/injectable";
import { computed } from "mobx";
import backendTLSPoliciesRouteInjectable from "../../../common/front-end-routing/routes/cluster/network/backend-tls-policies/backend-tls-policies-route.injectable";
import { gatewayApiSidebarItemId } from "../network-gateway-api-shared/gateway-api-sidebar-group.injectable";
import { sidebarItemsInjectionToken } from "../layout/sidebar-items.injectable";
import routeIsActiveInjectable from "../../routes/route-is-active.injectable";
import navigateToBackendTLSPoliciesInjectable from "../../../common/front-end-routing/routes/cluster/network/backend-tls-policies/navigate-to-backend-tls-policies.injectable";

const backendTLSPoliciesSidebarItemsInjectable = getInjectable({
  id: "backend-tls-policies-sidebar-items",

  instantiate: (di) => {
    const route = di.inject(backendTLSPoliciesRouteInjectable);
    const navigateToBackendTLSPolicies = di.inject(navigateToBackendTLSPoliciesInjectable);
    const routeIsActive = di.inject(routeIsActiveInjectable, route);

    return computed(() => [
      {
        id: "backend-tls-policies",
        parentId: gatewayApiSidebarItemId,
        title: "Backend TLS Policies",
        onClick: navigateToBackendTLSPolicies,
        isActive: routeIsActive,
        isVisible: route.isEnabled,
        orderNumber: 40,
      },
    ]);
  },

  injectionToken: sidebarItemsInjectionToken,
});

export default backendTLSPoliciesSidebarItemsInjectable;
