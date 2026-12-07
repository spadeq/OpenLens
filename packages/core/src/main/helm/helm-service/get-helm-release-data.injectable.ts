/**
 * Copyright (c) OpenLens Maintainers. All rights reserved.
 * Licensed under MIT License. See LICENSE in root directory for more information.
 */
import type { AsyncResult } from "@openlens/utilities";
import { isObject, json } from "@openlens/utilities";
import { getInjectable } from "@ogre-tools/injectable";
import type { HelmReleaseData } from "../../../features/helm-releases/common/channels";
import execHelmInjectable from "../exec-helm/exec-helm.injectable";
import { isDns1123Subdomain, isDns1123Label } from "../../../common/utils";

export type GetHelmReleaseData = (
  name: string,
  namespace: string,
  kubeconfigPath: string,
) => AsyncResult<HelmReleaseData, string>;

const getHelmReleaseDataInjectable = getInjectable({
  id: "get-helm-release-data",
  instantiate: (di): GetHelmReleaseData => {
    const execHelm = di.inject(execHelmInjectable);

    return async (releaseName, namespace, proxyKubeconfigPath) => {
      if (!isDns1123Subdomain(releaseName) || !isDns1123Label(namespace)) {
        return {
          callWasSuccessful: false,
          error: `Invalid helm release request (release=${releaseName}, namespace=${namespace})`,
        };
      }

      const result = await execHelm([
        "status",
        "--namespace",
        namespace,
        "--kubeconfig",
        proxyKubeconfigPath,
        "--output",
        "json",
        "--",
        releaseName,
      ]);

      if (!result.callWasSuccessful) {
        return {
          callWasSuccessful: false,
          error: `Failed to execute helm: ${result.error}`,
        };
      }

      const parseResult = json.parse(result.response);

      if (!parseResult.callWasSuccessful) {
        return {
          callWasSuccessful: false,
          error: `Failed to parse helm response: ${parseResult.error}`,
        };
      }

      const release = parseResult.response;

      if (!isObject(release) || Array.isArray(release)) {
        return {
          callWasSuccessful: false,
          error: `Helm response is not an object: ${JSON.stringify(release)}`,
        };
      }

      return {
        callWasSuccessful: true,
        response: release as unknown as HelmReleaseData,
      };
    };
  },
});

export default getHelmReleaseDataInjectable;
