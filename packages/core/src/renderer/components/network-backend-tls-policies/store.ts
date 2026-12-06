/**
 * Copyright (c) OpenLens Maintainers. All rights reserved.
 * Licensed under MIT License. See LICENSE in root directory for more information.
 */

import type { BackendTLSPolicy, BackendTLSPolicyData } from "@openlens/kube-object";
import type { BackendTLSPolicyApi } from "../../../common/k8s-api/endpoints/backend-tls-policy.api";
import { KubeObjectStore } from "../../../common/k8s-api/kube-object.store";

export class BackendTLSPolicyStore extends KubeObjectStore<BackendTLSPolicy, BackendTLSPolicyApi, BackendTLSPolicyData> {
}
