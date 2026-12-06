/**
 * Copyright (c) OpenLens Maintainers. All rights reserved.
 * Licensed under MIT License. See LICENSE in root directory for more information.
 */

import React from "react";
import { observer } from "mobx-react";
import { KubeObjectListLayout } from "../kube-object-list-layout";
import { SiblingsInTabLayout } from "../layout/siblings-in-tab-layout";
import { KubeObjectAge } from "../kube-object/age";
import type { GatewayStore } from "./store";
import { withInjectables } from "@ogre-tools/injectable-react";
import gatewayStoreInjectable from "./store.injectable";
import { NamespaceSelectBadge } from "../namespaces/namespace-select-badge";

enum columnId {
  name = "name",
  namespace = "namespace",
  className = "className",
  addresses = "addresses",
  programmed = "programmed",
  listeners = "listeners",
  age = "age",
}

interface Dependencies {
  gatewayStore: GatewayStore;
}

@observer
class NonInjectedGateways extends React.Component<Dependencies> {
  render() {
    return (
      <SiblingsInTabLayout>
        <KubeObjectListLayout
          isConfigurable
          tableId="network_gateways"
          className="Gateways"
          store={this.props.gatewayStore}
          sortingCallbacks={{
            [columnId.name]: gateway => gateway.getName(),
            [columnId.namespace]: gateway => gateway.getNs(),
            [columnId.className]: gateway => gateway.getClassName(),
            [columnId.addresses]: gateway => gateway.getAddresses(),
            [columnId.programmed]: gateway => gateway.getProgrammed(),
            [columnId.listeners]: gateway => gateway.getListenerCount(),
            [columnId.age]: gateway => -gateway.getCreationTimestamp(),
          }}
          searchFilters={[
            gateway => gateway.getSearchFields(),
          ]}
          renderHeaderTitle="Gateways"
          renderTableHeader={[
            { title: "Name", className: "name", sortBy: columnId.name, id: columnId.name },
            { title: "Namespace", className: "namespace", sortBy: columnId.namespace, id: columnId.namespace },
            { title: "Class", className: "className", sortBy: columnId.className, id: columnId.className },
            { title: "Addresses", className: "addresses", id: columnId.addresses },
            { title: "Programmed", className: "programmed", sortBy: columnId.programmed, id: columnId.programmed },
            { title: "Listeners", className: "listeners", sortBy: columnId.listeners, id: columnId.listeners },
            { title: "Age", className: "age", sortBy: columnId.age, id: columnId.age },
          ]}
          renderTableContents={ gateway => [
            gateway.getName(),
            <NamespaceSelectBadge key="namespace" namespace={gateway.getNs()} />,
            gateway.getClassName(),
            gateway.getAddresses(),
            gateway.getProgrammed(),
            gateway.getListenerCount(),
            <KubeObjectAge key="age" object={gateway} />,
          ]}
        />
      </SiblingsInTabLayout>
    );
  }
}

export const Gateways = withInjectables<Dependencies>(NonInjectedGateways, {
  getProps: (di, props) => ({
    ...props,
    gatewayStore: di.inject(gatewayStoreInjectable),
  }),
});
