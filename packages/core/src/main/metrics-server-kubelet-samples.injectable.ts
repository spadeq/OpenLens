/**
 * Copyright (c) OpenLens Maintainers. All rights reserved.
 * Licensed under MIT License. See LICENSE in root directory.
 */

import { getInjectable } from "@ogre-tools/injectable";
import { loggerInjectionToken } from "@openlens/logger";
import type { Cluster } from "../common/cluster/cluster";
import lensFetchInjectable from "../common/fetch/lens-fetch.injectable";
import { withTimeout } from "../common/fetch/timeout-controller";
import k8sRequestInjectable from "./k8s-request.injectable";

/**
 * Kubelet-side samples for metric families that the Metrics Server does not
 * expose (filesystem usage, network and filesystem transfer counters).
 *
 * - The kubelet Stats Summary API (/stats/summary via the apiserver node
 *   proxy) provides instantaneous filesystem usage for every pod container
 *   and the node filesystem, plus cumulative node network counters.
 * - The cAdvisor endpoint (/metrics/cadvisor) provides cumulative per-pod
 *   network and filesystem transfer counters; transfer *rates* are computed
 *   later from the delta between two consecutive snapshots (the same way a
 *   Prometheus rate() call works).
 */

export interface KubeletSamples {
  /** Kubelet fs usage per node, keyed by node name. */
  nodeFs: Record<string, { used: number; capacity?: number }>;
  /** Cumulative network counters per node (bytes), keyed by node name. */
  nodeNet: Record<string, { rx: number; tx: number }>;
  /** Pod fs usage in bytes, keyed by "namespace/name". */
  podFs: Record<string, number>;
  /**
   * Pod workload memory (working set, bytes), keyed by node name and then by
   * "namespace/name" (the fetch is per node, so node attribution is inherent).
   */
  podMemory: Record<string, Record<string, number>>;
  /** Cumulative pod filesystem transfer counters (bytes), keyed by "namespace/name". */
  podFsCounters: Record<string, { writes: number; reads: number }>;
  /** Cumulative pod network transfer counters (bytes), keyed by "namespace/name". */
  podNetCounters: Record<string, { rx: number; tx: number }>;
}

interface SummaryFsStats {
  usedBytes?: number;
  capacityBytes?: number;
}

interface SummaryNodeStats {
  nodeName?: string;
  fs?: SummaryFsStats;
  network?: {
    rxBytes?: number;
    txBytes?: number;
  };
}

interface SummaryPodStats {
  podRef?: {
    name?: string;
    namespace?: string;
  };
  memory?: SummaryMemoryStats;
  containers?: {
    name?: string;
    memory?: SummaryMemoryStats;
    rootfs?: SummaryFsStats;
    logs?: SummaryFsStats;
  }[];
}

interface SummaryMemoryStats {
  workingSetBytes?: number;
  usageBytes?: number;
}

interface SummaryResponse {
  node?: SummaryNodeStats;
  pods?: SummaryPodStats[];
}

export interface KubeletCounterSamples {
  podFsCounters: KubeletSamples["podFsCounters"];
  podNetCounters: KubeletSamples["podNetCounters"];
}

/**
 * Extracts the cumulative per-pod network/filesystem counters from a cAdvisor
 * Prometheus-format exposition. Lines for non-pod containers (no pod/namespace
 * labels) are ignored.
 */
export const parseCadvisorCounters = (text: string): KubeletCounterSamples => {
  const podFsCounters: KubeletSamples["podFsCounters"] = {};
  const podNetCounters: KubeletSamples["podNetCounters"] = {};

  const counterPatterns: [RegExp, keyof KubeletCounterSamples, "rx" | "tx" | "writes" | "reads"][] = [
    [/^container_network_receive_bytes_total\{([^}]*)\}\s+(\S+)(\s+\S+)?\s*$/m, "podNetCounters", "rx"],
    [/^container_network_transmit_bytes_total\{([^}]*)\}\s+(\S+)(\s+\S+)?\s*$/m, "podNetCounters", "tx"],
    [/^container_fs_writes_bytes_total\{([^}]*)\}\s+(\S+)(\s+\S+)?\s*$/m, "podFsCounters", "writes"],
    [/^container_fs_reads_bytes_total\{([^}]*)\}\s+(\S+)(\s+\S+)?\s*$/m, "podFsCounters", "reads"],
  ];

  for (const [pattern, target, counter] of counterPatterns) {
    for (const match of text.matchAll(new RegExp(pattern.source, "gm"))) {
      const [, labels, rawValue] = match;
      const pod = labels?.match(/(?:^|,)\s*pod="([^"]*)"/)?.[1];
      const namespace = labels?.match(/(?:^|,)\s*namespace="([^"]*)"/)?.[1];
      const value = Number(rawValue);

      if (!pod || !namespace || !Number.isFinite(value)) {
        continue;
      }

      const key = `${namespace}/${pod}`;
      const entry = (target === "podNetCounters"
        ? podNetCounters[key] ?? (podNetCounters[key] = { rx: 0, tx: 0 })
        : podFsCounters[key] ?? (podFsCounters[key] = { writes: 0, reads: 0 })) as Record<string, number>;

      entry[counter] += value;
    }
  }

  return { podFsCounters, podNetCounters };
};

export type FetchKubeletSamples = (
  cluster: Cluster,
  nodeNames: string[],
) => Promise<KubeletSamples | undefined>;

const fetchKubeletSamplesInjectable = getInjectable({
  id: "fetch-kubelet-samples",

  instantiate: (di): FetchKubeletSamples => {
    const k8sRequest = di.inject(k8sRequestInjectable);
    const lensFetch = di.inject(lensFetchInjectable);
    const logger = di.inject(loggerInjectionToken);

    // The cAdvisor endpoint answers with Prometheus text, which the JSON
    // based k8sRequest cannot parse, hence a dedicated raw-text request.
    const fetchText = async (cluster: Cluster, pathnameAndQuery: string): Promise<string> => {
      const response = await lensFetch(`/${cluster.id}${pathnameAndQuery}`, {
        signal: withTimeout(30_000).signal,
      });

      if (response.status < 200 || response.status >= 300) {
        throw new Error(`Failed to get ${pathnameAndQuery} for clusterId=${cluster.id}: ${response.statusText}`);
      }

      return response.text();
    };

    return async (cluster, nodeNames) => {
      const samples: KubeletSamples = {
        nodeFs: {},
        nodeNet: {},
        podFs: {},
        podMemory: {},
        podFsCounters: {},
        podNetCounters: {},
      };

      const nodeResults = await Promise.allSettled(nodeNames.map(async nodeName => {
        const [summary, cadvisor] = await Promise.allSettled([
          k8sRequest(cluster, `/api/v1/nodes/${nodeName}/proxy/stats/summary`) as Promise<SummaryResponse>,
          fetchText(cluster, `/api/v1/nodes/${nodeName}/proxy/metrics/cadvisor`),
        ]);

        if (summary.status === "fulfilled") {
          const nodeStats = summary.value.node;
          const nodeFs = nodeStats?.fs;

          if (nodeStats?.network && Number.isFinite(nodeStats.network.rxBytes) && Number.isFinite(nodeStats.network.txBytes)) {
            samples.nodeNet[nodeName] = {
              rx: Number(nodeStats.network.rxBytes),
              tx: Number(nodeStats.network.txBytes),
            };
          }

          if (nodeFs && Number.isFinite(nodeFs.usedBytes)) {
            samples.nodeFs[nodeName] = {
              used: Number(nodeFs.usedBytes),
              capacity: Number.isFinite(nodeFs.capacityBytes) ? Number(nodeFs.capacityBytes) : undefined,
            };
          }

          for (const pod of summary.value.pods ?? []) {
            const name = pod.podRef?.name;
            const namespace = pod.podRef?.namespace;

            if (!name || !namespace) {
              continue;
            }

            const used = (pod.containers ?? []).reduce((sum, container) => (
              sum
              + (Number.isFinite(container.rootfs?.usedBytes) ? Number(container.rootfs?.usedBytes) : 0)
              + (Number.isFinite(container.logs?.usedBytes) ? Number(container.logs?.usedBytes) : 0)
            ), 0);

            samples.podFs[`${namespace}/${name}`] = used;

            /**
             * Working set is what the Prometheus provider derives from
             * container_memory_working_set_bytes; prefer the pod-level
             * aggregate, fall back to summing the containers.
             */
            const podLevelMemory = pod.memory?.workingSetBytes ?? pod.memory?.usageBytes;
            const workingSet = Number.isFinite(podLevelMemory)
              ? Number(podLevelMemory)
              : (pod.containers ?? []).reduce((sum, container) => {
                const value = container.memory?.workingSetBytes ?? container.memory?.usageBytes;

                return sum + (Number.isFinite(value) ? Number(value) : 0);
              }, 0);

            if (workingSet > 0) {
              samples.podMemory[nodeName] ??= {};
              samples.podMemory[nodeName][`${namespace}/${name}`] = workingSet;
            }
          }
        } else {
          logger.warn(`[METRICS-SERVER]: failed to fetch kubelet stats summary for node=${nodeName}`, { error: String(summary.reason) });
        }

        if (cadvisor.status === "fulfilled" && typeof cadvisor.value === "string") {
          const counters = parseCadvisorCounters(cadvisor.value);

          for (const [key, value] of Object.entries(counters.podFsCounters)) {
            const existing = samples.podFsCounters[key];

            samples.podFsCounters[key] = existing
              ? { writes: existing.writes + value.writes, reads: existing.reads + value.reads }
              : value;
          }

          for (const [key, value] of Object.entries(counters.podNetCounters)) {
            const existing = samples.podNetCounters[key];

            samples.podNetCounters[key] = existing
              ? { rx: existing.rx + value.rx, tx: existing.tx + value.tx }
              : value;
          }
        } else if (cadvisor.status === "rejected") {
          logger.warn(`[METRICS-SERVER]: failed to fetch cAdvisor metrics for node=${nodeName}`, { error: String(cadvisor.reason) });
        }
      }));

      const everythingFailed = nodeResults.every(result => result.status === "rejected");

      if (everythingFailed && nodeNames.length > 0) {
        return undefined;
      }

      return samples;
    };
  },
});

export default fetchKubeletSamplesInjectable;
