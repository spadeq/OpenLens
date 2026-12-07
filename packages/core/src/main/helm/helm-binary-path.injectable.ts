/**
 * Copyright (c) OpenLens Maintainers. All rights reserved.
 * Licensed under MIT License. See LICENSE in root directory for more information.
 */
import { getInjectable } from "@ogre-tools/injectable";
import binaryNameInjectable from "../../common/utils/binary-name.injectable";

/**
 * Helm is resolved from the operating system (PATH), it is no longer bundled
 * with the application.
 */
const helmBinaryPathInjectable = getInjectable({
  id: "helm-binary-path",
  instantiate: (di) => di.inject(binaryNameInjectable, "helm"),
});

export default helmBinaryPathInjectable;
