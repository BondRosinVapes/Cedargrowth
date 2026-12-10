// Tab order for the sales help panel. Client safe: no filesystem, no CRM.

export const HELP_PANEL_TABS = ['Search Requests', 'CRM Upgrade Requests', 'CRM Questions'] as const;
export type HelpPanelTab = (typeof HELP_PANEL_TABS)[number];

export function visibleHelpTabs(canRequest: boolean): readonly HelpPanelTab[] {
  return canRequest ? HELP_PANEL_TABS : ['CRM Questions'];
}
