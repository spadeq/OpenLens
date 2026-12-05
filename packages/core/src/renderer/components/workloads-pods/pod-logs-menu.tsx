/**
 * Copyright (c) OpenLens Maintainers. All rights reserved.
 * Licensed under MIT License. See LICENSE in root directory for more information.
 */
import React from "react";
import type { KubeObjectMenuProps } from "../kube-object-menu";
import type { Container, Pod } from "@openlens/kube-object";
import { MenuItem, SubMenu } from "../menu";
import { Icon } from "../icon";
import { StatusBrick } from "../status-brick/status-brick";
import { cssNames, prevDefault } from "@openlens/utilities";
import { withInjectables } from "@ogre-tools/injectable-react";
import type { PodLogsTabData } from "../dock/logs/create-pod-logs-tab.injectable";
import type { TabId } from "../dock/dock/store";
import createPodLogsTabInjectable from "../dock/logs/create-pod-logs-tab.injectable";
import hideDetailsInjectable from "../kube-detail-params/hide-details.injectable";

export interface PodLogsMenuProps extends KubeObjectMenuProps<Pod> {}

interface Dependencies {
  createPodLogsTab: (data: PodLogsTabData) => TabId;
  hideDetails: () => void;
}

const NonInjectedPodLogsMenu = ({
  object: pod,
  toolbar,
  createPodLogsTab,
  hideDetails,
}: Dependencies & PodLogsMenuProps) => {
  const showLogs = (container: Container) => {
    hideDetails();

    createPodLogsTab({
      selectedPod: pod,
      selectedContainer: container,
    });
  };

  const containers = pod?.getAllContainers() ?? [];
  const statuses = pod?.getContainerStatuses() ?? [];

  if (!containers.length) {
    return null;
  }

  return (
    <MenuItem onClick={prevDefault(() => showLogs(containers[0]))}>
      <Icon
        material="subject"
        interactive={toolbar}
        tooltip={toolbar && "Pod Logs"}
      />
      <span className="title">Logs</span>
      {containers.length > 1 && (
        <>
          <Icon className="arrow" material="keyboard_arrow_right" />
          <SubMenu>
            {containers.map(container => {
              const { name } = container;
              const status = statuses.find(status => status.name === name);
              const brick = status
                ? (
                  <StatusBrick className={cssNames(Object.keys(status.state ?? {})[0], { ready: status.ready })} />
                )
                : null;

              return (
                <MenuItem
                  key={name}
                  onClick={prevDefault(() => showLogs(container))}
                  className="flex align-center"
                >
                  {brick}
                  <span>{name}</span>
                </MenuItem>
              );
            })}
          </SubMenu>
        </>
      )}
    </MenuItem>
  );
};

export const PodLogsMenu = withInjectables<Dependencies, PodLogsMenuProps>(NonInjectedPodLogsMenu, {
  getProps: (di, props) => ({
    ...props,
    createPodLogsTab: di.inject(createPodLogsTabInjectable),
    hideDetails: di.inject(hideDetailsInjectable),
  }),
});
