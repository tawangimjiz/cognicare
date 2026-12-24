/** @type {import('next').NextConfig} */
const nextConfig = {
  // browser-only (lib/face/engine.ts): bundling it for server rendering pulls in its Node build, which needs tfjs-node
  serverExternalPackages: ['@vladmandic/human'],
  // One address for site and API (NEXT_PUBLIC_API_URL=/api), used by `npm run demo` and its tunnel
  rewrites: async () => [{ source: '/api/:path*', destination: `${process.env.API_PROXY_URL ?? 'http://localhost:4000'}/api/:path*` }],
  agentRules: false, // Next 16.4 dev otherwise writes apps/web/AGENTS.md
};
export default nextConfig;
