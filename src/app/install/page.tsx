import { pageMetadata } from "@/config/seo";
import { InstallPanel } from "@/components/layout/PwaProvider";
export const metadata = pageMetadata("/install/", "Install Riya", "Add Riya Chess to your home screen or desktop as a progressive web app.");
export default function InstallPage() {
  return <section className="mx-auto max-w-2xl py-9 sm:py-14">
    <p className="riya-eyebrow">Riya / App</p><h1 className="type-display mt-3 text-4xl sm:text-5xl">Install Riya</h1>
    <p className="mt-4 text-lg text-muted">Open Riya from your home screen or desktop in its own window. No app-store download or account required.</p>
    <InstallPanel />
    <div className="riya-card mt-4"><h2 className="type-wide text-xl">How to install</h2><dl className="mt-4 space-y-4"><div><dt className="font-semibold">Android · Chrome or supported browser</dt><dd className="text-muted">Use the Install Riya button when offered, or open the browser menu and choose Install app or Add to Home screen.</dd></div><div><dt className="font-semibold">iPhone or iPad · Safari</dt><dd className="text-muted">Open the Share menu, choose Add to Home Screen and confirm. Menu names vary by OS version.</dd></div><div><dt className="font-semibold">Desktop · Chrome or Edge</dt><dd className="text-muted">Use the install icon in the address bar or the browser menu. Supported Safari versions offer Add to Dock.</dd></div></dl></div>
    <div className="riya-card mt-4"><h2 className="type-wide text-xl">When you are offline</h2><p className="mt-2 text-muted">The home page and core app assets are prepared after your first successful online visit. Previously opened pages and fetched engine, sound and puzzle files may be available from the cache. Open the modes you want while connected first. New puzzle shards, uncached pages and external links need a connection. If a page is unavailable, return to Home and reconnect. Storage can be evicted by your browser.</p><p className="mt-2 text-muted">Games and progress stay on this device. Installing the app does not add cloud sync; export important games before clearing site data.</p></div>
  </section>;
}
