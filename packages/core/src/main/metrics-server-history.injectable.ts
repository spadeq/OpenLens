/**
 * Copyright (c) OpenLens Maintainers. All rights reserved.
 * Licensed under MIT License. See LICENSE in root directory for more information.
 */

import { getInjectable } from "@ogre-tools/injectable";
import { readFileSync } from "fs";
import { promises as fsPromises } from "fs";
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
 * History is persisted to "<userData>/metrics-server-history/<clusterId>.json"
 * (debounced) so curves survive application restarts, mirroring how a
 * Prometheus setup would keep serving history server-side.
 */

export type MetricsServerPodScope = "all" | string; // "all" or a namespace name

export interface MetricsServerSnapshot {
  /** Unix timestamp (seconds) of the moment the data was fetched. */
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
   * deduplicated by timestamp (the latest write wins) and ordered ascending.
   * When podScope is given, snapshots that do not cover that pod scope are
   * skipped.
   */
  getInRange(clusterId: ClusterId, from: number, to: number, podScope?: MetricsServerPodScope): MetricsServerSnapshot[];

  clear(clusterId: ClusterId): void;
}

/**
 * Keep ~3 hours of samples (the renderer asks for a 1 hour window) with a
 * generous cap so a huge cluster cannot balloon memory.
 */
const RETENTION_SECONDS = 3 * 60 * 60;
const MAX_SNAPSHOTS = 240;

/** How long a mutated history waits before being flushed to disk. */
const SAVE_DEBOUNCE_MS = 3000;

const metricsServerHistoryInjectable = getInjectable({
  id: "metrics-server-history",

  instantiate: (di): MetricsServerHistory => {
    const directoryForUserData = di.inject(directoryForUserDataInjectable);
    const joinPaths = di.inject(joinPathsInjectable);

    const historyRoot = joinPaths(directoryForUserData, "metrics-server-history");

    const snapshotsByCluster = new Map<ClusterId, MetricsServerSnapshot[]>();
    const loadedClusters = new Set<ClusterId>();
    const saveTimers = new Map<ClusterId, ReturnType<typeof setTimeout>>();

    const snapshotFile = (clusterId: ClusterId): string => joinPaths(historyRoot, `${clusterId}.json`);

    const ensureLoaded = (clusterId: ClusterId): void => {
      if (loadedClusters.has(clusterId)) {
        return;
      }

      loadedClusters.add(clusterId);

      let snapshots: MetricsServerSnapshot[] = [];

      try {
        const parsed = JSON.parse(readFileSync(snapshotFile(clusterId), "utf8")) as {
          snapshots?: MetricsServerSnapshot[];
        };

        const oldestAllowed = Math.floor(Date.now() / 1000) - RETENTION_SECONDS;

        snapshots = (parsed.snapshots ?? [])
          .filter(snapshot => typeof snapshot?.timestamp === "number" && snapshot.timestamp >= oldestAllowed)
          .slice(-MAX_SNAPSHOTS);
      } catch {
        // No persisted history yet (or unreadable) - start empty.
      }

      snapshotsByCluster.set(clusterId, snapshots);
    };

    const save = (clusterId: ClusterId): void => {
      const snapshots = snapshotsByCluster.get(clusterId) ?? [];
      const file = snapshotFile(clusterId);

      void (async () => {
        try {
          await fsPromises.mkdir(historyRoot, { recursive: true });

          const tempFile = `${file}.tmp`;

          await fsPromises.writeFile(tempFile, JSON.stringify({ version: 1, snapshots }));
          await fsPromises.rename(tempFile, file);
        } catch {
          // Persistence is best-effort; in-memory history keeps working.
        }
      })();
    };

    const scheduleSave = (clusterId: ClusterId): void => {
      const existingTimer = saveTimers.get(clusterId);

      if (existingTimer) {
        clearTimeout(existingTimer);
      }

      saveTimers.set(clusterId, setTimeout(() => {
        saveTimers.delete(clusterId);
        save(clusterId);
      }, SAVE_DEBOUNCE_MS));
    };

    return {
      record(clusterId, partial, timestamp) {
        ensureLoaded(clusterId);

        const snapshots = snapshotsByCluster.get(clusterId) ?? [];

        /**
         * Snapshots are keyed by (timestamp, podScope): a namespace-scoped
         * fetch and a cluster-wide fetch may legitimately happen at the same
         * second, and neither may erase the other (the narrower one would
         * otherwise corrupt later cluster-wide queries).
         */
        const withoutSameKey = snapshots.filter(snapshot => (
          snapshot.timestamp !== timestamp || snapshot.podScope !== partial.podScope
        ));

        withoutSameKey.push({ ...partial, timestamp });

        snapshotsByCluster.set(
          clusterId,
          withoutSameKey
            .filter(snapshot => snapshot.timestamp >= timestamp - RETENTION_SECONDS)
            .slice(-MAX_SNAPSHOTS),
        );

        scheduleSave(clusterId);
      },

      getInRange(clusterId, from, to, podScope) {
        ensureLoaded(clusterId);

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

        for (const snapshot of (snapshotsByCluster.get(clusterId) ?? [])) {
          if (snapshot.timestamp < from || snapshot.timestamp > to) {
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
        ensureLoaded(clusterId);
        snapshotsByCluster.set(clusterId, []);
        scheduleSave(clusterId);
      },
    };
  },
});

export default metricsServerHistoryInjectable;
