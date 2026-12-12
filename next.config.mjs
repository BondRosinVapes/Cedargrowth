// Browser CSP for every route. Next.js 14 writes inline bootstrap scripts and
// style attributes and does not attach a nonce unless middleware rewrites
// every document. A policy without 'unsafe-inline' would blank the app, so
// this one is enforced with 'unsafe-inline' rather than sent as report-only.
// script-src and style-src are the two places that stay loose for that reason.
// Fonts are same-origin (next/font/local). Images and video also load from the
// CedarGrowth Supabase storage host. connect-src allows that host so Practice
// password setup can call Auth from the browser. form-action includes
// https://www.bondvapes.com because /marketing/bond-social posts there, and a
// second Content-Security-Policy header is intersected with this one.
// 'unsafe-eval' is added only outside production so `next dev` can run webpack.
// This file does not set Access-Control-Allow-Origin. Nothing in the app needs
// a page to be readable cross-origin.

const SUPABASE_ORIGIN = 'https://gncuknpulgzqnpxtxtry.supabase.co';

const PORTAL_SOURCES = [
  '/sales',
  '/sales/:path*',
  '/admin',
  '/admin/:path*',
  '/purchasing',
  '/purchasing/:path*',
  '/marketing',
  '/marketing/:path*',
];

export function contentSecurityPolicy(nodeEnv = process.env.NODE_ENV) {
  const dev = nodeEnv !== 'production';
  const script = ["'self'", "'unsafe-inline'"];
  if (dev) script.push("'unsafe-eval'");
  const directives = [
    "default-src 'self'",
    "base-uri 'self'",
    "object-src 'none'",
    "frame-src 'none'",
    `script-src ${script.join(' ')}`,
    "style-src 'self' 'unsafe-inline'",
    `img-src 'self' data: blob: ${SUPABASE_ORIGIN}`,
    `media-src 'self' blob: ${SUPABASE_ORIGIN}`,
    "font-src 'self'",
    `connect-src 'self' ${SUPABASE_ORIGIN} wss://gncuknpulgzqnpxtxtry.supabase.co`,
    "form-action 'self' https://www.bondvapes.com",
    "worker-src 'self' blob:",
  ];
  if (!dev) directives.push('upgrade-insecure-requests');
  return directives.join('; ');
}

function baselineHeaders(nodeEnv = process.env.NODE_ENV) {
  return [
    { key: 'Content-Security-Policy', value: contentSecurityPolicy(nodeEnv) },
    { key: 'X-Content-Type-Options', value: 'nosniff' },
    { key: 'Referrer-Policy', value: 'strict-origin-when-cross-origin' },
    {
      key: 'Permissions-Policy',
      value: 'camera=(), microphone=(), geolocation=(), payment=(), usb=(), bluetooth=(), accelerometer=(), gyroscope=(), magnetometer=(), browsing-topics=(), interest-cohort=(), display-capture=(), fullscreen=()',
    },
  ];
}

function portalHeaders() {
  return [
    { key: 'X-Frame-Options', value: 'DENY' },
    { key: 'Content-Security-Policy', value: "frame-ancestors 'none'" },
  ];
}

/** @type {import('next').NextConfig} */
const nextConfig = {
  reactStrictMode: true,
  experimental: {
    outputFileTracingIncludes: {
      '/api/sales/assistant': ['./src/lib/portals/help-guide.md'],
    },
  },
  // Marketing routes are statically generated. Imagery is local placeholder
  // only for now, so the image optimizer is left off until real assets land.
  images: {
    unoptimized: true,
  },
  // CG Prompt 10: the Wholesale page became the Manufacturing section. The old
  // route keeps working with a permanent (308) redirect so any existing link
  // or bookmark lands on the new page.
  async redirects() {
    return [
      {
        source: '/wholesale',
        destination: '/manufacturing',
        permanent: true,
      },
      {
        source: '/research',
        destination: '/education',
        permanent: true,
      },
      {
        source: '/research/:path*',
        destination: '/education/:path*',
        permanent: true,
      },
    ];
  },
  async headers() {
    const baseline = baselineHeaders();
    return [
      { source: '/', headers: baseline },
      { source: '/:path*', headers: baseline },
      ...PORTAL_SOURCES.map((source) => ({ source, headers: portalHeaders() })),
    ];
  },
};

export default nextConfig;
