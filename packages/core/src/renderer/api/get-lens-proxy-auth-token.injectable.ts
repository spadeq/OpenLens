/**
 * Copyright (c) OpenLens Maintainers. All rights reserved.
 * Licensed under MIT License. See LICENSE in root directory for more information.
 */
import { getInjectable } from "@ogre-tools/injectable";
import { ipcRenderer } from "electron";
import { getLensProxyAuthTokenInjectionToken, type GetLensProxyAuthToken } from "../../common/fetch/lens-proxy-auth-token.injectable";

const getLensProxyAuthTokenRendererInjectable = getInjectable({
  id: "get-lens-proxy-auth-token-renderer",
  instantiate: (di): GetLensProxyAuthToken => {
    let cachedToken: string | undefined;

    return async () => {
      if (typeof cachedToken === "string") {
        return cachedToken;
      }

      /**
       * Do NOT cache a failed/absent result: the first invoke can race the
       * main process registering the handler (renderer windows can load
       * before/around proxy start), so retry until the handler answers.
       */
      cachedToken = await ipcRenderer
        .invoke("lens-proxy:auth-token")
        .then(token => (typeof token === "string" ? token : undefined))
        .catch(() => undefined);

      return cachedToken;
    };
  },
  injectionToken: getLensProxyAuthTokenInjectionToken,
});

export default getLensProxyAuthTokenRendererInjectable;
