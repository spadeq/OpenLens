/**
 * Copyright (c) OpenLens Maintainers. All rights reserved.
 * Licensed under MIT License. See LICENSE in root directory for more information.
 */
import { getInjectable } from "@ogre-tools/injectable";
import { kubeObjectDetailItemInjectionToken } from "../kube-object-detail-item-injection-token";
import { computed } from "mobx";
import { UDPRouteDetails } from "../../../network-udp-routes";
import { kubeObjectMatchesToKindAndApiVersion } from "../kube-object-matches-to-kind-and-api-version";
import currentKubeObjectInDetailsInjectable from "../../current-kube-object-in-details.injectable";

const udpRouteDetailItemInjectable = getInjectable({
  id: "udpRoute-detail-item",

  instantiate: (di) => {
    const kubeObject = di.inject(currentKubeObjectInDetailsInjectable);

    return {
      Component: UDPRouteDetails,
      enabled: computed(() => isUDPRoute(kubeObject.value.get()?.object)),
      orderNumber: 10,
    };
  },

  injectionToken: kubeObjectDetailItemInjectionToken,
});

export const isUDPRoute = kubeObjectMatchesToKindAndApiVersion("UDPRoute", [
  "gateway.networking.k8s.io/v1alpha2",
]);

export default udpRouteDetailItemInjectable;
