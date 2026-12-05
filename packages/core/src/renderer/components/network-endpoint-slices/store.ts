/**
 * Copyright (c) OpenLens Maintainers. All rights reserved.
 * Licensed under MIT License. See LICENSE in root directory for more information.
 */

import type { EndpointSlice, EndpointSliceData } from "@openlens/kube-object";
import type { EndpointSliceApi } from "../../../common/k8s-api/endpoints/endpoint-slice.api";
import { KubeObjectStore } from "../../../common/k8s-api/kube-object.store";

export class EndpointSliceStore extends KubeObjectStore<EndpointSlice, EndpointSliceApi, EndpointSliceData> {
}
