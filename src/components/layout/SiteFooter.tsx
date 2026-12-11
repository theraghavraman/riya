import Link from "next/link";
import { BRAND } from "@/config/brand";
import { APP_SHELL } from "@/lib/appShell";
export function SiteFooter() {
  return <footer className="border-t border-line"><div className="mx-auto flex w-full max-w-6xl flex-wrap items-center gap-x-5 gap-y-1 px-4 py-5 text-sm text-muted sm:px-6">
    <span className="font-semibold">{BRAND.name} Chess</span>
    {[["/about/","About and credits"],["/settings/","Settings"],["/games/","My games"],["/profile/","Profile and backup"],...(APP_SHELL?[]:[["/install/","Install Riya"]]),["/privacy/","Privacy and local data"]].map(([href,label])=><Link key={href} href={href} prefetch={false} className="inline-flex min-h-11 items-center underline-offset-2 hover:text-ink hover:underline">{label}</Link>)}
  </div></footer>;
}
