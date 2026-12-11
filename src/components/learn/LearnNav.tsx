"use client";
import Link from "next/link";
import { usePathname } from "next/navigation";

const LINKS = [["/learn", "Lessons"], ["/learn/openings", "Opening library"]] as const;

/** Tabs for the Learn section. */
export function LearnNav() {
  const path = (usePathname() || "/").replace(/\/$/, "");
  return (
    <nav aria-label="Learn navigation" className="flex flex-wrap gap-2 border-b border-line pb-4">
      {LINKS.map(([href, label]) => (
        <Link key={href} href={`${href}/`} prefetch={false} aria-current={path === href ? "page" : undefined}
          className={`rounded-md px-3 py-2 text-sm font-medium ${path === href ? "bg-surface-2 text-ink" : "text-muted hover:text-ink"}`}>{label}</Link>
      ))}
    </nav>
  );
}
