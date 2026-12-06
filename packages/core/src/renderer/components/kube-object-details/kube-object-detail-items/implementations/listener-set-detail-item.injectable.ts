/**
 * Copyright (c) OpenLens Maintainers. All rights reserved.
 * Licensed under MIT License. See LICENSE in root directory for more information.
 */
import { getInjectable } from "@ogre-tools/injectable";
import { kubeObjectDetailItemInjectionToken } from "../kube-object-detail-item-injection-token";
import { computed } from "mobx";
import { ListenerSetDetails } from "../../../network-listener-sets";
import { kubeObjectMatchesToKindAndApiVersion } from "../kube-object-matches-to-kind-and-api-version";
import currentKubeObjectInDetailsInjectable from "../../current-kube-object-in-details.injectable";

const listenerSetDetailItemInjectable = getInjectable({
  id: "listenerSet-detail-item",

  instantiate: (di) => {
    const kubeObject = di.inject(currentKubeObjectInDetailsInjectable);

    return {
      Component: ListenerSetDetails,
      enabled: computed(() => isListenerSet(kubeObject.value.get()?.object)),
      orderNumber: 10,
    };
  },

  injectionToken: kubeObjectDetailItemInjectionToken,
});

export const isListenerSet = kubeObjectMatchesToKindAndApiVersion("ListenerSet", [
  "gateway.networking.k8s.io/v1alpha2",
]);

export default listenerSetDetailItemInjectable;
