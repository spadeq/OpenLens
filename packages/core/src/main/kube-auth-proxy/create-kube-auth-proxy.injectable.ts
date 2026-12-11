/**
 * Copyright (c) OpenLens Maintainers. All rights reserved.
 * Licensed under MIT License. See LICENSE in root directory for more information.
 */
import { getInjectable, lifecycleEnum } from "@ogre-tools/injectable";
import type { Cluster } from "../../common/cluster/cluster";
import { loggerInjectionToken } from "@openlens/logger";
import { observable, when } from "mobx";
import assert from "assert";
import clusterApiUrlInjectable from "../../features/cluster/connections/main/api-url.injectable";
import kubeAuthProxyCertificateInjectable from "./kube-auth-proxy-certificate.injectable";
import broadcastConnectionUpdateInjectable from "../cluster/broadcast-connection-update.injectable";
import randomBytesInjectable from "../../common/utils/random-bytes.injectable";
import { createNodeKubeAuthProxy } from "./node-kube-auth-proxy";
import type { NodeKubeAuthProxyHandle } from "./node-kube-auth-proxy";

export interface KubeAuthProxy {
  readonly apiPrefix: string;
  readonly port: number;
  run: () => Promise<void>;
  exit: () => void;
}

export type CreateKubeAuthProxy = (env: NodeJS.ProcessEnv) => KubeAuthProxy;

const createKubeAuthProxyInjectable = getInjectable({
  id: "create-kube-auth-proxy",

  instantiate: (di, cluster): CreateKubeAuthProxy => {
    const logger = di.inject(loggerInjectionToken);
    const randomBytes = di.inject(randomBytesInjectable);
    const clusterApiUrl = di.inject(clusterApiUrlInjectable, cluster);
    const broadcastConnectionUpdate = di.inject(broadcastConnectionUpdateInjectable, cluster);

    return (_env) => {
      const ready = observable.box(false);
      const apiPrefix = `/${randomBytes(8).toString("hex")}`;
      let proxy: NodeKubeAuthProxyHandle | undefined;

      const exit = () => {
        ready.set(false);

        if (proxy) {
          logger.debug("[KUBE-AUTH]: stopping local proxy", cluster.getMeta());
          proxy.stop();
          proxy = undefined;
        }
      };

      const run = async (): Promise<void> => {
        if (proxy) {
          return when(() => ready.get());
        }

        try {
          const apiUrl = await clusterApiUrl();
          const certificate = di.inject(kubeAuthProxyCertificateInjectable, apiUrl.hostname);

          proxy = createNodeKubeAuthProxy({
            kubeconfigPath: cluster.kubeConfigPath.get(),
            contextName: cluster.contextName.get() || undefined,
            apiPrefix,
            certificate: {
              cert: certificate.cert,
              private: certificate.private,
            },
            logger,
            onConnectionUpdate: broadcastConnectionUpdate,
          });

          await proxy.start();
          ready.set(true);
        } catch (error) {
          reportStartFailure(error);
          exit();
        }
      };

      const reportStartFailure = (error: unknown): void => {
        const message = error instanceof Error ? error.message : String(error);

        logger.error(`[KUBE-AUTH-PROXY]: failed to start: ${message}`);

        broadcastConnectionUpdate({
          level: "error",
          message: `Authentication proxy failed to start: ${message}`,
        });
      };

      return {
        apiPrefix,
        exit,
        run,
        get port() {
          assert(proxy, "port has not yet been initialized");

          return proxy.port;
        },
      };
    };
  },
  lifecycle: lifecycleEnum.keyedSingleton({
    getInstanceKey: (di, cluster: Cluster) => cluster.id,
  }),
});

export default createKubeAuthProxyInjectable;
