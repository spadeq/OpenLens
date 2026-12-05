/**
 * Copyright (c) OpenLens Maintainers. All rights reserved.
 * Licensed under MIT License. See LICENSE in root directory for more information.
 */
import { getInjectable } from "@ogre-tools/injectable";
import type { TerminalFont } from "./token";

export type LoadTerminalFont = (font: TerminalFont) => Promise<void>;

const loadTerminalFontInjectable = getInjectable({
  id: "load-terminal-font",
  instantiate: (): LoadTerminalFont => async (font) => {
    /**
     * NOTE: Do not use `document.fonts.check()` as a guard here — for a family
     * with no registered FontFace yet it returns `true` (vacuously, since no
     * face needs loading), which made the terminal fall back to the generic
     * monospace font. Instead, always register and load the face.
     */
    const fontFace = new FontFace(font.name, `url(${font.url})`);

    document.fonts.add(fontFace);

    await fontFace.load();
  },
  causesSideEffects: true,
});

export default loadTerminalFontInjectable;
