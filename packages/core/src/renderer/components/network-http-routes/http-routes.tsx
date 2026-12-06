/**
 * Copyright (c) OpenLens Maintainers. All rights reserved.
 * Licensed under MIT License. See LICENSE in root directory for more information.
 */

import React from "react";
import { observer } from "mobx-react";
import { KubeObjectListLayout } from "../kube-object-list-layout";
import { SiblingsInTabLayout } from "../layout/siblings-in-tab-layout";
import { KubeObjectAge } from "../kube-object/age";
import type { HTTPRouteStore } from "./store";
import { withInjectables } from "@ogre-tools/injectable-react";
import httpRouteStoreInjectable from "./store.injectable";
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
  httpRouteStore: HTTPRouteStore;
}

@observer
class NonInjectedHTTPRoutes extends React.Component<Dependencies> {
  render() {
    return (
      <SiblingsInTabLayout>
        <KubeObjectListLayout
          isConfigurable
          tableId="network_http_routes"
          className="HTTPRoutes"
          store={this.props.httpRouteStore}
          sortingCallbacks={{
            [columnId.name]: httpRoute => httpRoute.getName(),
            [columnId.namespace]: httpRoute => httpRoute.getNs(),
            [columnId.hostnames]: httpRoute => httpRoute.getHostnames(),
            [columnId.parents]: httpRoute => httpRoute.getParentNames(),
            [columnId.rules]: httpRoute => httpRoute.getRulesCount(),
            [columnId.age]: httpRoute => -httpRoute.getCreationTimestamp(),
          }}
          searchFilters={[
            httpRoute => httpRoute.getSearchFields(),
          ]}
          renderHeaderTitle="HTTP Routes"
          renderTableHeader={[
            { title: "Name", className: "name", sortBy: columnId.name, id: columnId.name },
            { title: "Namespace", className: "namespace", sortBy: columnId.namespace, id: columnId.namespace },
            { title: "Hostnames", className: "hostnames", sortBy: columnId.hostnames, id: columnId.hostnames },
            { title: "Parent Gateways", className: "parents", sortBy: columnId.parents, id: columnId.parents },
            { title: "Rules", className: "rules", sortBy: columnId.rules, id: columnId.rules },
            { title: "Age", className: "age", sortBy: columnId.age, id: columnId.age },
          ]}
          renderTableContents={ httpRoute => [
            httpRoute.getName(),
            <NamespaceSelectBadge key="namespace" namespace={httpRoute.getNs()} />,
            httpRoute.getHostnames(),
            httpRoute.getParentNames(),
            httpRoute.getRulesCount(),
            <KubeObjectAge key="age" object={httpRoute} />,
          ]}
        />
      </SiblingsInTabLayout>
    );
  }
}

export const HTTPRoutes = withInjectables<Dependencies>(NonInjectedHTTPRoutes, {
  getProps: (di, props) => ({
    ...props,
    httpRouteStore: di.inject(httpRouteStoreInjectable),
  }),
});
