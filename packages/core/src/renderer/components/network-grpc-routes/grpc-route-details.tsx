/**
 * Copyright (c) OpenLens Maintainers. All rights reserved.
 * Licensed under MIT License. See LICENSE in root directory for more information.
 */

import React from "react";
import { observer } from "mobx-react";
import { DrawerTitle, DrawerItem } from "../drawer";
import type { KubeObjectDetailsProps } from "../kube-object-details";
import { GRPCRoute, backendRefText } from "@openlens/kube-object";
import type { Logger } from "@openlens/logger";
import { withInjectables } from "@ogre-tools/injectable-react";
import { loggerInjectionToken } from "@openlens/logger";

export interface GRPCRouteDetailsProps extends KubeObjectDetailsProps<GRPCRoute> {
}

interface Dependencies {
  logger: Logger;
}

@observer
class NonInjectedGRPCRouteDetails extends React.Component<GRPCRouteDetailsProps & Dependencies> {
  render() {
    const { object: grpcRoute } = this.props;

    if (!grpcRoute) {
      return null;
    }

    if (!(grpcRoute instanceof GRPCRoute)) {
      this.props.logger.error("[GRPCRouteDetails]: passed object that is not an instanceof GRPCRoute", grpcRoute);

      return null;
    }

    const rules = grpcRoute.getRules();

    return (
      <div className="GRPCRouteDetails">
        <DrawerTitle>Hostnames</DrawerTitle>
        <p>{grpcRoute.getHostnames()}</p>

        <DrawerTitle>Parent References</DrawerTitle>
        <p>{grpcRoute.getParentRefs()}</p>

        <DrawerTitle>Rules</DrawerTitle>
        {
          rules.length === 0
            ? <p>None</p>
            : (
              rules.map((rule, index) => (
                <div key={index} className="rule">
                  <DrawerItem name="Matches">
                    {(rule.matches?.length ?? 0) === 0
                      ? "All methods"
                      : rule.matches!.map((match, matchIndex) => (
                        <div key={matchIndex}>
                          {match.method
                            ? [
                              match.method.service ? `service: ${match.method.service}` : undefined,
                              match.method.method ? `method: ${match.method.method}` : undefined,
                              match.method.type ? `type: ${match.method.type}` : undefined,
                            ].filter(Boolean).join(", ") || "Any method"
                            : "Any method"}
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

export const GRPCRouteDetails = withInjectables<Dependencies, GRPCRouteDetailsProps>(
  NonInjectedGRPCRouteDetails,
  {
    getProps: (di, props) => ({
      ...props,
      logger: di.inject(loggerInjectionToken),
    }),
  },
);
