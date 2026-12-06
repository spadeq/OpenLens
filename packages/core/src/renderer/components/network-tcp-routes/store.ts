/**
 * Copyright (c) OpenLens Maintainers. All rights reserved.
 * Licensed under MIT License. See LICENSE in root directory for more information.
 */

import type { TCPRoute, L4RouteData } from "@openlens/kube-object";
import type { TCPRouteApi } from "../../../common/k8s-api/endpoints/gateway-routes.api";
import { KubeObjectStore } from "../../../common/k8s-api/kube-object.store";

export class TCPRouteStore extends KubeObjectStore<TCPRoute, TCPRouteApi, L4RouteData> {
}
