/**
 * Copyright (c) OpenLens Maintainers. All rights reserved.
 * Licensed under MIT License. See LICENSE in root directory for more information.
 */
import { getInjectable } from "@ogre-tools/injectable";
import type { KubectlDependencies } from "./kubectl";
import { Kubectl } from "./kubectl";
import directoryForKubectlBinariesInjectable from "../../common/app-paths/directory-for-kubectl-binaries/directory-for-kubectl-binaries.injectable";
import kubectlBinaryNameInjectable from "./binary-name.injectable";
import getDirnameOfPathInjectable from "../../common/path/get-dirname.injectable";
import joinPathsInjectable from "../../common/path/join-paths.injectable";
import { loggerInjectionToken } from "@openlens/logger";
import execFileInjectable from "../../common/fs/exec-file.injectable";
import userPreferencesStateInjectable from "../../features/user-preferences/common/state.injectable";

export type CreateKubectl = (version?: string) => Kubectl;

const createKubectlInjectable = getInjectable({
  id: "create-kubectl",

  instantiate: (di): CreateKubectl => {
    const dependencies: KubectlDependencies = {
      state: di.inject(userPreferencesStateInjectable),
      directoryForKubectlBinaries: di.inject(directoryForKubectlBinariesInjectable),
      kubectlBinaryName: di.inject(kubectlBinaryNameInjectable),
      logger: di.inject(loggerInjectionToken),
      getDirnameOfPath: di.inject(getDirnameOfPathInjectable),
      joinPaths: di.inject(joinPathsInjectable),
      execFile: di.inject(execFileInjectable),
    };

    return (version = "") => new Kubectl(dependencies, version);
  },
});

export default createKubectlInjectable;
