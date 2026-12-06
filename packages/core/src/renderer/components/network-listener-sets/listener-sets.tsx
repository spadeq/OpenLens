/**
 * Copyright (c) OpenLens Maintainers. All rights reserved.
 * Licensed under MIT License. See LICENSE in root directory for more information.
 */

import React from "react";
import { observer } from "mobx-react";
import { KubeObjectListLayout } from "../kube-object-list-layout";
import { SiblingsInTabLayout } from "../layout/siblings-in-tab-layout";
import { KubeObjectAge } from "../kube-object/age";
import type { ListenerSetStore } from "./store";
import { withInjectables } from "@ogre-tools/injectable-react";
import listenerSetStoreInjectable from "./store.injectable";
import { NamespaceSelectBadge } from "../namespaces/namespace-select-badge";

enum columnId {
  name = "name",
  namespace = "namespace",
  parent = "parent",
  addresses = "addresses",
  age = "age",
}

interface Dependencies {
  listenerSetStore: ListenerSetStore;
}

@observer
class NonInjectedListenerSets extends React.Component<Dependencies> {
  render() {
    return (
      <SiblingsInTabLayout>
        <KubeObjectListLayout
          isConfigurable
          tableId="network_listener_sets"
          className="ListenerSets"
          store={this.props.listenerSetStore}
          sortingCallbacks={{
  [columnId.name]: listenerSet => listenerSet.getName(),
  [columnId.namespace]: listenerSet => listenerSet.getNs(),
  [columnId.parent]: listenerSet => listenerSet.getParentRef(),
  [columnId.addresses]: listenerSet => listenerSet.getAddresses(),
  [columnId.age]: listenerSet => -listenerSet.getCreationTimestamp(),
          }}
          searchFilters={[
            listenerSet => listenerSet.getSearchFields(),
          ]}
          renderHeaderTitle="Listener Sets"
          renderTableHeader={[
  { title: "Name", className: "name", sortBy: columnId.name, id: columnId.name },
  { title: "Namespace", className: "namespace", sortBy: columnId.namespace, id: columnId.namespace },
  { title: "Parent", className: "parent", id: columnId.parent },
  { title: "Addresses", className: "addresses", id: columnId.addresses },
  { title: "Age", className: "age", sortBy: columnId.age, id: columnId.age },
          ]}
          renderTableContents={ listenerSet => [
  listenerSet.getName(),
  <NamespaceSelectBadge key="namespace" namespace={listenerSet.getNs()} />,
  listenerSet.getParentRef(),
  listenerSet.getAddresses(),
  <KubeObjectAge key="age" object={listenerSet} />,
          ]}
        />
      </SiblingsInTabLayout>
    );
  }
}

export const ListenerSets = withInjectables<Dependencies>(NonInjectedListenerSets, {
  getProps: (di, props) => ({
    ...props,
    listenerSetStore: di.inject(listenerSetStoreInjectable),
  }),
});
