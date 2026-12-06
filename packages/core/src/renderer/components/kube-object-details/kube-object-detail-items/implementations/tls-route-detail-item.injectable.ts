/**
 * Copyright (c) OpenLens Maintainers. All rights reserved.
 * Licensed under MIT License. See LICENSE in root directory for more information.
 */
import { getInjectable } from "@ogre-tools/injectable";
import { kubeObjectDetailItemInjectionToken } from "../kube-object-detail-item-injection-token";
import { computed } from "mobx";
import { TLSRouteDetails } from "../../../network-tls-routes";
import { kubeObjectMatchesToKindAndApiVersion } from "../kube-object-matches-to-kind-and-api-version";
import currentKubeObjectInDetailsInjectable from "../../current-kube-object-in-details.injectable";

const tlsRouteDetailItemInjectable = getInjectable({
  id: "tlsRoute-detail-item",

  instantiate: (di) => {
    const kubeObject = di.inject(currentKubeObjectInDetailsInjectable);

    return {
      Component: TLSRouteDetails,
      enabled: computed(() => isTLSRoute(kubeObject.value.get()?.object)),
      orderNumber: 10,
    };
  },

  injectionToken: kubeObjectDetailItemInjectionToken,
});

export const isTLSRoute = kubeObjectMatchesToKindAndApiVersion("TLSRoute", [
  "gateway.networking.k8s.io/v1alpha2",
]);

export default tlsRouteDetailItemInjectable;
