/**
 * Copyright (c) OpenLens Maintainers. All rights reserved.
 * Licensed under MIT License. See LICENSE in root directory for more information.
 */

import React from "react";
import { observer } from "mobx-react";
import { DrawerTitle, DrawerItem } from "../drawer";
import type { KubeObjectDetailsProps } from "../kube-object-details";
import { HTTPRoute, backendRefText } from "@openlens/kube-object";
import type { Logger } from "@openlens/logger";
import { withInjectables } from "@ogre-tools/injectable-react";
import { loggerInjectionToken } from "@openlens/logger";

export interface HTTPRouteDetailsProps extends KubeObjectDetailsProps<HTTPRoute> {
}

interface Dependencies {
  logger: Logger;
}

@observer
class NonInjectedHTTPRouteDetails extends React.Component<HTTPRouteDetailsProps & Dependencies> {
  render() {
    const { object: httpRoute } = this.props;

    if (!httpRoute) {
      return null;
    }

    if (!(httpRoute instanceof HTTPRoute)) {
      this.props.logger.error("[HTTPRouteDetails]: passed object that is not an instanceof HTTPRoute", httpRoute);

      return null;
    }

    const rules = httpRoute.getRules();

    return (
      <div className="HTTPRouteDetails">
        <DrawerTitle>Hostnames</DrawerTitle>
        <p>{httpRoute.getHostnames()}</p>

        <DrawerTitle>Parent References</DrawerTitle>
        <p>{httpRoute.getParentRefs()}</p>

        <DrawerTitle>Rules</DrawerTitle>
        {
          rules.length === 0
            ? <p>None</p>
            : (
              rules.map((rule, index) => (
                <div key={index} className="rule">
                  <DrawerItem name="Matches">
                    {(rule.matches?.length ?? 0) === 0
                      ? "All requests"
                      : rule.matches!.map((match, matchIndex) => (
                        <div key={matchIndex}>
                          {[
                            match.path?.value ? `path ${match.path.type ?? "PathPrefix"}: ${match.path.value}` : undefined,
                            match.method ? `method: ${match.method}` : undefined,
                            ...(match.headers?.map(header => `header ${header.type ?? "Exact"}: ${header.name}=${header.value}`) ?? []),
                            ...(match.queryParams?.map(param => `query ${param.type ?? "Exact"}: ${param.name}=${param.value}`) ?? []),
                          ].filter(Boolean).join(", ")}
                        </div>
                      ))}
                  </DrawerItem>
                  <DrawerItem name="Backend Refs">
                    {(rule.backendRefs?.length ?? 0) === 0
                      ? "None"
                      : rule.backendRefs!.map((backendRef, backendRefIndex) => (
                        <div key={backendRefIndex}>{backendRefText(backendRef)}</div>
                      ))}
                  </DrawerItem>
                </div>
              ))
            )
        }
      </div>
    );
  }
}

export const HTTPRouteDetails = withInjectables<Dependencies, HTTPRouteDetailsProps>(
  NonInjectedHTTPRouteDetails,
  {
    getProps: (di, props) => ({
      ...props,
      logger: di.inject(loggerInjectionToken),
    }),
  },
);
