/**
 * Copyright (c) OpenLens Maintainers. All rights reserved.
 * Licensed under MIT License. See LICENSE in root directory for more information.
 */
import { getInjectable } from "@ogre-tools/injectable";
import electronDialogInjectable from "./electron-dialog.injectable";

export interface ShowMessagePopupOptions {
  textWidth?: number;

  /**
   * Path to an icon to show in the dialog. When omitted the platform's
   * default (in development the Electron default) icon is shown.
   */
  icon?: string;
}

export type ShowMessagePopup = (title: string, message: string, detail: string, options?: ShowMessagePopupOptions) => void;

const showMessagePopupInjectable = getInjectable({
  id: "show-message-popup",

  instantiate: (di): ShowMessagePopup => {
    const dialog = di.inject(electronDialogInjectable);

    return async (title, message, detail, options = {}) => {
      await dialog.showMessageBox({
        title,
        message,
        detail,
        type: "info",
        buttons: ["Close"],
        ...options,
      });
    };
  },
});

export default showMessagePopupInjectable;
