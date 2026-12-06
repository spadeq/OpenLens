/**
 * Copyright (c) OpenLens Maintainers. All rights reserved.
 * Licensed under MIT License. See LICENSE in root directory for more information.
 */

import type { ReferenceGrant, ReferenceGrantData } from "@openlens/kube-object";
import type { ReferenceGrantApi } from "../../../common/k8s-api/endpoints/reference-grant.api";
import { KubeObjectStore } from "../../../common/k8s-api/kube-object.store";

export class ReferenceGrantStore extends KubeObjectStore<ReferenceGrant, ReferenceGrantApi, ReferenceGrantData> {
}
