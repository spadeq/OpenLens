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
import type { TLSRouteStore } from "./store";
import { withInjectables } from "@ogre-tools/injectable-react";
import tlsRouteStoreInjectable from "./store.injectable";
import { NamespaceSelectBadge } from "../namespaces/namespace-select-badge";

enum columnId {
  name = "name",
  namespace = "namespace",
  parent = "parent",
  age = "age",
}

interface Dependencies {
  tlsRouteStore: TLSRouteStore;
}

@observer
class NonInjectedTLSRoutes extends React.Component<Dependencies> {
  render() {
    return (
      <SiblingsInTabLayout>
        <KubeObjectListLayout
          isConfigurable
          tableId="network_tls_routes"
          className="TLSRoutes"
          store={this.props.tlsRouteStore}
          sortingCallbacks={{
  [columnId.name]: tlsRoute => tlsRoute.getName(),
  [columnId.namespace]: tlsRoute => tlsRoute.getNs(),
  [columnId.parent]: tlsRoute => tlsRoute.getParentRefs(),
  [columnId.age]: tlsRoute => -tlsRoute.getCreationTimestamp(),
          }}
          searchFilters={[
            tlsRoute => tlsRoute.getSearchFields(),
          ]}
          renderHeaderTitle="TLS Routes"
          renderTableHeader={[
  { title: "Name", className: "name", sortBy: columnId.name, id: columnId.name },
  { className: "warning", showWithColumn: columnId.name },
  { title: "Namespace", className: "namespace", sortBy: columnId.namespace, id: columnId.namespace },
  { title: "Parent", className: "parent", id: columnId.parent },
  { title: "Age", className: "age", sortBy: columnId.age, id: columnId.age },
          ]}
          renderTableContents={ tlsRoute => [
  tlsRoute.getName(),
  <KubeObjectStatusIcon key="icon" object={tlsRoute} />,
  <NamespaceSelectBadge key="namespace" namespace={tlsRoute.getNs()} />,
  tlsRoute.getParentRefs(),
  <KubeObjectAge key="age" object={tlsRoute} />,
          ]}
        />
      </SiblingsInTabLayout>
    );
  }
}

export const TLSRoutes = withInjectables<Dependencies>(NonInjectedTLSRoutes, {
  getProps: (di, props) => ({
    ...props,
    tlsRouteStore: di.inject(tlsRouteStoreInjectable),
  }),
});
