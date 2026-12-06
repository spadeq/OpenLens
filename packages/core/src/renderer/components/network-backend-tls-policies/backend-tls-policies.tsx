/**
 * Copyright (c) OpenLens Maintainers. All rights reserved.
 * Licensed under MIT License. See LICENSE in root directory for more information.
 */

import React from "react";
import { observer } from "mobx-react";
import { KubeObjectListLayout } from "../kube-object-list-layout";
import { SiblingsInTabLayout } from "../layout/siblings-in-tab-layout";
import { KubeObjectAge } from "../kube-object/age";
import type { BackendTLSPolicyStore } from "./store";
import { withInjectables } from "@ogre-tools/injectable-react";
import backendTLSPolicyStoreInjectable from "./store.injectable";
import { NamespaceSelectBadge } from "../namespaces/namespace-select-badge";

enum columnId {
  name = "name",
  namespace = "namespace",
  targets = "targets",
  validation = "validation",
  age = "age",
}

interface Dependencies {
  backendTLSPolicyStore: BackendTLSPolicyStore;
}

@observer
class NonInjectedBackendTLSPolicies extends React.Component<Dependencies> {
  render() {
    return (
      <SiblingsInTabLayout>
        <KubeObjectListLayout
          isConfigurable
          tableId="network_backend_tls_policies"
          className="BackendTLSPolicies"
          store={this.props.backendTLSPolicyStore}
          sortingCallbacks={{
  [columnId.name]: backendTLSPolicy => backendTLSPolicy.getName(),
  [columnId.namespace]: backendTLSPolicy => backendTLSPolicy.getNs(),
  [columnId.targets]: backendTLSPolicy => backendTLSPolicy.getTargetRefs(),
  [columnId.validation]: backendTLSPolicy => backendTLSPolicy.getValidationText(),
  [columnId.age]: backendTLSPolicy => -backendTLSPolicy.getCreationTimestamp(),
          }}
          searchFilters={[
            backendTLSPolicy => backendTLSPolicy.getSearchFields(),
          ]}
          renderHeaderTitle="Backend TLS Policies"
          renderTableHeader={[
  { title: "Name", className: "name", sortBy: columnId.name, id: columnId.name },
  { title: "Namespace", className: "namespace", sortBy: columnId.namespace, id: columnId.namespace },
  { title: "Targets", className: "targets", sortBy: columnId.targets, id: columnId.targets },
  { title: "Validation", className: "validation", id: columnId.validation },
  { title: "Age", className: "age", sortBy: columnId.age, id: columnId.age },
          ]}
          renderTableContents={ backendTLSPolicy => [
  backendTLSPolicy.getName(),
  <NamespaceSelectBadge key="namespace" namespace={backendTLSPolicy.getNs()} />,
  backendTLSPolicy.getTargetRefs(),
  backendTLSPolicy.getValidationText(),
  <KubeObjectAge key="age" object={backendTLSPolicy} />,
          ]}
        />
      </SiblingsInTabLayout>
    );
  }
}

export const BackendTLSPolicies = withInjectables<Dependencies>(NonInjectedBackendTLSPolicies, {
  getProps: (di, props) => ({
    ...props,
    backendTLSPolicyStore: di.inject(backendTLSPolicyStoreInjectable),
  }),
});
