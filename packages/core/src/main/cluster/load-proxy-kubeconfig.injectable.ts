/**
 * Copyright (c) OpenLens Maintainers. All rights reserved.
 * Licensed under MIT License. See LICENSE in root directory for more information.
 */
import type { KubeConfig } from "@kubernetes/client-node";
import { getInjectable, lifecycleEnum } from "@ogre-tools/injectable";
import type { Cluster } from "../../common/cluster/cluster";
import loadConfigFromFileInjectable from "../../common/kube-helpers/load-config-from-file.injectable";
import kubeconfigManagerInjectable from "../kubeconfig-manager/kubeconfig-manager.injectable";
import { getLensProxyAuthTokenInjectionToken } from "../../common/fetch/lens-proxy-auth-token.injectable";

export type LoadProxyKubeconfig = () => Promise<KubeConfig>;

const loadProxyKubeconfigInjectable = getInjectable({
  id: "load-proxy-kubeconfig",
  instantiate: (di, cluster) => {
    const loadConfigFromFile = di.inject(loadConfigFromFileInjectable);
    const proxyKubeconfigManager = di.inject(kubeconfigManagerInjectable, cluster);
    const getLensProxyAuthToken = di.inject(getLensProxyAuthTokenInjectionToken);

    return async () => {
      const proxyKubeconfigPath = await proxyKubeconfigManager.ensurePath();
      const { config } = await loadConfigFromFile(proxyKubeconfigPath);

      /**
       * The proxy kubeconfig points at lens-proxy (`https://127.0.0.1:<port>/<clusterId>`),
       * so every client-node request made with it goes through the proxy's
       * privileged endpoints. Embed the per-run auth token into each API
       * client created from this config.
       */
      const token = await getLensProxyAuthToken();

      if (token) {
        const makeApiClient = config.makeApiClient.bind(config);

        config.makeApiClient = ((apiClientType) => {
          const apiClient = makeApiClient(apiClientType);

          apiClient.defaultHeaders = {
            ...apiClient.defaultHeaders,
            "x-lens-auth-token": token,
          };

          return apiClient;
        }) as KubeConfig["makeApiClient"];
      }

      return config;
    };
  },
  lifecycle: lifecycleEnum.keyedSingleton({
    getInstanceKey: (di, cluster: Cluster) => cluster.id,
  }),
});

export default loadProxyKubeconfigInjectable;
