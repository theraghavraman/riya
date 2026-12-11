"use client";
import Link from "next/link";
import { usePathname } from "next/navigation";

const LINKS = [
  ["/train", "Overview"], ["/train/coordinates", "Coordinates"], ["/train/knight", "Knight routes"], ["/train/openings", "Openings"],
  ["/train/endgames", "Endgames"], ["/train/editor", "Board editor"], ["/profile", "Profile"],
] as const;

export function TrainNav() {
  const path = (usePathname() || "/").replace(/\/$/, "");
  return (
    <nav aria-label="Training navigation" className="flex flex-wrap gap-2 border-b border-line pb-4">
      {LINKS.map(([href, label]) => (
        <Link key={href} href={`${href}/`} prefetch={false} aria-current={path === href ? "page" : undefined}
          className={`rounded-md px-3 py-2 text-sm font-medium ${path === href ? "bg-surface-2 text-ink" : "text-muted hover:text-ink"}`}>
          {label}
        </Link>
      ))}
    </nav>
  );
}

/** Page heading used across the Train section. */
export function TrainHeading({ eyebrow, title, children }: { eyebrow: string; title: string; children?: React.ReactNode }) {
  return (
    <header className="mt-6">
      <p className="riya-eyebrow">{eyebrow}</p>
      <h1 className="type-display mt-2 text-[clamp(2rem,4.5vw,3rem)]">{title}</h1>
      {children && <p className="mt-2 max-w-3xl text-muted">{children}</p>}
    </header>
  );
}
