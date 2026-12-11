/**
 * Copyright (c) OpenLens Maintainers. All rights reserved.
 * Licensed under MIT License. See LICENSE in root directory for more information.
 */

import fs from "fs";
import os from "os";
import path from "path";
import { getDiForUnitTesting } from "../getDiForUnitTesting";
import type { KubeAuthProxy } from "../kube-auth-proxy/create-kube-auth-proxy.injectable";
import createKubeAuthProxyInjectable from "../kube-auth-proxy/create-kube-auth-proxy.injectable";
import broadcastMessageInjectable from "../../common/ipc/broadcast-message.injectable";
import writeJsonSyncInjectable from "../../common/fs/write-json-sync.injectable";
import type { Cluster } from "../../common/cluster/cluster";
import addClusterInjectable from "../../features/cluster/storage/common/add.injectable";

/**
 * The cluster storage file watcher resolves paths through the (memfs-mocked)
 * fs used inside core, while @kubernetes/client-node reads the kubeconfig
 * through the real fs. The fixture is therefore written to both.
 */
const kubeconfigFixture = (server: string | undefined): Record<string, unknown> => ({
  apiVersion: "v1",
  kind: "Config",
  clusters: [{
    name: "minikube",
    cluster: server ? { server } : {},
  }],
  contexts: [{
    name: "minikube",
    context: {
      cluster: "minikube",
      user: "minikube",
    },
  }],
  "current-context": "minikube",
  users: [{
    name: "minikube",
  }],
  preferences: {},
});

const writeKubeconfigEverywhere = (di: ReturnType<typeof getDiForUnitTesting>, file: string, fixture: Record<string, unknown>): void => {
  fs.writeFileSync(file, JSON.stringify(fixture, null, 2));
  di.inject(writeJsonSyncInjectable)(file, fixture);
};

describe("kube auth proxy tests (in-process)", () => {
  let broadcastMessageMock: jest.Mock;
  let kubeconfigDir: string;
  let cluster: Cluster;
  let kubeAuthProxy: KubeAuthProxy;

  beforeEach(() => {
    kubeconfigDir = fs.mkdtempSync(path.join(os.tmpdir(), "kube-auth-proxy-test-"));
  });

  afterEach(() => {
    kubeAuthProxy?.exit();
    fs.rmSync(kubeconfigDir, { recursive: true, force: true });
  });

  const setupCluster = (di: ReturnType<typeof getDiForUnitTesting>, kubeconfigFile: string): KubeAuthProxy => {
    broadcastMessageMock = jest.fn();
    di.override(broadcastMessageInjectable, () => broadcastMessageMock);

    const addCluster = di.inject(addClusterInjectable);

    cluster = addCluster({
      id: "foobar",
      kubeConfigPath: kubeconfigFile,
      contextName: "minikube",
    });

    return di.inject(createKubeAuthProxyInjectable, cluster)({});
  };

  it("calling exit multiple times shouldn't throw", () => {
    const di = getDiForUnitTesting();
    const kubeconfigFile = path.join(kubeconfigDir, "kubeconfig");

    writeKubeconfigEverywhere(di, kubeconfigFile, kubeconfigFixture("https://192.168.64.3:8443"));

    kubeAuthProxy = setupCluster(di, kubeconfigFile);

    kubeAuthProxy.exit();
    kubeAuthProxy.exit();
    kubeAuthProxy.exit();
  });

  it("run() starts the in-process proxy, assigns a port and broadcasts the startup", async () => {
    const di = getDiForUnitTesting();
    const kubeconfigFile = path.join(kubeconfigDir, "kubeconfig");

    writeKubeconfigEverywhere(di, kubeconfigFile, kubeconfigFixture("https://192.168.64.3:8443"));

    kubeAuthProxy = setupCluster(di, kubeconfigFile);

    await kubeAuthProxy.run();

    expect(kubeAuthProxy.port).toBeGreaterThan(0);
    expect(broadcastMessageMock).toBeCalledWith("cluster:foobar:connection-update", { message: "Authentication proxy started", level: "info" });
  });

  it("run() is idempotent while the proxy is running", async () => {
    const di = getDiForUnitTesting();
    const kubeconfigFile = path.join(kubeconfigDir, "kubeconfig");

    writeKubeconfigEverywhere(di, kubeconfigFile, kubeconfigFixture("https://192.168.64.3:8443"));

    kubeAuthProxy = setupCluster(di, kubeconfigFile);

    await kubeAuthProxy.run();
    await kubeAuthProxy.run();

    expect(broadcastMessageMock).toBeCalledWith("cluster:foobar:connection-update", { message: "Authentication proxy started", level: "info" });
  });

  it("exit() after run() does not throw and can be called repeatedly", async () => {
    const di = getDiForUnitTesting();
    const kubeconfigFile = path.join(kubeconfigDir, "kubeconfig");

    writeKubeconfigEverywhere(di, kubeconfigFile, kubeconfigFixture("https://192.168.64.3:8443"));

    kubeAuthProxy = setupCluster(di, kubeconfigFile);

    await kubeAuthProxy.run();

    kubeAuthProxy.exit();
    kubeAuthProxy.exit();
  });

  it("run() with a kubeconfig without a server broadcasts a startup failure instead of throwing", async () => {
    const di = getDiForUnitTesting();
    const kubeconfigFile = path.join(kubeconfigDir, "kubeconfig");

    writeKubeconfigEverywhere(di, kubeconfigFile, kubeconfigFixture("https://192.168.64.3:8443"));

    kubeAuthProxy = setupCluster(di, kubeconfigFile);

    // The cluster storage validates the kubeconfig on add, so the file is
    // corrupted only after registration (as if the file was edited meanwhile).
    writeKubeconfigEverywhere(di, kubeconfigFile, {
      ...kubeconfigFixture("https://192.168.64.3:8443"),
      clusters: [],
    });

    await kubeAuthProxy.run();

    const broadcastError = broadcastMessageMock.mock.calls
      .find(([channel]) => channel === "cluster:foobar:connection-update");

    expect(broadcastError).toBeDefined();
    expect(broadcastError[1].level).toBe("error");
    expect(broadcastError[1].message).toContain("Authentication proxy failed to start");
  });
});
