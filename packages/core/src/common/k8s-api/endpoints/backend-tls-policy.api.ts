/**
 * Copyright (c) OpenLens Maintainers. All rights reserved.
 * Licensed under MIT License. See LICENSE in root directory for more information.
 */

import { BackendTLSPolicy } from "@openlens/kube-object";
import type { DerivedKubeApiOptions, KubeApiDependencies } from "../kube-api";
import { KubeApi } from "../kube-api";

export class BackendTLSPolicyApi extends KubeApi<BackendTLSPolicy> {
  constructor(deps: KubeApiDependencies, opts?: DerivedKubeApiOptions) {
    super(deps, {
      ...opts ?? {},
      objectConstructor: BackendTLSPolicy,
      // BackendTLSPolicy is served as v1beta1 (standard channel) with older experimental fallbacks
      checkPreferredVersion: true,
      fallbackApiBases: [
        "/apis/gateway.networking.k8s.io/v1alpha3/backendtlspolicies",
        "/apis/gateway.networking.k8s.io/v1alpha2/backendtlspolicies",
      ],
    });
  }
}
