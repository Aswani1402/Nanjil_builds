/** @type {import('next').NextConfig} */
const nextConfig = {
  reactStrictMode: true,
  rewrites: async () => {
    if (process.env.NODE_ENV === "development") {
      return [
        {
          source: "/api/v1/auth/:path*",
          destination: "http://127.0.0.1:8000/api/v1/auth/:path*",
        },
        {
          source: "/api/v1/procurement/:path*",
          destination: "http://127.0.0.1:8000/api/v1/procurement/:path*",
        },
        {
          source: "/api/v1/projects/:path*",
          destination: "http://127.0.0.1:8000/api/v1/projects/:path*",
        },
        {
          source: "/api/v1/admin/:path*",
          destination: "http://127.0.0.1:8000/api/v1/admin/:path*",
        },
      ];
    }
    return [];
  },
};

module.exports = nextConfig;
