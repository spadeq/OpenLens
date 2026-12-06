/**
 * Copyright (c) OpenLens Maintainers. All rights reserved.
 * Licensed under MIT License. See LICENSE in root directory for more information.
 */

import React from "react";
import { observer } from "mobx-react";
import { DrawerTitle, DrawerItem } from "../drawer";
import type { KubeObjectDetailsProps } from "../kube-object-details";
import { TLSRoute, parentRefText } from "@openlens/kube-object";
import type { Logger } from "@openlens/logger";
import { withInjectables } from "@ogre-tools/injectable-react";
import { loggerInjectionToken } from "@openlens/logger";

export interface TLSRouteDetailsProps extends KubeObjectDetailsProps<TLSRoute> {
}

interface Dependencies {
  logger: Logger;
}

@observer
class NonInjectedTLSRouteDetails extends React.Component<TLSRouteDetailsProps & Dependencies> {
  render() {
    const { object: route } = this.props;

    if (!route) {
      return null;
    }

    if (!(route instanceof TLSRoute)) {
      this.props.logger.error("[TLSRouteDetails]: passed object that is not an instanceof TLSRoute", route);

      return null;
    }

    const parents = route.status?.parents ?? [];

    return (
      <div className="TLSRouteDetails">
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

export const TLSRouteDetails = withInjectables<Dependencies, TLSRouteDetailsProps>(
  NonInjectedTLSRouteDetails,
  {
    getProps: (di, props) => ({
      ...props,
      logger: di.inject(loggerInjectionToken),
    }),
  },
);
