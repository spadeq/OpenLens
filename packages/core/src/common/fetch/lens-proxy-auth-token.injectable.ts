/**
 * Copyright (c) OpenLens Maintainers. All rights reserved.
 * Licensed under MIT License. See LICENSE in root directory for more information.
 */
import { getInjectionToken } from "@ogre-tools/injectable";

/**
 * Returns the per-run secret token that lens-proxy requires on every request
 * that touches a privileged route (`/api`, `/api-kube`) or websocket upgrade,
 * or `undefined` when the caller cannot provide one.
 */
export type GetLensProxyAuthToken = () => Promise<string | undefined>;

export const getLensProxyAuthTokenInjectionToken = getInjectionToken<GetLensProxyAuthToken>({
  id: "get-lens-proxy-auth-token",
});
