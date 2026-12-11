import { pageMetadata } from "@/config/seo";
import { BRAND } from "@/config/brand";
import { publicAsset } from "@/lib/sitePaths";
import licenses from "@/data/licenses.json";
import engineRelease from "@/data/engine-release.json";

export const metadata = pageMetadata("/about/", "About and credits", "Learn about Riya Chess, its original board art, open-source engines, puzzle data and software licences.", true);

interface Credit {
  label: string;
  name: string;
  licence: string;
  note?: string;
  links: { href: string; text: string }[];
}

const CREDITS: Credit[] = [
  {
    label: "Engine",
    name: "Stockfish",
    licence: "GPL v3",
    note: `Runs in your browser as the unmodified stockfish.js ${engineRelease.packageVersion} lite WebAssembly build, in its own Web Worker. When your browser allows it, the multi-threaded build uses several processor cores; otherwise the single-threaded build is used.`,
    links: [
      { href: "https://github.com/official-stockfish/Stockfish", text: "Stockfish source code" },
      { href: engineRelease.sourceUrl, text: "Matching stockfish.js release source" },
      { href: publicAsset("/engine/SOURCE.txt"), text: "Engine build and source information" },
      { href: publicAsset("/engine/manifest.json"), text: "Engine binary checksums" },
      { href: publicAsset("/engine/COPYING.txt"), text: "Licence text" },
    ],
  },
  {
    label: "Variant engine",
    name: "Fairy-Stockfish",
    licence: "GPL v3",
    note: "ffish-es6 0.7.10 supplies variant move generation and game termination for eight modes. Riya uses its own bounded search for local opponents; the full native variant search engine is not bundled. Duck Chess and Fog of War use original experimental rules. Bughouse uses chess.js plus Riya’s linked-board reserve logic, and Four-Player Chess uses original local rules. The 3D sculpture geometry is original and requires no external rendering library.",
    links: [{ href: "https://github.com/fairy-stockfish/Fairy-Stockfish", text: "Fairy-Stockfish source code" }],
  },
  {
    label: "Online play",
    name: "Trystero",
    licence: "MIT",
    note: "Trystero 0.27.0 introduces two browsers through public Nostr relays, encrypting the introduction with the invite link's secret, then connects them directly over WebRTC. Riya runs no server for online games.",
    links: [{ href: "https://github.com/dmotz/trystero", text: "Trystero source code" }],
  },
  {
    label: "Puzzles",
    name: "Lichess puzzle database",
    licence: "CC0 public domain",
    note: "CC0 puzzle data used by the import pipeline. Development samples are separately labelled; no third-party branding, artwork or interface is reused.",
    links: [{ href: "https://database.lichess.org/#puzzles", text: "Puzzle database" }],
  },
  {
    label: "Openings",
    name: "Lichess chess-openings",
    licence: "CC0 public domain",
    note: "Names, ECO codes and moves of 3,865 named openings, used for the Opening library, opening names and Book moves in Game Review. Vendored unmodified in vendor/chess-openings; Riya spells Defence and Centre the British way.",
    links: [{ href: "https://github.com/lichess-org/chess-openings", text: "chess-openings data" }],
  },
  {
    label: "Chess pieces",
    name: "Riya Meridian and Riya Onyx — original SVG sets",
    licence: "GPL-3.0-only",
    note: "Drawn for this project; no external piece images.",
    links: [],
  },
  {
    label: "Sounds",
    name: "Synthesized for this site",
    licence: "CC0 public domain",
    note: "Generated from scratch by scripts/generate-sounds.mjs; no recorded samples.",
    links: [],
  },
  {
    label: "Browser testing",
    name: "Playwright 1.63.0",
    licence: "Apache-2.0",
    note: "Used by the GitHub Actions acceptance suite, not bundled in the site.",
    links: [{ href: "https://github.com/microsoft/playwright", text: "Playwright source" }],
  },
  {
    label: "Typeface",
    name: "Archivo by Omnibus-Type",
    licence: "SIL Open Font License 1.1",
    links: [{ href: "https://github.com/Omnibus-Type/Archivo", text: "Archivo source" }],
  },
];

type Lib = { name: string; version: string; license: string; url: string; kind: "runtime" | "build" };

export default function AboutPage() {
  const httpsSource = (value: string | undefined) => {
    try { return value && new URL(value).protocol === "https:" ? value : null; }
    catch { return null; }
  };
  const projectSource = httpsSource(process.env.NEXT_PUBLIC_PROJECT_SOURCE_URL);
  const engineSource = httpsSource(process.env.NEXT_PUBLIC_ENGINE_SOURCE_URL);
  const variantSource = httpsSource(process.env.NEXT_PUBLIC_VARIANT_SOURCE_URL);
  const libs = licenses as Lib[];
  return (
    <div className="max-w-3xl pt-6 lg:pt-10">
      <h1 className="type-display text-[clamp(2rem,4.5vw,3rem)]">About {BRAND.name}</h1>
      <p className="mt-4 text-lg leading-relaxed text-muted">
        A place to play chess against bots of every strength and against friends online, with tactical puzzles, local chess variants, game analysis and training drills for coordinates, openings and endgames. Finished games, puzzle progress and training records are stored on this device, not on a server. It is built on
        open-source software and open data, credited below.
      </p>

      <h2 className="type-wide mt-12 text-2xl">Project source and licence</h2>
      <p className="mt-2 text-muted">The original application is licensed under GNU GPL version 3 only. Third-party components keep their own licences. No warranty is provided.</p>
      <ul className="mt-2 space-y-1 text-sm">
        <li><a className="underline underline-offset-2" href={publicAsset("/credits/project-license.txt")}>Full project GPL v3 licence</a></li>
        {projectSource ? <li><a className="underline underline-offset-2" href={projectSource}>Download this version of the application source</a></li> : <li className="text-muted">Development build: public application source location is not configured.</li>}
        {engineSource ? <li><a className="underline underline-offset-2" href={engineSource}>Download complete corresponding engine source</a></li> : <li className="text-muted">Development build: complete engine source download is not configured.</li>}
        {variantSource ? <li><a className="underline underline-offset-2" href={variantSource}>Download complete corresponding variant rules source</a></li> : <li className="text-muted">Development build: matching variant rules source download is not configured.</li>}
        <li><a className="underline underline-offset-2" href={publicAsset("/variant-engine/manifest.json")}>Variant rules binary checksums</a></li>
        <li><a className="underline underline-offset-2" href={publicAsset("/variant-engine/COPYING.txt")}>Variant rules GPL v3 licence</a></li>
      </ul>
      <h2 className="type-wide mt-12 text-2xl">Credits</h2>
      <dl className="mt-4 divide-y divide-line border-y border-line">
        {CREDITS.map((c) => (
          <div key={c.label} className="grid gap-1 py-4 sm:grid-cols-[10rem_minmax(0,1fr)] sm:gap-6">
            <dt className="font-semibold">{c.label}</dt>
            <dd>
              <p>
                {c.name} <span className="text-muted">({c.licence})</span>
              </p>
              {c.note && <p className="mt-1 text-sm text-muted">{c.note}</p>}
              {c.links.length > 0 && (
                <ul className="mt-1 flex flex-wrap gap-x-4 gap-y-1 text-sm">
                  {c.links.map((l) => (
                    <li key={l.href}>
                      <a href={l.href} className="underline underline-offset-2 hover:text-brass" rel="noreferrer">
                        {l.text}
                      </a>
                    </li>
                  ))}
                </ul>
              )}
            </dd>
          </div>
        ))}
      </dl>

      <h2 className="type-wide mt-12 text-2xl">Open-source libraries</h2>
      <p className="mt-1 text-muted">Direct dependencies, generated from installed packages.</p>
      <p className="mt-2 text-sm"><a className="underline underline-offset-2" href={publicAsset("/credits/dependencies.json")}>Full resolved dependency and licence inventory (JSON)</a></p>
      <p className="mt-2 text-sm"><a className="underline underline-offset-2" href={publicAsset("/credits/notices/index.json")}>Installed third-party licence and notice files</a></p>
      <div className="mt-4 overflow-x-auto rounded-xl border border-line bg-surface">
        <table className="w-full min-w-[32rem] text-left text-sm">
          <thead className="border-b border-line text-muted">
            <tr>
              <th scope="col" className="px-4 py-2.5 font-medium">Library</th>
              <th scope="col" className="px-4 py-2.5 font-medium">Version</th>
              <th scope="col" className="px-4 py-2.5 font-medium">Licence</th>
              <th scope="col" className="px-4 py-2.5 font-medium">Used for</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-line">
            {libs.map((lib) => (
              <tr key={lib.name}>
                <td className="px-4 py-2.5">
                  <a href={lib.url} className="font-medium underline-offset-2 hover:underline" rel="noreferrer">
                    {lib.name}
                  </a>
                </td>
                <td className="px-4 py-2.5 tabular-nums text-muted">{lib.version}</td>
                <td className="px-4 py-2.5">{lib.license}</td>
                <td className="px-4 py-2.5 text-muted">{lib.kind === "runtime" ? "The site" : "Building the site"}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </div>
  );
}
