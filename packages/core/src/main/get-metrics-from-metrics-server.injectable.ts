/**
 * Copyright (c) OpenLens Maintainers. All rights reserved.
 * Licensed under MIT License. See LICENSE in root directory for more information.
 */

import { getInjectable } from "@ogre-tools/injectable";
import { loggerInjectionToken } from "@openlens/logger";
import type { Cluster } from "../common/cluster/cluster";
import fetchKubeletSamplesInjectable from "./metrics-server-kubelet-samples.injectable";
import type { MetricData } from "../common/k8s-api/endpoints/metrics.api";
import k8sRequestInjectable from "./k8s-request.injectable";
import metricsServerHistoryInjectable from "./metrics-server-history.injectable";
import type { MetricsServerSnapshot, MetricsServerPodScope } from "./metrics-server-history.injectable";

/**
 * Fetches metrics from the Kubernetes Metrics Server
 * (https://github.com/kubernetes-sigs/metrics-server) and reshapes them into
 * the Prometheus range format ("MetricData") that the renderer already
 * understands, so no renderer changes are needed.
 *
 * The Metrics Server only exposes instantaneous values (no history). To
 * still render curves, every fetch is recorded as a timestamped snapshot in
 * a per-cluster history (metrics-server-history.injectable.ts) that is
 * persisted to a local SQLite database, and range queries are answered by
 * stitching the recorded snapshots into series. A background sampler
 * (metrics-server-sampler.injectable.ts) records a snapshot every minute for
 * connected clusters using this provider, so history keeps accumulating even
 * when no metrics page is open. The freshest fetch is always part of the
 * answer, so with an empty history the behaviour degrades to a single data
 * point.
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

export const METRICS_API_PREFIX = "/apis/metrics.k8s.io/v1beta1";
export const NODE_API_PREFIX = "/api/v1/nodes";
export const PODS_API_PREFIX = "/api/v1/pods";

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

export interface MetricsServerList<T> {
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

/**
 * Filters and helpers shared by all per-snapshot computations. Everything is
 * derived from the entry options once, then reused for every snapshot.
 */
export interface QueryContext {
  nodeFilter: (value: string) => boolean;
  podFilter: (value: string) => boolean;
  inNamespace: (namespace: string | undefined) => boolean;
  selectorLabels: string[];
  perContainer: boolean;
}

const buildQueryContext = (opts: Record<string, string>): QueryContext => ({
  nodeFilter: compilePrometheusFilter(opts.nodes),
  podFilter: compilePrometheusFilter(opts.pods),
  inNamespace: namespace => !opts.namespace || namespace === opts.namespace,
  selectorLabels: getSelectorLabels(opts.selector),
  perContainer: getSelectorLabels(opts.selector).includes("container"),
});

const filterPods = <T extends { metadata: { name: string; namespace?: string } }>(
  pods: T[],
  context: QueryContext,
): T[] => (
  pods.filter(pod => context.podFilter(pod.metadata.name) && context.inNamespace(pod.metadata.namespace))
);

const filterNodes = <T extends { metadata: { name: string } }>(
  nodes: T[],
  context: QueryContext,
): T[] => (
  nodes.filter(node => context.nodeFilter(node.metadata.name))
);

/**
 * Computes the cluster-wide scalar for a query from a single snapshot
 * (category "cluster").
 */
export function computeClusterValueAt(
  snapshot: Pick<MetricsServerSnapshot, "nodes" | "pods" | "coreNodes" | "corePods" | "nodeFs">,
  queryName: string,
  context: QueryContext,
): number {
  const relevantNodes = filterNodes(snapshot.nodes, context);
  const relevantPods = filterPods(snapshot.pods, context);

  switch (queryName) {
    case "memoryUsage":
    case "cpuUsage": {
      const key = queryName === "memoryUsage" ? "memory" : "cpu" as const;

      return relevantNodes.reduce((sum, node) => sum + parseQuantity(node.usage?.[key]), 0);
    }
    case "workloadMemoryUsage":
      return relevantPods.reduce((sum, pod) => sum + sumContainersUsage(pod, "memory"), 0);
    case "podUsage":
      return relevantPods.length;
    case "cpuCapacity":
    case "memoryCapacity":
    case "podCapacity":
    case "fsSize":
    case "cpuAllocatableCapacity":
    case "memoryAllocatableCapacity":
    case "podAllocatableCapacity":
      return filterNodes(snapshot.coreNodes, context)
        .reduce((sum, nodeObject) => sum + getNodeResourceValue(nodeObject, queryName), 0);
    case "fsUsage":
      return Object.entries(snapshot.nodeFs ?? {})
        .filter(([nodeName]) => context.nodeFilter(nodeName))
        .reduce((sum, [, fs]) => sum + fs.used, 0);
    case "cpuRequests":
    case "cpuLimits":
    case "memoryRequests":
    case "memoryLimits":
      return snapshot.corePods
        .filter(podObject => context.nodeFilter(podObject.spec?.nodeName ?? ""))
        .reduce((sum, podObject) => sum + sumPodResourceValue(podObject, queryName), 0);
    default:
      return 0;
  }
}

export interface SeriesPoint {
  metric: Record<string, string>;
  value: number;
}

/**
 * Computes the per-node series for a query from a single snapshot
 * (category "nodes").
 */
export function computeNodeSeriesAt(
  snapshot: Pick<MetricsServerSnapshot, "nodes" | "coreNodes" | "corePods" | "nodeFs" | "podMemory">,
  queryName: string,
  context: QueryContext,
): SeriesPoint[] {
  switch (queryName) {
    case "memoryUsage":
    case "cpuUsage": {
      const key = queryName === "memoryUsage" ? "memory" : "cpu" as const;

      return filterNodes(snapshot.nodes, context).map(node => ({
        metric: { instance: node.metadata.name },
        value: parseQuantity(node.usage?.[key]),
      }));
    }
    case "workloadMemoryUsage":
      /**
       * Workload memory per node: the sum of the pod working sets the kubelet
       * reports for that node (the Metrics Server pod list does not carry node
       * attribution). Older snapshots without kubelet sampling resolve to 0.
       */
      return filterNodes(snapshot.coreNodes, context).map(nodeObject => ({
        metric: { instance: nodeObject.metadata.name },
        value: Object.values(snapshot.podMemory?.[nodeObject.metadata.name] ?? {}).reduce((sum, value) => sum + value, 0),
      }));
    case "cpuCapacity":
    case "memoryCapacity":
    case "podCapacity":
    case "fsSize":
    case "cpuAllocatableCapacity":
    case "memoryAllocatableCapacity":
    case "podAllocatableCapacity":
      return filterNodes(snapshot.coreNodes, context).map(nodeObject => ({
        metric: { instance: nodeObject.metadata.name },
        value: getNodeResourceValue(nodeObject, queryName),
      }));
    case "fsUsage":
      return Object.entries(snapshot.nodeFs ?? {})
        .filter(([nodeName]) => context.nodeFilter(nodeName))
        .map(([nodeName, fs]) => ({
          metric: { instance: nodeName },
          value: fs.used,
        }));
    case "cpuRequests":
    case "cpuLimits":
    case "memoryRequests":
    case "memoryLimits":
      return filterNodes(snapshot.coreNodes, context).map(nodeObject => ({
        metric: { instance: nodeObject.metadata.name },
        value: snapshot.corePods
          .filter(podObject => (podObject.spec?.nodeName ?? "") === nodeObject.metadata.name)
          .reduce((sum, podObject) => sum + sumPodResourceValue(podObject, queryName), 0),
      }));
    default:
      return [];
  }
}

/**
 * Computes the per-pod (optionally per-container) series for a query from a
 * single snapshot (category "pods").
 */
export function computePodsSeriesAt(
  snapshot: Pick<MetricsServerSnapshot, "pods" | "corePods" | "podFs">,
  queryName: string,
  context: QueryContext,
): SeriesPoint[] {
  switch (queryName) {
    case "memoryUsage":
    case "cpuUsage": {
      const key = queryName === "memoryUsage" ? "memory" : "cpu" as const;

      return filterPods(snapshot.pods, context).flatMap(pod => {
        const namespace = pod.metadata.namespace ?? "";

        if (!context.perContainer) {
          return [{
            metric: buildMetric(context.selectorLabels, { pod: pod.metadata.name, namespace }),
            value: sumContainersUsage(pod, key),
          }];
        }

        return (pod.containers ?? []).map((container, index) => ({
          metric: buildMetric(context.selectorLabels, {
            pod: pod.metadata.name,
            namespace,
            container: container.name ?? `container-${index}`,
          }),
          value: parseQuantity(container.usage?.[key]),
        }));
      });
    }
    case "fsUsage": {
      const podFs = snapshot.podFs ?? {};

      return filterPods(snapshot.pods, context).map(pod => {
        const namespace = pod.metadata.namespace ?? "";

        return {
          metric: buildMetric(context.selectorLabels, { pod: pod.metadata.name, namespace }),
          value: podFs[`${namespace}/${pod.metadata.name}`] ?? 0,
        };
      });
    }
    case "cpuRequests":
    case "cpuLimits":
    case "memoryRequests":
    case "memoryLimits": {
      return filterPods(snapshot.corePods, context).flatMap(podObject => {
        const namespace = podObject.metadata.namespace ?? "";

        if (!context.perContainer) {
          return [{
            metric: buildMetric(context.selectorLabels, { pod: podObject.metadata.name, namespace }),
            value: sumPodResourceValue(podObject, queryName),
          }];
        }

        return (podObject.spec?.containers ?? []).map((container, index) => ({
          metric: buildMetric(context.selectorLabels, {
            pod: podObject.metadata.name,
            namespace,
            container: container.name ?? `container-${index}`,
          }),
          value: parseQuantity(container.resources?.[POD_RESOURCE_QUERY_NAMES[queryName]]?.[getPodResourceKey(queryName)]),
        }));
      });
    }
    default:
      return [];
  }
}

/**
 * Computes the per-pod transfer *rate* series (bytes/second) for a rate query
 * from a pair of consecutive snapshots, using the delta of the cumulative
 * cAdvisor counters (the Prometheus rate() equivalent).
 */
export function computePodRateSeriesAt(
  previous: MetricsServerSnapshot,
  current: MetricsServerSnapshot,
  queryName: string,
  context: QueryContext,
): SeriesPoint[] {
  const counter = POD_RATE_COUNTERS[queryName];

  if (!counter) {
    return [];
  }

  const previousCounters = previous[counter.source] ?? {};
  const currentCounters = current[counter.source] ?? {};
  const deltaTime = current.timestamp - previous.timestamp;

  if (deltaTime <= 0) {
    return [];
  }

  return Object.entries(currentCounters).flatMap(([key, values]) => {
    const previousValues = previousCounters[key];

    if (!previousValues) {
      return [];
    }

    const separatorIndex = key.indexOf("/");
    const namespace = key.slice(0, separatorIndex);
    const podName = key.slice(separatorIndex + 1);

    if (!context.podFilter(podName) || !context.inNamespace(namespace)) {
      return [];
    }

    return [{
      metric: buildMetric(context.selectorLabels, { pod: podName, namespace }),
      value: Math.max(0, (values as Record<string, number>)[counter.key] - (previousValues as Record<string, number>)[counter.key]) / deltaTime,
    }];
  });
}

export interface GetMetricsFromMetricsServerResult {
  data: MetricData[];

  /** True when some (but not all) source fetches failed. */
  degraded: boolean;
}

/**
 * Cumulative kubelet/cAdvisor counters backing the per-pod rate metrics. A
 * rate is the delta of the counter between two consecutive snapshots divided
 * by their timestamp difference (what a Prometheus rate() would compute).
 */
export const POD_RATE_COUNTERS: Record<string, { source: "podNetCounters" | "podFsCounters"; key: "rx" | "tx" | "writes" | "reads" }> = {
  networkReceive: { source: "podNetCounters", key: "rx" },
  networkTransmit: { source: "podNetCounters", key: "tx" },
  fsWrites: { source: "podFsCounters", key: "writes" },
  fsReads: { source: "podFsCounters", key: "reads" },
};

/**
 * Prometheus query_range returns samples aligned to the step grid (every 60
 * seconds, anchored at minute boundaries). The renderer's normalizeMetrics()
 * fills gaps by injecting a zero value at every exact minute that has no
 * matching point, so series whose points fall off the grid (our sampler
 * timestamps are arbitrary seconds) get interleaved with zeros and render as
 * sparse spikes instead of a line.
 *
 * Therefore: bucket every point into its step-sized slot (keeping the latest
 * value within the slot - gauge semantics, like Prometheus), and bridge the
 * remaining interior gaps by carrying the last known value forward (the
 * cluster keeps running while the app is closed, so a flat bridge is closer
 * to reality than a hole).
 */
export function alignSeriesToGrid(values: [number, string][], stepSeconds: number): [number, string][] {
  const byBucket = new Map<number, string>();

  for (const [timestamp, value] of values) {
    byBucket.set(Math.floor(timestamp / stepSeconds) * stepSeconds, value);
  }

  const sorted = [...byBucket.entries()].sort(([a], [b]) => a - b);
  const aligned: [number, string][] = [];

  for (const [index, [bucket, value]] of sorted.entries()) {
    aligned.push([bucket, value]);

    const nextBucket = sorted[index + 1]?.[0];

    for (let gap = bucket + stepSeconds; nextBucket !== undefined && gap < nextBucket; gap += stepSeconds) {
      aligned.push([gap, value]);
    }
  }

  return aligned;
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
    const history = di.inject(metricsServerHistoryInjectable);
    const logger = di.inject(loggerInjectionToken);
    const fetchKubeletSamples = di.inject(fetchKubeletSamplesInjectable);

    return async (cluster, entries, queryParams) => {
      const endTimestamp = Number(queryParams.end) || Math.floor(Date.now() / 1000);
      // The renderer asks for a one hour window by default.
      const startTimestamp = Number(queryParams.start) || endTimestamp - 60 * 60;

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
      const podScope: MetricsServerPodScope = podFetchesCanBeScoped
        ? [...podNamespaces][0]
        : "all";
      // The metrics-server API lists pods at ".../pods" (optionally under
      // "namespaces/{ns}"), while the core API path already IS the pods
      // segment ("/api/v1/pods") and must not get another "/pods" appended.
      const metricsPodsListPath = podFetchesCanBeScoped
        ? `${METRICS_API_PREFIX}/namespaces/${podScope}/pods`
        : `${METRICS_API_PREFIX}/pods`;
      const corePodsListPath = podFetchesCanBeScoped
        ? `/api/v1/namespaces/${podScope}/pods`
        : PODS_API_PREFIX;

      const [nodeMetrics, podMetrics, coreNodes, corePods] = await Promise.allSettled([
        wantsNodeMetrics
          ? k8sRequest(cluster, `${METRICS_API_PREFIX}/nodes`) as Promise<MetricsServerList<MetricsServerNodeUsage>>
          : Promise.resolve<MetricsServerList<MetricsServerNodeUsage>>({}),
        wantsPodMetrics
          ? k8sRequest(cluster, metricsPodsListPath) as Promise<MetricsServerList<MetricsServerPodUsage>>
          : Promise.resolve<MetricsServerList<MetricsServerPodUsage>>({}),
        wantsNodeMetrics
          ? k8sRequest(cluster, `${NODE_API_PREFIX}`) as Promise<MetricsServerList<CoreV1NodeObject>>
          : Promise.resolve<MetricsServerList<CoreV1NodeObject>>({}),
        wantsPodSpecs
          ? k8sRequest(cluster, corePodsListPath) as Promise<MetricsServerList<CoreV1PodObject>>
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

      // Kubelet/cAdvisor samples for the metric families the Metrics Server
      // does not expose (fs usage, network/fs transfer counters). Auxiliary:
      // failure only leaves the corresponding series empty.
      const priorSnapshots = history.getInRange(cluster.id, endTimestamp - 300, endTimestamp, podScope);
      const lastPriorSnapshot = priorSnapshots[priorSnapshots.length - 1];
      const nodeNameOf = (nodeObject?: CoreV1NodeObject): string => nodeObject?.metadata?.name ?? "";
      const nodeNameSet = new Set<string>([
        ...(coreNodes.status === "fulfilled" ? coreNodes.value.items ?? [] : []),
        ...(lastPriorSnapshot?.coreNodes ?? []),
      ].map(nodeNameOf).filter(Boolean));

      // Pods-only requests do not fetch core nodes; fall back to the node
      // each pod is scheduled on so kubelet samples still cover pod-level
      // queries (cAdvisor counters are per node and include all its pods).
      for (const podObject of [
        ...(corePods.status === "fulfilled" ? corePods.value.items ?? [] : []),
        ...(lastPriorSnapshot?.corePods ?? []),
      ]) {
        const scheduledNode = podObject?.spec?.nodeName ?? "";

        if (scheduledNode) {
          nodeNameSet.add(scheduledNode);
        }
      }

      if (nodeNameSet.size === 0 && (wantsNodeMetrics || wantsPodMetrics)) {
        try {
          const nodesFallback = await k8sRequest(cluster, NODE_API_PREFIX) as MetricsServerList<CoreV1NodeObject>;

          for (const nodeObject of nodesFallback.items ?? []) {
            const name = nodeNameOf(nodeObject);

            if (name) {
              nodeNameSet.add(name);
            }
          }
        } catch (error) {
          logger.warn(`[METRICS-SERVER]: failed to fetch node names for kubelet samples, clusterId=${cluster.id}`, { error: String(error) });
        }
      }

      const nodeNames = [...nodeNameSet];

      const kubeletSamples = await fetchKubeletSamples(cluster, nodeNames);

      // Record the freshest snapshot so later range queries can draw the
      // curve leading up to it.
      history.record(cluster.id, {
        nodes: nodeMetrics.status === "fulfilled" ? nodeMetrics.value.items ?? [] : [],
        pods: podMetrics.status === "fulfilled" ? podMetrics.value.items ?? [] : [],
        coreNodes: coreNodes.status === "fulfilled" ? coreNodes.value.items ?? [] : [],
        corePods: corePods.status === "fulfilled" ? corePods.value.items ?? [] : [],
        podScope,
        ...(kubeletSamples ?? {}),
      }, endTimestamp);

      const snapshots = history.getInRange(cluster.id, startTimestamp, endTimestamp, podScope);

      const stepSeconds = Math.max(1, Number(queryParams.step) || 60);

      const data = entries.map(([queryName, opts]) => {
        const context = buildQueryContext(opts);

        switch (opts.category) {
          case "cluster": {
            const values = alignSeriesToGrid(snapshots.map(snapshot => (
              [snapshot.timestamp, String(computeClusterValueAt(snapshot, queryName, context))] as [number, string]
            )), stepSeconds);

            return {
              status: "success",
              data: {
                resultType: "matrix",
                result: values.length > 0
                  ? [{ metric: {}, values }]
                  : [],
              },
            };
          }

          case "nodes": {
            // Merge per-node series from every snapshot into one series per node.
            const seriesByKey = new Map<string, { metric: Record<string, string>; values: [number, string][] }>();

            for (const snapshot of snapshots) {
              for (const { metric, value } of computeNodeSeriesAt(snapshot, queryName, context)) {
                const key = JSON.stringify(metric);
                const series = seriesByKey.get(key) ?? seriesByKey.set(key, { metric, values: [] }).get(key)!;

                series.values.push([snapshot.timestamp, String(value)]);
              }
            }

            return {
              status: "success",
              data: {
                resultType: "matrix",
                result: [...seriesByKey.values()].map(series => ({
                  ...series,
                  values: alignSeriesToGrid(series.values, stepSeconds),
                })),
              },
            };
          }

          case "pods": {
            const seriesByKey = new Map<string, { metric: Record<string, string>; values: [number, string][] }>();

            // Transfer-rate metrics are deltas of cumulative counters between
            // consecutive snapshots; every other metric is instantaneous per
            // snapshot.
            const isRateMetric = queryName in POD_RATE_COUNTERS;
            const computeSeriesAt = isRateMetric
              ? (index: number) => computePodRateSeriesAt(snapshots[index - 1], snapshots[index], queryName, context)
              : (index: number) => computePodsSeriesAt(snapshots[index], queryName, context);

            for (let index = isRateMetric ? 1 : 0; index < snapshots.length; index++) {
              for (const { metric, value } of computeSeriesAt(index)) {
                const key = JSON.stringify(metric);
                const series = seriesByKey.get(key) ?? seriesByKey.set(key, { metric, values: [] }).get(key)!;

                series.values.push([snapshots[index].timestamp, String(value)]);
              }
            }

            return {
              status: "success",
              data: {
                resultType: "matrix",
                result: [...seriesByKey.values()].map(series => ({
                  ...series,
                  values: alignSeriesToGrid(series.values, stepSeconds),
                })),
              },
            };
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
