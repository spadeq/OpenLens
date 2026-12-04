/**
 * Copyright (c) OpenLens Maintainers. All rights reserved.
 * Licensed under MIT License. See LICENSE in root directory for more information.
 */

import { createPrometheusProvider, findNamespacedService, prometheusProviderInjectionToken } from "./provider";
import { getInjectable } from "@ogre-tools/injectable";

/**
 * Metrics Server provider (https://github.com/kubernetes-sigs/metrics-server).
 *
 * Unlike the Prometheus providers, metrics-server exposes instantaneous
 * metrics through the aggregated "metrics.k8s.io" API and has no query
 * language nor history. Detection follows the same pattern as the other
 * providers: look for the well-known "metrics-server" service in
 * "kube-system" (created by the official manifests, docker-desktop and the
 * minikube addon alike).
 *
 * Query building is not supported here; "add-metrics-route" branches to
 * "get-metrics-from-metrics-server" when this provider is selected.
 */
const metricsServerProviderInjectable = getInjectable({
  id: "metrics-server-provider",
  instantiate: () => createPrometheusProvider({
    kind: "metrics-server",
    name: "Metrics Server",
    isConfigurable: false,
    getQuery: (_opts, queryName) => {
      throw new Error(`Query building is not supported by the "metrics-server" provider (queryName="${queryName}")`);
    },
    getService: (client) => findNamespacedService(client, "metrics-server", "kube-system"),
  }),
  injectionToken: prometheusProviderInjectionToken,
});

export default metricsServerProviderInjectable;
