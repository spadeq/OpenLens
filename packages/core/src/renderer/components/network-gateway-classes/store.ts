/**
 * Copyright (c) OpenLens Maintainers. All rights reserved.
 * Licensed under MIT License. See LICENSE in root directory for more information.
 */

import type { GatewayClass, GatewayClassData } from "@openlens/kube-object";
import type { GatewayClassApi } from "../../../common/k8s-api/endpoints/gateway-class.api";
import { KubeObjectStore } from "../../../common/k8s-api/kube-object.store";

export class GatewayClassStore extends KubeObjectStore<GatewayClass, GatewayClassApi, GatewayClassData> {
}
