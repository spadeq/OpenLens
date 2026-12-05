/**
 * Copyright (c) OpenLens Maintainers. All rights reserved.
 * Licensed under MIT License. See LICENSE in root directory for more information.
 */
import React from "react";
import { TabLayout } from "./tab-layout-2";
import type { StrictReactNode } from "@openlens/utilities";

interface SiblingTabLayoutProps {
  children: StrictReactNode;
  scrollable?: boolean;
}

/**
 * Previously this layout rendered the sibling sidebar items as a horizontal
 * tab bar above the page content. Following the Lens redesign, navigation is
 * handled entirely by the sidebar, so this layout only provides the page
 * structure now.
 */
export function SiblingsInTabLayout({ children, ...other }: SiblingTabLayoutProps) {
  return (
    <TabLayout {...other}>
      {children}
    </TabLayout>
  );
}
