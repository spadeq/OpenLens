/**
 * Copyright (c) OpenLens Maintainers. All rights reserved.
 * Licensed under MIT License. See LICENSE in root directory for more information.
 */

import type { TLSRoute, L4RouteData } from "@openlens/kube-object";
import type { TLSRouteApi } from "../../../common/k8s-api/endpoints/gateway-routes.api";
import { KubeObjectStore } from "../../../common/k8s-api/kube-object.store";

export class TLSRouteStore extends KubeObjectStore<TLSRoute, TLSRouteApi, L4RouteData> {
}
