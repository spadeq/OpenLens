/**
 * Copyright (c) OpenLens Maintainers. All rights reserved.
 * Licensed under MIT License. See LICENSE in root directory for more information.
 */
import { getInjectable } from "@ogre-tools/injectable";
import { loggerInjectionToken } from "@openlens/logger";
import httpProxy from "http-proxy";
import path from "path";
import { webpackDevServerPort } from "../../../../webpack/vars";
import type { LensApiRequest, RouteResponse } from "../../router/route";

const devStaticFileRouteHandlerInjectable = getInjectable({
  id: "dev-static-file-route-handler",
  instantiate: (di) => {
    const logger = di.inject(loggerInjectionToken);
    const proxy = httpProxy.createProxy();
    const proxyTarget = `http://127.0.0.1:${webpackDevServerPort}`;

    return async ({ raw: { req, res }, params }: LensApiRequest<"/{path*}">): Promise<RouteResponse<Buffer>> => {
      const filePath = (!params.path || params.path === "/")
        ? "/build/index.html"
        : path.posix.extname(params.path)
          ? params.path
          : "/build/index.html";

      req.url = filePath;

      proxy.once("error", (error, _req, proxyRes) => {
        logger.warn(
          `[DEV-STATIC-FILE]: failed to proxy request for ${req.url} to ${proxyTarget}`,
          { error: String(error) },
        );

        // The proxy may have already written the headers before failing.
        if (!proxyRes && !res.headersSent) {
          res.writeHead(502, { "content-type": "text/plain" });
        }

        res.end("Lens development server is not ready yet, try again shortly.");
      });

      proxy.web(req, res, { target: proxyTarget });

      return { proxy };
    };
  },
});

export default devStaticFileRouteHandlerInjectable;
