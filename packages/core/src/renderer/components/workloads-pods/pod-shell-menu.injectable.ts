/**
 * Copyright (c) OpenLens Maintainers. All rights reserved.
 * Licensed under MIT License. See LICENSE in root directory for more information.
 */
import { getInjectable } from "@ogre-tools/injectable";
import type { KubeObjectMenuItemComponent } from "../kube-object-menu/kube-object-menu-item-injection-token";
import { kubeObjectMenuItemInjectionToken } from "../kube-object-menu/kube-object-menu-item-injection-token";
import { computed } from "mobx";
import { PodShellMenu } from "./pod-shell-menu";

const podShellMenuInjectable = getInjectable({
  id: "pod-shell-menu-kube-object-menu",

  instantiate: () => ({
    kind: "Pod",
    apiVersions: ["v1"],
    Component: PodShellMenu as KubeObjectMenuItemComponent,
    enabled: computed(() => true),
    orderNumber: 35,
  }),

  injectionToken: kubeObjectMenuItemInjectionToken,
});

export default podShellMenuInjectable;
