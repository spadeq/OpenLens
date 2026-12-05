/**
 * Copyright (c) OpenLens Maintainers. All rights reserved.
 * Licensed under MIT License. See LICENSE in root directory for more information.
 */
import { getInjectable } from "@ogre-tools/injectable";
import { loggerInjectionToken } from "@openlens/logger";
import extensionLoaderInjectable from "../../../extensions/extension-loader/extension-loader.injectable";
import showErrorPopupInjectable from "../../electron-app/features/show-error-popup.injectable";
import { onLoadOfApplicationInjectionToken } from "@openlens/application";
import setupShellInjectable from "../../../features/shell-sync/main/setup-shell.injectable";

const initializeExtensionsInjectable = getInjectable({
  id: "initialize-extensions",

  instantiate: (di) => ({
    run: async () => {
      const logger = di.inject(loggerInjectionToken);
      const extensionLoader = di.inject(extensionLoaderInjectable);
      const showErrorPopup = di.inject(showErrorPopupInjectable);

      logger.info("🧩 Initializing extensions");

      try {
        await extensionLoader.init();
      } catch (error: any) {
        showErrorPopup(
          "Lens Error",
          `Could not load extensions${error?.message ? `: ${error.message}` : ""}`,
        );

        console.error(error);
        console.trace();
      }
    },
    runAfter: setupShellInjectable,
  }),

  causesSideEffects: true,

  injectionToken: onLoadOfApplicationInjectionToken,
});

export default initializeExtensionsInjectable;
