/**
 * Copyright (c) OpenLens Maintainers. All rights reserved.
 * Licensed under MIT License. See LICENSE in root directory for more information.
 */

import "./terminal-window.scss";

import React from "react";
import { disposeOnUnmount, observer } from "mobx-react";
import { cssNames } from "@openlens/utilities";
import type { Terminal } from "./terminal";
import type { TerminalStore } from "./store";
import type { LensTheme } from "../../../themes/lens-theme";
import type { DockTab, DockStore } from "../dock/store";
import { withInjectables } from "@ogre-tools/injectable-react";
import dockStoreInjectable from "../dock/store.injectable";
import terminalStoreInjectable from "./store.injectable";
import assert from "assert";
import activeThemeInjectable from "../../../themes/active.injectable";
import type { IComputedValue } from "mobx";

export interface TerminalWindowProps {
  tab: DockTab;
}

interface Dependencies {
  dockStore: DockStore;
  terminalStore: TerminalStore;
  activeTheme: IComputedValue<LensTheme>;
}

interface TerminalSessionInfo {
  type: string;
  info: string;
}

/**
 * Returns human readable info about the session running inside a terminal tab,
 * used for the banner above the terminal. Returns null for plain local shells.
 */
export function getTerminalSessionInfo(tab: DockTab): TerminalSessionInfo | null {
  if (tab.node) {
    return { type: "Node Shell", info: tab.node };
  }

  if (tab.podName) {
    const target = [
      tab.podNamespace ? `${tab.podNamespace}/` : "",
      tab.podName,
      tab.container ? ` · container: ${tab.container}` : "",
    ].join("");

    return {
      type: tab.attachMode ? "Attach to Pod" : "Pod Shell",
      info: target,
    };
  }

  return null;
}

@observer
class NonInjectedTerminalWindow extends React.Component<TerminalWindowProps & Dependencies> {
  public elem: HTMLElement | null = null;
  public terminal!: Terminal;

  componentDidMount() {
    this.props.terminalStore.connect(this.props.tab);
    const terminal = this.props.terminalStore.getTerminal(this.props.tab.id);

    assert(terminal, "Terminal must be created for tab before mounting");
    this.terminal = terminal;
    // eslint-disable-next-line @typescript-eslint/no-non-null-assertion
    this.terminal.attachTo(this.elem!);

    disposeOnUnmount(this, [
      // refresh terminal available space (cols/rows) when <Dock/> resized
      this.props.dockStore.onResize(() => this.terminal.onResize(), {
        fireImmediately: true,
      }),
    ]);
  }

  componentDidUpdate(): void {
    this.terminal.detach();
    this.props.terminalStore.connect(this.props.tab);
    const terminal = this.props.terminalStore.getTerminal(this.props.tab.id);

    assert(terminal, "Terminal must be created for tab before mounting");
    this.terminal = terminal;
    // eslint-disable-next-line @typescript-eslint/no-non-null-assertion
    this.terminal.attachTo(this.elem!);
  }

  componentWillUnmount(): void {
    this.terminal.detach();
  }

  render() {
    const sessionInfo = getTerminalSessionInfo(this.props.tab);

    return (
      <div className={cssNames("TerminalWindow", this.props.activeTheme.get().type)}>
        {sessionInfo && (
          <div className="TerminalBanner" data-testid="terminal-session-banner">
            <span className="type">{sessionInfo.type}</span>
            <span className="info">{sessionInfo.info}</span>
          </div>
        )}
        <div
          className="terminal-container"
          ref={elem => this.elem = elem}
        />
      </div>
    );
  }
}

export const TerminalWindow = withInjectables<Dependencies, TerminalWindowProps>(NonInjectedTerminalWindow, {
  getProps: (di, props) => ({
    ...props,
    dockStore: di.inject(dockStoreInjectable),
    terminalStore: di.inject(terminalStoreInjectable),
    activeTheme: di.inject(activeThemeInjectable),
  }),
});

