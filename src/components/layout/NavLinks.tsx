"use client";
import Link from "next/link";
import { usePathname } from "next/navigation";
import { useRef } from "react";
import { APP_SHELL } from "@/lib/appShell";
const LINKS = [
  { href: "/play/bot/", label: "Play" }, { href: "/learn/", label: "Learn" }, { href: "/puzzles/", label: "Puzzles" }, { href: "/train/", label: "Train" },
  { href: "/variants/", label: "Variants" }, { href: "/analysis/", label: "Analysis" },
  { href: "/competitions/", label: "Events" }, { href: "/games/", label: "My games" },
  { href: "/settings/", label: "Settings" }, { href: "/about/", label: "About" },
  // The apps are already installed.
  ...(APP_SHELL ? [] : [{ href: "/install/", label: "Install" }]),
];
export function NavLinks({onNavigate}: {onNavigate?: () => void}) {
  const pathname = (usePathname() || "/").replace(/\/$/, "");
  return <>{LINKS.map(l => {
    const path = l.href.replace(/\/$/, "");
    const active = pathname === path || pathname.startsWith(`${path}/`);
    return <Link key={l.href} href={l.href} prefetch={false} onClick={onNavigate} aria-current={active ? "page" : undefined} className={`riya-nav-link ${active ? "bg-surface-2 text-ink" : "text-muted hover:text-ink"}`}>{l.label}</Link>;
  })}</>;
}
export function MobileNav() {
  const menu = useRef<HTMLDetailsElement>(null);
  return <details ref={menu} className="riya-mobile-menu lg:hidden" onKeyDown={e=>{if(e.key==="Escape"&&menu.current?.open){menu.current.open=false;menu.current.querySelector("summary")?.focus();}}}>
    <summary className="riya-menu-toggle">Menu <span aria-hidden="true">⌄</span></summary>
    <nav aria-label="Mobile main" className="riya-mobile-links"><NavLinks onNavigate={()=>{if(menu.current)menu.current.open=false;}} /></nav>
  </details>;
}
