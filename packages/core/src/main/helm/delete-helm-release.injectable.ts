/**
 * Copyright (c) OpenLens Maintainers. All rights reserved.
 * Licensed under MIT License. See LICENSE in root directory for more information.
 */
import { getInjectable } from "@ogre-tools/injectable";
import execHelmInjectable from "./exec-helm/exec-helm.injectable";
import { isDns1123Subdomain, isDns1123Label } from "../../common/utils";

export interface DeleteHelmReleaseData {
  name: string;
  namespace: string;
}

export type DeleteHelmRelease = (kubeconfigPath: string, data: DeleteHelmReleaseData) => Promise<string>;

const deleteHelmReleaseInjectable = getInjectable({
  id: "delete-helm-release",
  instantiate: (di): DeleteHelmRelease => {
    const execHelm = di.inject(execHelmInjectable);

    return async (kubeconfigPath, { name, namespace }) => {
      if (!isDns1123Subdomain(name) || !isDns1123Label(namespace)) {
        throw new Error(`Invalid helm delete request (release=${name}, namespace=${namespace})`);
      }

      const result = await execHelm([
        "delete",
        "--namespace", namespace,
        "--kubeconfig", kubeconfigPath,
        "--",
        name,
      ]);

      if (result.callWasSuccessful) {
        return result.response;
      }

      throw result.error;
    };
  },
});

export default deleteHelmReleaseInjectable;
