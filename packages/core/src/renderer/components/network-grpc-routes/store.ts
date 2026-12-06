/**
 * Copyright (c) OpenLens Maintainers. All rights reserved.
 * Licensed under MIT License. See LICENSE in root directory for more information.
 */

import type { GRPCRoute, GRPCRouteData } from "@openlens/kube-object";
import type { GRPCRouteApi } from "../../../common/k8s-api/endpoints/gateway-routes.api";
import { KubeObjectStore } from "../../../common/k8s-api/kube-object.store";

export class GRPCRouteStore extends KubeObjectStore<GRPCRoute, GRPCRouteApi, GRPCRouteData> {
}
