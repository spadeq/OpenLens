/**
 * Copyright (c) OpenLens Maintainers. All rights reserved.
 * Licensed under MIT License. See LICENSE in root directory for more information.
 */

import {
  alignSeriesToGrid,
  buildMetric,
  compilePrometheusFilter,
  computeClusterValueAt,
  computeNodeSeriesAt,
  computePodRateSeriesAt,
  computePodsSeriesAt,
  emptyMetricData,
  getSelectorLabels,
  parseQuantity,
  singlePointMetricData,
} from "../get-metrics-from-metrics-server.injectable";
import { parseCadvisorCounters } from "../metrics-server-kubelet-samples.injectable";
import { createContainer } from "@ogre-tools/injectable";
import metricsServerHistoryInjectable from "../metrics-server-history.injectable";
import directoryForUserDataInjectable from "../../common/app-paths/directory-for-user-data/directory-for-user-data.injectable";
import joinPathsInjectable from "../../common/path/join-paths.injectable";
import type { MetricsServerHistory, MetricsServerSnapshot } from "../metrics-server-history.injectable";
import type { QueryContext, CoreV1PodObject } from "../get-metrics-from-metrics-server.injectable";
import fs from "fs";
import os from "os";
import path from "path";

const testQueryContext = (overrides: Partial<QueryContext> = {}): QueryContext => ({
  nodeFilter: compilePrometheusFilter(undefined),
  podFilter: compilePrometheusFilter(undefined),
  inNamespace: () => true,
  selectorLabels: getSelectorLabels("pod, namespace"),
  perContainer: false,
  ...overrides,
});

describe("parseQuantity", () => {
  test("parses plain numbers", () => {
    expect(parseQuantity("42")).toBe(42);
    expect(parseQuantity("0")).toBe(0);
    expect(parseQuantity("1.5")).toBe(1.5);
  });

  test("parses cpu fractional values", () => {
    expect(parseQuantity("250m")).toBe(0.25);
    expect(parseQuantity("1000001n")).toBeCloseTo(0.001000001);
    expect(parseQuantity("1u")).toBeCloseTo(0.000001);
  });

  test("parses binary-suffixed memory values", () => {
    expect(parseQuantity("1Ki")).toBe(1024);
    expect(parseQuantity("10Mi")).toBe(10 * 1024 ** 2);
    expect(parseQuantity("2Gi")).toBe(2 * 1024 ** 3);
    expect(parseQuantity("123456Ki")).toBe(123456 * 1024);
  });

  test("parses decimal-suffixed values", () => {
    expect(parseQuantity("5k")).toBe(5000);
    expect(parseQuantity("2M")).toBe(2 * 1e6);
    expect(parseQuantity("3G")).toBe(3 * 1e9);
  });

  test("treats unknown suffixes as raw values", () => {
    expect(parseQuantity("42x")).toBe(42);
  });

  test("handles empty and invalid values", () => {
    expect(parseQuantity(undefined)).toBe(0);
    expect(parseQuantity("")).toBe(0);
    expect(parseQuantity("garbage")).toBe(0);
  });
});

describe("metric data builders", () => {
  test("emptyMetricData has no result entries", () => {
    const data = emptyMetricData();

    expect(data.status).toBe("success");
    expect(data.data.resultType).toBe("matrix");
    expect(data.data.result).toEqual([]);
  });

  test("singlePointMetricData wraps one value at a timestamp", () => {
    const data = singlePointMetricData({ instance: "node-1" }, 0.25, 1700000000);

    expect(data.status).toBe("success");
    expect(data.data.result).toEqual([{
      metric: { instance: "node-1" },
      values: [[1700000000, "0.25"]],
    }]);
  });
});

describe("compilePrometheusFilter", () => {
  test("an empty filter matches everything", () => {
    const matches = compilePrometheusFilter(undefined);

    expect(matches("any-pod-name")).toBe(true);
    expect(matches("")).toBe(true);
  });

  test("the Prometheus match-all regex matches everything", () => {
    const matches = compilePrometheusFilter(".*");

    expect(matches("any-pod-name")).toBe(true);
    expect(matches("")).toBe(true);
  });

  test("plain names joined by pipe are matched exactly", () => {
    const matches = compilePrometheusFilter("pod-a|pod-b");

    expect(matches("pod-a")).toBe(true);
    expect(matches("pod-b")).toBe(true);
    expect(matches("pod-ab")).toBe(false);
    expect(matches("pod-c")).toBe(false);
  });

  test("POSIX character classes used by deployment pod filters are translated", () => {
    // This is the filter shape built by request-pod-metrics-for-deployments.
    const matches = compilePrometheusFilter("my-app-[[:alnum:]]{9,}-[[:alnum:]]{5}");

    expect(matches("my-app-123456789-12345")).toBe(true);
    expect(matches("my-app-abcdefghi-12345")).toBe(true);
    expect(matches("my-app-123-12345")).toBe(false);
    expect(matches("my-app-123456789-1234")).toBe(false);
  });

  test("filters longer than the safety cap match nothing", () => {
    const matches = compilePrometheusFilter("a".repeat(300));

    expect(matches("a")).toBe(false);
  });

  test("unparseable filters match nothing instead of throwing", () => {
    const matches = compilePrometheusFilter("[invalid");

    expect(matches("invalid")).toBe(false);
  });
});

describe("getSelectorLabels", () => {
  test("parses a comma separated selector, keeping only known labels", () => {
    expect(getSelectorLabels("pod, namespace")).toEqual(["pod", "namespace"]);
    expect(getSelectorLabels("container, namespace")).toEqual(["container", "namespace"]);
  });

  test("falls back to the pod label for empty or unknown selectors", () => {
    expect(getSelectorLabels(undefined)).toEqual(["pod", "namespace"]);
    expect(getSelectorLabels("component")).toEqual(["pod"]);
    expect(getSelectorLabels("")).toEqual(["pod"]);
  });
});

describe("buildMetric", () => {
  test("emits labels in selector order so the first value is the compared name", () => {
    // Mirrors what getItemMetrics relies on: Object.values(metric)[0].
    const containerMetric = buildMetric(
      getSelectorLabels("container, namespace"),
      { pod: "my-pod", namespace: "default", container: "nginx" },
    );

    expect(Object.values(containerMetric)[0]).toBe("nginx");
    expect(containerMetric).toEqual({ container: "nginx", namespace: "default" });

    const podMetric = buildMetric(
      getSelectorLabels("pod, namespace"),
      { pod: "my-pod", namespace: "default" },
    );

    expect(Object.values(podMetric)[0]).toBe("my-pod");
    expect(podMetric).toEqual({ pod: "my-pod", namespace: "default" });
  });

  test("a missing container value degrades to an empty string", () => {
    const metric = buildMetric(
      getSelectorLabels("container"),
      { pod: "my-pod", namespace: "default" },
    );

    expect(metric).toEqual({ container: "" });
  });
});

describe("per-snapshot computations", () => {
  const baseSnapshot = {
    nodes: [
      { metadata: { name: "node-1" }, usage: { cpu: "250m", memory: "1Gi" } },
      { metadata: { name: "node-2" }, usage: { cpu: "750m", memory: "3Gi" } },
    ],
    pods: [
      { metadata: { name: "pod-a", namespace: "ns-1" }, containers: [{ name: "app", usage: { cpu: "100m", memory: "10Mi" } }] },
      { metadata: { name: "pod-b", namespace: "ns-2" }, containers: [{ name: "app", usage: { cpu: "200m", memory: "20Mi" } }] },
    ],
    coreNodes: [
      { metadata: { name: "node-1" }, status: { capacity: { cpu: "4", memory: "8Gi" }, allocatable: { cpu: "3800m", memory: "7Gi" } } },
    ],
    corePods: [
      {
        metadata: { name: "pod-a", namespace: "ns-1" },
        spec: {
          nodeName: "node-1",
          containers: [{ name: "app", resources: { requests: { cpu: "100m", memory: "64Mi" }, limits: { cpu: "2", memory: "1Gi" } } }],
        },
      },
    ],
  };

  test("computeClusterValueAt sums filtered node usage", () => {
    const context = testQueryContext({ nodeFilter: compilePrometheusFilter("node-1") });

    expect(computeClusterValueAt(baseSnapshot, "cpuUsage", context)).toBeCloseTo(0.25);
    expect(computeClusterValueAt(baseSnapshot, "memoryUsage", context)).toBe(2 ** 30);
  });

  test("computeClusterValueAt honors the pod filter for pod-derived values", () => {
    const context = testQueryContext({ podFilter: compilePrometheusFilter("pod-b") });

    expect(computeClusterValueAt(baseSnapshot, "podUsage", context)).toBe(1);
    expect(computeClusterValueAt(baseSnapshot, "workloadMemoryUsage", context)).toBe(20 * 2 ** 20);
  });

  test("computeClusterValueAt derives requests from core pod specs", () => {
    expect(computeClusterValueAt(baseSnapshot, "cpuRequests", testQueryContext())).toBeCloseTo(0.1);
    expect(computeClusterValueAt(baseSnapshot, "memoryLimits", testQueryContext())).toBe(2 ** 30);
  });

  test("computeNodeSeriesAt emits one series point per node", () => {
    const points = computeNodeSeriesAt(baseSnapshot, "cpuCapacity", testQueryContext());

    expect(points).toEqual([
      { metric: { instance: "node-1" }, value: 4 },
    ]);
  });

  test("computeNodeSeriesAt sums kubelet pod working sets per node for workloadMemoryUsage", () => {
    const snapshot = {
      ...baseSnapshot,
      coreNodes: [
        { metadata: { name: "node-1" }, status: { capacity: { memory: "8Gi" } } },
        { metadata: { name: "node-2" }, status: { capacity: { memory: "8Gi" } } },
      ],
      podMemory: {
        "node-1": { "ns-1/pod-a": 1024, "ns-1/pod-b": 2048 },
        "node-2": { "ns-2/pod-c": 512 },
      },
    } as unknown as MetricsServerSnapshot;

    const points = computeNodeSeriesAt(snapshot, "workloadMemoryUsage", testQueryContext());

    expect(points).toEqual([
      { metric: { instance: "node-1" }, value: 3072 },
      { metric: { instance: "node-2" }, value: 512 },
    ]);

    // snapshots recorded before kubelet sampling resolve to 0 instead of crashing
    expect(computeNodeSeriesAt(baseSnapshot, "workloadMemoryUsage", testQueryContext())).toEqual([
      { metric: { instance: "node-1" }, value: 0 },
    ]);
  });

  test("computePodsSeriesAt groups by selector labels with container first", () => {
    const context = testQueryContext({ selectorLabels: getSelectorLabels("container, namespace"), perContainer: true });
    const points = computePodsSeriesAt(baseSnapshot, "cpuUsage", context);

    expect(points).toHaveLength(2);
    expect(Object.values(points[0].metric)[0]).toBe("app");
    expect(points[0].value).toBeCloseTo(0.1);
  });

  test("computePodsSeriesAt derives per-container requests from core pod specs", () => {
    const context = testQueryContext({ selectorLabels: getSelectorLabels("container, namespace"), perContainer: true });
    const points = computePodsSeriesAt(baseSnapshot, "memoryRequests", context);

    expect(points).toEqual([{
      metric: { container: "app", namespace: "ns-1" },
      value: 64 * 2 ** 20,
    }]);
  });

  test("computePodsSeriesAt reads fsUsage from the kubelet samples", () => {
    const points = computePodsSeriesAt(
      { ...baseSnapshot, podFs: { "ns-1/pod-a": 12345, "ns-2/pod-b": 6789 } },
      "fsUsage",
      testQueryContext(),
    );

    expect(points).toEqual([
      { metric: { pod: "pod-a", namespace: "ns-1" }, value: 12345 },
      { metric: { pod: "pod-b", namespace: "ns-2" }, value: 6789 },
    ]);
  });

  test("computeClusterValueAt and computeNodeSeriesAt read fsUsage from the kubelet samples", () => {
    const snapshot = { ...baseSnapshot, nodeFs: { "node-1": { used: 100 }, "node-2": { used: 300 } } };

    expect(computeClusterValueAt(snapshot, "fsUsage", testQueryContext())).toBe(400);
    expect(computeClusterValueAt(snapshot, "fsUsage", testQueryContext({ nodeFilter: compilePrometheusFilter("node-2") }))).toBe(300);

    const points = computeNodeSeriesAt(snapshot, "fsUsage", testQueryContext());

    expect(points).toEqual([
      { metric: { instance: "node-1" }, value: 100 },
      { metric: { instance: "node-2" }, value: 300 },
    ]);
  });

  test("computePodRateSeriesAt derives bytes/second from counter deltas", () => {
    const previous = { ...baseSnapshot, timestamp: 100, podNetCounters: { "ns-1/pod-a": { rx: 1000, tx: 2000 } } } as unknown as MetricsServerSnapshot;
    const current = { ...baseSnapshot, timestamp: 160, podNetCounters: { "ns-1/pod-a": { rx: 7000, tx: 2000 } } } as unknown as MetricsServerSnapshot;

    expect(computePodRateSeriesAt(previous, current, "networkReceive", testQueryContext())).toEqual([{
      metric: { pod: "pod-a", namespace: "ns-1" },
      value: 100, // (7000 - 1000) / 60
    }]);
    // A counter that did not move (or reset) yields a zero rate.
    expect(computePodRateSeriesAt(previous, current, "networkTransmit", testQueryContext())).toEqual([{
      metric: { pod: "pod-a", namespace: "ns-1" },
      value: 0,
    }]);
    expect(computePodRateSeriesAt(previous, current, "fsWrites", testQueryContext())).toEqual([]);
  });

  test("computePodRateSeriesAt honors the pod/namespace filters", () => {
    const previous = { ...baseSnapshot, timestamp: 100, podNetCounters: { "ns-1/pod-a": { rx: 0, tx: 0 }, "ns-2/pod-b": { rx: 0, tx: 0 } } } as unknown as MetricsServerSnapshot;
    const current = { ...baseSnapshot, timestamp: 130, podNetCounters: { "ns-1/pod-a": { rx: 300, tx: 0 }, "ns-2/pod-b": { rx: 900, tx: 0 } } } as unknown as MetricsServerSnapshot;

    const points = computePodRateSeriesAt(previous, current, "networkReceive", testQueryContext({ podFilter: compilePrometheusFilter("pod-b") }));

    expect(points).toEqual([{ metric: { pod: "pod-b", namespace: "ns-2" }, value: 30 }]);
  });
});

describe("series alignment", () => {
  test("alignSeriesToGrid buckets points to the step grid, keeping the latest value per bucket", () => {
    const aligned = alignSeriesToGrid([
      [61, "1"],
      [95, "2"],
      [130, "3"],
    ], 60);

    expect(aligned).toEqual([
      [60, "2"],
      [120, "3"],
    ]);
  });

  test("alignSeriesToGrid bridges interior gaps with the last known value", () => {
    const aligned = alignSeriesToGrid([
      [0, "10"],
      [300, "50"],
    ], 60);

    expect(aligned).toEqual([
      [0, "10"],
      [60, "10"],
      [120, "10"],
      [180, "10"],
      [240, "10"],
      [300, "50"],
    ]);
  });
});

describe("cadvisor counter parsing", () => {
  const sample = `
# HELP container_network_receive_bytes_total Cumulative count of bytes received.
# TYPE container_network_receive_bytes_total counter
container_network_receive_bytes_total{container="web",id="/kubepods",image="nginx",name="x",namespace="default",pod="app-pod"} 123456
container_network_receive_bytes_total{container="",id="/machine",image="",name="",namespace="",pod=""} 999999
container_network_transmit_bytes_total{container="web",id="/kubepods",image="nginx",name="x",namespace="default",pod="app-pod"} 4200
container_fs_writes_bytes_total{container="web",id="/kubepods",image="nginx",name="x",namespace="default",pod="app-pod"} 512
container_fs_reads_bytes_total{container="web",id="/kubepods",image="nginx",name="x",namespace="default",pod="app-pod"} 2048
`;

  test("parseCadvisorCounters sums per-pod counters and skips non-pod lines", () => {
    const { podNetCounters, podFsCounters } = parseCadvisorCounters(sample);

    expect(podNetCounters).toEqual({
      "default/app-pod": { rx: 123456, tx: 4200 },
    });
    expect(podFsCounters).toEqual({
      "default/app-pod": { writes: 512, reads: 2048 },
    });
  });

  test("parseCadvisorCounters aggregates across multiple containers of a pod", () => {
    const text = [
      'container_network_receive_bytes_total{container="a",namespace="ns",pod="p"} 10',
      'container_network_receive_bytes_total{container="b",namespace="ns",pod="p"} 20',
    ].join("\n");

    expect(parseCadvisorCounters(text).podNetCounters).toEqual({
      "ns/p": { rx: 30, tx: 0 },
    });
  });
});

describe("metrics-server history", () => {
  let history: MetricsServerHistory;
  let userDataDir: string;
  const clusterId = "test-cluster";

  const snapshotAt = (timestamp: number, overrides: Partial<MetricsServerSnapshot> = {}): Omit<MetricsServerSnapshot, "timestamp"> => ({
    nodes: [],
    pods: [],
    coreNodes: [],
    corePods: [],
    podScope: "all",
    ...overrides,
  });

  beforeEach(() => {
    const di = createContainer("test");

    userDataDir = fs.mkdtempSync(path.join(os.tmpdir(), "lens-metrics-history-"));

    di.register(directoryForUserDataInjectable, joinPathsInjectable, metricsServerHistoryInjectable);
    di.override(directoryForUserDataInjectable, () => userDataDir);
    di.override(joinPathsInjectable, () => ((...parts: string[]) => path.join(...parts)));
    history = di.inject(metricsServerHistoryInjectable);
  });

  afterEach(() => {
    fs.rmSync(userDataDir, { recursive: true, force: true });
  });

  test("returns recorded snapshots sorted ascending and filtered by range", () => {
    history.record(clusterId, snapshotAt(60), 60);
    history.record(clusterId, snapshotAt(120), 120);
    history.record(clusterId, snapshotAt(180), 180);

    const inRange = history.getInRange(clusterId, 90, 180);

    expect(inRange.map(snapshot => snapshot.timestamp)).toEqual([120, 180]);
  });

  test("buckets timestamps to whole minutes", () => {
    history.record(clusterId, snapshotAt(125), 125);

    const [snapshot] = history.getInRange(clusterId, 0, 200);

    expect(snapshot.timestamp).toBe(120);
  });

  test("a later write to the same bucket replaces same-length lists", () => {
    history.record(clusterId, snapshotAt(60, { nodes: [{ metadata: { name: "old" }, usage: {} }] }), 60);
    history.record(clusterId, snapshotAt(60, { nodes: [{ metadata: { name: "new" }, usage: {} }] }), 60);

    const [snapshot] = history.getInRange(clusterId, 0, 200);

    expect(snapshot.nodes[0].metadata.name).toBe("new");
  });

  test("snapshots with the same timestamp but different scopes coexist and are resolved per query", () => {
    history.record(clusterId, snapshotAt(60, { podScope: "all", nodes: [{ metadata: { name: "all-node" }, usage: {} }] }), 60);
    history.record(clusterId, snapshotAt(60, { podScope: "ns-1", pods: [{ metadata: { name: "ns1-pod", namespace: "ns-1" }, containers: [{ name: "app", usage: { cpu: "50m", memory: "5Mi" } }] }] }), 60);

    const [allSnapshot] = history.getInRange(clusterId, 0, 200, "all");
    const [nsSnapshot] = history.getInRange(clusterId, 0, 200, "ns-1");

    expect(allSnapshot.nodes[0].metadata.name).toBe("all-node");
    expect(nsSnapshot.pods[0].metadata.name).toBe("ns1-pod");

    // an unscoped reader prefers the cluster-wide snapshot
    const [unscopedSnapshot] = history.getInRange(clusterId, 0, 200);

    expect(unscopedSnapshot.nodes[0].metadata.name).toBe("all-node");
  });

  test("namespaced snapshots only cover their own namespace, all covers everything", () => {
    history.record(clusterId, snapshotAt(60, { podScope: "ns-1" }), 60);
    history.record(clusterId, snapshotAt(120, { podScope: "all" }), 120);
    history.record(clusterId, snapshotAt(180, { podScope: "ns-2" }), 180);

    expect(history.getInRange(clusterId, 0, 400, "ns-1").map(s => s.timestamp)).toEqual([60, 120]);
    expect(history.getInRange(clusterId, 0, 400, "ns-2").map(s => s.timestamp)).toEqual([120, 180]);
    expect(history.getInRange(clusterId, 0, 400).map(s => s.timestamp)).toEqual([60, 120, 180]);
  });

  test("snapshots recorded into the same bucket are merged so a degraded fetch does not erase fuller data", () => {
    const corePodWithJunk = {
      metadata: { name: "pod-a", namespace: "ns-1", uid: "some-uid", managedFields: [{ manager: "kubectl" }] },
      spec: {
        nodeName: "node-1",
        someOtherField: true,
        containers: [{ name: "app", resources: { requests: { cpu: "100m" }, limits: { memory: "1Gi" } } }],
      },
    } as unknown as CoreV1PodObject;

    history.record(clusterId, snapshotAt(60, {
      nodes: [
        { metadata: { name: "node-1" }, usage: { cpu: "1", memory: "1Mi" } },
        { metadata: { name: "node-2" }, usage: { cpu: "2", memory: "2Mi" } },
      ],
      corePods: [corePodWithJunk],
    }), 60);

    // a sibling poll seconds later fetched no lists but got kubelet samples
    history.record(clusterId, snapshotAt(65, {
      nodeFs: { "node-1": { used: 42 } },
    }), 65);

    const [merged] = history.getInRange(clusterId, 0, 200);

    expect(merged.nodes).toHaveLength(2);
    expect(merged.nodeFs).toEqual({ "node-1": { used: 42 } });

    // the slim projection drops fields the computations never read
    expect(merged.corePods[0]).toEqual({
      metadata: { name: "pod-a", namespace: "ns-1" },
      spec: {
        nodeName: "node-1",
        containers: [{ name: "app", resources: { requests: { cpu: "100m" }, limits: { memory: "1Gi" } } }],
      },
    });
  });

  test("prunes snapshots outside the fixed 24 hour retention window", () => {
    history.record(clusterId, snapshotAt(60), 60);
    history.record(clusterId, snapshotAt(24 * 60 * 60 + 120), 24 * 60 * 60 + 120);

    const all = history.getInRange(clusterId, 0, Number.MAX_SAFE_INTEGER);

    expect(all.map(snapshot => snapshot.timestamp)).toEqual([24 * 60 * 60 + 120]);
  });

  test("prunes the oldest snapshots when the per-cluster size cap is exceeded", () => {
    const bigNodeFs = Object.fromEntries(
      Array.from({ length: 1200 }, (_, index) => [`node-${index}-${"x".repeat(48)}`, { used: index }]),
    );

    for (let index = 0; index < 1200; index += 1) {
      history.record(clusterId, snapshotAt(60 * (index + 1), { nodeFs: bigNodeFs }), 60 * (index + 1));
    }

    const all = history.getInRange(clusterId, 0, Number.MAX_SAFE_INTEGER);

    expect(all.length).toBeGreaterThan(0);
    expect(all.length).toBeLessThan(1200);
    expect(all[all.length - 1].timestamp).toBe(60 * 1200);
  });

  test("keeps histories of different clusters separate", () => {
    history.record("cluster-a", snapshotAt(60), 60);
    history.record("cluster-b", snapshotAt(120), 120);

    expect(history.getInRange("cluster-a", 0, 999).map(s => s.timestamp)).toEqual([60]);
    expect(history.getInRange("cluster-b", 0, 999).map(s => s.timestamp)).toEqual([120]);
  });

  test("persists recorded snapshots and loads them back for the same cluster", () => {
    // records are written through immediately; align to a minute bucket
    const now = Math.floor(Date.now() / 1000 / 60) * 60;

    history.record(clusterId, snapshotAt(now, { nodes: [{ metadata: { name: "n1" }, usage: {} }] }), now);

    const di = createContainer("test");

    di.register(directoryForUserDataInjectable, joinPathsInjectable, metricsServerHistoryInjectable);
    di.override(directoryForUserDataInjectable, () => userDataDir);
    di.override(joinPathsInjectable, () => ((...parts: string[]) => path.join(...parts)));

    const reloaded = di.inject(metricsServerHistoryInjectable);

    expect(reloaded.getInRange(clusterId, now - 120, now)).toHaveLength(1);
  });
});
