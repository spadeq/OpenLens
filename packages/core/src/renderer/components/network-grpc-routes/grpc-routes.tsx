/**
 * Copyright (c) OpenLens Maintainers. All rights reserved.
 * Licensed under MIT License. See LICENSE in root directory for more information.
 */

import React from "react";
import { observer } from "mobx-react";
import { KubeObjectListLayout } from "../kube-object-list-layout";
import { SiblingsInTabLayout } from "../layout/siblings-in-tab-layout";
import { KubeObjectAge } from "../kube-object/age";
import type { GRPCRouteStore } from "./store";
import { withInjectables } from "@ogre-tools/injectable-react";
import grpcRouteStoreInjectable from "./store.injectable";
import { NamespaceSelectBadge } from "../namespaces/namespace-select-badge";

enum columnId {
  name = "name",
  namespace = "namespace",
  hostnames = "hostnames",
  parents = "parents",
  rules = "rules",
  age = "age",
}

interface Dependencies {
  grpcRouteStore: GRPCRouteStore;
}

@observer
class NonInjectedGRPCRoutes extends React.Component<Dependencies> {
  render() {
    return (
      <SiblingsInTabLayout>
        <KubeObjectListLayout
          isConfigurable
          tableId="network_grpc_routes"
          className="GRPCRoutes"
          store={this.props.grpcRouteStore}
          sortingCallbacks={{
            [columnId.name]: grpcRoute => grpcRoute.getName(),
            [columnId.namespace]: grpcRoute => grpcRoute.getNs(),
            [columnId.hostnames]: grpcRoute => grpcRoute.getHostnames(),
            [columnId.parents]: grpcRoute => grpcRoute.getParentNames(),
            [columnId.rules]: grpcRoute => grpcRoute.getRulesCount(),
            [columnId.age]: grpcRoute => -grpcRoute.getCreationTimestamp(),
          }}
          searchFilters={[
            grpcRoute => grpcRoute.getSearchFields(),
          ]}
          renderHeaderTitle="gRPC Routes"
          renderTableHeader={[
            { title: "Name", className: "name", sortBy: columnId.name, id: columnId.name },
            { title: "Namespace", className: "namespace", sortBy: columnId.namespace, id: columnId.namespace },
            { title: "Hostnames", className: "hostnames", sortBy: columnId.hostnames, id: columnId.hostnames },
            { title: "Parent Gateways", className: "parents", sortBy: columnId.parents, id: columnId.parents },
            { title: "Rules", className: "rules", sortBy: columnId.rules, id: columnId.rules },
            { title: "Age", className: "age", sortBy: columnId.age, id: columnId.age },
          ]}
          renderTableContents={ grpcRoute => [
            grpcRoute.getName(),
            <NamespaceSelectBadge key="namespace" namespace={grpcRoute.getNs()} />,
            grpcRoute.getHostnames(),
            grpcRoute.getParentNames(),
            grpcRoute.getRulesCount(),
            <KubeObjectAge key="age" object={grpcRoute} />,
          ]}
        />
      </SiblingsInTabLayout>
    );
  }
}

export const GRPCRoutes = withInjectables<Dependencies>(NonInjectedGRPCRoutes, {
  getProps: (di, props) => ({
    ...props,
    grpcRouteStore: di.inject(grpcRouteStoreInjectable),
  }),
});
