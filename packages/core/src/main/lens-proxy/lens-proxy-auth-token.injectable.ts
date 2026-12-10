/**
 * Copyright (c) OpenLens Maintainers. All rights reserved.
 * Licensed under MIT License. See LICENSE in root directory for more information.
 */
import { getInjectable } from "@ogre-tools/injectable";
import crypto from "crypto";
import { ipcMainHandle } from "../../common/ipc";
import { getLensProxyAuthTokenInjectionToken, type GetLensProxyAuthToken } from "../../common/fetch/lens-proxy-auth-token.injectable";

/**
 * The lens-proxy only listens on the loopback interface, but any process on
 * the machine could still reach it. This per-run random token guards all
 * privileged requests:
 *
 * - the main process embeds it in its own requests (lens-fetch),
 * - the renderer retrieves it over IPC once per window and embeds it in every
 *   JsonApi request (`x-lens-auth-token` header) and websocket upgrade
 *   (`auth` query param),
 * - lens-proxy verifies it before routing `/api` and `/api-kube` requests.
 */
const lensProxyAuthTokenInjectable = getInjectable({
  id: "lens-proxy-auth-token",
  instantiate: (di): GetLensProxyAuthToken => {
    const token = crypto.randomBytes(32).toString("base64");
    let ipcHandlerRegistered = false;

    /**
     * The IPC channel is registered on first use instead of at instantiation
     * time: instantiating must stay side-effect free because this injectable
     * is part of the kubeconfig-manager dependency graph, which other
     * containers (tests) instantiate where the legacy-global IPC helpers are
     * not resolvable.
     */
    return async () => {
      if (!ipcHandlerRegistered) {
        ipcHandlerRegistered = true;

        ipcMainHandle("lens-proxy:auth-token", () => token);
      }

      return token;
    };
  },
  injectionToken: getLensProxyAuthTokenInjectionToken,
});

export default lensProxyAuthTokenInjectable;
