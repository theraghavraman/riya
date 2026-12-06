"use client";

import { useRouter } from "next/navigation";
import { Chess } from "chess.js";
import { useCallback, useEffect, useMemo, useRef, useState, useSyncExternalStore, type ReactNode } from "react";
import { Board } from "@/components/board/Board";
import { PlayerAvatar } from "@/components/bots/BotAvatar";
import { MoveList } from "@/components/game/MoveList";
import { MoveNav } from "@/components/game/MoveNav";
import { PlayerBar } from "@/components/game/PlayerBar";
import { DownloadIcon, FlagIcon, FlipIcon, HalfIcon, SoundOffIcon, SoundOnIcon } from "@/components/game/icons";
import { materialSummary, other, type Side } from "@/game/rules";
import { usePreferences } from "@/hooks/usePreferences";
import { notify } from "@/lib/notifications";
import { saveFriendGame } from "@/lib/friendGames";
import { downloadPgn } from "@/lib/pgn";
import { storageKey } from "@/lib/sitePaths";
import { isMuted, onMuteChange, preloadSounds, setMuted } from "@/lib/sounds";
import { BOT_TIME_CONTROLS, formatClock, speedOf, toPgnTimeControl } from "@/lib/timeControls";
import { TERMINATION_TEXT, displayName, gamePgn, sanitizeName, type OnlineGame } from "@/online/game";
import { OnlineGameController, type TableRecord } from "@/online/OnlineGameController";
import { joinTable } from "@/online/room";
import { browserTableStore, deleteTable, inviteHash, listTables, loadTable, newInvite, parseInvite, rememberName, savedName, type Invite } from "@/online/tables";
import { HERE, INVITE_BASE } from "@/lib/appShell";

const DEFAULT_POSITION = new Chess().fen();

// ---- routing between lobby, join screen and table (all on one static page, keyed by the URL hash) ----

export function OnlinePlay() {
  const [hash, setHash] = useState<string | null>(null);
  useEffect(() => {
    const sync = () => setHash(window.location.hash);
    sync();
    window.addEventListener("hashchange", sync);
    return () => window.removeEventListener("hashchange", sync);
  }, []);
  if (hash === null) return <p className="pt-10 text-muted" role="status">Loading…</p>;
  const invite = parseInvite(hash);
  if (!invite) return <Lobby badLink={hash.length > 1} />;
  return <TableGate key={invite.roomId} invite={invite} />;
}

function go(hash: string) {
  window.location.hash = hash;
}

// ---- lobby: create an invite, resume a game ----

/** For a link received in a chat app: paste it here instead of opening it in a browser. */
function JoinByLink() {
  const [text, setText] = useState("");
  const [bad, setBad] = useState(false);
  function join(e: React.FormEvent) {
    e.preventDefault();
    const at = text.indexOf("#");
    const invite = at >= 0 ? parseInvite(text.slice(at).trim()) : null;
    if (!invite) { setBad(true); return; }
    go(inviteHash(invite));
  }
  return (
    <form onSubmit={join} className="riya-card" aria-labelledby="join-link">
      <h2 id="join-link" className="type-wide text-lg">Have an invite link?</h2>
      <div className="mt-3 flex gap-2">
        <input value={text} onChange={(e) => { setText(e.target.value); setBad(false); }} placeholder="Paste it here" aria-label="Invite link to join" aria-invalid={bad} className="riya-input min-w-0 flex-1 font-mono text-sm" autoComplete="off" spellCheck={false} data-testid="join-link-input" />
        <button type="submit" className="riya-button">Open</button>
      </div>
      {bad && <p role="alert" className="mt-2 text-sm text-danger">That isn&rsquo;t a complete invite link. Copy the whole link and try again.</p>}
    </form>
  );
}

function Lobby({ badLink }: { badLink: boolean }) {
  const [name, setName] = useState("");
  const [color, setColor] = useState<Side | "random">("random");
  const [tcId, setTcId] = useState("10+0");
  const [tables, setTables] = useState<TableRecord[]>([]);
  useEffect(() => { setName(savedName()); setTables(listTables()); }, []);

  function create() {
    const invite = newInvite();
    const clean = sanitizeName(name);
    rememberName(clean);
    browserTableStore.save({
      roomId: invite.roomId, key: invite.key, role: "host", hostColor: color,
      tc: BOT_TIME_CONTROLS.find((t) => t.id === tcId)?.tc ?? null,
      name: clean, game: null, turnStartedAt: null, updatedAt: Date.now(),
    });
    go(inviteHash(invite));
  }

  const inProgress = tables.filter((t) => t.game && !t.game.result);
  return (
    <div className="pt-6 lg:pt-10">
      <h1 className="type-display text-[clamp(2rem,4.5vw,3rem)]">Play a friend online</h1>
      <p className="mt-2 max-w-prose text-muted">
        Create a link and send it to a friend. When they open it, your two browsers connect to each other directly and you play in real time. No accounts, nothing to install.
      </p>
      {badLink && <p role="alert" className="mt-4 rounded-lg border border-danger/40 bg-danger/10 p-3 text-sm">That invite link is incomplete. Ask your friend to copy the whole link again.</p>}

      <div className="mt-8 grid gap-8 lg:grid-cols-[minmax(0,26rem)_minmax(0,1fr)]">
        <section className="riya-card" aria-labelledby="new-game">
          <h2 id="new-game" className="type-wide text-lg">New game</h2>
          <label className="mt-4 block text-sm font-medium">
            Your name <span className="font-normal text-muted">(shown to your friend)</span>
            <input value={name} maxLength={24} onChange={(e) => setName(e.target.value)} placeholder="Optional" className="riya-input mt-1 w-full" autoComplete="nickname" />
          </label>
          <fieldset className="mt-4">
            <legend className="text-sm font-medium">You play</legend>
            <div className="mt-1 grid grid-cols-3 gap-2">
              {([["w", "White"], ["random", "Random"], ["b", "Black"]] as const).map(([value, label]) => (
                <button key={value} type="button" aria-pressed={color === value} onClick={() => setColor(value)} className="riya-button">{label}</button>
              ))}
            </div>
          </fieldset>
          <label className="mt-4 block text-sm font-medium">
            Clock
            <select value={tcId} onChange={(e) => setTcId(e.target.value)} className="riya-input mt-1 w-full">
              {BOT_TIME_CONTROLS.map((t) => <option key={t.id} value={t.id}>{t.label}{t.tc ? ` (${speedOf(t.tc)})` : ""}</option>)}
            </select>
          </label>
          <button type="button" onClick={create} className="riya-primary mt-5 w-full">Create invite link</button>
        </section>

        <div className="space-y-6">
          <JoinByLink />
          {inProgress.length > 0 && (
            <section aria-labelledby="resume">
              <h2 id="resume" className="type-wide text-lg">Games in progress</h2>
              <ul className="mt-3 divide-y divide-line overflow-hidden rounded-xl border border-line bg-surface">
                {inProgress.map((t) => (
                  <li key={t.roomId} className="flex items-center justify-between gap-3 px-4 py-3">
                    <span className="min-w-0">
                      <span className="block truncate font-semibold">vs {opponentName(t)}</span>
                      <span className="block text-sm text-muted">{t.game!.moves.length} moves · {t.game!.tc ? `${t.game!.tc.initialSec / 60} + ${t.game!.tc.incrementSec}` : "No clock"}</span>
                    </span>
                    <span className="flex shrink-0 gap-2">
                      <button type="button" className="riya-primary" onClick={() => go(inviteHash(t))}>Resume</button>
                      <button type="button" className="riya-button" onClick={() => { deleteTable(t.roomId); setTables(listTables()); }} aria-label={`Remove game against ${opponentName(t)}`}>Remove</button>
                    </span>
                  </li>
                ))}
              </ul>
            </section>
          )}
          <section className="riya-card text-sm" aria-labelledby="how">
            <h2 id="how" className="type-wide text-lg">How it works</h2>
            <ul className="mt-3 list-disc space-y-2 pl-4 text-muted">
              <li>Public relays only introduce your browsers to each other. The introduction is encrypted with a secret that exists only in your link.</li>
              <li>After that, moves go straight from your browser to your friend&rsquo;s.</li>
              <li>Both browsers check every move and keep a copy of the game, so a reload or a dropped connection doesn&rsquo;t lose it. Open the same link to carry on.</li>
              <li>Your friend&rsquo;s browser can see your internet (IP) address, as in any direct connection. Only share links with people you know.</li>
              <li>Some school, office and mobile networks block direct connections. If you can&rsquo;t connect, try another network such as home Wi-Fi.</li>
            </ul>
          </section>
        </div>
      </div>
    </div>
  );
}

function opponentName(t: TableRecord): string {
  const g = t.game;
  const other = g ? [g.names[g.white], g.names[g.black]].find((n) => n && n !== t.name) : undefined;
  return other ?? "your friend";
}

// ---- joining: a guest picks a name first (also gives the browser a tap to unlock sound) ----

function TableGate({ invite }: { invite: Invite }) {
  const [record, setRecord] = useState<TableRecord | null | undefined>(undefined);
  const [name, setName] = useState("");
  useEffect(() => { setRecord(loadTable(invite.roomId)); setName(savedName()); }, [invite.roomId]);
  if (record === undefined) return <p className="pt-10 text-muted" role="status">Loading…</p>;
  if (record) return <OnlineTable record={record.key === invite.key ? record : { ...record, key: invite.key }} />;
  function join() {
    const clean = sanitizeName(name);
    rememberName(clean);
    const r: TableRecord = { roomId: invite.roomId, key: invite.key, role: "guest", hostColor: "random", tc: null, name: clean, game: null, turnStartedAt: null, updatedAt: Date.now() };
    browserTableStore.save(r);
    void preloadSounds();
    setRecord(r);
  }
  return (
    <div className="mx-auto max-w-md pt-10">
      <h1 className="type-display text-[clamp(2rem,4.5vw,3rem)]">You&rsquo;re invited to a game</h1>
      <p className="mt-2 text-muted">Your browser will connect directly to your friend&rsquo;s. They can see your internet address, as in any direct connection.</p>
      <label className="mt-6 block text-sm font-medium">
        Your name <span className="font-normal text-muted">(optional)</span>
        <input value={name} maxLength={24} onChange={(e) => setName(e.target.value)} className="riya-input mt-1 w-full" autoComplete="nickname" onKeyDown={(e) => { if (e.key === "Enter") join(); }} />
      </label>
      <button type="button" onClick={join} className="riya-primary mt-4 w-full">Join game</button>
    </div>
  );
}

// ---- the table: connection, waiting room and the game ----

function useMuted() {
  return useSyncExternalStore((cb) => onMuteChange(cb), isMuted, () => false);
}

function OnlineTable({ record }: { record: TableRecord }) {
  const router = useRouter();
  const [controller] = useState(() => new OnlineGameController(record, browserTableStore));
  const [connectError, setConnectError] = useState("");
  useEffect(() => {
    let alive = true;
    let attached = false;
    if (typeof RTCPeerConnection === "undefined") { setConnectError("This browser can't make direct connections (WebRTC is turned off or unsupported)."); return; }
    joinTable(record.roomId, record.key).then((channel) => {
      if (!alive) { channel.close(); return; }
      controller.attach(channel);
      attached = true;
    }).catch((err: unknown) => { if (alive) setConnectError(err instanceof Error ? err.message : String(err)); });
    if (!isMuted()) void preloadSounds();
    return () => { alive = false; if (attached) controller.detach(); };
  }, [controller, record.roomId, record.key]);

  const state = useSyncExternalStore(controller.subscribe, controller.getState, controller.getState);
  const prefs = usePreferences();
  const muted = useMuted();
  const { game, myColor } = state;
  const [flipped, setFlipped] = useState(false);
  const [viewPly, setViewPly] = useState<number | null>(null);
  const [confirmResign, setConfirmResign] = useState(false);

  const live = state.history.length;
  const shownPly = viewPly === null ? live : Math.min(viewPly, live);
  const isLive = shownPly === live;
  const shownMove = shownPly > 0 ? state.history[shownPly - 1] : null;
  const fen = shownMove ? shownMove.after : DEFAULT_POSITION;
  const lastMove = useMemo(() => (shownMove ? { from: shownMove.from, to: shownMove.to } : null), [shownMove]);
  const checkSquare = useMemo(() => kingInCheck(fen), [fen]);
  const sans = useMemo(() => state.history.map((m) => m.san), [state.history]);
  const selectPly = useCallback((ply: number) => setViewPly(ply >= live ? null : ply), [live]);
  const orientation: "white" | "black" = ((myColor ?? "w") === "w") !== flipped ? "white" : "black";
  const bottom: Side = orientation === "white" ? "w" : "b";
  const summary = useMemo(() => materialSummary(new Chess(fen), state.history.slice(0, shownPly)), [fen, state.history, shownPly]);
  const boardNav = useMemo(() => <MoveNav sans={sans} shownPly={shownPly} onSelect={selectPly} standalone className="mt-2 px-2 sm:px-0 lg:hidden" />, [sans, shownPly, selectPly]);

  const interactive = isLive && controller.canMove();
  const getTargets = useCallback((sq: string) => {
    if (!controller.canMove()) return [];
    const c = new Chess(fen);
    const seen = new Set<string>();
    return c.moves({ square: sq as never, verbose: true }).filter((m) => !seen.has(m.to) && seen.add(m.to)).map((m) => ({ square: m.to, capture: !!m.captured }));
  }, [controller, fen]);
  const needsPromotion = useCallback((from: string, to: string) => new Chess(fen).moves({ square: from as never, verbose: true }).some((m) => m.to === to && !!m.promotion), [fen]);
  const onMove = useCallback((from: string, to: string, promotion?: string) => controller.move(from, to, promotion), [controller]);

  // Arrow keys browse moves; F flips.
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      const t = e.target as HTMLElement | null;
      if (e.metaKey || e.ctrlKey || e.altKey || t?.closest("input, textarea, select, [contenteditable]")) return;
      if (e.key === "ArrowLeft") selectPly(Math.max(0, shownPly - 1));
      else if (e.key === "ArrowRight") selectPly(Math.min(live, shownPly + 1));
      else if (e.key === "Home") selectPly(0);
      else if (e.key === "End") selectPly(live);
      else if (e.key.toLowerCase() === "f") setFlipped((f) => !f);
      else return;
      e.preventDefault();
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [live, selectPly, shownPly]);

  // Tell the player about a move or a finished game while the tab is in the background.
  const seen = useRef({ plies: -1, gameId: "", ended: false });
  useEffect(() => {
    if (!game || !myColor) return;
    const prev = seen.current;
    const sameGame = prev.gameId === game.id;
    if (sameGame && game.moves.length > prev.plies && document.hidden && game.moves.length % 2 === (myColor === "w" ? 0 : 1) && !game.result) {
      notify("Your move", `${displayName(game, other(myColor))} played ${sans.at(-1) ?? "a move"}.`);
    }
    if (sameGame && game.result && !prev.ended && document.hidden) notify("Game over", resultSentence(game, myColor));
    seen.current = { plies: game.moves.length, gameId: game.id, ended: !!game.result };
  }, [game, myColor, sans]);

  // Finished games (not aborted ones) are kept in "My games" in this browser.
  useEffect(() => {
    const r = game?.result;
    if (!game || !myColor || !r || r.result === "*") return;
    try {
      saveFriendGame({
        id: game.id, createdAt: new Date().toISOString(), opponent: displayName(game, other(myColor)), playerColor: myColor,
        result: r.result, termination: r.termination, timeControl: game.tc ? toPgnTimeControl(game.tc) : null, pgn: gamePgn(game), plyCount: game.moves.length,
      });
    } catch { /* storage full: the PGN button still works */ }
  }, [game, myColor]);

  // The confirmation quietly expires so a stray tap later can't resign.
  useEffect(() => {
    if (!confirmResign) return;
    const t = setTimeout(() => setConfirmResign(false), 4000);
    return () => clearTimeout(t);
  }, [confirmResign]);
  useEffect(() => { setViewPly(null); }, [game?.id]);

  const link = typeof window === "undefined" ? "" : `${INVITE_BASE || window.location.origin + window.location.pathname}${inviteHash(record)}`;

  if (connectError) {
    return (
      <div className="mx-auto max-w-lg pt-10">
        <h1 className="type-display text-3xl">Couldn&rsquo;t start online play</h1>
        <p role="alert" className="mt-3 rounded-lg border border-danger/40 bg-danger/10 p-3 text-sm">{connectError}</p>
        <button type="button" className="riya-primary mt-4" onClick={() => window.location.reload()}>Try again</button>
      </div>
    );
  }

  if (state.excluded && !myColor) {
    return (
      <div className="mx-auto max-w-lg pt-10">
        <h1 className="type-display text-3xl">This game already has two players</h1>
        <p className="mt-3 text-muted">The link belongs to a game between two other browsers. You can start your own game instead.</p>
        <button type="button" className="riya-primary mt-5" onClick={() => go("")}>Create your own game</button>
      </div>
    );
  }

  if (!game || !myColor) return <WaitingRoom link={link} state={state} role={record.role} />;

  const ended = !!game.result;
  const myName = displayName(game, myColor);
  const theirName = displayName(game, other(myColor));
  const bar = (side: Side) => {
    const mine = side === myColor;
    return (
      <PlayerBar
        name={mine ? `${game.names[side === "w" ? game.white : game.black] ?? "You"}` : theirName}
        detail={mine ? `You, ${side === "w" ? "White" : "Black"}` : `${side === "w" ? "White" : "Black"}${state.opponentOnline ? "" : " · offline"}`}
        avatar={<PlayerAvatar />}
        captured={summary.captured[side]}
        capturedColor={other(side)}
        advantage={Math.max(0, summary.material[side] - summary.material[other(side)])}
        active={!ended && game.moves.length % 2 === (side === "w" ? 0 : 1)}
        clock={game.tc ? <OnlineClock controller={controller} side={side} label={mine ? "Your" : `${theirName}'s`} /> : undefined}
      />
    );
  };

  let status: string;
  if (ended) status = resultSentence(game, myColor);
  else if (!isLive) status = shownPly === 0 ? "Viewing the starting position." : `Viewing move ${Math.ceil(shownPly / 2)}${shownPly % 2 ? "" : "…"}`;
  else if (controller.canMove()) status = game.moves.length < 2 ? "Your move. The clocks start after both first moves." : "Your move.";
  else status = `Waiting for ${theirName}.`;

  function openAnalysis() {
    try { sessionStorage.setItem(storageKey("analysis-import"), gamePgn(game!)); router.push("/analysis/"); }
    catch { downloadPgn(gamePgn(game!), `riya-friend-${game!.id}`); }
  }

  return (
    <div className="pt-4 lg:grid lg:grid-cols-[minmax(0,1fr)_21rem] lg:gap-8 lg:pt-6">
      <section aria-label="Board" className="mx-auto w-full max-w-[min(100%,calc(100dvh-12.5rem))] lg:max-w-[min(100%,calc(100dvh-13.5rem))]">
        {bar(other(bottom))}
        <div className="-mx-4 sm:mx-0">
          <Board id="online-game" fen={fen} orientation={orientation} interactive={interactive} movableColor={myColor} lastMove={lastMove} checkSquare={checkSquare}
            getTargets={getTargets} needsPromotion={needsPromotion} onMove={onMove} below={boardNav} />
        </div>
        {bar(bottom)}
      </section>

      <aside aria-label="Game panel" className="mt-2 flex flex-col gap-3 lg:mt-0 lg:max-h-[calc(100dvh-8rem)]">
        <div className="hidden lg:block">
          <h1 className="type-wide text-lg">{myName} <span className="font-normal text-muted">vs</span> {theirName}</h1>
          <p className="text-sm text-muted">{game.tc ? `${game.tc.initialSec / 60} + ${game.tc.incrementSec}, ${speedOf(game.tc)}` : "No clock"}{game.number > 1 ? `, game ${game.number}` : ""}</p>
        </div>

        <ConnectionLine state={state} link={link} theirName={theirName} />

        <p aria-live="polite" className="min-h-6 font-medium" data-testid="online-status">
          {status}
          {!isLive && <button type="button" onClick={() => setViewPly(null)} className="ml-2 text-sm font-semibold text-brass underline underline-offset-2">Back to the game</button>}
        </p>
        {state.notice && <p key={state.notice.id} className="bubble-in text-sm text-muted">{state.notice.text}</p>}

        {!ended && state.drawOffer?.by === "them" && (
          <div className="rounded-lg border border-brass/50 bg-brass/10 p-3 text-sm">
            <p className="font-semibold">{theirName} offers a draw.</p>
            <div className="mt-2 flex gap-2">
              <button type="button" className="riya-primary" onClick={() => controller.acceptDraw()}>Accept draw</button>
              <button type="button" className="riya-button" onClick={() => controller.declineDraw()}>Decline</button>
            </div>
          </div>
        )}
        {!ended && state.claim && (
          <div className="rounded-lg border border-brass/50 bg-brass/10 p-3 text-sm">
            <p className="font-semibold">{state.claim === "flag" ? `${theirName} has run out of time.` : `${theirName} left the game a minute ago.`}</p>
            <button type="button" className="riya-primary mt-2" onClick={() => controller.claimWin()}>{state.claim === "flag" ? "Claim the win on time" : "Claim the win"}</button>
            {state.claim === "abandon" && <p className="mt-1 text-muted">Or keep waiting: they can reopen the link to continue.</p>}
          </div>
        )}

        <div className="order-last lg:order-none lg:flex lg:min-h-0 lg:flex-1 lg:flex-col">
          <MoveList sans={sans} shownPly={shownPly} onSelect={selectPly} navClassName="hidden lg:block" />
        </div>

        <div className="flex flex-col gap-2">
          {!ended && (
            <div className="flex gap-2">
              {confirmResign ? (
                <>
                  <Tool danger onClick={() => { setConfirmResign(false); controller.resign(); }}><FlagIcon className="size-5" /> Resign game</Tool>
                  <Tool onClick={() => setConfirmResign(false)}>Keep playing</Tool>
                </>
              ) : (
                <>
                  {controller.canAbort() ? (
                    <Tool onClick={() => controller.abort()}>Abort</Tool>
                  ) : (
                    <Tool disabled={state.drawOffer?.by === "me"} onClick={() => controller.offerDraw()}>
                      <HalfIcon className="size-5" /> {state.drawOffer?.by === "me" ? "Draw offered" : "Draw"}
                    </Tool>
                  )}
                  <Tool onClick={() => (prefs.confirmResign ? setConfirmResign(true) : controller.resign())}><FlagIcon className="size-5" /> Resign</Tool>
                </>
              )}
            </div>
          )}
          <div className="flex gap-2">
            <Tool title="Flip board (F)" onClick={() => setFlipped((f) => !f)}><FlipIcon className="size-5" /> Flip</Tool>
            <Tool onClick={() => downloadPgn(gamePgn(game), `riya-friend-${game.id}`)}><DownloadIcon className="size-5" /> PGN</Tool>
            <Tool onClick={() => setMuted(!muted)}>{muted ? <SoundOffIcon className="size-5" /> : <SoundOnIcon className="size-5" />}{muted ? "Muted" : "Sound"}</Tool>
          </div>
        </div>

        {ended && (
          <div className="riya-card" data-testid="online-result">
            <p className="type-wide text-lg">{resultSentence(game, myColor)}</p>
            <div className="mt-3 grid grid-cols-2 gap-2">
              {state.rematch.them && !state.rematch.me ? (
                <button type="button" className="riya-primary col-span-2" onClick={() => controller.requestRematch()}>Accept rematch</button>
              ) : (
                <button type="button" className="riya-primary col-span-2" disabled={state.rematch.me || !state.opponentOnline} onClick={() => controller.requestRematch()}>
                  {state.rematch.me ? `Waiting for ${theirName}…` : state.opponentOnline ? "Rematch" : `${theirName} is offline`}
                </button>
              )}
              {game.result!.result !== "*" && <button type="button" className="riya-button" onClick={openAnalysis}>Analyze</button>}
              <button type="button" className="riya-button" onClick={() => go("")}>New game</button>
            </div>
            {state.rematch.them && !state.rematch.me && <p className="mt-2 text-sm text-muted">{theirName} wants a rematch with colours swapped.</p>}
          </div>
        )}
      </aside>
    </div>
  );
}

function WaitingRoom({ link, state, role }: { link: string; state: ReturnType<OnlineGameController["getState"]>; role: "host" | "guest" }) {
  const [copied, setCopied] = useState(false);
  async function copy() {
    try { await navigator.clipboard.writeText(link); setCopied(true); setTimeout(() => setCopied(false), 2000); }
    catch { window.prompt("Copy this link", link); }
  }
  const canShare = typeof navigator !== "undefined" && typeof navigator.share === "function";
  const connecting = state.connection === "connecting";
  return (
    <div className="mx-auto max-w-xl pt-8 lg:pt-12">
      <h1 className="type-display text-[clamp(2rem,4.5vw,3rem)]">{role === "host" ? "Send this link to your friend" : "Connecting to your friend"}</h1>
      {role === "host" && (
        <>
          <p className="mt-2 text-muted">The game starts as soon as they open it. Keep this page open while you wait.</p>
          <div className="mt-5 flex flex-col gap-2 sm:flex-row">
            <input readOnly value={link} aria-label="Invite link" onFocus={(e) => e.currentTarget.select()} className="riya-input min-w-0 flex-1 font-mono text-sm" data-testid="invite-link" />
            <div className="flex gap-2">
              <button type="button" className="riya-primary flex-1" onClick={copy}>{copied ? "Copied" : "Copy link"}</button>
              {canShare && <button type="button" className="riya-button flex-1" onClick={() => void navigator.share({ title: "Play chess with me", text: "Join my game on Riya Chess:", url: link }).catch(() => {})}>Share</button>}
            </div>
          </div>
        </>
      )}
      <p role="status" className="mt-6 flex items-center gap-2 text-sm text-muted" data-testid="online-waiting">
        <span className={`inline-block size-2.5 rounded-full ${connecting ? "bg-line" : "animate-pulse bg-brass"}`} aria-hidden />
        {connecting ? "Connecting to the matchmaking relays…" : role === "host" ? "Waiting for your friend to open the link…" : "Looking for your friend… make sure their page is still open."}
      </p>
      <Problem state={state} />
      {role === "host" && <p className="mt-6 text-sm text-muted">Testing alone? Open the link in a private window or on another device: two tabs of the same browser count as the same player.</p>}
      <p className="mt-6 text-sm"><button type="button" className="underline underline-offset-2" onClick={() => go("")}>Back to online play</button></p>
    </div>
  );
}

function Problem({ state }: { state: ReturnType<OnlineGameController["getState"]> }) {
  const p = state.problem;
  if (!p || p.kind === "full" || p.kind === "relays-ok") return null;
  const text = p.kind === "relays"
    ? "Can't reach the matchmaking relays, so your friend can't find you yet. Check your internet connection, or try another network: some school and office networks block them. Riya keeps trying."
    : p.kind === "direct-failed"
      ? "Found your friend, but this network blocked the direct connection. Try other Wi-Fi or mobile data on one of the devices."
      : p.message;
  return <p role="alert" className="mt-4 rounded-lg border border-danger/40 bg-danger/10 p-3 text-sm">{text}</p>;
}

function ConnectionLine({ state, link, theirName }: { state: ReturnType<OnlineGameController["getState"]>; link: string; theirName: string }) {
  const [copied, setCopied] = useState(false);
  if (state.opponentOnline) {
    return <p className="flex items-center gap-2 text-sm text-muted" data-testid="online-connection"><span className="inline-block size-2.5 rounded-full bg-ok" aria-hidden />Connected to {theirName}</p>;
  }
  return (
    <div className="rounded-lg border border-line bg-surface-2 p-3 text-sm" data-testid="online-connection">
      <p className="flex items-center gap-2 font-medium"><span className="inline-block size-2.5 animate-pulse rounded-full bg-danger" aria-hidden />{theirName} is not connected.</p>
      <p className="mt-1 text-muted">They can reopen the same link to continue. Your game is saved {HERE}.</p>
      <button type="button" className="mt-2 text-sm font-semibold text-brass underline underline-offset-2" onClick={async () => { try { await navigator.clipboard.writeText(link); setCopied(true); } catch { window.prompt("Copy this link", link); } }}>{copied ? "Link copied" : "Copy the link again"}</button>
      <Problem state={state} />
    </div>
  );
}

function OnlineClock({ controller, side, label }: { controller: OnlineGameController; side: Side; label: string }) {
  const snap = useSyncExternalStore(controller.subscribeClock, controller.getClock, controller.getClock);
  if (!snap) return null;
  const ms = snap[side];
  const running = snap.running === side;
  const low = ms < 20_000;
  const tone = running ? (low ? "bg-danger text-white" : "bg-brass text-on-brass") : low ? "bg-surface-2 text-danger" : "bg-surface-2 text-muted";
  return (
    <div role="timer" aria-label={`${label} clock`} className={`type-clock min-w-[5.5rem] rounded-md px-3 py-1 text-right text-[1.65rem] leading-tight shadow-[inset_0_-2px_0_rgba(0,0,0,0.16)] ${tone}`}>
      {formatClock(ms)}
    </div>
  );
}


function Tool({ children, onClick, disabled, danger, title }: { children: ReactNode; onClick: () => void; disabled?: boolean; danger?: boolean; title?: string }) {
  return (
    <button type="button" onClick={onClick} disabled={disabled} title={title}
      className={`flex min-h-11 flex-1 items-center justify-center gap-2 rounded-md px-3 text-sm font-medium disabled:opacity-40 ${danger ? "bg-danger text-white hover:opacity-90" : "bg-surface-2 text-ink hover:bg-line disabled:hover:bg-surface-2"}`}>
      {children}
    </button>
  );
}

function resultSentence(game: OnlineGame, me: Side): string {
  const r = game.result!;
  if (r.termination === "aborted") return "Game aborted.";
  const how = TERMINATION_TEXT[r.termination];
  if (r.winner === null) return `Draw ${how}.`;
  return r.winner === me ? `You won ${how}.` : `${displayName(game, r.winner)} won ${how}.`;
}

function kingInCheck(fen: string): string | null {
  const chess = new Chess(fen);
  if (!chess.inCheck()) return null;
  for (const row of chess.board()) for (const sq of row) if (sq && sq.type === "k" && sq.color === chess.turn()) return sq.square;
  return null;
}
