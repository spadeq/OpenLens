/**
 * Copyright (c) OpenLens Maintainers. All rights reserved.
 * Licensed under MIT License. See LICENSE in root directory for more information.
 */
import { getInjectable } from "@ogre-tools/injectable";
import showMessagePopupInjectable from "../../../../../../main/electron-app/features/show-message-popup.injectable";
import isWindowsInjectable from "../../../../../../common/vars/is-windows.injectable";
import appNameInjectable from "../../../../../../common/vars/app-name.injectable";
import productNameInjectable from "../../../../../../common/vars/product-name.injectable";
import extensionApiVersionInjectable from "../../../../../../common/vars/extension-api-version.injectable";
import applicationCopyrightInjectable from "../../../../../../common/vars/application-copyright.injectable";
import lensResourcesDirInjectable from "../../../../../../common/vars/lens-resources-dir.injectable";
import getAbsolutePathInjectable from "../../../../../../common/path/get-absolute-path.injectable";
import pathExistsInjectable from "../../../../../../common/fs/path-exists.injectable";
import { buildVersionInitializable } from "../../../../../vars/build-version/common/token";

const showAboutInjectable = getInjectable({
  id: "show-about",

  instantiate: (di) => {
    const buildVersion = di.inject(buildVersionInitializable.stateToken);
    const extensionApiVersion = di.inject(extensionApiVersionInjectable);
    const showMessagePopup = di.inject(showMessagePopupInjectable);
    const isWindows = di.inject(isWindowsInjectable);
    const appName = di.inject(appNameInjectable);
    const productName = di.inject(productNameInjectable);
    const applicationCopyright = di.inject(applicationCopyrightInjectable);
    const lensResourcesDir = di.inject(lensResourcesDirInjectable);
    const getAbsolutePath = di.inject(getAbsolutePathInjectable);
    const pathExists = di.inject(pathExistsInjectable);

    return async () => {
      const appInfo = [
        `${appName}: ${buildVersion}`,
        `Extension API: ${extensionApiVersion}`,
        `Electron: ${process.versions.electron}`,
        `Chrome: ${process.versions.chrome}`,
        `Node: ${process.versions.node}`,
        applicationCopyright,
      ];

      // Show the application's own icon in the dialog instead of the
      // Electron default one (which is what is shown in development).
      const iconPath = getAbsolutePath(lensResourcesDir, "build/icon.png");
      const icon = (await pathExists(iconPath))
        ? iconPath
        : undefined;

      showMessagePopup(
        `${isWindows ? " ".repeat(2) : ""}${appName}`,
        productName,
        appInfo.join("\r\n"),
        {
          icon,
        },
      );
    };
  },
});

export default showAboutInjectable;
