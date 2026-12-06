import Link from "next/link";
import { BRAND } from "@/config/brand";
import { NavLinks, MobileNav } from "./NavLinks";
import { NoticeLink } from "@/components/extras/Notifications";
import { ThemeToggle } from "./ThemeToggle";
import { publicAsset } from "@/lib/sitePaths";
export function SiteHeader() {
  return <header className="border-b border-line pt-[env(safe-area-inset-top)]">
    <div className="riya-header mx-auto w-full max-w-6xl px-4 py-2 sm:px-6">
      <Link href="/" prefetch={false} className="flex min-h-11 items-center gap-2 text-ink" aria-label="Riya home">
        {/* Original mark, identical to favicon and installed app. */}
        <img src={publicAsset("/brand/icon-192.png")} width="32" height="32" alt="" className="rounded-xl"/><span className="riya-wordmark">{BRAND.name}</span>
      </Link>
      <nav aria-label="Main" className="hidden min-w-0 flex-1 flex-wrap items-center justify-end gap-0.5 lg:flex"><NavLinks /></nav>
      <div className="ml-auto flex shrink-0 items-center gap-1"><NoticeLink/><ThemeToggle /></div>
      <MobileNav/>
    </div>
  </header>;
}
