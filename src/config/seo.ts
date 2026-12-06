import type { Metadata } from "next";
import { BRAND } from "./brand";
import { BASE_PATH, publicAsset } from "@/lib/sitePaths";

// Pages may be hosted at an origin or under /repository-name. Do not duplicate
// the prefix when configure-pages already returns the full project URL.
export const siteRoot = (() => {
  const url = new URL(BRAND.siteUrl);
  if (url.username || url.password || url.search || url.hash || !["https:", "http:"].includes(url.protocol)) throw new Error("Invalid NEXT_PUBLIC_SITE_URL");
  const path = url.pathname.replace(/\/$/, "");
  if (path && path !== BASE_PATH) throw new Error("NEXT_PUBLIC_SITE_URL does not match NEXT_PUBLIC_BASE_PATH");
  if (url.protocol !== "https:" && !["localhost", "127.0.0.1", "[::1]"].includes(url.hostname)) throw new Error("Use HTTPS for public deployment");
  return `${url.origin}${BASE_PATH}/`;
})();
const publicSite = siteRoot.startsWith("https://") && !["localhost", "127.0.0.1", "[::1]"].includes(new URL(siteRoot).hostname);
export function pageMetadata(path: string, title: string, description: string, index = true): Metadata {
  const canonical = new URL(path.replace(/^\//, ""), siteRoot).href;
  const fullTitle = path === "/" ? title : `${title} | ${BRAND.name}`;
  const image = new URL("brand/share.jpg", siteRoot).href;
  return {
    title: path === "/" ? { absolute: title } : title,
    description,
    alternates: { canonical },
    robots: { index: publicSite && index, follow: publicSite },
    openGraph: { type: "website", siteName: "Riya Chess", locale: "en_US", url: canonical, title: fullTitle, description, images: [{url: image, width: 1200, height: 630, alt: "Riya Chess — Your next move starts here"}] },
    twitter: { card: "summary_large_image", title: fullTitle, description, images: [image] },
  };
}
export const sharedMetadata: Metadata = {
  metadataBase: new URL(siteRoot),
  title: { default: "Riya Chess", template: `%s | ${BRAND.name}` },
  description: BRAND.description,
  applicationName: "Riya Chess",
  manifest: publicAsset("/manifest.webmanifest"),
  appleWebApp: { capable: true, title: "Riya", statusBarStyle: "default" },
  // Listing any icon here replaces Next's automatic <link rel="icon"> for src/app/icon.svg,
  // so the browser-tab icons are listed explicitly too.
  icons: {
    icon: [
      {url: publicAsset("/icon.svg"), type: "image/svg+xml"},
      {url: publicAsset("/brand/favicon-32.png"), sizes: "32x32", type: "image/png"},
      {url: publicAsset("/brand/favicon-16.png"), sizes: "16x16", type: "image/png"},
    ],
    shortcut: [{url: publicAsset("/brand/favicon-32.png"), type: "image/png"}],
    apple: [{url: publicAsset("/brand/icon-180.png"), sizes: "180x180", type: "image/png"}],
  },
  referrer: "no-referrer",
  formatDetection: { telephone: false },
};
