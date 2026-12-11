// Tab order for the sales help panel. Client safe: no filesystem, no CRM.

export const HELP_PANEL_TABS = ['Search Requests', 'CRM Upgrade Requests', 'CRM Questions'] as const;
export type HelpPanelTab = (typeof HELP_PANEL_TABS)[number];

// Search Requests: the request allowlist. CRM Upgrade Requests: anyone who may
// ask for upgrades to the portal they are on. CRM Questions: everyone.
export function visibleHelpTabs(canSearch: boolean, canUpgrade: boolean = canSearch): readonly HelpPanelTab[] {
  return HELP_PANEL_TABS.filter((tab) => (tab === 'Search Requests' ? canSearch : tab === 'CRM Upgrade Requests' ? canUpgrade : true));
}
