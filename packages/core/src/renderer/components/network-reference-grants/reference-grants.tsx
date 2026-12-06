/**
 * Copyright (c) OpenLens Maintainers. All rights reserved.
 * Licensed under MIT License. See LICENSE in root directory for more information.
 */

import React from "react";
import { observer } from "mobx-react";
import { KubeObjectListLayout } from "../kube-object-list-layout";
import { SiblingsInTabLayout } from "../layout/siblings-in-tab-layout";
import { KubeObjectAge } from "../kube-object/age";
import type { ReferenceGrantStore } from "./store";
import { withInjectables } from "@ogre-tools/injectable-react";
import referenceGrantStoreInjectable from "./store.injectable";
import { NamespaceSelectBadge } from "../namespaces/namespace-select-badge";

enum columnId {
  name = "name",
  namespace = "namespace",
  from = "from",
  to = "to",
  age = "age",
}

interface Dependencies {
  referenceGrantStore: ReferenceGrantStore;
}

@observer
class NonInjectedReferenceGrants extends React.Component<Dependencies> {
  render() {
    return (
      <SiblingsInTabLayout>
        <KubeObjectListLayout
          isConfigurable
          tableId="network_reference_grants"
          className="ReferenceGrants"
          store={this.props.referenceGrantStore}
          sortingCallbacks={{
  [columnId.name]: referenceGrant => referenceGrant.getName(),
  [columnId.namespace]: referenceGrant => referenceGrant.getNs(),
  [columnId.from]: referenceGrant => referenceGrant.getFrom(),
  [columnId.to]: referenceGrant => referenceGrant.getTo(),
  [columnId.age]: referenceGrant => -referenceGrant.getCreationTimestamp(),
          }}
          searchFilters={[
            referenceGrant => referenceGrant.getSearchFields(),
          ]}
          renderHeaderTitle="Reference Grants"
          renderTableHeader={[
  { title: "Name", className: "name", sortBy: columnId.name, id: columnId.name },
  { title: "Namespace", className: "namespace", sortBy: columnId.namespace, id: columnId.namespace },
  { title: "From", className: "from", sortBy: columnId.from, id: columnId.from },
  { title: "To", className: "to", sortBy: columnId.to, id: columnId.to },
  { title: "Age", className: "age", sortBy: columnId.age, id: columnId.age },
          ]}
          renderTableContents={ referenceGrant => [
  referenceGrant.getName(),
  <NamespaceSelectBadge key="namespace" namespace={referenceGrant.getNs()} />,
  referenceGrant.getFrom(),
  referenceGrant.getTo(),
  <KubeObjectAge key="age" object={referenceGrant} />,
          ]}
        />
      </SiblingsInTabLayout>
    );
  }
}

export const ReferenceGrants = withInjectables<Dependencies>(NonInjectedReferenceGrants, {
  getProps: (di, props) => ({
    ...props,
    referenceGrantStore: di.inject(referenceGrantStoreInjectable),
  }),
});
