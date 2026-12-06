/**
 * Copyright (c) OpenLens Maintainers. All rights reserved.
 * Licensed under MIT License. See LICENSE in root directory for more information.
 */
import { getInjectable } from "@ogre-tools/injectable";
import { kubeObjectDetailItemInjectionToken } from "../kube-object-detail-item-injection-token";
import { computed } from "mobx";
import { BackendTLSPolicyDetails } from "../../../network-backend-tls-policies";
import { kubeObjectMatchesToKindAndApiVersion } from "../kube-object-matches-to-kind-and-api-version";
import currentKubeObjectInDetailsInjectable from "../../current-kube-object-in-details.injectable";

const backendTLSPolicyDetailItemInjectable = getInjectable({
  id: "backendTLSPolicy-detail-item",

  instantiate: (di) => {
    const kubeObject = di.inject(currentKubeObjectInDetailsInjectable);

    return {
      Component: BackendTLSPolicyDetails,
      enabled: computed(() => isBackendTLSPolicy(kubeObject.value.get()?.object)),
      orderNumber: 10,
    };
  },

  injectionToken: kubeObjectDetailItemInjectionToken,
});

export const isBackendTLSPolicy = kubeObjectMatchesToKindAndApiVersion("BackendTLSPolicy", [
  "gateway.networking.k8s.io/v1beta1",
  "gateway.networking.k8s.io/v1alpha3",
  "gateway.networking.k8s.io/v1alpha2",
]);

export default backendTLSPolicyDetailItemInjectable;
