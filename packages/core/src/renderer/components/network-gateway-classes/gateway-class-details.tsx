/**
 * Copyright (c) OpenLens Maintainers. All rights reserved.
 * Licensed under MIT License. See LICENSE in root directory for more information.
 */

import React from "react";
import { observer } from "mobx-react";
import { DrawerTitle, DrawerItem } from "../drawer";
import type { KubeObjectDetailsProps } from "../kube-object-details";
import { GatewayClass } from "@openlens/kube-object";
import type { Logger } from "@openlens/logger";
import { withInjectables } from "@ogre-tools/injectable-react";
import { loggerInjectionToken } from "@openlens/logger";

export interface GatewayClassDetailsProps extends KubeObjectDetailsProps<GatewayClass> {
}

interface Dependencies {
  logger: Logger;
}

@observer
class NonInjectedGatewayClassDetails extends React.Component<GatewayClassDetailsProps & Dependencies> {
  render() {
    const { object: gatewayClass } = this.props;

    if (!gatewayClass) {
      return null;
    }

    if (!(gatewayClass instanceof GatewayClass)) {
      this.props.logger.error("[GatewayClassDetails]: passed object that is not an instanceof GatewayClass", gatewayClass);

      return null;
    }

    const conditions = gatewayClass.getConditions();

    return (
      <div className="GatewayClassDetails">
        <DrawerTitle>Properties</DrawerTitle>
        <DrawerItem name="Controller">{gatewayClass.getControllerName()}</DrawerItem>
        <DrawerItem name="Description">{gatewayClass.getDescription()}</DrawerItem>

        {
          conditions.length > 0 && (
            <>
              <DrawerTitle>Conditions</DrawerTitle>
              {conditions.map((condition, index) => (
                <DrawerItem
                  key={index}
                  name={condition.type}
                  className="condition"
                >
                  {`${condition.status}${condition.reason ? ` (${condition.reason})` : ""}${condition.message ? `: ${condition.message}` : ""}`}
                </DrawerItem>
              ))}
            </>
          )
        }
      </div>
    );
  }
}

export const GatewayClassDetails = withInjectables<Dependencies, GatewayClassDetailsProps>(
  NonInjectedGatewayClassDetails,
  {
    getProps: (di, props) => ({
      ...props,
      logger: di.inject(loggerInjectionToken),
    }),
  },
);
