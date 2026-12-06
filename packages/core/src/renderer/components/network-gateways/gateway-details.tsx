/**
 * Copyright (c) OpenLens Maintainers. All rights reserved.
 * Licensed under MIT License. See LICENSE in root directory for more information.
 */

import React from "react";
import { observer } from "mobx-react";
import { DrawerTitle, DrawerItem } from "../drawer";
import type { KubeObjectDetailsProps } from "../kube-object-details";
import { Gateway } from "@openlens/kube-object";
import type { Logger } from "@openlens/logger";
import { withInjectables } from "@ogre-tools/injectable-react";
import { loggerInjectionToken } from "@openlens/logger";

export interface GatewayDetailsProps extends KubeObjectDetailsProps<Gateway> {
}

interface Dependencies {
  logger: Logger;
}

@observer
class NonInjectedGatewayDetails extends React.Component<GatewayDetailsProps & Dependencies> {
  render() {
    const { object: gateway } = this.props;

    if (!gateway) {
      return null;
    }

    if (!(gateway instanceof Gateway)) {
      this.props.logger.error("[GatewayDetails]: passed object that is not an instanceof Gateway", gateway);

      return null;
    }

    const listeners = gateway.getListeners();
    const conditions = gateway.getConditions();

    return (
      <div className="GatewayDetails">
        <DrawerTitle>Properties</DrawerTitle>
        <DrawerItem name="Class">{gateway.getClassName()}</DrawerItem>
        <DrawerItem name="Addresses">{gateway.getAddresses()}</DrawerItem>

        <DrawerTitle>Listeners</DrawerTitle>
        {
          listeners.length === 0
            ? <p>None</p>
            : (
              listeners.map((listener, index) => (
                <div key={index} className="listener">
                  <DrawerItem name="Name">{listener.name}</DrawerItem>
                  <DrawerItem name="Port">{listener.port}</DrawerItem>
                  <DrawerItem name="Protocol">{listener.protocol}</DrawerItem>
                  {listener.hostname && <DrawerItem name="Hostname">{listener.hostname}</DrawerItem>}
                  {listener.tls && <DrawerItem name="TLS">configured</DrawerItem>}
                </div>
              ))
            )
        }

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

export const GatewayDetails = withInjectables<Dependencies, GatewayDetailsProps>(
  NonInjectedGatewayDetails,
  {
    getProps: (di, props) => ({
      ...props,
      logger: di.inject(loggerInjectionToken),
    }),
  },
);
