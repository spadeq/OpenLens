/**
 * Copyright (c) OpenLens Maintainers. All rights reserved.
 * Licensed under MIT License. See LICENSE in root directory for more information.
 */
import React from "react";
import type { KubeObjectMenuProps } from "../kube-object-menu";
import type { Pod } from "@openlens/kube-object";
import { MenuItem, SubMenu } from "../menu";
import { Icon } from "../icon";
import { StatusBrick } from "../status-brick/status-brick";
import { prevDefault } from "@openlens/utilities";
import { withInjectables } from "@ogre-tools/injectable-react";
import type { SendCommand } from "../dock/terminal/send-command.injectable";
import sendCommandInjectable from "../dock/terminal/send-command.injectable";
import type { DockTabCreateSpecific } from "../dock/dock/store";
import type { DockTab } from "../dock/dock/store";
import createTerminalTabInjectable from "../dock/terminal/create-terminal-tab.injectable";
import hideDetailsInjectable from "../kube-detail-params/hide-details.injectable";
import userPreferencesStateInjectable from "../../../features/user-preferences/common/state.injectable";
import type { UserPreferencesState } from "../../../features/user-preferences/common/state.injectable";

export interface PodAttachMenuProps extends KubeObjectMenuProps<Pod> {}

interface Dependencies {
  sendCommand: SendCommand;
  createTerminalTab: (tabParams?: DockTabCreateSpecific) => DockTab;
  hideDetails: () => void;
  userPreferencesState: UserPreferencesState;
}

const NonInjectedPodAttachMenu = ({
  object: pod,
  toolbar,
  sendCommand,
  createTerminalTab,
  hideDetails,
  userPreferencesState,
}: Dependencies & PodAttachMenuProps) => {
  const attachToPod = (container: { name: string; tty?: boolean }) => {
    const kubectlPath = userPreferencesState.kubectlBinariesPath || "kubectl";
    const commandParts = [
      kubectlPath,
      "attach",
      "-i",
      "-n", pod.getNs(),
      pod.getName(),
    ];

    // Only request a TTY when the container actually allocated one, otherwise
    // kubectl prints "Unable to use a TTY" noise on every attach.
    if (container.tty) {
      commandParts.push("-t");
    }

    if (window.navigator.platform !== "Win32") {
      commandParts.unshift("exec");
    }

    commandParts.push("-c", container.name);

    const shell = createTerminalTab({
      title: `Pod: ${pod.getName()} (namespace: ${pod.getNs()}) [Attached]`,
      podName: pod.getName(),
      podNamespace: pod.getNs(),
      container,
      attachMode: true,
    });

    void sendCommand(commandParts.join(" "), {
      enter: true,
      tabId: shell.id,
    });

    hideDetails();
  };

  const containers = pod?.getRunningContainers() ?? [];

  if (!containers.length) {
    return null;
  }

  return (
    <MenuItem onClick={prevDefault(() => attachToPod(containers[0]))}>
      <Icon
        material="pageview"
        interactive={toolbar}
        tooltip={toolbar && "Attach to Pod"}
      />
      <span className="title">Attach Pod</span>
      {containers.length > 1 && (
        <>
          <Icon className="arrow" material="keyboard_arrow_right" />
          <SubMenu>
            {containers.map(container => {
              const { name } = container;

              return (
                <MenuItem
                  key={name}
                  onClick={prevDefault(() => attachToPod(container))}
                  className="flex align-center"
                >
                  <StatusBrick />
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

export const PodAttachMenu = withInjectables<Dependencies, PodAttachMenuProps>(NonInjectedPodAttachMenu, {
  getProps: (di, props) => ({
    ...props,
    sendCommand: di.inject(sendCommandInjectable),
    createTerminalTab: di.inject(createTerminalTabInjectable),
    hideDetails: di.inject(hideDetailsInjectable),
    userPreferencesState: di.inject(userPreferencesStateInjectable),
  }),
});
