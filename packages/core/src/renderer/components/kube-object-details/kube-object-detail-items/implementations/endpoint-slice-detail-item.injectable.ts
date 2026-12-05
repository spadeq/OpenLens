/**
 * Copyright (c) OpenLens Maintainers. All rights reserved.
 * Licensed under MIT License. See LICENSE in root directory for more information.
 */
import { getInjectable } from "@ogre-tools/injectable";
import { kubeObjectDetailItemInjectionToken } from "../kube-object-detail-item-injection-token";
import { computed } from "mobx";
import { EndpointSliceDetails } from "../../../network-endpoint-slices";
import { kubeObjectMatchesToKindAndApiVersion } from "../kube-object-matches-to-kind-and-api-version";
import currentKubeObjectInDetailsInjectable from "../../current-kube-object-in-details.injectable";

const endpointSliceDetailItemInjectable = getInjectable({
  id: "endpoint-slice-detail-item",

  instantiate: (di) => {
    const kubeObject = di.inject(currentKubeObjectInDetailsInjectable);

    return {
      Component: EndpointSliceDetails,
      enabled: computed(() => isEndpointSlice(kubeObject.value.get()?.object)),
      orderNumber: 10,
    };
  },

  injectionToken: kubeObjectDetailItemInjectionToken,
});

export const isEndpointSlice = kubeObjectMatchesToKindAndApiVersion("EndpointSlice", [
  "discovery.k8s.io/v1",
]);

export default endpointSliceDetailItemInjectable;
