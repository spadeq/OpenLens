/**
 * Copyright (c) OpenLens Maintainers. All rights reserved.
 * Licensed under MIT License. See LICENSE in root directory for more information.
 */

import { getInjectable } from "@ogre-tools/injectable";
import { loggerInjectionToken } from "@openlens/logger";
import type { Cluster } from "../common/cluster/cluster";
import type { MetricData } from "../common/k8s-api/endpoints/metrics.api";
import k8sRequestInjectable from "./k8s-request.injectable";

/**
 * Fetches metrics from the Kubernetes Metrics Server
 * (https://github.com/kubernetes-sigs/metrics-server) and reshapes them into
 * the Prometheus range format ("MetricData") that the renderer already
 * understands, so no renderer changes are needed.
 *
 * The Metrics Server only exposes instantaneous values (no history), so each
 * series contains a single data point at the requested end timestamp.
 * Capacities (cpu/memory/pod capacity + allocatable, fsSize) are not part of
 * the Metrics Server API and are taken from the core "/api/v1/nodes" endpoint
 * instead, because the cluster overview charts need them as scale references.
 * Requests/limits are summed from core pod specs ("/api/v1/pods"), mirroring
 * what the Prometheus provider derives from kube-state-metrics.
 * Metrics that no source can provide (fsUsage, network, pvc, ingress, ...)
 * resolve to empty series and the charts degrade gracefully.
 */

const METRICS_API_PREFIX = "/apis/metrics.k8s.io/v1beta1";
const NODE_API_PREFIX = "/api/v1/nodes";
const PODS_API_PREFIX = "/api/v1/pods";

export interface MetricsServerNodeUsage {
  metadata: { name: string };
  usage: { cpu?: string; memory?: string };
}

export interface MetricsServerPodUsage {
  metadata: { name: string; namespace?: string };
  containers?: Array<{ usage?: { cpu?: string; memory?: string } }>;
}

/**
 * Minimal shape of a core-v1 Node object ("/api/v1/nodes"), used for the
 * capacity/allocatable values that the Metrics Server API does not carry.
 */
export interface CoreV1NodeObject {
  metadata: { name: string };
  status?: {
    capacity?: Record<string, string | undefined>;
    allocatable?: Record<string, string | undefined>;
  };
}

/**
 * Minimal shape of a core-v1 Pod object ("/api/v1/pods"), used to compute
 * resource requests/limits (the Metrics Server API does not carry them, but
 * the cluster overview pie charts require the requests values to render).
 */
export interface CoreV1PodObject {
  metadata: { name: string; namespace?: string };
  spec?: {
    nodeName?: string;
    containers?: Array<{
      resources?: {
        requests?: Record<string, string | undefined>;
        limits?: Record<string, string | undefined>;
      };
    }>;
  };
}

interface MetricsServerList<T> {
  items?: T[];
}

export function emptyMetricData(): MetricData {
  return {
    status: "success",
    data: {
      resultType: "matrix",
      result: [],
    },
  };
}

export function singlePointMetricData(
  metric: MetricData["data"]["result"][number]["metric"],
  value: number,
  timestamp: number,
): MetricData {
  return {
    status: "success",
    data: {
      resultType: "matrix",
      result: [{
        metric,
        values: [[timestamp, String(value)]],
      }],
    },
  };
}

/**
 * Parses a Kubernetes quantity string ("250m", "1Ki", "42", ...) into a plain
 * number. Unknown suffixes are treated as raw values.
 */
export function parseQuantity(quantity: string | undefined): number {
  if (!quantity) {
    return 0;
  }

  const match = /^([-+]?[0-9.]+)(.*)$/.exec(quantity.trim());

  if (!match) {
    return 0;
  }

  const [, rawNumber, suffix] = match;

  const multipliers: Record<string, number> = {
    "n": 1e-9,
    "u": 1e-6,
    "m": 1e-3,
    "k": 1e3,
    "M": 1e6,
    "G": 1e9,
    "T": 1e12,
    "P": 1e15,
    "E": 1e18,
    "Ki": 2 ** 10,
    "Mi": 2 ** 20,
    "Gi": 2 ** 30,
    "Ti": 2 ** 40,
    "Pi": 2 ** 50,
    "Ei": 2 ** 60,
  };

  return Number(rawNumber) * (multipliers[suffix] ?? 1);
}

const splitNames = (names: string | undefined): string[] | undefined => (
  names
    ? names.split("|").filter(name => name.length > 0)
    : undefined
);

const matchesName = (name: string, filter: string[] | undefined): boolean => (
  !filter || filter.includes(name)
);

const sumContainersUsage = (pod: MetricsServerPodUsage, key: "cpu" | "memory"): number => (
  (pod.containers ?? []).reduce((sum, container) => sum + parseQuantity(container.usage?.[key]), 0)
);

/**
 * Query names that can be derived from core-v1 Node status, mapped to
 * [section, resource] pairs of the node status object.
 */
const NODE_RESOURCE_QUERY_NAMES: Record<string, ["capacity" | "allocatable", string]> = {
  cpuCapacity: ["capacity", "cpu"],
  memoryCapacity: ["capacity", "memory"],
  podCapacity: ["capacity", "pods"],
  fsSize: ["capacity", "ephemeral-storage"],
  cpuAllocatableCapacity: ["allocatable", "cpu"],
  memoryAllocatableCapacity: ["allocatable", "memory"],
  podAllocatableCapacity: ["allocatable", "pods"],
};

const getNodeResourceValue = (node: CoreV1NodeObject, queryName: string): number => {
  const [section, resource] = NODE_RESOURCE_QUERY_NAMES[queryName];

  return parseQuantity(node.status?.[section]?.[resource]);
};

/**
 * Query names derived from core pod specs, mapped to
 * [requests | limits, resource] pairs of the container resources object.
 */
const POD_RESOURCE_QUERY_NAMES: Record<string, "requests" | "limits"> = {
  cpuRequests: "requests",
  cpuLimits: "limits",
  memoryRequests: "requests",
  memoryLimits: "limits",
};

const getPodResourceKey = (queryName: string): "cpu" | "memory" => (
  queryName.startsWith("cpu") ? "cpu" : "memory"
);

const sumPodResourceValue = (pod: CoreV1PodObject, queryName: string): number => {
  const section = POD_RESOURCE_QUERY_NAMES[queryName];
  const key = getPodResourceKey(queryName);

  return (pod.spec?.containers ?? []).reduce(
    (sum, container) => sum + parseQuantity(container.resources?.[section]?.[key]),
    0,
  );
};

/**
 * Groups pods by scheduling node (empty string for unscheduled pods, e.g.
 * pending DaemonSet pods).
 */
const groupPodsByNode = (pods: CoreV1PodObject[]): Map<string, CoreV1PodObject[]> => {
  const byNode = new Map<string, CoreV1PodObject[]>();

  for (const pod of pods) {
    const nodeName = pod.spec?.nodeName ?? "";

    byNode.set(nodeName, [...(byNode.get(nodeName) ?? []), pod]);
  }

  return byNode;
};

const sumPodsResourceValue = (pods: CoreV1PodObject[], queryName: string): number => (
  pods.reduce((sum, pod) => sum + sumPodResourceValue(pod, queryName), 0)
);

export type GetMetricsFromMetricsServer = (
  cluster: Cluster,
  entries: [string, Record<string, string>][],
  queryParams: Partial<Record<string, string>>,
) => Promise<MetricData[]>;

const getMetricsFromMetricsServerInjectable = getInjectable({
  id: "get-metrics-from-metrics-server",

  instantiate: (di): GetMetricsFromMetricsServer => {
    const k8sRequest = di.inject(k8sRequestInjectable);
    const logger = di.inject(loggerInjectionToken);

    return async (cluster, entries, queryParams) => {
      const endTimestamp = Number(queryParams.end) || Math.floor(Date.now() / 1000);

      const wantsNodeMetrics = entries.some(([, opts]) =>
        opts.category === "cluster" || opts.category === "nodes");
      const wantsPodMetrics = entries.some(([, opts]) =>
        opts.category === "pods" || opts.category === "cluster");
      const wantsPodSpecs = wantsNodeMetrics || wantsPodMetrics;

      const [nodeMetrics, podMetrics, coreNodes, corePods] = await Promise.allSettled([
        wantsNodeMetrics
          ? k8sRequest(cluster, `${METRICS_API_PREFIX}/nodes`, { timeout: 0 }) as Promise<MetricsServerList<MetricsServerNodeUsage>>
          : Promise.resolve<MetricsServerList<MetricsServerNodeUsage>>({}),
        wantsPodMetrics
          ? k8sRequest(cluster, `${METRICS_API_PREFIX}/pods`, { timeout: 0 }) as Promise<MetricsServerList<MetricsServerPodUsage>>
          : Promise.resolve<MetricsServerList<MetricsServerPodUsage>>({}),
        wantsNodeMetrics
          ? k8sRequest(cluster, `${NODE_API_PREFIX}`, { timeout: 0 }) as Promise<MetricsServerList<CoreV1NodeObject>>
          : Promise.resolve<MetricsServerList<CoreV1NodeObject>>({}),
        wantsPodSpecs
          ? k8sRequest(cluster, `${PODS_API_PREFIX}`, { timeout: 0 }) as Promise<MetricsServerList<CoreV1PodObject>>
          : Promise.resolve<MetricsServerList<CoreV1PodObject>>({}),
      ]);

      if (nodeMetrics.status === "rejected") {
        logger.warn(`[METRICS-SERVER]: failed to fetch node metrics for clusterId=${cluster.id}`, { error: String(nodeMetrics.reason) });
      }

      if (podMetrics.status === "rejected") {
        logger.warn(`[METRICS-SERVER]: failed to fetch pod metrics for clusterId=${cluster.id}`, { error: String(podMetrics.reason) });
      }

      if (coreNodes.status === "rejected") {
        logger.warn(`[METRICS-SERVER]: failed to fetch core node objects for clusterId=${cluster.id}`, { error: String(coreNodes.reason) });
      }

      if (corePods.status === "rejected") {
        logger.warn(`[METRICS-SERVER]: failed to fetch core pod objects for clusterId=${cluster.id}`, { error: String(corePods.reason) });
      }

      const nodes = nodeMetrics.status === "fulfilled" ? nodeMetrics.value.items ?? [] : [];
      const pods = podMetrics.status === "fulfilled" ? podMetrics.value.items ?? [] : [];
      const nodeObjects = coreNodes.status === "fulfilled" ? coreNodes.value.items ?? [] : [];
      const podObjects = corePods.status === "fulfilled" ? corePods.value.items ?? [] : [];
      const podObjectsByNode = groupPodsByNode(podObjects);

      return entries.map(([queryName, opts]) => {
        const nodeFilter = splitNames(opts.nodes);
        const podFilter = splitNames(opts.pods);

        switch (opts.category) {
          case "cluster": {
            const relevantNodes = nodes.filter(node => matchesName(node.metadata.name, nodeFilter));
            const relevantPods = pods.filter(pod => matchesName(pod.metadata.name, podFilter));

            switch (queryName) {
              case "memoryUsage":
              case "cpuUsage": {
                const key = queryName === "memoryUsage" ? "memory" : "cpu" as const;

                return singlePointMetricData(
                  {},
                  relevantNodes.reduce((sum, node) => sum + parseQuantity(node.usage?.[key]), 0),
                  endTimestamp,
                );
              }
              case "workloadMemoryUsage":
                return singlePointMetricData(
                  {},
                  relevantPods.reduce((sum, pod) => sum + sumContainersUsage(pod, "memory"), 0),
                  endTimestamp,
                );
              case "podUsage":
                return singlePointMetricData({}, relevantPods.length, endTimestamp);
              case "cpuCapacity":
              case "memoryCapacity":
              case "podCapacity":
              case "fsSize":
              case "cpuAllocatableCapacity":
              case "memoryAllocatableCapacity":
              case "podAllocatableCapacity":
                return singlePointMetricData(
                  {},
                  nodeObjects
                    .filter(nodeObject => matchesName(nodeObject.metadata.name, nodeFilter))
                    .reduce((sum, nodeObject) => sum + getNodeResourceValue(nodeObject, queryName), 0),
                  endTimestamp,
                );
              case "cpuRequests":
              case "cpuLimits":
              case "memoryRequests":
              case "memoryLimits":
                return singlePointMetricData(
                  {},
                  podObjects
                    .filter(podObject => matchesName(podObject.spec?.nodeName ?? "", nodeFilter))
                    .reduce((sum, podObject) => sum + sumPodResourceValue(podObject, queryName), 0),
                  endTimestamp,
                );
              default:
                return emptyMetricData();
            }
          }

          case "nodes": {
            switch (queryName) {
              case "memoryUsage":
              case "cpuUsage": {
                const key = queryName === "memoryUsage" ? "memory" : "cpu" as const;

                return {
                  status: "success",
                  data: {
                    resultType: "matrix",
                    result: nodes
                      .filter(node => matchesName(node.metadata.name, nodeFilter))
                      .map(node => ({
                        metric: { instance: node.metadata.name },
                        values: [[endTimestamp, String(parseQuantity(node.usage?.[key]))] as [number, string]],
                      })),
                  },
                };
              }
              case "cpuCapacity":
              case "memoryCapacity":
              case "podCapacity":
              case "fsSize":
              case "cpuAllocatableCapacity":
              case "memoryAllocatableCapacity":
              case "podAllocatableCapacity":
                return {
                  status: "success",
                  data: {
                    resultType: "matrix",
                    result: nodeObjects
                      .filter(nodeObject => matchesName(nodeObject.metadata.name, nodeFilter))
                      .map(nodeObject => ({
                        metric: { instance: nodeObject.metadata.name },
                        values: [[endTimestamp, String(getNodeResourceValue(nodeObject, queryName))] as [number, string]],
                      })),
                  },
                };
              case "cpuRequests":
              case "cpuLimits":
              case "memoryRequests":
              case "memoryLimits":
                return {
                  status: "success",
                  data: {
                    resultType: "matrix",
                    result: nodeObjects
                      .filter(nodeObject => matchesName(nodeObject.metadata.name, nodeFilter))
                      .map(nodeObject => ({
                        metric: { instance: nodeObject.metadata.name },
                        values: [[endTimestamp, String(sumPodsResourceValue(podObjectsByNode.get(nodeObject.metadata.name) ?? [], queryName))] as [number, string]],
                      })),
                  },
                };
              default:
                return emptyMetricData();
            }
          }

          case "pods": {
            switch (queryName) {
              case "memoryUsage":
              case "cpuUsage": {
                const key = queryName === "memoryUsage" ? "memory" : "cpu" as const;

                return {
                  status: "success",
                  data: {
                    resultType: "matrix",
                    result: pods
                      .filter(pod => matchesName(pod.metadata.name, podFilter))
                      .filter(pod => !opts.namespace || pod.metadata.namespace === opts.namespace)
                      .map(pod => ({
                        metric: {
                          pod: pod.metadata.name,
                          kubernetes_namespace: pod.metadata.namespace ?? "",
                        },
                        values: [[endTimestamp, String(sumContainersUsage(pod, key))] as [number, string]],
                      })),
                  },
                };
              }
              default:
                return emptyMetricData();
            }
          }

          default:
            return emptyMetricData();
        }
      });
    };
  },
});

export default getMetricsFromMetricsServerInjectable;
