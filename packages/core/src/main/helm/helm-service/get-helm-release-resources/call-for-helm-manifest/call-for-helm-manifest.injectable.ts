/**
 * Copyright (c) OpenLens Maintainers. All rights reserved.
 * Licensed under MIT License. See LICENSE in root directory for more information.
 */
import { getInjectable } from "@ogre-tools/injectable";
import type { AsyncResult } from "@openlens/utilities";
import { isObject } from "@openlens/utilities";
import execHelmInjectable from "../../../exec-helm/exec-helm.injectable";
import yaml from "js-yaml";
import type { KubeJsonApiData, KubeJsonApiDataList } from "@openlens/kube-object";
import { isDns1123Subdomain, isDns1123Label } from "../../../../../common/utils";

const requestHelmManifestInjectable = getInjectable({
  id: "request-helm-manifest",

  instantiate: (di) => {
    const execHelm = di.inject(execHelmInjectable);

    return async (
      name: string,
      namespace: string,
      kubeconfigPath: string,
    ): AsyncResult<(KubeJsonApiData | KubeJsonApiDataList)[]> => {
      if (!isDns1123Subdomain(name) || !isDns1123Label(namespace)) {
        return { callWasSuccessful: false, error: `Invalid helm manifest request (release=${name}, namespace=${namespace})` };
      }

      const result = await execHelm([
        "get",
        "manifest",
        "--namespace",
        namespace,
        "--kubeconfig",
        kubeconfigPath,
        "--",
        name,
      ]);

      if (!result.callWasSuccessful) {
        return { callWasSuccessful: false, error: result.error.message };
      }

      return {
        callWasSuccessful: true,
        response: yaml
          .loadAll(result.response)
          .filter(isObject) as unknown as KubeJsonApiData[],
      };
    };

  },
});

export default requestHelmManifestInjectable;
