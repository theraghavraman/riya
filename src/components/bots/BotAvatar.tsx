import type { ReactNode } from "react";
import type { Bot } from "@/lib/bots";

// Original, hand-drawn SVG characters for the ten bots (no emoji or stock art),
// drawn on a 64 × 64 grid and placed on a disc in the bot's colour.

const INK = "#1b2230";

const eyes = (lx: number, rx: number, y: number, r = 2.4) => (
  <>
    <circle cx={lx} cy={y} r={r} fill={INK} />
    <circle cx={rx} cy={y} r={r} fill={INK} />
    <circle cx={lx + r * 0.35} cy={y - r * 0.35} r={r * 0.32} fill="#fff" />
    <circle cx={rx + r * 0.35} cy={y - r * 0.35} r={r * 0.32} fill="#fff" />
  </>
);

const CHARACTERS: Record<string, ReactNode> = {
  // Level 1: a newly hatched chick.
  tumble: (
    <>
      <path d="M31 19c-1-5 3-8 6-6-3 0-4 2-3 5" fill="none" stroke="#c99a1f" strokeWidth="2.2" strokeLinecap="round" />
      <circle cx="32" cy="36" r="17" fill="#f7d659" />
      <path d="M16 40c3 9 9 13 16 13s13-4 16-13c-4 4-9 6-16 6s-12-2-16-6z" fill="#efc443" />
      {eyes(26, 38, 33)}
      <path d="M28.5 38h7L32 42.5z" fill="#e8893a" strokeLinejoin="round" />
      <circle cx="21.5" cy="38.5" r="2.4" fill="#f29b8c" opacity=".55" />
      <circle cx="42.5" cy="38.5" r="2.4" fill="#f29b8c" opacity=".55" />
    </>
  ),
  // Level 2: an unhurried tortoise.
  mossy: (
    <>
      <circle cx="48" cy="37" r="7" fill="#a9cf8f" />
      <circle cx="50" cy="35.5" r="1.8" fill={INK} />
      <rect x="17" y="42" width="6" height="7" rx="2.5" fill="#a9cf8f" />
      <rect x="35" y="42" width="6" height="7" rx="2.5" fill="#a9cf8f" />
      <path d="M10 44a19 19 0 0 1 38 0z" fill="#6f9e5c" />
      <path d="M29 26v18M18 32l6 5h10l6-5M14 42l10-5M44 42l-10-5" fill="none" stroke="#4d7a3e" strokeWidth="1.8" strokeLinejoin="round" />
      <path d="M8 44h42" stroke="#4d7a3e" strokeWidth="2.4" strokeLinecap="round" />
    </>
  ),
  // Level 3: a sly fox.
  fennick: (
    <>
      <path d="M13 15l12 13h14l12-13-1 22c-3 11-10 17-18 17s-15-6-18-17z" fill="#e9803f" />
      <path d="M17 21l6 8M47 21l-6 8" stroke="#b4561f" strokeWidth="3" strokeLinecap="round" />
      <path d="M20 39c4 2 8 3 12 3s8-1 12-3c-2 8-7 13-12 13s-10-5-12-13z" fill="#fff3e6" />
      {eyes(25, 39, 33, 2.3)}
      <path d="M21 30l6 1M43 30l-6 1" stroke={INK} strokeWidth="1.6" strokeLinecap="round" />
      <circle cx="32" cy="44" r="2.2" fill={INK} />
    </>
  ),
  // Level 4: a tidy otter.
  ottoline: (
    <>
      <circle cx="19" cy="22" r="4.5" fill="#7a5a44" />
      <circle cx="45" cy="22" r="4.5" fill="#7a5a44" />
      <circle cx="32" cy="34" r="17" fill="#8a6a53" />
      <ellipse cx="32" cy="41" rx="10" ry="7" fill="#dcc7b2" />
      {eyes(25, 39, 31)}
      <ellipse cx="32" cy="37.5" rx="3.2" ry="2.2" fill={INK} />
      <path d="M32 40v3M20 40l-6-1M20 43l-6 1M44 40l6-1M44 43l6 1" stroke="#5c4433" strokeWidth="1.3" strokeLinecap="round" />
    </>
  ),
  // Level 5: a steadfast shield.
  bastion: (
    <>
      <path d="M32 9l19 6v16c0 12-7 21-19 25-12-4-19-13-19-25V15z" fill="#5d77a0" />
      <path d="M32 13l15 4.5V31c0 9.5-5.5 17-15 20.5z" fill="#7690b8" />
      <rect x="22" y="28" width="7" height="4" rx="2" fill={INK} />
      <rect x="35" y="28" width="7" height="4" rx="2" fill={INK} />
      <path d="M26 40h12" stroke={INK} strokeWidth="2.4" strokeLinecap="round" />
    </>
  ),
  // Level 6: a fiery chilli pepper.
  saffron: (
    <>
      <path d="M20 21c11-6 23-1 26 10 4 13-4 23-16 25 7-5 10-11 7-17-3-5-10-6-14-11-2-2-3-4-3-7z" fill="#d9432e" />
      <path d="M33 23c4 1 8 4 9 9" fill="none" stroke="#f0806c" strokeWidth="2" strokeLinecap="round" opacity=".7" />
      <path d="M20 21c-3-5-1-10 4-12" fill="none" stroke="#3f8a4a" strokeWidth="3.4" strokeLinecap="round" />
      <path d="M16 22c3-3 8-3 11 0-3 2-8 2-11 0z" fill="#3f8a4a" />
      {eyes(32, 40, 31, 2.1)}
      <path d="M33 37c2 2 5 2 7 0" fill="none" stroke={INK} strokeWidth="1.8" strokeLinecap="round" />
    </>
  ),
  // Level 7: a sharp-eyed kestrel.
  kestrel: (
    <>
      <circle cx="32" cy="34" r="18" fill="#b98a45" />
      <ellipse cx="32" cy="38" rx="12" ry="11" fill="#f1e2c4" />
      <path d="M21 25l8 4M43 25l-8 4" stroke={INK} strokeWidth="2.2" strokeLinecap="round" />
      {eyes(25.5, 38.5, 32, 2.6)}
      <path d="M24 35v6M40 35v6" stroke="#6b4b22" strokeWidth="2" strokeLinecap="round" />
      <path d="M28.5 36h7l-2.5 8c-1.5-1-3.3-3.6-4.5-8z" fill="#f0c24a" />
    </>
  ),
  // Level 8: a carved stone head.
  obsidian: (
    <>
      <rect x="17" y="10" width="30" height="45" rx="7" fill="#4a505d" />
      <rect x="17" y="10" width="30" height="10" rx="5" fill="#575e6c" />
      <rect x="19" y="25" width="26" height="4.5" rx="2" fill="#363b45" />
      <rect x="22" y="31" width="7" height="3" rx="1.5" fill="#d7dce5" />
      <rect x="35" y="31" width="7" height="3" rx="1.5" fill="#d7dce5" />
      <rect x="29" y="31" width="6" height="13" rx="2" fill="#5d6574" />
      <path d="M25 48h14" stroke="#2b3038" strokeWidth="2.4" strokeLinecap="round" />
    </>
  ),
  // Level 9: a sleepy crescent moon.
  vesper: (
    <>
      <path d="M38 10a23 23 0 1 0 15 36A19 19 0 0 1 38 10z" fill="#efe8cc" />
      <path d="M19 32c1.6 1.8 4.4 1.8 6 0M27 38c1.6 1.8 4.4 1.8 6 0" fill="none" stroke={INK} strokeWidth="1.9" strokeLinecap="round" />
      <path d="M21 44c2.5 1.5 5.5 1.5 8 0" fill="none" stroke={INK} strokeWidth="1.8" strokeLinecap="round" />
      <path d="M48 17l1.3 3 3 1.3-3 1.3-1.3 3-1.3-3-3-1.3 3-1.3z" fill="#efe8cc" />
    </>
  ),
  // Level 10: the engine at full power.
  zenith: (
    <>
      <path d="M38 7L18 36h12l-5 21 21-30H34l6-20z" fill="#f2c94c" stroke="#c99a1f" strokeWidth="1.6" strokeLinejoin="round" />
      <circle cx="32.5" cy="30.5" r="2.6" fill={INK} />
      <circle cx="33.4" cy="29.6" r=".9" fill="#fff" />
    </>
  ),
};

const SIZES = { sm: "size-8", md: "size-11", lg: "size-20" } as const;

export function BotAvatar({ bot, size = "md" }: { bot: Pick<Bot, "id" | "color" | "name">; size?: keyof typeof SIZES }) {
  return (
    <span
      aria-hidden
      className={`grid shrink-0 place-items-center overflow-hidden rounded-full ${SIZES[size]}`}
      style={{ background: `color-mix(in oklab, ${bot.color} 30%, var(--surface))`, boxShadow: `inset 0 0 0 2px ${bot.color}` }}
    >
      <svg viewBox="0 0 64 64" className="size-[88%]">
        {CHARACTERS[bot.id] ?? <text x="32" y="40" textAnchor="middle" fontSize="22" fontWeight="700" fill={INK}>{bot.name[0]}</text>}
      </svg>
    </span>
  );
}

export function PlayerAvatar({ size = "md" }: { size?: keyof typeof SIZES }) {
  return (
    <span aria-hidden className={`grid shrink-0 place-items-center rounded-full bg-surface-2 text-muted ${SIZES[size]}`}>
      <svg viewBox="0 0 24 24" className="size-[55%]" fill="currentColor">
        <circle cx="12" cy="8.5" r="4" />
        <path d="M4 20.5c.8-4 4-6.2 8-6.2s7.2 2.2 8 6.2z" />
      </svg>
    </span>
  );
}
