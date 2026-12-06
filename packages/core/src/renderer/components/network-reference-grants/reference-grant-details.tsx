/**
 * Copyright (c) OpenLens Maintainers. All rights reserved.
 * Licensed under MIT License. See LICENSE in root directory for more information.
 */

import React from "react";
import { observer } from "mobx-react";
import { DrawerTitle } from "../drawer";
import type { KubeObjectDetailsProps } from "../kube-object-details";
import { ReferenceGrant } from "@openlens/kube-object";
import type { Logger } from "@openlens/logger";
import { withInjectables } from "@ogre-tools/injectable-react";
import { loggerInjectionToken } from "@openlens/logger";

export interface ReferenceGrantDetailsProps extends KubeObjectDetailsProps<ReferenceGrant> {
}

interface Dependencies {
  logger: Logger;
}

@observer
class NonInjectedReferenceGrantDetails extends React.Component<ReferenceGrantDetailsProps & Dependencies> {
  render() {
    const { object: grant } = this.props;

    if (!grant) {
      return null;
    }

    if (!(grant instanceof ReferenceGrant)) {
      this.props.logger.error("[ReferenceGrantDetails]: passed object that is not an instanceof ReferenceGrant", grant);

      return null;
    }

    return (
      <div className="ReferenceGrantDetails">
        <DrawerTitle>From</DrawerTitle>
        <p>{grant.getFrom()}</p>

        <DrawerTitle>To</DrawerTitle>
        <p>{grant.getTo()}</p>
      </div>
    );
  }
}

export const ReferenceGrantDetails = withInjectables<Dependencies, ReferenceGrantDetailsProps>(
  NonInjectedReferenceGrantDetails,
  {
    getProps: (di, props) => ({
      ...props,
      logger: di.inject(loggerInjectionToken),
    }),
  },
);
