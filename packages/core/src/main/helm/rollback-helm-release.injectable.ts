/**
 * Copyright (c) OpenLens Maintainers. All rights reserved.
 * Licensed under MIT License. See LICENSE in root directory for more information.
 */
import { getInjectable } from "@ogre-tools/injectable";
import execHelmInjectable from "./exec-helm/exec-helm.injectable";
import { isDns1123Subdomain, isDns1123Label } from "../../common/utils";

export interface RollbackHelmReleaseData {
  name: string;
  namespace: string;
  revision: number;
}

export type RollbackHelmRelease = (kubeconfigPath: string, data: RollbackHelmReleaseData) => Promise<void>;

const rollbackHelmReleaseInjectable = getInjectable({
  id: "rollback-helm-release",
  instantiate: (di): RollbackHelmRelease => {
    const execHelm = di.inject(execHelmInjectable);

    return async (kubeconfigPath, { name, namespace, revision }) => {
      if (!isDns1123Subdomain(name) || !isDns1123Label(namespace)) {
        throw new Error(`Invalid helm rollback request (release=${name}, namespace=${namespace})`);
      }

      const result = await execHelm([
        "rollback",
        "--namespace", namespace,
        "--kubeconfig", kubeconfigPath,
        "--",
        name,
        `${revision}`,
      ]);

      if (!result.callWasSuccessful) {
        throw result.error;
      }
    };
  },
});

export default rollbackHelmReleaseInjectable;
