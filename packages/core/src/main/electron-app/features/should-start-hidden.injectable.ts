/**
 * Copyright (c) OpenLens Maintainers. All rights reserved.
 * Licensed under MIT License. See LICENSE in root directory for more information.
 */
import { getInjectable } from "@ogre-tools/injectable";
import commandLineArgumentsInjectable from "../../utils/command-line-arguments.injectable";

const shouldStartHiddenInjectable = getInjectable({
  id: "should-start-hidden",

  instantiate: (di) => {
    const commandLineArguments = di.inject(commandLineArgumentsInjectable);

    // Start the app without showing the main window when auto starting on login
    // (On Windows and Linux, we get a flag. On MacOS, we get special API.)
    // Electron 45 removed `wasOpenedAsHidden` from LoginItemSettings, so the
    // macOS hidden-launch detection now relies on the --hidden flag alone.
    return commandLineArguments.includes("--hidden");
  },
});

export default shouldStartHiddenInjectable;
