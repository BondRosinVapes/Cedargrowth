// Site map from Section 5.1, typed for the shell. Every href here is a real
// route in the public map. Items with columns open the mega panel, items
// without are direct links.

export type NavLink = { label: string; href: string };

export type NavColumn = { heading: string; links: NavLink[] };

export type ImageFamily =
  | 'raw material macro'
  | 'specimen plate'
  | 'process documentary'
  | 'facility';

export type NavItem = {
  label: string;
  href: string;
};

// Primary row order per Section 5.2. Every item is a plain link to its route:
// the mega panel was removed in Prompt 11 because each destination is a real
// page that fits on one screen, so there is nothing a dropdown would save.
// DNA Test is not in this row. It is a pillar on /education, a Learn link in
// the footer, and a block on the landing page. /dna stays at those entries.
export const PRIMARY_NAV: NavItem[] = [
  { label: 'Method', href: '/method' },
  { label: 'Wellness', href: '/wellness' },
  { label: 'Products', href: '/products' },
  { label: 'Education', href: '/education' },
  { label: 'Transparency', href: '/transparency' },
  { label: 'Find', href: '/find' },
];

// Utility, left and right edges (Section 5.2).
export const UTILITY_LEFT: NavLink[] = [
  { label: 'Agents', href: '/sales/signin' },
  { label: 'Team', href: '/practice' },
];

export const UTILITY_RIGHT: NavLink[] = [
  { label: 'Manufacturing', href: '/manufacturing' },
];

// CSS viewport width where the section row replaces the phone menu.
// A laptop content box can sit under 1024, including a 1366px screen at 150%
// zoom (about 910px). This is not the Tailwind lg step. Keep min-[880px] in
// the shell in step with this query.
export const MASTHEAD_MEDIA = '(min-width: 880px)';

// Footer, four columns (Block 9).
export const FOOTER_COLUMNS: NavColumn[] = [
  {
    heading: 'Shop',
    links: [
      { label: 'Wellness', href: '/wellness' },
      { label: 'Products', href: '/products' },
      { label: 'Find a dispensary', href: '/find' },
    ],
  },
  {
    heading: 'The company',
    links: [
      { label: 'About', href: '/about' },
      { label: 'Method', href: '/method' },
      { label: 'Manufacturing', href: '/manufacturing' },
    ],
  },
  {
    heading: 'Learn',
    links: [
      { label: 'The DNA Test', href: '/dna' },
      { label: 'Education', href: '/education' },
      { label: 'Transparency', href: '/transparency' },
      { label: 'Journal', href: '/journal' },
    ],
  },
  {
    heading: 'Legal',
    links: [
      { label: 'Terms', href: '/legal/terms' },
      { label: 'Privacy', href: '/legal/privacy' },
      { label: 'FAQ', href: '/faq' },
      { label: 'Accessibility', href: '/legal/accessibility' },
      { label: 'Compliance', href: '/legal/compliance' },
      { label: 'Contact', href: '/contact' },
    ],
  },
];
