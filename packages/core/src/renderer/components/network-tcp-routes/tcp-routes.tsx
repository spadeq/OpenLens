/**
 * Copyright (c) OpenLens Maintainers. All rights reserved.
 * Licensed under MIT License. See LICENSE in root directory for more information.
 */

import React from "react";
import { observer } from "mobx-react";
import { KubeObjectListLayout } from "../kube-object-list-layout";
import { KubeObjectStatusIcon } from "../kube-object-status-icon";
import { SiblingsInTabLayout } from "../layout/siblings-in-tab-layout";
import { KubeObjectAge } from "../kube-object/age";
import type { TCPRouteStore } from "./store";
import { withInjectables } from "@ogre-tools/injectable-react";
import tcpRouteStoreInjectable from "./store.injectable";
import { NamespaceSelectBadge } from "../namespaces/namespace-select-badge";

enum columnId {
  name = "name",
  namespace = "namespace",
  parent = "parent",
  age = "age",
}

interface Dependencies {
  tcpRouteStore: TCPRouteStore;
}

@observer
class NonInjectedTCPRoutes extends React.Component<Dependencies> {
  render() {
    return (
      <SiblingsInTabLayout>
        <KubeObjectListLayout
          isConfigurable
          tableId="network_tcp_routes"
          className="TCPRoutes"
          store={this.props.tcpRouteStore}
          sortingCallbacks={{
  [columnId.name]: tcpRoute => tcpRoute.getName(),
  [columnId.namespace]: tcpRoute => tcpRoute.getNs(),
  [columnId.parent]: tcpRoute => tcpRoute.getParentRefs(),
  [columnId.age]: tcpRoute => -tcpRoute.getCreationTimestamp(),
          }}
          searchFilters={[
            tcpRoute => tcpRoute.getSearchFields(),
          ]}
          renderHeaderTitle="TCP Routes"
          renderTableHeader={[
  { title: "Name", className: "name", sortBy: columnId.name, id: columnId.name },
  { className: "warning", showWithColumn: columnId.name },
  { title: "Namespace", className: "namespace", sortBy: columnId.namespace, id: columnId.namespace },
  { title: "Parent", className: "parent", id: columnId.parent },
  { title: "Age", className: "age", sortBy: columnId.age, id: columnId.age },
          ]}
          renderTableContents={ tcpRoute => [
  tcpRoute.getName(),
  <KubeObjectStatusIcon key="icon" object={tcpRoute} />,
  <NamespaceSelectBadge key="namespace" namespace={tcpRoute.getNs()} />,
  tcpRoute.getParentRefs(),
  <KubeObjectAge key="age" object={tcpRoute} />,
          ]}
        />
      </SiblingsInTabLayout>
    );
  }
}

export const TCPRoutes = withInjectables<Dependencies>(NonInjectedTCPRoutes, {
  getProps: (di, props) => ({
    ...props,
    tcpRouteStore: di.inject(tcpRouteStoreInjectable),
  }),
});
