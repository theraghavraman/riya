import type { Viewport } from "next";
import "@fontsource-variable/archivo/wdth.css";
import "./globals.css";
import { SiteFooter } from "@/components/layout/SiteFooter";
import { SiteHeader } from "@/components/layout/SiteHeader";
import { sharedMetadata } from "@/config/seo";
import { PwaProvider } from "@/components/layout/PwaProvider";
import { storageKey } from "@/lib/sitePaths";

export const metadata = sharedMetadata;

export const viewport: Viewport = {
  width: "device-width",
  initialScale: 1,
  viewportFit: "cover",
  themeColor: [
    { media: "(prefers-color-scheme: light)", color: "#f5f1f7" },
    { media: "(prefers-color-scheme: dark)", color: "#1c1927" },
  ],
};

// Applies the saved (or system) theme before first paint to avoid a flash.
const themeScript = `(function(){try{var t=localStorage.getItem(${JSON.stringify(storageKey("theme"))});var d=t?t==='dark':matchMedia('(prefers-color-scheme: dark)').matches;document.documentElement.classList.toggle('dark',d);var a=localStorage.getItem(${JSON.stringify(storageKey("accent"))});if(a&&a!=='orchid'&&/^[a-z]+$/.test(a))document.documentElement.setAttribute('data-accent',a)}catch(e){}})();`;

export default function RootLayout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="en" suppressHydrationWarning>
      <head>
        <script dangerouslySetInnerHTML={{ __html: themeScript }} />
      </head>
      <body className="bg-bg text-ink antialiased pb-[env(safe-area-inset-bottom)]">
        <a className="riya-skip-link" href="#main-content">Skip to main content</a>
        <PwaProvider>
          <SiteHeader />
          <main id="main-content" tabIndex={-1} className="mx-auto min-h-[calc(100dvh-3.5rem)] w-full min-w-0 max-w-6xl px-4 pb-16 sm:px-6">{children}</main>
          <SiteFooter />
        </PwaProvider>
      </body>
    </html>
  );
}
