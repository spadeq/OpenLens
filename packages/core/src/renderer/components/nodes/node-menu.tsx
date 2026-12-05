/**
 * Copyright (c) OpenLens Maintainers. All rights reserved.
 * Licensed under MIT License. See LICENSE in root directory for more information.
 */
import React from "react";
import type { KubeObjectMenuProps } from "../kube-object-menu";
import type { Node } from "@openlens/kube-object";
import { MenuItem } from "../menu";
import { Icon } from "../icon";
import { withInjectables } from "@ogre-tools/injectable-react";
import type { SendCommand } from "../dock/terminal/send-command.injectable";
import sendCommandInjectable from "../dock/terminal/send-command.injectable";
import type { DockTabCreateSpecific } from "../dock/dock/store";
import type { DockTab } from "../dock/dock/store";
import createTerminalTabInjectable from "../dock/terminal/create-terminal-tab.injectable";
import hideDetailsInjectable from "../kube-detail-params/hide-details.injectable";
import type { OpenConfirmDialog } from "../confirm-dialog/open.injectable";
import openConfirmDialogInjectable from "../confirm-dialog/open.injectable";
import userPreferencesStateInjectable from "../../../features/user-preferences/common/state.injectable";
import type { UserPreferencesState } from "../../../features/user-preferences/common/state.injectable";

export interface NodeMenuProps extends KubeObjectMenuProps<Node> {}

interface Dependencies {
  sendCommand: SendCommand;
  createTerminalTab: (tabParams?: DockTabCreateSpecific) => DockTab;
  hideDetails: () => void;
  openConfirmDialog: OpenConfirmDialog;
  userPreferencesState: UserPreferencesState;
}

const NonInjectedNodeMenu = ({
  object: node,
  toolbar,
  sendCommand,
  createTerminalTab,
  hideDetails,
  openConfirmDialog,
  userPreferencesState,
}: Dependencies & NodeMenuProps) => {
  if (!node) {
    return null;
  }

  const nodeName = node.getName();
  const kubectlPath = userPreferencesState.kubectlBinariesPath || "kubectl";

  const sendToTerminal = (command: string) => {
    void sendCommand(command, {
      enter: true,
    });

    hideDetails();
  };

  const shell = () => {
    createTerminalTab({
      title: `Node: ${nodeName}`,
      node: nodeName,
    });

    hideDetails();
  };

  const cordon = () => {
    sendToTerminal(`${kubectlPath} cordon ${nodeName}`);
  };

  const unCordon = () => {
    sendToTerminal(`${kubectlPath} uncordon ${nodeName}`);
  };

  const drain = () => {
    const command = `${kubectlPath} drain ${nodeName} --delete-local-data --ignore-daemonsets --force`;

    openConfirmDialog({
      ok: () => sendToTerminal(command),
      labelOk: "Drain Node",
      message: (
        <p>
          {"Are you sure you want to drain "}
          <b>{nodeName}</b>
          ?
        </p>
      ),
    });
  };

  return (
    <>
      <MenuItem onClick={shell}>
        <Icon
          svg="ssh"
          interactive={toolbar}
          tooltip={toolbar && "Node shell"}
        />
        <span className="title">Shell</span>
      </MenuItem>
      {node.isUnschedulable() ? (
        <MenuItem onClick={unCordon}>
          <Icon
            material="play_circle_filled"
            interactive={toolbar}
            tooltip={toolbar && "Uncordon"}
          />
          <span className="title">Uncordon</span>
        </MenuItem>
      ) : (
        <MenuItem onClick={cordon}>
          <Icon
            material="pause_circle_filled"
            interactive={toolbar}
            tooltip={toolbar && "Cordon"}
          />
          <span className="title">Cordon</span>
        </MenuItem>
      )}
      <MenuItem onClick={drain}>
        <Icon
          material="delete_sweep"
          interactive={toolbar}
          tooltip={toolbar && "Drain"}
        />
        <span className="title">Drain</span>
      </MenuItem>
    </>
  );
};

export const NodeMenu = withInjectables<Dependencies, NodeMenuProps>(NonInjectedNodeMenu, {
  getProps: (di, props) => ({
    ...props,
    sendCommand: di.inject(sendCommandInjectable),
    createTerminalTab: di.inject(createTerminalTabInjectable),
    hideDetails: di.inject(hideDetailsInjectable),
    openConfirmDialog: di.inject(openConfirmDialogInjectable),
    userPreferencesState: di.inject(userPreferencesStateInjectable),
  }),
});
