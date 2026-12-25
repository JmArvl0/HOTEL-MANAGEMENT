/** @type {import('next').NextConfig} */
const nextConfig = {
  // Allow isolated QA builds without replacing a running app's output.
  distDir: process.env.HAVEN_BUILD_DIR || ".next",
  reactStrictMode: true,
  poweredByHeader: false,
  async headers() {
    // Match RideLocationField's reverse lookup without copying paths or queries into CSP.
    const geocoder = URL.parse(process.env.NEXT_PUBLIC_RIDE_GEOCODER_URL ?? "");
    const geocoderOrigin = geocoder && /^https?:\/\/[a-z0-9.-]+(:\d+)?$/i.test(geocoder.origin)
      ? geocoder.origin
      : "https://photon.komoot.io";
    const supabaseOrigin = "https://vztkkugkvqjghftnlxxr.supabase.co";
    const policy = [
      "default-src 'self'",
      // Next.js and the inline theme script in app/layout.tsx need inline support.
      // A stricter follow-up can replace unsafe-inline with per-request nonces.
      "script-src 'self' 'unsafe-inline'",
      "style-src 'self' 'unsafe-inline'",
      `img-src 'self' data: blob: https://images.unsplash.com ${supabaseOrigin} https://tile.openstreetmap.org`,
      `connect-src 'self' ${supabaseOrigin} ${geocoderOrigin}`,
      "frame-src 'self' https://www.google.com",
      "frame-ancestors 'none'",
      "base-uri 'self'",
      // Xendit checkout and Fleet tracking use top-level navigation, not embedded resources.
      "form-action 'self' https://*.xendit.co",
      "object-src 'none'",
    ].join("; ");

    return [{
      source: "/:path*",
      headers: [
        { key: "Strict-Transport-Security", value: "max-age=31536000; includeSubDomains" },
        { key: "X-Content-Type-Options", value: "nosniff" },
        { key: "X-Frame-Options", value: "DENY" },
        { key: "Referrer-Policy", value: "strict-origin-when-cross-origin" },
        { key: "Permissions-Policy", value: "camera=(self), microphone=(self), geolocation=(self), payment=()" },
        { key: "Content-Security-Policy-Report-Only", value: policy },
      ],
    }];
  },
  images: {
    qualities: [75, 85],
    remotePatterns: [
      { protocol: "https", hostname: "images.unsplash.com", pathname: "/photo-*" },
      { protocol: "https", hostname: "vztkkugkvqjghftnlxxr.supabase.co", pathname: "/storage/v1/object/public/**" },
    ],
  },
  typescript: { ignoreBuildErrors: false },
  // Admin System Health counts local migration files at runtime to compare
  // against the remote ledger — bundle them with the route on serverless.
  outputFileTracingIncludes: { "/api/admin/data": ["./supabase/migrations/**"] },
};

export default nextConfig;
