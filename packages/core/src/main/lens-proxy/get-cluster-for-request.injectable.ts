/**
 * Copyright (c) OpenLens Maintainers. All rights reserved.
 * Licensed under MIT License. See LICENSE in root directory for more information.
 */
import { getInjectable } from "@ogre-tools/injectable";
import { getClusterIdFromHost } from "../../common/utils";
import { apiKubePrefix } from "../../common/vars";
import getClusterByIdInjectable from "../../features/cluster/storage/common/get-by-id.injectable";
import type { GetClusterForRequest } from "./lens-proxy";

const getClusterForRequestInjectable = getInjectable({
  id: "get-cluster-for-request",
  instantiate: (di): GetClusterForRequest => {
    const getClusterById = di.inject(getClusterByIdInjectable);

    return (req) => {
      if (!req.headers.host) {
        return undefined;
      }

      const [requestHost] = req.headers.host.split(":");

      // lens-server is connecting to 127.0.0.1:<port>/<uid>
      if (requestHost === "127.0.0.1") {
        if (!req.url) {
          return undefined;
        }

        const clusterId = req.url.split("/")[1];
        const cluster = getClusterById(clusterId);

        if (cluster) {
        // we need to swap path prefix so that request is proxied to kube api
          req.url = req.url.replace(`/${clusterId}`, apiKubePrefix);
        }

        return cluster;
      }

      const clusterId = getClusterIdFromHost(req.headers.host);

      if (!clusterId) {
        return undefined;
      }

      return getClusterById(clusterId);
    };
  },
});

export default getClusterForRequestInjectable;
