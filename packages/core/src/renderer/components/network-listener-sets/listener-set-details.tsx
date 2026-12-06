/**
 * Copyright (c) OpenLens Maintainers. All rights reserved.
 * Licensed under MIT License. See LICENSE in root directory for more information.
 */

import React from "react";
import { observer } from "mobx-react";
import { DrawerTitle, DrawerItem } from "../drawer";
import type { KubeObjectDetailsProps } from "../kube-object-details";
import { ListenerSet } from "@openlens/kube-object";
import type { Logger } from "@openlens/logger";
import { withInjectables } from "@ogre-tools/injectable-react";
import { loggerInjectionToken } from "@openlens/logger";

export interface ListenerSetDetailsProps extends KubeObjectDetailsProps<ListenerSet> {
}

interface Dependencies {
  logger: Logger;
}

@observer
class NonInjectedListenerSetDetails extends React.Component<ListenerSetDetailsProps & Dependencies> {
  render() {
    const { object: listenerSet } = this.props;

    if (!listenerSet) {
      return null;
    }

    if (!(listenerSet instanceof ListenerSet)) {
      this.props.logger.error("[ListenerSetDetails]: passed object that is not an instanceof ListenerSet", listenerSet);

      return null;
    }

    const listeners = listenerSet.spec?.listeners ?? [];

    return (
      <div className="ListenerSetDetails">
        <DrawerTitle>Properties</DrawerTitle>
        <DrawerItem name="Parent">{listenerSet.getParentRef()}</DrawerItem>
        <DrawerItem name="Addresses">{listenerSet.getAddresses()}</DrawerItem>

        <DrawerTitle>Listeners</DrawerTitle>
        {
          listeners.length === 0
            ? <p>None</p>
            : (
              listeners.map((listener, index) => (
                <div key={index}>
                  <DrawerItem name="Name">{listener.name}</DrawerItem>
                  <DrawerItem name="Port">{listener.port}</DrawerItem>
                  <DrawerItem name="Protocol">{listener.protocol}</DrawerItem>
                  {listener.hostname && <DrawerItem name="Hostname">{listener.hostname}</DrawerItem>}
                  {listener.tls && <DrawerItem name="TLS">configured</DrawerItem>}
                </div>
              ))
            )
        }
      </div>
    );
  }
}

export const ListenerSetDetails = withInjectables<Dependencies, ListenerSetDetailsProps>(
  NonInjectedListenerSetDetails,
  {
    getProps: (di, props) => ({
      ...props,
      logger: di.inject(loggerInjectionToken),
    }),
  },
);
