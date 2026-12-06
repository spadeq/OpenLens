/**
 * Copyright (c) OpenLens Maintainers. All rights reserved.
 * Licensed under MIT License. See LICENSE in root directory for more information.
 */

import type { ListenerSet, ListenerSetData } from "@openlens/kube-object";
import type { ListenerSetApi } from "../../../common/k8s-api/endpoints/listener-set.api";
import { KubeObjectStore } from "../../../common/k8s-api/kube-object.store";

export class ListenerSetStore extends KubeObjectStore<ListenerSet, ListenerSetApi, ListenerSetData> {
}
