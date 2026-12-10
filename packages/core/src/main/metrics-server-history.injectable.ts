/**
 * Copyright (c) OpenLens Maintainers. All rights reserved.
 * Licensed under MIT License. See LICENSE in root directory for more information.
 */

import { getInjectable } from "@ogre-tools/injectable";
import { DatabaseSync } from "node:sqlite";
import { mkdirSync, rmSync } from "fs";
import type { ClusterId } from "../common/cluster-types";
import directoryForUserDataInjectable from "../common/app-paths/directory-for-user-data/directory-for-user-data.injectable";
import joinPathsInjectable from "../common/path/join-paths.injectable";
import type { MetricsServerNodeUsage, MetricsServerPodUsage, CoreV1NodeObject, CoreV1PodObject } from "./get-metrics-from-metrics-server.injectable";

/**
 * The Kubernetes Metrics Server only exposes instantaneous values. To render
 * historical curves anyway, snapshots of every fetch (renderer polls and the
 * background sampler) are stored here, keyed by cluster, and range queries
 * stitch the stored snapshots into series.
 *
 * Snapshots are persisted to an SQLite database
 * ("<userData>/metrics/metrics.sqlite", via the built-in "node:sqlite"
 * module) and are written through immediately, so history survives
 * application restarts without any flush timing. Storage policy:
 *
 * - Fixed retention: exactly the last 24 hours are kept. Longer term
 *   analysis is delegated to a dedicated monitoring solution.
 * - 60 second resolution: record timestamps are bucketed to whole minutes
 *   and multiple writes to the same (minute, pod scope) bucket are merged
 *   (the richer side of each list/map wins), mirroring the "keep last value
 *   per bucket" semantics of the series alignment done for rendering.
 * - Hard per-cluster size cap so a busy cluster cannot balloon the file.
 *
 * Only the fields the metric computations actually read are stored (a slim
 * projection of the fetched objects); full API objects would be ~15x larger
 * and made the previous JSON cache useless within minutes.
 */

export type MetricsServerPodScope = "all" | string; // "all" or a namespace name

export interface MetricsServerSnapshot {
  /** Unix timestamp (seconds, minute-aligned) of the moment the data was fetched. */
  timestamp: number;

  /** Metrics-server node usage (always cluster-wide). */
  nodes: MetricsServerNodeUsage[];

  /** Metrics-server pod usage (cluster-wide or namespaced, see podScope). */
  pods: MetricsServerPodUsage[];

  /** Core-v1 node objects with capacity/allocatable (always cluster-wide). */
  coreNodes: CoreV1NodeObject[];

  /** Core-v1 pod objects with requests/limits (scope matches podScope). */
  corePods: CoreV1PodObject[];

  /** Which pods the snapshot covers: "all" namespaces or a single namespace. */
  podScope: MetricsServerPodScope;

  /** Kubelet fs usage per node (bytes), keyed by node name. Optional: older snapshots predate kubelet sampling. */
  nodeFs?: Record<string, { used: number; capacity?: number }>;

  /** Cumulative node network counters (bytes), keyed by node name. */
  nodeNet?: Record<string, { rx: number; tx: number }>;

  /** Kubelet pod fs usage (bytes), keyed by "namespace/name". */
  podFs?: Record<string, number>;

  /** Pod workload memory (working set bytes), keyed by node name, then "namespace/name". Optional: older snapshots predate kubelet sampling. */
  podMemory?: Record<string, Record<string, number>>;

  /** Cumulative pod filesystem transfer counters (bytes), keyed by "namespace/name". */
  podFsCounters?: Record<string, { writes: number; reads: number }>;

  /** Cumulative pod network transfer counters (bytes), keyed by "namespace/name". */
  podNetCounters?: Record<string, { rx: number; tx: number }>;
}

/**
 * Snapshots recorded from a narrower fetch than a query needs must not be
 * used for it (e.g. a namespace-scoped pod list cannot answer cluster-wide
 * podUsage).
 */
const snapshotCoversPodScope = (snapshot: MetricsServerSnapshot, podScope: MetricsServerPodScope): boolean => (
  snapshot.podScope === "all" || snapshot.podScope === podScope
);

export interface MetricsServerHistory {
  record(clusterId: ClusterId, snapshot: Omit<MetricsServerSnapshot, "timestamp">, timestamp: number): void;

  /**
   * All retained snapshots for the cluster with timestamp in [from, to],
   * deduplicated by timestamp (the best-scoring scope wins) and ordered
   * ascending. When podScope is given, snapshots that do not cover that pod
   * scope are skipped.
   */
  getInRange(clusterId: ClusterId, from: number, to: number, podScope?: MetricsServerPodScope): MetricsServerSnapshot[];

  clear(clusterId: ClusterId): void;
}

/** Fixed retention: exactly the last 24 hours are kept. */
const RETENTION_SECONDS = 24 * 60 * 60;

/** Snapshots are bucketed to whole minutes to bound the row count. */
const BUCKET_SECONDS = 60;

/** Hard per-cluster storage cap, checked periodically. */
const MAX_BYTES_PER_CLUSTER = 64 * 1024 * 1024;

/** How often (in records per cluster) the byte cap is re-checked. */
const SIZE_CHECK_EVERY = 20;

/** Resource keys of node capacity/allocatable that the computations read. */
const NODE_RESOURCE_KEYS = ["cpu", "memory", "pods", "ephemeral-storage"] as const;

const slimResourceMap = (
  resources?: Record<string, string | undefined>,
): Record<string, string | undefined> | undefined => (
  resources
    ? Object.fromEntries(NODE_RESOURCE_KEYS.map(resourceKey => [resourceKey, resources[resourceKey]]))
    : undefined
);

const slimCoreNodes = (nodes: CoreV1NodeObject[]): CoreV1NodeObject[] => (
  nodes.map(node => ({
    metadata: { name: node.metadata?.name ?? "" },
    status: {
      capacity: slimResourceMap(node.status?.capacity),
      allocatable: slimResourceMap(node.status?.allocatable),
    },
  }))
);

const slimCorePods = (pods: CoreV1PodObject[]): CoreV1PodObject[] => (
  pods.map(pod => ({
    metadata: {
      name: pod.metadata?.name ?? "",
      ...(pod.metadata?.namespace ? { namespace: pod.metadata.namespace } : {}),
    },
    spec: {
      ...(pod.spec?.nodeName ? { nodeName: pod.spec.nodeName } : {}),
      ...(pod.spec?.containers ? {
        containers: pod.spec.containers.map(container => ({
          ...(container.name ? { name: container.name } : {}),
          ...(container.resources ? { resources: container.resources } : {}),
        })),
      } : {}),
    },
  }))
);

const slimNodeUsage = (nodes: MetricsServerNodeUsage[]): MetricsServerNodeUsage[] => (
  nodes.map(node => ({
    metadata: { name: node.metadata?.name ?? "" },
    usage: { cpu: node.usage?.cpu, memory: node.usage?.memory },
  }))
);

const slimPodUsage = (pods: MetricsServerPodUsage[]): MetricsServerPodUsage[] => (
  pods.map(pod => ({
    metadata: {
      name: pod.metadata?.name ?? "",
      ...(pod.metadata?.namespace ? { namespace: pod.metadata.namespace } : {}),
    },
    ...(pod.containers ? {
      containers: pod.containers.map(container => ({
        ...(container.name ? { name: container.name } : {}),
        usage: { cpu: container.usage?.cpu, memory: container.usage?.memory },
      })),
    } : {}),
  }))
);

const slimSnapshot = (partial: Omit<MetricsServerSnapshot, "timestamp">): Omit<MetricsServerSnapshot, "timestamp"> => ({
  nodes: slimNodeUsage(partial.nodes),
  pods: slimPodUsage(partial.pods),
  coreNodes: slimCoreNodes(partial.coreNodes),
  corePods: slimCorePods(partial.corePods),
  podScope: partial.podScope,
  ...(partial.nodeFs ? { nodeFs: partial.nodeFs } : {}),
  ...(partial.nodeNet ? { nodeNet: partial.nodeNet } : {}),
  ...(partial.podFs ? { podFs: partial.podFs } : {}),
  ...(partial.podMemory ? { podMemory: partial.podMemory } : {}),
  ...(partial.podFsCounters ? { podFsCounters: partial.podFsCounters } : {}),
  ...(partial.podNetCounters ? { podNetCounters: partial.podNetCounters } : {}),
});

/**
 * Writes landing in the same (minute, pod scope) bucket are merged instead
 * of blindly overwriting each other: a degraded fetch (empty lists) must not
 * erase the fuller data a sibling poll recorded seconds earlier, and optional
 * kubelet maps are unioned so each poll contributes what it managed to fetch.
 */
const pickLargerList = <T>(existing: T[], incoming: T[]): T[] => (incoming.length >= existing.length ? incoming : existing);

const mergeMap = <T>(
  existing?: Record<string, T>,
  incoming?: Record<string, T>,
): Record<string, T> | undefined => {
  if (!existing) {
    return incoming;
  }

  if (!incoming) {
    return existing;
  }

  return { ...existing, ...incoming };
};

const mergeSnapshots = (
  existing: Omit<MetricsServerSnapshot, "timestamp">,
  incoming: Omit<MetricsServerSnapshot, "timestamp">,
): Omit<MetricsServerSnapshot, "timestamp"> => ({
  nodes: pickLargerList(existing.nodes, incoming.nodes),
  pods: pickLargerList(existing.pods, incoming.pods),
  coreNodes: pickLargerList(existing.coreNodes, incoming.coreNodes),
  corePods: pickLargerList(existing.corePods, incoming.corePods),
  podScope: incoming.podScope,
  nodeFs: mergeMap(existing.nodeFs, incoming.nodeFs),
  nodeNet: mergeMap(existing.nodeNet, incoming.nodeNet),
  podFs: mergeMap(existing.podFs, incoming.podFs),
  podMemory: mergeMap(existing.podMemory, incoming.podMemory),
  podFsCounters: mergeMap(existing.podFsCounters, incoming.podFsCounters),
  podNetCounters: mergeMap(existing.podNetCounters, incoming.podNetCounters),
});

const metricsServerHistoryInjectable = getInjectable({
  id: "metrics-server-history",

  instantiate: (di): MetricsServerHistory => {
    const directoryForUserData = di.inject(directoryForUserDataInjectable);
    const joinPaths = di.inject(joinPathsInjectable);

    /**
     * The previous JSON-per-cluster cache stored full API objects (filling
     * its 240-snapshot cap within ~24 minutes) and is superseded by the
     * SQLite store; remove it instead of migrating its sparse data.
     */
    try {
      rmSync(joinPaths(directoryForUserData, "metrics-server-history"), { recursive: true, force: true });
    } catch {
      // best effort
    }

    const metricsRoot = joinPaths(directoryForUserData, "metrics");

    let store: {
      readOne(clusterId: ClusterId, ts: number, podScope: MetricsServerPodScope): Omit<MetricsServerSnapshot, "timestamp"> | undefined;
      upsert(clusterId: ClusterId, ts: number, podScope: MetricsServerPodScope, payload: string): void;
      prune(clusterId: ClusterId, referenceTs: number): void;
      selectRange(clusterId: ClusterId, from: number, to: number): Array<{ ts: number; podScope: MetricsServerPodScope; payload: string }>;
      clear(clusterId: ClusterId): void;
    } | undefined;

    try {
      mkdirSync(metricsRoot, { recursive: true });

      const db = new DatabaseSync(joinPaths(metricsRoot, "metrics.sqlite"));

      db.exec("PRAGMA journal_mode = WAL;");
      db.exec("PRAGMA synchronous = NORMAL;");
      db.exec(`
        CREATE TABLE IF NOT EXISTS snapshots (
          cluster_id TEXT NOT NULL,
          ts INTEGER NOT NULL,
          pod_scope TEXT NOT NULL,
          payload TEXT NOT NULL,
          PRIMARY KEY (cluster_id, ts, pod_scope)
        ) WITHOUT ROWID
      `);

      const upsertStatement = db.prepare(
        "INSERT OR REPLACE INTO snapshots (cluster_id, ts, pod_scope, payload) VALUES (?, ?, ?, ?)",
      );
      const readOneStatement = db.prepare(
        "SELECT payload FROM snapshots WHERE cluster_id = ? AND ts = ? AND pod_scope = ?",
      );
      const pruneAgeStatement = db.prepare(
        "DELETE FROM snapshots WHERE cluster_id = ? AND ts < ?",
      );
      const sizeStatement = db.prepare(
        "SELECT COUNT(*) AS count, SUM(length(payload)) AS bytes FROM snapshots WHERE cluster_id = ?",
      );
      const capDeleteStatement = db.prepare(
        "DELETE FROM snapshots WHERE cluster_id = ? AND ts < "
        + "(SELECT min(ts) FROM (SELECT ts FROM snapshots WHERE cluster_id = ? ORDER BY ts DESC LIMIT ?))",
      );
      const rangeStatement = db.prepare(
        "SELECT ts, pod_scope, payload FROM snapshots WHERE cluster_id = ? AND ts >= ? AND ts <= ? ORDER BY ts ASC",
      );
      const clearStatement = db.prepare(
        "DELETE FROM snapshots WHERE cluster_id = ?",
      );

      const recordCounts = new Map<ClusterId, number>();

      const enforceByteCap = (clusterId: ClusterId): void => {
        const stats = sizeStatement.get(clusterId);
        const bytes = Number(stats?.bytes ?? 0);

        if (bytes <= MAX_BYTES_PER_CLUSTER) {
          return;
        }

        const count = Number(stats?.count ?? 0);
        const keep = Math.max(1, Math.floor(count * (MAX_BYTES_PER_CLUSTER / bytes)));

        capDeleteStatement.run(clusterId, clusterId, keep);
      };

      store = {
        readOne(clusterId, ts, podScope) {
          const row = readOneStatement.get(clusterId, ts, podScope);

          if (!row || typeof row.payload !== "string") {
            return undefined;
          }

          return JSON.parse(row.payload) as Omit<MetricsServerSnapshot, "timestamp">;
        },

        upsert(clusterId, ts, podScope, payload) {
          upsertStatement.run(clusterId, ts, podScope, payload);
        },

        prune(clusterId, referenceTs) {
          pruneAgeStatement.run(clusterId, referenceTs - RETENTION_SECONDS);

          const nextCount = (recordCounts.get(clusterId) ?? 0) + 1;

          recordCounts.set(clusterId, nextCount);

          if (nextCount % SIZE_CHECK_EVERY === 0) {
            enforceByteCap(clusterId);
          }
        },

        selectRange(clusterId, from, to) {
          return rangeStatement.all(clusterId, from, to).map(row => ({
            ts: Number(row.ts),
            podScope: String(row.pod_scope),
            payload: String(row.payload),
          }));
        },

        clear(clusterId) {
          clearStatement.run(clusterId);
          recordCounts.delete(clusterId);
        },
      };
    } catch {
      /**
       * Persistence is best-effort: with no usable database, history queries
       * answer empty and the fresh-fetch part of the metrics route still
       * works (degrading to single data points).
       */
      store = undefined;
    }

    return {
      record(clusterId, partial, timestamp) {
        if (!store) {
          return;
        }

        const bucketTs = Math.floor(timestamp / BUCKET_SECONDS) * BUCKET_SECONDS;
        const incoming = slimSnapshot(partial);
        const existing = store.readOne(clusterId, bucketTs, partial.podScope);
        const merged = existing ? mergeSnapshots(existing, incoming) : incoming;

        store.upsert(clusterId, bucketTs, partial.podScope, JSON.stringify(merged));
        store.prune(clusterId, bucketTs);
      },

      getInRange(clusterId, from, to, podScope) {
        if (!store) {
          return [];
        }

        /**
         * When two snapshots share a timestamp (e.g. a cluster-wide sampler
         * sample and a namespace-scoped query sample), prefer the one that
         * matches the requested scope exactly, then a cluster-wide one.
         */
        const preferenceScore = (snapshot: MetricsServerSnapshot): number => {
          if (!podScope) {
            return snapshot.podScope === "all" ? 1 : 0;
          }

          return snapshot.podScope === podScope ? 2 : snapshot.podScope === "all" ? 1 : 0;
        };

        const bestPerTimestamp = new Map<number, MetricsServerSnapshot>();

        for (const row of store.selectRange(clusterId, from, to)) {
          if (row.ts < from || row.ts > to) {
            continue;
          }

          let snapshot: MetricsServerSnapshot;

          try {
            snapshot = { ...JSON.parse(row.payload), timestamp: row.ts };
          } catch {
            continue;
          }

          // a narrower snapshot must not answer a query it cannot cover
          if (podScope && !snapshotCoversPodScope(snapshot, podScope)) {
            continue;
          }

          const existing = bestPerTimestamp.get(snapshot.timestamp);

          if (!existing || preferenceScore(snapshot) > preferenceScore(existing)) {
            bestPerTimestamp.set(snapshot.timestamp, snapshot);
          }
        }

        return [...bestPerTimestamp.values()].sort((a, b) => a.timestamp - b.timestamp);
      },

      clear(clusterId) {
        store?.clear(clusterId);
      },
    };
  },
});

export default metricsServerHistoryInjectable;
