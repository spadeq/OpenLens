/**
 * Copyright (c) OpenLens Maintainers. All rights reserved.
 * Licensed under MIT License. See LICENSE in root directory for more information.
 */

import React from "react";
import { observer } from "mobx-react";
import { DrawerTitle, DrawerItem } from "../drawer";
import type { KubeObjectDetailsProps } from "../kube-object-details";
import { BackendTLSPolicy } from "@openlens/kube-object";
import type { Logger } from "@openlens/logger";
import { withInjectables } from "@ogre-tools/injectable-react";
import { loggerInjectionToken } from "@openlens/logger";

export interface BackendTLSPolicyDetailsProps extends KubeObjectDetailsProps<BackendTLSPolicy> {
}

interface Dependencies {
  logger: Logger;
}

@observer
class NonInjectedBackendTLSPolicyDetails extends React.Component<BackendTLSPolicyDetailsProps & Dependencies> {
  render() {
    const { object: policy } = this.props;

    if (!policy) {
      return null;
    }

    if (!(policy instanceof BackendTLSPolicy)) {
      this.props.logger.error("[BackendTLSPolicyDetails]: passed object that is not an instanceof BackendTLSPolicy", policy);

      return null;
    }

    const validations = policy.spec?.validation ?? [];

    return (
      <div className="BackendTLSPolicyDetails">
        <DrawerTitle>Targets</DrawerTitle>
        <p>{policy.getTargetRefs()}</p>

        <DrawerTitle>Validation</DrawerTitle>
        {
          validations.length === 0
            ? <p>None</p>
            : (
              validations.map((validation, index) => (
                <div key={index}>
                  <DrawerItem name="Hostname">{validation.hostname ?? "-"}</DrawerItem>
                  <DrawerItem name="Well Known CA Certificates">{validation.wellKnownCACertificates ?? "-"}</DrawerItem>
                  {(validation.caCertificateRefs?.length ?? 0) > 0 && validation.caCertificateRefs!.map((ref, refIndex) => (
                    <DrawerItem key={refIndex} name="CA Certificate Ref">
                      {`${ref.group ?? "core"}/${ref.kind}${ref.namespace ? `.${ref.namespace}` : ""}/${ref.name}`}
                    </DrawerItem>
                  ))}
                </div>
              ))
            )
        }
      </div>
    );
  }
}

export const BackendTLSPolicyDetails = withInjectables<Dependencies, BackendTLSPolicyDetailsProps>(
  NonInjectedBackendTLSPolicyDetails,
  {
    getProps: (di, props) => ({
      ...props,
      logger: di.inject(loggerInjectionToken),
    }),
  },
);
