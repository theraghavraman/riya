"use client";

import { useRouter } from "next/navigation";
import { usePreferences } from "@/hooks/usePreferences";
import { storageKey } from "@/lib/sitePaths";
import { notify } from "@/lib/notifications";
import { premoveTargets } from "@/game/premoves";
import { Chess, DEFAULT_POSITION } from "chess.js";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { Board } from "@/components/board/Board";
import { BotAvatar, PlayerAvatar } from "@/components/bots/BotAvatar";
import type { StockfishClient } from "@/engine/StockfishClient";
import type { BotGameConfig } from "@/game/BotGameController";
import { materialSummary, other, type Side } from "@/game/rules";
import { useBotGame } from "@/hooks/useBotGame";
import { downloadPgn } from "@/lib/pgn";
import { speedOf } from "@/lib/timeControls";
import { Clock } from "./Clock";
import { GameControls } from "./GameControls";
import { GameOverDialog, resultHeadline } from "./GameOverDialog";
import { MoveList } from "./MoveList";
import { MoveNav } from "./MoveNav";
import { PlayerBar } from "./PlayerBar";
import { TypedMoveInput } from "./TypedMove";
import { CoachTools, type CoachArrow } from "./CoachTools";
import { GameReportCard, useQuickReport, useRatingChange } from "./GameReport";
import { EvalBar } from "@/components/analysis/ReviewParts";
import type { Evaluation } from "@/analysis/scoring";
import { markAssisted } from "@/lib/botRating";
import { sanToWords, speak } from "@/lib/speech";

interface Props {
  engine: StockfishClient;
  config: BotGameConfig;
  onPlayAgain: () => void;
  onChangeBot: () => void;
}

function kingInCheckSquare(fen: string): string | null {
  const chess = new Chess(fen);
  if (!chess.inCheck()) return null;
  const turn = chess.turn();
  const board = chess.board();
  for (const row of board) for (const sq of row) if (sq && sq.type === "k" && sq.color === turn) return sq.square;
  return null;
}

export function BotGame({ engine, config, onPlayAgain, onChangeBot }: Props) {
  const router=useRouter();
  const prefs=usePreferences();
  const [queued,setQueued]=useState<{from:string;to:string;promotion?:string}|null>(null);
  const reported=useRef(false);
  const { controller, state } = useBotGame(engine, config);
  const { bot, playerColor, timeControl } = config;
  const botColor = other(playerColor);

  const [flipped, setFlipped] = useState(false);
  const [viewPly, setViewPly] = useState<number | null>(null);
  const [dialogDismissed, setDialogDismissed] = useState(false);
  const [blindfold, setBlindfold] = useState(false);
  const [coachArrow, setCoachArrow] = useState<CoachArrow | null>(null);
  const [evalOn, setEvalOn] = useState(false);
  const [evaluation, setEvaluation] = useState<Evaluation | null>(null);
  const [announcement, setAnnouncement] = useState("");
  const announced = useRef(0);
  const assist = useCallback(() => markAssisted(controller.gameId), [controller]);

  const livePly = state.history.length;
  const shownPly = viewPly === null ? livePly : Math.min(viewPly, livePly);
  const isLive = shownPly === livePly;
  const shownMove = shownPly > 0 ? state.history[shownPly - 1] : null;
  const shownFen = shownMove ? shownMove.after : DEFAULT_POSITION;
  const lastMove = useMemo(() => (shownMove ? { from: shownMove.from, to: shownMove.to } : null), [shownMove]);
  const checkSquare = useMemo(() => kingInCheckSquare(shownFen), [shownFen]);
  const orientation = (playerColor === "w") !== flipped ? "white" : "black";
  const bottomSide: Side = orientation === "white" ? "w" : "b";
  const topSide = other(bottomSide);

  const summary = useMemo(() => materialSummary(new Chess(shownFen), state.history.slice(0, shownPly)), [shownFen, state.history, shownPly]);

  const selectPly = useCallback((ply: number) => setViewPly(ply >= livePly ? null : ply), [livePly]);
  const sans = useMemo(() => state.history.map((m) => m.san), [state.history]);
  // On phones the arrows sit right under the board; on large screens they stay under the move list.
  const boardNav = useMemo(
    () => <MoveNav sans={sans} shownPly={shownPly} onSelect={selectPly} standalone className="mt-2 px-2 sm:px-0 lg:hidden" />,
    [sans, shownPly, selectPly],
  );
  const flip = useCallback(() => setFlipped((f) => !f), []);
  const download = useCallback(() => {
    const date = new Date().toISOString().slice(0, 10);
    downloadPgn(controller.currentPgn(), `${bot.id}-${date}`);
  }, [controller, bot.id]);

  // Arrow keys browse moves; F flips the board.
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      const t = e.target as HTMLElement | null;
      if (e.metaKey || e.ctrlKey || e.altKey || t?.closest("input, textarea, select, [contenteditable]")) return;
      // Leave keys alone while a dialog (such as the game-over dialog) is open or focused.
      if (t?.closest('[role="dialog"], [role="alertdialog"]') || document.querySelector('[aria-modal="true"]')) return;
      if (e.key === "ArrowLeft") selectPly(Math.max(0, shownPly - 1));
      else if (e.key === "ArrowRight") selectPly(Math.min(livePly, shownPly + 1));
      else if (e.key === "Home") selectPly(0);
      else if (e.key === "End") selectPly(livePly);
      else if (e.key.toLowerCase() === "f") flip();
      else return;
      e.preventDefault();
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [flip, livePly, selectPly, shownPly]);

  const canQueue=prefs.premoves&&isLive&&state.status==="playing"&&state.botThinking&&state.turn!==playerColor&&state.engine.status==="ready";
  const onMove = useCallback((from: string, to: string, promotion?: string) => {
    if(canQueue){if(premoveTargets(shownFen,playerColor,from).some(t=>t.square===to))setQueued({from,to,promotion});return false;}
    return controller.playerMove(from, to, promotion);
  }, [controller,canQueue,shownFen,playerColor]);
  const getTargets = useCallback((sq: string) => canQueue?premoveTargets(shownFen,playerColor,sq):controller.targetsFrom(sq), [controller,canQueue,shownFen,playerColor]);
  const needsPromotion = useCallback((from: string, to: string) => canQueue?new Chess(shownFen).get(from as never)?.type==='p'&&['1','8'].includes(to[1]):controller.needsPromotion(from, to), [controller,canQueue,shownFen]);
  useEffect(()=>{if(!queued)return;if(!prefs.premoves||state.status!=="playing"||!isLive){setQueued(null);return;}if(controller.canPlayerMove()){setQueued(null);controller.playerMove(queued.from,queued.to,queued.promotion);}},[queued,prefs.premoves,state,controller,isLive]);
  useEffect(()=>{if(state.outcome&&!reported.current){reported.current=true;notify("Game finished",`Your game against ${bot.name} ended ${state.outcome.result}.`);}},[state.outcome,bot.name]);
  // Screen readers (and, if you turn it on, the speaker) hear each move as it's played.
  useEffect(() => {
    const n = state.history.length;
    if (n <= announced.current) { announced.current = n; return; }
    announced.current = n;
    const m = state.history[n - 1];
    const words = sanToWords(m.san);
    setAnnouncement(`${m.color === playerColor ? "You played" : `${bot.name} played`} ${words}.`);
    if (prefs.speakMoves) speak(m.color === playerColor ? words : `${bot.name}: ${words}`);
  }, [state.history, playerColor, bot.name, prefs.speakMoves]);
  // Leaving or reloading the page loses a game in progress, so the browser asks first.
  const unsaved = state.status === "playing" && state.history.length > 0;
  useEffect(() => {
    if (!unsaved) return;
    const onBeforeUnload = (e: BeforeUnloadEvent) => { e.preventDefault(); e.returnValue = ""; };
    window.addEventListener("beforeunload", onBeforeUnload);
    return () => window.removeEventListener("beforeunload", onBeforeUnload);
  }, [unsaved]);
  const reloadPage = useCallback(() => {
    if (state.history.length > 0 && !window.confirm("Reload the page? This game will be lost: it isn't saved until it ends.")) return;
    window.location.reload();
  }, [state.history.length]);
  const closeDialog = useCallback(() => setDialogDismissed(true), []);
  const report = useQuickReport(engine, state.outcome ? state.pgn : null, controller.gameId);
  const rating = useRatingChange(controller.gameId, state.save.state === "saved");
  function openAnalysis(){try{sessionStorage.setItem(storageKey("analysis-import-id"),controller.gameId);}catch{/* optional */}try{sessionStorage.setItem(storageKey("analysis-import"),controller.currentPgn());router.push("/analysis/");}catch{download();router.push("/analysis/");}}


  const playing = state.status === "playing";
  const interactive = isLive && controller.canPlayerMove();
  const advantage = (side: Side) => Math.max(0, summary.material[side] - summary.material[other(side)]);

  const bar = (side: Side) =>
    side === botColor ? (
      <PlayerBar
        name={bot.name}
        detail={`~${bot.rating}`}
        avatar={<BotAvatar bot={bot} />}
        captured={summary.captured[side]}
        capturedColor={other(side)}
        advantage={advantage(side)}
        thinking={state.botThinking}
        active={playing && state.turn === side}
        clock={timeControl ? <Clock controller={controller} side={side} label={bot.name} /> : undefined}
      />
    ) : (
      <PlayerBar
        name="You"
        detail={side === "w" ? "White" : "Black"}
        avatar={<PlayerAvatar />}
        captured={summary.captured[side]}
        capturedColor={other(side)}
        advantage={advantage(side)}
        active={playing && state.turn === side}
        clock={timeControl ? <Clock controller={controller} side={side} label="Your" /> : undefined}
      />
    );

  let status: string;
  if (state.aborted) status = "Game aborted. It wasn't saved or rated.";
  else if (state.engine.status === "error") status = "";
  else if (state.outcome) status = resultHeadline(state.outcome, playerColor, bot.name).sentence;
  else if (state.engine.status === "loading") status = state.engine.restarting ? "Restarting the engine…" : "Loading the engine…";
  else if (!isLive) status = shownPly === 0 ? "Viewing the starting position." : `Viewing move ${Math.ceil(shownPly / 2)}${shownPly % 2 ? "" : "…"}`;
  else if (state.botThinking) status = `${bot.name} is thinking.`;
  else if (state.turn === playerColor) status = state.inCheck ? "You're in check. Your move." : "Your move.";
  else status = `${bot.name} to move.`;

  return (
    <div className="pt-4 lg:grid lg:grid-cols-[minmax(0,1fr)_21rem] lg:gap-8 lg:pt-6">
      <section aria-label="Board" className="mx-auto w-full max-w-[min(100%,calc(100dvh-12.5rem))] lg:max-w-[min(100%,calc(100dvh-13.5rem))]">
        {bar(topSide)}
        <div className="-mx-4 sm:mx-0">
          <Board
            id="bot-game"
            fen={shownFen}
            orientation={orientation}
            interactive={interactive||canQueue}
            queued={queued}
            movableColor={playerColor}
            lastMove={lastMove}
            checkSquare={checkSquare}
            getTargets={getTargets}
            needsPromotion={needsPromotion}
            onMove={onMove}
            below={boardNav}
            hidePieces={blindfold && state.status === "playing"}
            arrows={coachArrow && isLive ? [coachArrow] : undefined}
            aside={evalOn && playing ? <EvalBar evaluation={evaluation} orientation={orientation} /> : undefined}
          />
        </div>
        {bar(bottomSide)}
      </section>

      <aside aria-label="Game panel" className="mt-2 flex flex-col gap-3 lg:mt-0 lg:max-h-[calc(100dvh-8rem)]">
        <h1 className="sr-only lg:hidden">Game against {bot.name}</h1>
        <div className="hidden lg:block">
          <h1 className="type-wide text-lg">
            {bot.name} <span className="font-normal text-muted">level {bot.level}</span>
          </h1>
          <p className="text-sm text-muted">
            {timeControl
              ? `${timeControl.initialSec / 60} + ${timeControl.incrementSec}, ${speedOf(timeControl)}`
              : "No clock"}
            {state.takebacks > 0 && `, ${state.takebacks} takeback${state.takebacks === 1 ? "" : "s"}`}
          </p>
        </div>

        {state.engine.status === "error" && (
          <div role="alert" className="rounded-lg border border-danger/40 bg-danger/10 p-3 text-sm">
            <p className="font-semibold text-danger">The chess engine stopped: {state.engine.error}</p>
            <p className="mt-1 text-muted">Restart it to carry on from this position. Your moves and clocks are kept.</p>
            <div className="mt-2 flex flex-wrap gap-2">
              <button type="button" onClick={() => controller.restartEngine()} className="min-h-11 rounded-md bg-brass px-3 font-semibold text-on-brass hover:bg-brass-hover">
                Restart engine
              </button>
              <button type="button" onClick={reloadPage} className="min-h-11 rounded-md bg-surface-2 px-3 font-medium hover:bg-line">
                Reload page
              </button>
            </div>
          </div>
        )}

        {state.botLine.text && (
          <div className="flex items-start gap-2">
            <BotAvatar bot={bot} size="sm" />
            <p key={state.botLine.id} className="bubble-in rounded-lg rounded-tl-sm bg-surface-2 px-3 py-1.5 text-sm">
              {state.botLine.text}
            </p>
          </div>
        )}

        <p aria-live="polite" className="min-h-6 font-medium">
          {status}
          {queued&&<button className="ml-2 text-sm text-brass underline" onClick={()=>setQueued(null)}>Cancel premove {queued.from}–{queued.to}</button>}
          {!isLive && (
            <button type="button" onClick={() => setViewPly(null)} className="ml-2 text-sm font-semibold text-brass underline underline-offset-2">
              Back to the game
            </button>
          )}
        </p>
        {canQueue&&<p className="-mt-2 text-xs text-muted">Queue one premove while the bot thinks. It will run only if legal.</p>}

        <p className="sr-only" aria-live="polite" data-testid="move-announcer">{announcement}</p>
        {playing && <TypedMoveInput fen={shownFen} enabled={interactive} onMove={(from, to, promotion) => controller.playerMove(from, to, promotion)} blindfold={blindfold} onBlindfold={setBlindfold} />}
        {playing && state.engine.status === "ready" && (
          <CoachTools engine={engine} fen={state.history.length ? state.history[state.history.length - 1].after : DEFAULT_POSITION}
            ready={interactive && !state.botThinking} botName={bot.name} onArrow={setCoachArrow} onAssist={assist}
            onEval={setEvaluation} evalOn={evalOn} onToggleEval={setEvalOn} />
        )}

        <div className="order-last lg:order-none lg:flex lg:min-h-0 lg:flex-1 lg:flex-col">
          <MoveList sans={sans} shownPly={shownPly} onSelect={selectPly} navClassName="hidden lg:block" />
        </div>

        <GameControls
          playing={playing}
          canTakeback={controller.canTakeback()}
          canOfferDraw={controller.canOfferDraw()}
          abortable={controller.canAbort()}
          onTakeback={() => {
            setQueued(null);
            assist();
            controller.takeback();
            setViewPly(null);
          }}
          onOfferDraw={() => controller.offerDraw()}
          onResign={() => {setQueued(null);controller.resign();}}
          onFlip={flip}
          onDownload={download}
        />

        {!playing&&state.outcome&&dialogDismissed&&<GameReportCard report={report} playerColor={playerColor} botName={bot.name} rating={rating} />}
        {!playing&&!state.aborted&&<button className="riya-primary" onClick={openAnalysis}>Game Review</button>}
        {!playing && (
          <div className="grid grid-cols-2 gap-2">
            <button type="button" onClick={onPlayAgain} className="min-h-11 rounded-md bg-brass px-3 font-semibold text-on-brass hover:bg-brass-hover">
              Play again
            </button>
            <button type="button" onClick={onChangeBot} className="min-h-11 rounded-md bg-surface-2 px-3 font-medium hover:bg-line">
              Choose another bot
            </button>
          </div>
        )}
      </aside>

      {state.outcome && !dialogDismissed && (
        <GameOverDialog
          bot={bot}
          playerColor={playerColor}
          outcome={state.outcome}
          botLine={state.botLine.text}
          save={state.save}
          onRetrySave={() => controller.retrySave()}
          onPlayAgain={onPlayAgain}
          onChangeBot={onChangeBot}
          onDownload={download}
          onAnalyze={openAnalysis}
          onClose={closeDialog}
          report={<GameReportCard report={report} playerColor={playerColor} botName={bot.name} rating={rating} />}
        />
      )}
    </div>
  );
}
