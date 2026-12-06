/**
 * Copyright (c) OpenLens Maintainers. All rights reserved.
 * Licensed under MIT License. See LICENSE in root directory for more information.
 */

import { getInjectable } from "@ogre-tools/injectable";
import { onLoadOfApplicationInjectionToken } from "@openlens/application";
import { loggerInjectionToken } from "@openlens/logger";
import clustersInjectable from "../features/cluster/storage/common/clusters.injectable";
import type { Cluster } from "../common/cluster/cluster";
import { ClusterMetadataKey } from "../common/cluster-types";
import type { ClusterPrometheusMetadata } from "../common/cluster-types";
import k8sRequestInjectable from "./k8s-request.injectable";
import metricsServerHistoryInjectable from "./metrics-server-history.injectable";
import fetchKubeletSamplesInjectable from "./metrics-server-kubelet-samples.injectable";
import {
  METRICS_API_PREFIX,
  NODE_API_PREFIX,
  PODS_API_PREFIX,
  type MetricsServerList,
  type MetricsServerNodeUsage,
  type MetricsServerPodUsage,
  type CoreV1NodeObject,
  type CoreV1PodObject,
} from "./get-metrics-from-metrics-server.injectable";

/**
 * Background sampler for the metrics-server provider.
 *
 * The Metrics Server exposes only instantaneous values, so historical charts
 * need continuous sampling (the same way a Prometheus deployment scrapes on
 * its own). Renderer polls only happen while a metrics page is open, which
 * would leave holes in the history whenever the user navigates away. This
 * runnable starts a timer that samples every connected cluster which uses
 * the metrics-server provider once a minute, regardless of which page the
 * user is on, and records the result into the per-cluster history buffer
 * (persisted to disk by metrics-server-history.injectable.ts).
 */

const SAMPLE_INTERVAL_MS = 60_000;
const FIRST_SAMPLE_DELAY_MS = 15_000;

const shouldSampleCluster = (cluster: Cluster): boolean => {
  // NOTE: deliberately no connection-state check here - the lens-proxy can
  // serve requests even while the cluster reports itself as disconnected
  // (connections are established on demand), and the all-rejected guard in
  // sampleCluster already skips unreachable clusters.
  const preferenceType = cluster.preferences.prometheusProvider?.type;
  const metadata = cluster.metadata[ClusterMetadataKey.PROMETHEUS] as ClusterPrometheusMetadata | undefined;

  return preferenceType === "metrics-server" || metadata?.provider === "metrics-server";
};

const metricsServerSamplerInjectable = getInjectable({
  id: "metrics-server-sampler",

  instantiate: (di) => ({
    run: () => {
      const logger = di.inject(loggerInjectionToken);
      const clusters = di.inject(clustersInjectable);
      const k8sRequest = di.inject(k8sRequestInjectable);
      const history = di.inject(metricsServerHistoryInjectable);
      const fetchKubeletSamples = di.inject(fetchKubeletSamplesInjectable);

      const sampleCluster = async (cluster: Cluster): Promise<void> => {
        const [nodes, pods, coreNodes, corePods] = await Promise.allSettled([
          k8sRequest(cluster, `${METRICS_API_PREFIX}/nodes`),
          k8sRequest(cluster, `${METRICS_API_PREFIX}/pods`),
          k8sRequest(cluster, NODE_API_PREFIX),
          k8sRequest(cluster, PODS_API_PREFIX),
        ]);

        // Every fetch rejected: the cluster is unreachable or the
        // metrics-server API is missing. Skip this round and try again on
        // the next tick (recording an all-empty snapshot would poison the
        // history with zeros).
        if ([nodes, pods, coreNodes, corePods].every(result => result.status === "rejected")) {
          logger.debug(`[METRICS-SERVER]: sampler skipped ${cluster.contextName.get()}: every fetch failed`);

          return;
        }

        // Kubelet/cAdvisor samples for fs usage and network/fs transfer
        // counters; failure only leaves those series empty. Node names come
        // from the core node list (falling back to the previous snapshot's).
        const priorSnapshots = history.getInRange(cluster.id, Math.floor(Date.now() / 1000) - 300, Math.floor(Date.now() / 1000));
        const nodeNames = [...new Set([
          ...(coreNodes.status === "fulfilled" ? (coreNodes.value as MetricsServerList<CoreV1NodeObject>).items ?? [] : []),
          ...(priorSnapshots[priorSnapshots.length - 1]?.coreNodes ?? []),
        ].map(nodeObject => nodeObject.metadata?.name ?? "").filter(Boolean))];
        const kubeletSamples = await fetchKubeletSamples(cluster, nodeNames);

        history.record(cluster.id, {
          nodes: nodes.status === "fulfilled" ? (nodes.value as MetricsServerList<MetricsServerNodeUsage>).items ?? [] : [],
          pods: pods.status === "fulfilled" ? (pods.value as MetricsServerList<MetricsServerPodUsage>).items ?? [] : [],
          coreNodes: coreNodes.status === "fulfilled" ? (coreNodes.value as MetricsServerList<CoreV1NodeObject>).items ?? [] : [],
          corePods: corePods.status === "fulfilled" ? (corePods.value as MetricsServerList<CoreV1PodObject>).items ?? [] : [],
          podScope: "all",
          ...(kubeletSamples ?? {}),
        }, Math.floor(Date.now() / 1000));

        logger.debug(`[METRICS-SERVER]: sampler recorded snapshot for ${cluster.contextName.get()}`);
      };

      const sampleAll = (): void => {
        const allClusters = clusters.get();
        const candidates = allClusters.filter(shouldSampleCluster);

        logger.debug(`[METRICS-SERVER]: sampler tick: clusters=${allClusters.length} candidates=${candidates.length}`);

        for (const cluster of candidates) {
          void sampleCluster(cluster).catch((error: unknown) => {
            logger.warn(`[METRICS-SERVER]: sampler error for ${cluster.contextName.get()}`, { error: String(error) });
          });
        }
      };

      setTimeout(sampleAll, FIRST_SAMPLE_DELAY_MS);
      setInterval(sampleAll, SAMPLE_INTERVAL_MS);

      logger.info("[METRICS-SERVER]: background history sampler started (interval 60s)");
    },
  }),

  injectionToken: onLoadOfApplicationInjectionToken,
});

export default metricsServerSamplerInjectable;
