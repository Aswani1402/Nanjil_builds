const path = require("path");

/** @type {import('next').NextConfig} */
const nextConfig = {
  reactStrictMode: true,
  outputFileTracingRoot: path.join(__dirname),
};

// LOCAL DEV ONLY: when LOCAL_API_PROXY_TARGET is set (e.g. http://127.0.0.1:8001),
// reverse-proxy /api/v1/* to the isolated local FastAPI backend BEFORE the built-in
// Next API routes handle the request. Inert in normal/production builds (no env set).
const localApiTarget = (process.env.LOCAL_API_PROXY_TARGET || "").replace(/\/+$/, "");
if (localApiTarget) {
  nextConfig.rewrites = async () => ({
    beforeFiles: [
      { source: "/api/v1/:path*", destination: `${localApiTarget}/api/v1/:path*` },
    ],
  });
}

module.exports = nextConfig;
