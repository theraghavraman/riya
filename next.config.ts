import type { NextConfig } from "next";

const basePath = process.env.NEXT_PUBLIC_BASE_PATH ?? "";
if (basePath && (!/^\/[A-Za-z0-9._-]+$/.test(basePath) || basePath === "/." || basePath === "/..")) {
  throw new Error("NEXT_PUBLIC_BASE_PATH must be empty or /repository-name (no trailing slash).");
}
const nextConfig: NextConfig = {
  output: "export",
  basePath,
  trailingSlash: true,
  reactStrictMode: true,
  images: { unoptimized: true },
};
export default nextConfig;
