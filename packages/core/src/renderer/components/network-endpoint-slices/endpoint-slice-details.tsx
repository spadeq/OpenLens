/**
 * Copyright (c) OpenLens Maintainers. All rights reserved.
 * Licensed under MIT License. See LICENSE in root directory for more information.
 */

import React from "react";
import { observer } from "mobx-react";
import { DrawerTitle } from "../drawer";
import type { KubeObjectDetailsProps } from "../kube-object-details";
import { EndpointSlice } from "@openlens/kube-object";
import type { Logger } from "@openlens/logger";
import { withInjectables } from "@ogre-tools/injectable-react";
import { loggerInjectionToken } from "@openlens/logger";

export interface EndpointSliceDetailsProps extends KubeObjectDetailsProps<EndpointSlice> {
}

interface Dependencies {
  logger: Logger;
}

@observer
class NonInjectedEndpointSliceDetails extends React.Component<EndpointSliceDetailsProps & Dependencies> {
  render() {
    const { object: slice } = this.props;

    if (!slice) {
      return null;
    }

    if (!(slice instanceof EndpointSlice)) {
      this.props.logger.error("[EndpointSliceDetails]: passed object that is not an instanceof EndpointSlice", slice);

      return null;
    }

    const ports = slice.ports ?? [];

    return (
      <div className="EndpointSliceDetails">
        <DrawerTitle>Address Type</DrawerTitle>
        <p>{slice.getAddressType()}</p>

        <DrawerTitle>Endpoints</DrawerTitle>
        {
          (slice.endpoints?.length ?? 0) === 0
            ? <p>None</p>
            : (
              <ul>
                {slice.endpoints!.map((endpoint, index) => (
                  <li key={index}>
                    {endpoint.addresses.join(", ")}
                    {endpoint.conditions?.ready === false && " (not ready)"}
                    {endpoint.hostname ? ` (${endpoint.hostname})` : ""}
                  </li>
                ))}
              </ul>
            )
        }

        <DrawerTitle>Ports</DrawerTitle>
        {
          ports.length === 0
            ? <p>None</p>
            : (
              <ul>
                {ports.map((port, index) => (
                  <li key={index}>
                    {[port.port, port.name, port.protocol].filter(Boolean).join("/")}
                  </li>
                ))}
              </ul>
            )
        }
      </div>
    );
  }
}

export const EndpointSliceDetails = withInjectables<Dependencies, EndpointSliceDetailsProps>(
  NonInjectedEndpointSliceDetails,
  {
    getProps: (di, props) => ({
      ...props,
      logger: di.inject(loggerInjectionToken),
    }),
  },
);
