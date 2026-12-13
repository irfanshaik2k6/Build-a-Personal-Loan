/** @type {import('next').NextConfig} */
const nextConfig = {
  reactStrictMode: true,
  // The smoke test runs its own server, so it must not share .next with a dev server.
  distDir: process.env.NEXT_DIST_DIR || ".next",
  serverExternalPackages: ["@prisma/client", "jspdf", "jspdf-autotable"],
  experimental: {
    serverActions: {
      // The dev preview proxy terminates TLS and forwards the request from a
      // different host, so its public origin must be trusted explicitly.
      allowedOrigins: [
        "localhost:3000",
        "127.0.0.1:3000",
        "*.freebuff.site",
        "*.agent37.app",
        "*.style.dev",
        ...(process.env.ALLOWED_ORIGIN ? [process.env.ALLOWED_ORIGIN] : []),
      ],
    },
  },
};

export default nextConfig;
