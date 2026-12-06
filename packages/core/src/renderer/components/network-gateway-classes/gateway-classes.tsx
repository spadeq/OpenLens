/**
 * Copyright (c) OpenLens Maintainers. All rights reserved.
 * Licensed under MIT License. See LICENSE in root directory for more information.
 */

import React from "react";
import { observer } from "mobx-react";
import { KubeObjectListLayout } from "../kube-object-list-layout";
import { SiblingsInTabLayout } from "../layout/siblings-in-tab-layout";
import { KubeObjectAge } from "../kube-object/age";
import type { GatewayClassStore } from "./store";
import { withInjectables } from "@ogre-tools/injectable-react";
import gatewayClassStoreInjectable from "./store.injectable";

enum columnId {
  name = "name",
  controller = "controller",
  accepted = "accepted",
  age = "age",
}

interface Dependencies {
  gatewayClassStore: GatewayClassStore;
}

@observer
class NonInjectedGatewayClasses extends React.Component<Dependencies> {
  render() {
    return (
      <SiblingsInTabLayout>
        <KubeObjectListLayout
          isConfigurable
          tableId="network_gateway_classes"
          className="GatewayClasses"
          store={this.props.gatewayClassStore}
          sortingCallbacks={{
            [columnId.name]: gatewayClass => gatewayClass.getName(),
            [columnId.controller]: gatewayClass => gatewayClass.getControllerName(),
            [columnId.accepted]: gatewayClass => gatewayClass.getAccepted(),
            [columnId.age]: gatewayClass => -gatewayClass.getCreationTimestamp(),
          }}
          searchFilters={[
            gatewayClass => gatewayClass.getSearchFields(),
          ]}
          renderHeaderTitle="Gateway Classes"
          renderTableHeader={[
            { title: "Name", className: "name", sortBy: columnId.name, id: columnId.name },
            { title: "Controller", className: "controller", sortBy: columnId.controller, id: columnId.controller },
            { title: "Accepted", className: "accepted", sortBy: columnId.accepted, id: columnId.accepted },
            { title: "Age", className: "age", sortBy: columnId.age, id: columnId.age },
          ]}
          renderTableContents={ gatewayClass => [
            gatewayClass.getName(),
            gatewayClass.getControllerName(),
            gatewayClass.getAccepted(),
            <KubeObjectAge key="age" object={gatewayClass} />,
          ]}
        />
      </SiblingsInTabLayout>
    );
  }
}

export const GatewayClasses = withInjectables<Dependencies>(NonInjectedGatewayClasses, {
  getProps: (di, props) => ({
    ...props,
    gatewayClassStore: di.inject(gatewayClassStoreInjectable),
  }),
});
