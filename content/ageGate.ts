// Age gate copy (spec Section C item 6). Dedicated content file, following
// the same pattern as content/team.ts, so the 21 plus verification screen
// has no hardcoded marketing copy inside the component. The gate itself is
// shipped behind a feature flag that defaults OFF (see src/lib/flags.ts)
// and is not enabled anywhere; this content exists and is reviewable
// independent of that flag.

export const ageGate = {
  eyebrow: 'Age verification',
  headline: 'Confirm you are 21 or older.',
  body: 'CedarGrowth formulates cannabis products for adults 21 and over.',
  confirmLabel: 'I am 21 years of age or older.',
  submitCta: 'Enter the site',
  // States the retention in the UI copy, matching the code comment in
  // AgeGate.tsx: the confirmation lives in per-tab sessionStorage, so it is
  // cleared as soon as the tab or browser is closed and a return visit
  // re-prompts. The storage behavior did not change with the checkbox.
  retentionNote:
    'Your confirmation is remembered only for this visit and is cleared when you close this tab or your browser.',
  legalCta: 'Legal',
  accessibilityCta: 'Accessibility',
  exitNote: 'If you are not 21 or older, please leave this site.',
} as const;

export type AgeGateContent = typeof ageGate;
