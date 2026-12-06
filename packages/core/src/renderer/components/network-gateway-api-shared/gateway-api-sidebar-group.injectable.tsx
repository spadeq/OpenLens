/**
 * Copyright (c) OpenLens Maintainers. All rights reserved.
 * Licensed under MIT License. See LICENSE in root directory for more information.
 */
import { getInjectable } from "@ogre-tools/injectable";
import { computed } from "mobx";
import { noop } from "lodash/fp";
import type { SidebarItemRegistration } from "../layout/sidebar-items.injectable";
import { sidebarItemsInjectionToken } from "../layout/sidebar-items.injectable";
import { networkSidebarItemId } from "../network/network-sidebar-items.injectable";
import gatewaysRouteInjectable from "../../../common/front-end-routing/routes/cluster/network/gateways/gateways-route.injectable";
import navigateToGatewaysInjectable from "../../../common/front-end-routing/routes/cluster/network/gateways/navigate-to-gateways.injectable";
import httpRoutesRouteInjectable from "../../../common/front-end-routing/routes/cluster/network/http-routes/http-routes-route.injectable";
import grpcRoutesRouteInjectable from "../../../common/front-end-routing/routes/cluster/network/grpc-routes/grpc-routes-route.injectable";
import tcpRoutesRouteInjectable from "../../../common/front-end-routing/routes/cluster/network/tcp-routes/tcp-routes-route.injectable";
import udpRoutesRouteInjectable from "../../../common/front-end-routing/routes/cluster/network/udp-routes/udp-routes-route.injectable";
import tlsRoutesRouteInjectable from "../../../common/front-end-routing/routes/cluster/network/tls-routes/tls-routes-route.injectable";
import gatewayClassesRouteInjectable from "../../../common/front-end-routing/routes/cluster/network/gateway-classes/gateway-classes-route.injectable";
import referenceGrantsRouteInjectable from "../../../common/front-end-routing/routes/cluster/network/reference-grants/reference-grants-route.injectable";
import backendTLSPoliciesRouteInjectable from "../../../common/front-end-routing/routes/cluster/network/backend-tls-policies/backend-tls-policies-route.injectable";
import listenerSetsRouteInjectable from "../../../common/front-end-routing/routes/cluster/network/listener-sets/listener-sets-route.injectable";

export const gatewayApiSidebarItemId = "gateway-api";

const gatewayApiSidebarGroupInjectable = getInjectable({
  id: "gateway-api-sidebar-group",

  instantiate: (di) => {
    const childRoutes = [
      di.inject(gatewaysRouteInjectable),
      di.inject(gatewayClassesRouteInjectable),
      di.inject(httpRoutesRouteInjectable),
      di.inject(grpcRoutesRouteInjectable),
      di.inject(tcpRoutesRouteInjectable),
      di.inject(udpRoutesRouteInjectable),
      di.inject(tlsRoutesRouteInjectable),
      di.inject(referenceGrantsRouteInjectable),
      di.inject(backendTLSPoliciesRouteInjectable),
      di.inject(listenerSetsRouteInjectable),
    ];
    const navigateToGateways = di.inject(navigateToGatewaysInjectable);

    return computed((): SidebarItemRegistration[] => [
      {
        id: gatewayApiSidebarItemId,
        parentId: networkSidebarItemId,
        title: "Gateway API",
        onClick: navigateToGateways ?? noop,
        isVisible: computed(() => childRoutes.some(route => route.isEnabled.get())),
        orderNumber: 45,
      },
    ]);
  },

  injectionToken: sidebarItemsInjectionToken,
});

export default gatewayApiSidebarGroupInjectable;
