/**
 * Copyright (c) OpenLens Maintainers. All rights reserved.
 * Licensed under MIT License. See LICENSE in root directory for more information.
 */
import { getInjectable } from "@ogre-tools/injectable";
import type { HelmReleaseRevision } from "../../common/k8s-api/endpoints/helm-releases.api/request-history.injectable";
import execHelmInjectable from "./exec-helm/exec-helm.injectable";
import { isDns1123Subdomain, isDns1123Label } from "../../common/utils";

export interface GetHelmReleaseHistoryData {
  name: string;
  namespace: string;
}

export type GetHelmReleaseHistory = (kubeconfigPath: string, data: GetHelmReleaseHistoryData) => Promise<HelmReleaseRevision[]>;

const getHelmReleaseHistoryInjectable = getInjectable({
  id: "get-helm-release-history",
  instantiate: (di): GetHelmReleaseHistory => {
    const execHelm = di.inject(execHelmInjectable);

    return async (kubeconfigPath, { name, namespace }) => {
      if (!isDns1123Subdomain(name) || !isDns1123Label(namespace)) {
        throw new Error(`Invalid helm history request (release=${name}, namespace=${namespace})`);
      }

      const result = await execHelm([
        "history",
        "--output", "json",
        "--namespace", namespace,
        "--kubeconfig", kubeconfigPath,
        "--",
        name,
      ]);

      if (result.callWasSuccessful) {
        return JSON.parse(result.response);
      }

      throw result.error;
    };
  },
});

export default getHelmReleaseHistoryInjectable;
