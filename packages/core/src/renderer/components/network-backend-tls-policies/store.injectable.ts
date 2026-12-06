/**
 * Copyright (c) OpenLens Maintainers. All rights reserved.
 * Licensed under MIT License. See LICENSE in root directory for more information.
 */
import { getInjectable } from "@ogre-tools/injectable";
import assert from "assert";
import { kubeObjectStoreInjectionToken } from "../../../common/k8s-api/api-manager/kube-object-store-token";
import backendTLSPolicyApiInjectable from "../../../common/k8s-api/endpoints/backend-tls-policy.api.injectable";
import { loggerInjectionToken } from "@openlens/logger";
import clusterFrameContextForNamespacedResourcesInjectable from "../../cluster-frame-context/for-namespaced-resources.injectable";
import storesAndApisCanBeCreatedInjectable from "../../stores-apis-can-be-created.injectable";
import { BackendTLSPolicyStore } from "./store";

const backendTLSPoliciesStoreInjectable = getInjectable({
  id: "backend-t-l-s-policies-store",
  instantiate: (di) => {
    assert(di.inject(storesAndApisCanBeCreatedInjectable), "backendTLSPoliciesStore is only available in certain environments");

    const api = di.inject(backendTLSPolicyApiInjectable);

    return new BackendTLSPolicyStore({
      context: di.inject(clusterFrameContextForNamespacedResourcesInjectable),
      logger: di.inject(loggerInjectionToken),
    }, api);
  },
  injectionToken: kubeObjectStoreInjectionToken,
});

export default backendTLSPoliciesStoreInjectable;
