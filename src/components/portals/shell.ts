// Width of the CRM portal shell (Sales, Admin, Purchasing, Marketing, and the
// field app when it is opened as a desktop page). Pure class strings.
//
// Below the xl breakpoint (1280px) the existing 720px editorial column is
// unchanged, so a phone or tablet still looks as it does today. From 1280px
// the shell uses the full viewport with 32px side padding. Long prose and
// form fields keep their own max width; the page does not.

export const PORTAL_HEADER_SHELL =
  'mx-auto flex w-full max-w-editorial flex-wrap items-center justify-between gap-3 px-page-margin-mobile py-4 md:px-page-margin xl:max-w-none xl:px-portal-margin';

export const PORTAL_MAIN_SHELL =
  'mx-auto flex w-full max-w-editorial flex-col gap-6 px-page-margin-mobile py-8 md:px-page-margin xl:max-w-none xl:px-portal-margin';

export const PORTAL_FIELD_SHELL =
  'mx-auto flex min-h-full w-full max-w-editorial flex-col gap-4 px-page-margin-mobile py-6 xl:max-w-none xl:px-portal-margin';

export const PORTAL_FIELD_EMPTY_SHELL =
  'mx-auto flex min-h-full w-full max-w-editorial flex-col gap-4 px-page-margin-mobile py-16 xl:max-w-none xl:px-portal-margin';
