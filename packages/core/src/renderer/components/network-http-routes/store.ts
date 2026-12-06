/**
 * Copyright (c) OpenLens Maintainers. All rights reserved.
 * Licensed under MIT License. See LICENSE in root directory for more information.
 */

import type { HTTPRoute, HTTPRouteData } from "@openlens/kube-object";
import type { HTTPRouteApi } from "../../../common/k8s-api/endpoints/gateway-routes.api";
import { KubeObjectStore } from "../../../common/k8s-api/kube-object.store";

export class HTTPRouteStore extends KubeObjectStore<HTTPRoute, HTTPRouteApi, HTTPRouteData> {
}
