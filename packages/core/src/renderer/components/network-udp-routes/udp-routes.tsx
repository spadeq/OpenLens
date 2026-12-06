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
import type { UDPRouteStore } from "./store";
import { withInjectables } from "@ogre-tools/injectable-react";
import udpRouteStoreInjectable from "./store.injectable";
import { NamespaceSelectBadge } from "../namespaces/namespace-select-badge";

enum columnId {
  name = "name",
  namespace = "namespace",
  parent = "parent",
  age = "age",
}

interface Dependencies {
  udpRouteStore: UDPRouteStore;
}

@observer
class NonInjectedUDPRoutes extends React.Component<Dependencies> {
  render() {
    return (
      <SiblingsInTabLayout>
        <KubeObjectListLayout
          isConfigurable
          tableId="network_udp_routes"
          className="UDPRoutes"
          store={this.props.udpRouteStore}
          sortingCallbacks={{
  [columnId.name]: udpRoute => udpRoute.getName(),
  [columnId.namespace]: udpRoute => udpRoute.getNs(),
  [columnId.parent]: udpRoute => udpRoute.getParentRefs(),
  [columnId.age]: udpRoute => -udpRoute.getCreationTimestamp(),
          }}
          searchFilters={[
            udpRoute => udpRoute.getSearchFields(),
          ]}
          renderHeaderTitle="UDP Routes"
          renderTableHeader={[
  { title: "Name", className: "name", sortBy: columnId.name, id: columnId.name },
  { className: "warning", showWithColumn: columnId.name },
  { title: "Namespace", className: "namespace", sortBy: columnId.namespace, id: columnId.namespace },
  { title: "Parent", className: "parent", id: columnId.parent },
  { title: "Age", className: "age", sortBy: columnId.age, id: columnId.age },
          ]}
          renderTableContents={ udpRoute => [
  udpRoute.getName(),
  <KubeObjectStatusIcon key="icon" object={udpRoute} />,
  <NamespaceSelectBadge key="namespace" namespace={udpRoute.getNs()} />,
  udpRoute.getParentRefs(),
  <KubeObjectAge key="age" object={udpRoute} />,
          ]}
        />
      </SiblingsInTabLayout>
    );
  }
}

export const UDPRoutes = withInjectables<Dependencies>(NonInjectedUDPRoutes, {
  getProps: (di, props) => ({
    ...props,
    udpRouteStore: di.inject(udpRouteStoreInjectable),
  }),
});
