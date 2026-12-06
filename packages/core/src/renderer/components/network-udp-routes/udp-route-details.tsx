/**
 * Copyright (c) OpenLens Maintainers. All rights reserved.
 * Licensed under MIT License. See LICENSE in root directory for more information.
 */

import React from "react";
import { observer } from "mobx-react";
import { DrawerTitle, DrawerItem } from "../drawer";
import type { KubeObjectDetailsProps } from "../kube-object-details";
import { UDPRoute, parentRefText } from "@openlens/kube-object";
import type { Logger } from "@openlens/logger";
import { withInjectables } from "@ogre-tools/injectable-react";
import { loggerInjectionToken } from "@openlens/logger";

export interface UDPRouteDetailsProps extends KubeObjectDetailsProps<UDPRoute> {
}

interface Dependencies {
  logger: Logger;
}

@observer
class NonInjectedUDPRouteDetails extends React.Component<UDPRouteDetailsProps & Dependencies> {
  render() {
    const { object: route } = this.props;

    if (!route) {
      return null;
    }

    if (!(route instanceof UDPRoute)) {
      this.props.logger.error("[UDPRouteDetails]: passed object that is not an instanceof UDPRoute", route);

      return null;
    }

    const parents = route.status?.parents ?? [];

    return (
      <div className="UDPRouteDetails">
        <DrawerTitle>Parent References</DrawerTitle>
        <p>{route.getParentRefs()}</p>

        {
          parents.length > 0 && (
            <>
              <DrawerTitle>Status</DrawerTitle>
              {parents.map((parent, index) => (
                <div key={index}>
                  <DrawerItem name="Parent">{parent.parentRef ? parentRefText(parent.parentRef) : ""}</DrawerItem>
                  {(parent.conditions?.length ?? 0) > 0 && parent.conditions!.map((condition, conditionIndex) => (
                    <DrawerItem
                      key={conditionIndex}
                      name={condition.type}
                    >
                      {`${condition.status}${condition.reason ? ` (${condition.reason})` : ""}${condition.message ? `: ${condition.message}` : ""}`}
                    </DrawerItem>
                  ))}
                </div>
              ))}
            </>
          )
        }
      </div>
    );
  }
}

export const UDPRouteDetails = withInjectables<Dependencies, UDPRouteDetailsProps>(
  NonInjectedUDPRouteDetails,
  {
    getProps: (di, props) => ({
      ...props,
      logger: di.inject(loggerInjectionToken),
    }),
  },
);
