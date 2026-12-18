import { APP_SHELL } from "@/lib/appShell";
import { pageMetadata } from "@/config/seo";
export const metadata = pageMetadata("/", "Riya Chess — Play, Practice & Explore", "Play chess against bots, sharpen your tactics with puzzles and explore original 3D boards and local chess variants.");
import { Chess } from "chess.js";
import Link from "next/link";
import { Board } from "@/components/board/Board";
import { BotAvatar } from "@/components/bots/BotAvatar";
import { BOTS } from "@/lib/bots";

// Final position of Paul Morphy's "Opera Game" (Paris, 1858), a public-domain classic.
const OPERA_GAME =
  "e4 e5 Nf3 d6 d4 Bg4 dxe5 Bxf3 Qxf3 dxe5 Bc4 Nf6 Qb3 Qe7 Nc3 c6 Bg5 b5 Nxb5 cxb5 Bxb5+ Nbd7 O-O-O Rd8 Rxd7 Rxd7 Rd1 Qe6 Bxd7+ Nxd7 Qb8+ Nxb8 Rd8#";

function operaFinal() {
  const chess = new Chess();
  for (const san of OPERA_GAME.split(" ")) chess.move(san);
  const last = chess.history({ verbose: true }).at(-1)!;
  return { fen: chess.fen(), lastMove: { from: last.from, to: last.to } };
}

export default function HomePage() {
  const opera = operaFinal();
  return (
    <>
      <section className="grid items-center gap-10 pt-10 pb-14 lg:grid-cols-[minmax(0,1fr)_minmax(0,30rem)] lg:pt-16">
        <div>
          <p className="riya-eyebrow mb-4">Your next move starts here</p>
          <h1 className="type-display text-[clamp(2.6rem,6.5vw,4.5rem)]">A new way to play chess.</h1>
          <p className="mt-5 max-w-[34rem] text-lg leading-relaxed text-muted">
            Meet your next opponent, sharpen your tactics, or discover a new set of rules. Play at your own pace, {APP_SHELL ? "even offline" : "right in your browser"}.
          </p>
          <div className="mt-8 flex flex-wrap items-center gap-3">
            <Link prefetch={false}
              href="/play/bot"
              className="type-wide inline-flex min-h-12 items-center rounded-lg bg-brass px-6 text-lg text-on-brass shadow-[inset_0_-3px_0_rgba(0,0,0,0.18)] transition-colors hover:bg-brass-hover"
            >
              Play a bot
            </Link>
            <Link prefetch={false} href="/play/online/" className="inline-flex min-h-12 items-center rounded-lg border border-line bg-surface px-5 font-semibold transition-colors hover:border-brass hover:bg-surface-2">Play a friend</Link>
            <Link prefetch={false} href="/puzzles" className="inline-flex min-h-12 items-center rounded-lg border border-line bg-surface px-5 font-semibold transition-colors hover:border-brass hover:bg-surface-2">Solve puzzles</Link>
            <Link prefetch={false} href="/variants" className="inline-flex min-h-12 items-center rounded-lg border border-line bg-surface px-5 font-semibold transition-colors hover:border-brass hover:bg-surface-2">Explore variants</Link>
          </div>
          <ul className="mt-7 flex flex-wrap gap-x-3 gap-y-1 text-sm text-muted" aria-label="Highlights">{["10 bot levels","Daily puzzles","3D boards","Training drills","Play friends online"].map((item,i)=><li key={item} className="flex items-center gap-3">{i>0&&<span aria-hidden="true">·</span>}{item}</li>)}</ul>
        </div>
        <figure>
          <Board id="home-board" fen={opera.fen} orientation="white" lastMove={opera.lastMove} checkSquare="e8" />
          <figcaption className="mt-3 text-sm text-muted">Morphy&rsquo;s Opera Game, Paris 1858. White&rsquo;s 17th move, Rook to d8, is checkmate.</figcaption>
        </figure>
      </section>

      <section className="mb-10 grid gap-3 sm:grid-cols-2 lg:grid-cols-3" aria-label="More from Riya">{[{href:'/learn/',tag:'New · Learn',title:'Learn chess from zero',desc:'24 hands-on lessons in five units, from how the pieces move to forks, pins, checkmates and endgames.'},{href:'/train/',tag:'Train',title:'Drills that stick',desc:'Coordinates, opening lines with spaced repetition and endgame technique.'},{href:'/analysis/',tag:'Study studio',title:'Understand every move',desc:'Game Review with move-by-move coaching, accuracy and key moments.'},{href:'/puzzles/duel/',tag:'Local race',title:'Puzzle Duel',desc:'Race in two tabs on the same puzzle sequence.'},{href:'/competitions/',tag:'Host an event',title:'Riya competitions',desc:'Run a local Swiss or Arena-style event.'},{href:'/variants/bughouse/',tag:'Team table',title:'Bughouse',desc:'Two boards, four players and shared reserve pieces.'},{href:'/variants/four-player/',tag:'Four-seat table',title:'Four-Player Chess',desc:'A cross-shaped board for teams and free-for-all.'},{href:'/settings/',tag:'Spatial design',title:'Make it 3D',desc:'Choose a viewing angle or return to classic 2D.'},{href:'/profile/',tag:'Your progress',title:'Profile & badges',desc:'Records against every bot, streaks, achievements and backups.'}].map(c=><Link key={c.href} href={c.href} prefetch={false} className="riya-card riya-card-link group flex flex-col"><p className="riya-eyebrow">{c.tag}</p><h2 className="type-wide mt-2 text-xl">{c.title}</h2><p className="mt-2 text-sm text-muted">{c.desc}</p><span className="mt-auto block pt-3 text-sm font-bold text-brass">Explore <span aria-hidden="true" className="inline-block transition-transform group-hover:translate-x-0.5">→</span></span></Link>)}</section>
      <section aria-labelledby="bots-heading" className="border-t border-line pt-10">
        <h2 id="bots-heading" className="type-wide text-2xl">
          The bots
        </h2>
        <p className="mt-1 text-muted">Ordered by strength. Ratings are approximate.</p>
        <ol className="mt-6 grid grid-cols-2 gap-x-6 gap-y-5 sm:grid-cols-3 lg:grid-cols-5">
          {BOTS.map((bot) => (
            <li key={bot.id}>
              <Link prefetch={false} href={`/play/bot?bot=${bot.id}`} className="group flex items-center gap-3 rounded-lg p-1 -m-1 hover:bg-surface-2">
                <BotAvatar bot={bot} />
                <span className="min-w-0">
                  <span className="block font-semibold group-hover:underline">{bot.name}</span>
                  <span className="type-clock block text-muted">~{bot.rating}</span>
                </span>
              </Link>
            </li>
          ))}
        </ol>
      </section>

    </>
  );
}
