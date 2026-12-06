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
 *
 * Callers pass Prometheus-flavoured filters ("pods"/"nodes" options are RE2
 * regexes, e.g. ".*" or "my-app-[[:alnum:]]{9,}-[[:alnum:]]{5}") and label
 * selectors ("pod, namespace" or "container, namespace"). Filters are compiled
 * into JavaScript regular expressions (POSIX character classes are translated
 * first) and series labels are emitted in selector order, so that
 * `getItemMetrics`-style consumers keep matching on the first label value.
 *
 * Capacities (cpu/memory/pod capacity + allocatable, fsSize) are not part of
 * the Metrics Server API and are taken from the core "/api/v1/nodes" endpoint
 * instead, because the cluster overview charts need them as scale references.
 * Requests/limits are summed from core pod specs ("/api/v1/pods"), mirroring
 * what the Prometheus provider derives from kube-state-metrics. Pod spec
 * lists are only fetched when a query actually needs them (cluster/node
 * categories, or pod-category requests/limits queries) and are scoped to the
 * requested namespace when every relevant entry shares it.
 *
 * Metrics that no source can provide (fsUsage, network, pvc, ingress, ...)
 * resolve to empty series and the charts degrade gracefully. If every
 * attempted source fetch fails, the whole call throws; when only some fail,
 * the result is flagged as "degraded" so the route can surface it.
 */

const METRICS_API_PREFIX = "/apis/metrics.k8s.io/v1beta1";
const NODE_API_PREFIX = "/api/v1/nodes";
const PODS_API_PREFIX = "/api/v1/pods";

/** Upper bound for compiled filter complexity. */
const MAX_FILTER_LENGTH = 256;

export interface MetricsServerNodeUsage {
  metadata: { name: string };
  usage: { cpu?: string; memory?: string };
}

export interface MetricsServerPodUsage {
  metadata: { name: string; namespace?: string };
  containers?: Array<{ name?: string; usage?: { cpu?: string; memory?: string } }>;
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
      name?: string;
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

/**
 * JavaScript RegExp does not understand POSIX character classes, which the
 * Prometheus filters freely use ("[[:alnum:]]"). Translate the common ones
 * before compiling.
 */
const POSIX_CLASSES: Record<string, string> = {
  "[[:alnum:]]": "[a-zA-Z0-9]",
  "[[:alpha:]]": "[a-zA-Z]",
  "[[:digit:]]": "[0-9]",
  "[[:upper:]]": "[A-Z]",
  "[[:lower:]]": "[a-z]",
  "[[:xdigit:]]": "[0-9a-fA-F]",
  "[[:word:]]": "[a-zA-Z0-9_]",
  "[[:space:]]": "[\\s]",
  "[[:blank:]]": "[\\s]",
  "[[:punct:]]": "[\\x21-\\x2F\\x3A-\\x40\\x5B-\\x60\\x7B-\\x7E]",
};

const translatePosixClasses = (filter: string): string => (
  filter.replace(/\[\[:\w+:\]\]/g, matched => POSIX_CLASSES[matched] ?? matched)
);

/**
 * Compiles a Prometheus RE2 filter ("", ".*", "my-app-[[:alnum:]]{9,}-...",
 * or plain names joined by "|") into a matcher for exact full-string matches.
 * Pathological or unparseable filters match nothing instead of throwing.
 */
export function compilePrometheusFilter(filter: string | undefined): (value: string) => boolean {
  if (!filter) {
    return () => true;
  }

  if (filter.length > MAX_FILTER_LENGTH) {
    return () => false;
  }

  let compiled: RegExp;

  try {
    compiled = new RegExp(`^(?:${translatePosixClasses(filter)})$`);
  } catch {
    return () => false;
  }

  return value => compiled.test(value);
}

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

/**
 * Prometheus-style pod queries are grouped by the labels in `opts.selector`
 * ("pod, namespace" or "container, namespace"). Emitting series labels in
 * selector order keeps the first label value aligned with what
 * `getItemMetrics` compares against (pod name or container name).
 */
const SELECTOR_LABELS = ["pod", "container", "namespace"];

export const getSelectorLabels = (selector: string | undefined): string[] => {
  const labels = (selector ?? "pod, namespace")
    .split(",")
    .map(label => label.trim())
    .filter(label => SELECTOR_LABELS.includes(label));

  return labels.length > 0 ? labels : ["pod"];
};

interface SelectorValues {
  pod: string;
  namespace: string;
  container?: string;
}

export const buildMetric = (labels: string[], values: SelectorValues): Record<string, string> => {
  const metric: Record<string, string> = {};

  for (const label of labels) {
    metric[label] = label === "namespace"
      ? values.namespace
      : label === "container"
        ? values.container ?? ""
        : values.pod;
  }

  return metric;
};

export interface GetMetricsFromMetricsServerResult {
  data: MetricData[];

  /** True when some (but not all) source fetches failed. */
  degraded: boolean;
}

export type GetMetricsFromMetricsServer = (
  cluster: Cluster,
  entries: [string, Record<string, string>][],
  queryParams: Partial<Record<string, string>>,
) => Promise<GetMetricsFromMetricsServerResult>;

const getMetricsFromMetricsServerInjectable = getInjectable({
  id: "get-metrics-from-metrics-server",

  instantiate: (di): GetMetricsFromMetricsServer => {
    const k8sRequest = di.inject(k8sRequestInjectable);
    const logger = di.inject(loggerInjectionToken);

    return async (cluster, entries, queryParams) => {
      const endTimestamp = Number(queryParams.end) || Math.floor(Date.now() / 1000);

      const wantsNodeMetrics = entries.some(([, opts]) =>
        opts.category === "cluster" || opts.category === "nodes");
      const podRelevantEntries = entries.filter(([, opts]) =>
        opts.category === "pods" || opts.category === "cluster");
      const wantsPodMetrics = podRelevantEntries.length > 0;
      const wantsPodSpecs = wantsNodeMetrics || podRelevantEntries.some(([queryName]) =>
        queryName in POD_RESOURCE_QUERY_NAMES);

      // Pod usage/spec lists can be limited to a single namespace when every
      // pod-relevant entry is a "pods"-category request for that namespace.
      // Cluster/node categories need pods from every namespace.
      const podNamespaces = new Set(
        podRelevantEntries
          .map(([, opts]) => opts.namespace)
          .filter(Boolean) as string[],
      );
      const podFetchesCanBeScoped = !wantsNodeMetrics
        && podRelevantEntries.length > 0
        && podRelevantEntries.every(([, opts]) => opts.category === "pods")
        && podNamespaces.size === 1;
      const podsListPath = (prefix: string) => (
        podFetchesCanBeScoped
          ? `${prefix}/namespaces/${[...podNamespaces][0]}/pods`
          : `${prefix}/pods`
      );

      const [nodeMetrics, podMetrics, coreNodes, corePods] = await Promise.allSettled([
        wantsNodeMetrics
          ? k8sRequest(cluster, `${METRICS_API_PREFIX}/nodes`) as Promise<MetricsServerList<MetricsServerNodeUsage>>
          : Promise.resolve<MetricsServerList<MetricsServerNodeUsage>>({}),
        wantsPodMetrics
          ? k8sRequest(cluster, podsListPath(METRICS_API_PREFIX)) as Promise<MetricsServerList<MetricsServerPodUsage>>
          : Promise.resolve<MetricsServerList<MetricsServerPodUsage>>({}),
        wantsNodeMetrics
          ? k8sRequest(cluster, `${NODE_API_PREFIX}`) as Promise<MetricsServerList<CoreV1NodeObject>>
          : Promise.resolve<MetricsServerList<CoreV1NodeObject>>({}),
        wantsPodSpecs
          ? k8sRequest(cluster, podsListPath(PODS_API_PREFIX)) as Promise<MetricsServerList<CoreV1PodObject>>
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

      // Unwanted fetches always fulfil with an empty fallback, so a rejected
      // result means the source was actually attempted.
      const attemptedFetches = [nodeMetrics, podMetrics, coreNodes, corePods];
      const rejectedFetches = attemptedFetches.filter(result => result.status === "rejected");

      if (rejectedFetches.length === attemptedFetches.length && rejectedFetches.length > 0) {
        throw new Error(`Failed to fetch any metrics from the metrics-server for clusterId=${cluster.id}`);
      }

      const degraded = rejectedFetches.length > 0;

      const nodes = nodeMetrics.status === "fulfilled" ? nodeMetrics.value.items ?? [] : [];
      const pods = podMetrics.status === "fulfilled" ? podMetrics.value.items ?? [] : [];
      const nodeObjects = coreNodes.status === "fulfilled" ? coreNodes.value.items ?? [] : [];
      const podObjects = corePods.status === "fulfilled" ? corePods.value.items ?? [] : [];
      const podObjectsByNode = groupPodsByNode(podObjects);

      const data = entries.map(([queryName, opts]) => {
        const nodeFilter = compilePrometheusFilter(opts.nodes);
        const podFilter = compilePrometheusFilter(opts.pods);
        const inNamespace = (namespace: string | undefined): boolean => (
          !opts.namespace || namespace === opts.namespace
        );

        switch (opts.category) {
          case "cluster": {
            const relevantNodes = nodes.filter(node => nodeFilter(node.metadata.name));
            const relevantPods = pods
              .filter(pod => podFilter(pod.metadata.name) && inNamespace(pod.metadata.namespace));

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
                    .filter(nodeObject => nodeFilter(nodeObject.metadata.name))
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
                    .filter(podObject => nodeFilter(podObject.spec?.nodeName ?? ""))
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
                      .filter(node => nodeFilter(node.metadata.name))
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
                      .filter(nodeObject => nodeFilter(nodeObject.metadata.name))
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
                      .filter(nodeObject => nodeFilter(nodeObject.metadata.name))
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
                const labels = getSelectorLabels(opts.selector);
                const perContainer = labels.includes("container");

                return {
                  status: "success",
                  data: {
                    resultType: "matrix",
                    result: pods
                      .filter(pod => podFilter(pod.metadata.name) && inNamespace(pod.metadata.namespace))
                      .flatMap(pod => {
                        const namespace = pod.metadata.namespace ?? "";

                        if (!perContainer) {
                          return [{
                            metric: buildMetric(labels, { pod: pod.metadata.name, namespace }),
                            values: [[endTimestamp, String(sumContainersUsage(pod, key))] as [number, string]],
                          }];
                        }

                        return (pod.containers ?? []).map((container, index) => ({
                          metric: buildMetric(labels, {
                            pod: pod.metadata.name,
                            namespace,
                            container: container.name ?? `container-${index}`,
                          }),
                          values: [[endTimestamp, String(parseQuantity(container.usage?.[key]))] as [number, string]],
                        }));
                      }),
                  },
                };
              }
              case "cpuRequests":
              case "cpuLimits":
              case "memoryRequests":
              case "memoryLimits": {
                const section = POD_RESOURCE_QUERY_NAMES[queryName];
                const key = getPodResourceKey(queryName);
                const labels = getSelectorLabels(opts.selector);
                const perContainer = labels.includes("container");

                return {
                  status: "success",
                  data: {
                    resultType: "matrix",
                    result: podObjects
                      .filter(podObject => podFilter(podObject.metadata.name) && inNamespace(podObject.metadata.namespace))
                      .flatMap(podObject => {
                        const namespace = podObject.metadata.namespace ?? "";

                        if (!perContainer) {
                          return [{
                            metric: buildMetric(labels, { pod: podObject.metadata.name, namespace }),
                            values: [[endTimestamp, String(sumPodResourceValue(podObject, queryName))] as [number, string]],
                          }];
                        }

                        return (podObject.spec?.containers ?? []).map((container, index) => ({
                          metric: buildMetric(labels, {
                            pod: podObject.metadata.name,
                            namespace,
                            container: container.name ?? `container-${index}`,
                          }),
                          values: [[endTimestamp, String(parseQuantity(container.resources?.[section]?.[key]))] as [number, string]],
                        }));
                      }),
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

      return { data, degraded };
    };
  },
});

export default getMetricsFromMetricsServerInjectable;
