import type { NextConfig } from "next";

const siteUrl = process.env.NEXT_PUBLIC_SITE_URL || "https://gridbolt.github.io/gridbolt";
const basePath = (() => {
  try {
    const p = new URL(siteUrl).pathname.replace(/\/$/, "");
    return p === "/" ? "" : p;
  } catch {
    return "";
  }
})();

const nextConfig: NextConfig = {
  turbopack: { root: process.cwd() },
  output: "export",
  trailingSlash: true,
  ...(basePath ? { basePath } : {}),
  poweredByHeader: false,
  reactStrictMode: true,
  devIndicators: false,
};

export default nextConfig;
