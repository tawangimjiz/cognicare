/** @type {import('next').NextConfig} */
const nextConfig = {
  // browser-only (lib/face/engine.ts): bundling it for server rendering pulls in its Node build, which needs tfjs-node
  serverExternalPackages: ['@vladmandic/human'],
  agentRules: false, // Next 16.4 dev otherwise writes apps/web/AGENTS.md
};
export default nextConfig;
