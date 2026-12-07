/**
 * Copyright (c) OpenLens Maintainers. All rights reserved.
 * Licensed under MIT License. See LICENSE in root directory for more information.
 */

import EventEmitter from "events";
import { getGlobalOverride } from "@openlens/test-utils";
import nativeThemeInjectable from "./native-theme.injectable";

export default getGlobalOverride(nativeThemeInjectable, () => Object.assign(new EventEmitter(), {
  shouldUseDarkColors: true,
  inForcedColorsMode: true,
  prefersReducedTransparency: false,
  shouldUseHighContrastColors: false,
  shouldUseInvertedColorScheme: false,
  shouldDifferentiateWithoutColor: false,
  shouldUseDarkColorsForSystemIntegratedUI: false,
  themeSource: "dark" as const,
}));
