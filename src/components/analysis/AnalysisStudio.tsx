'use client';
// Riya's analysis page. Two modes:
//  - Game Review: the whole game is analysed once, then every move gets a classification,
//    a coach note and a best-move suggestion; accuracy, game rating and key moments sum it up.
//  - Analysis board: free exploration with a live engine and candidate lines.
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import Link from 'next/link';
import { Chess } from 'chess.js';
import { Board } from '@/components/board/Board';
import { StockfishClient } from '@/engine/StockfishClient';
import { analyzeGame, appendMove, blankStudy, evaluatePosition, exportStudy, moveInput, moveNumber, openingRows, parseStudy, positionAt, sanLine, type PositionScore, type Study } from '@/analysis/game';
import { CLASS_INFO, expectedPoints, refineReview, reviewGame, THRESHOLDS, type MoveClass, type Review, type ReviewedMove } from '@/analysis/review';
import { displayEval } from '@/analysis/scoring';
import { getBot } from '@/lib/bots';
import { loadLocalGames, type LocalGame } from '@/lib/localGames';
import { downloadPgn } from '@/lib/pgn';
import { notify } from '@/lib/notifications';
import { saveReviewSummary } from '@/lib/reviewSummaries';
import { storageKey } from '@/lib/sitePaths';
import { playSound } from '@/lib/sounds';
import { ClassIcon, EvalBar, EvalGraph, MoveTable, SummaryCard } from './ReviewParts';
import { ShareTools } from './ShareTools';
import { decodeGame, tokenFromHash } from '@/lib/shareLink';

export const ANALYSIS_IMPORT_KEY = storageKey('analysis-import');
export const ANALYSIS_IMPORT_ID_KEY = storageKey('analysis-import-id');
const btn = 'riya-button';
type Mode = 'review' | 'free';
type Strength = 'fast' | 'standard' | 'deep';
const STRENGTH: Record<Strength, { depth: number; label: string; note: string }> = {
  fast: { depth: 12, label: 'Fast', note: 'quickest' },
  standard: { depth: 14, label: 'Standard', note: 'recommended' },
  deep: { depth: 16, label: 'Deep', note: 'slower, more precise' },
};
type KeyFilter = 'both' | 'w' | 'b';

interface Retry {
  ply: number;
  beforeFen: string;
  fen: string;
  side: 'w' | 'b';
  best: string;
  epBefore: number;
  status: 'try' | 'checking' | 'correct' | 'fine' | 'wrong';
  note: string;
}

function playerNames(study: Study): { w: string; b: string } {
  const h = study.headers;
  const clean = (s?: string) => (s && s !== '?' ? s : '');
  return { w: clean(h.White) || 'White', b: clean(h.Black) || 'Black' };
}

export function AnalysisStudio() {
  const [study, setStudy] = useState<Study>(blankStudy);
  const [ply, setPly] = useState(0);
  const [mode, setMode] = useState<Mode>('free');
  const [scores, setScores] = useState<PositionScore[]>([]);
  const [live, setLive] = useState<PositionScore | null>(null);
  const [orientation, setOrientation] = useState<'white' | 'black'>('white');
  const [strength, setStrength] = useState<Strength>('standard');
  const [depth, setDepth] = useState(12);
  const [multiPV, setMultiPV] = useState(3);
  const [liveEngine, setLiveEngine] = useState(true);
  const [reviewing, setReviewing] = useState(false);
  const [checking, setChecking] = useState<{ done: number; total: number } | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  // A remark about the last import, e.g. that a file held several games and only the first was loaded.
  const [importNote, setImportNote] = useState('');
  const [input, setInput] = useState('');
  const [kind, setKind] = useState<'pgn' | 'fen'>('pgn');
  const [games, setGames] = useState<LocalGame[]>([]);
  const [gameId, setGameId] = useState('');
  // The saved game being reviewed, if any: its review summary is stored for My games and the profile.
  const reviewId = useRef<string | null>(null);
  const [showOpening, setShowOpening] = useState(false);
  const [arrow, setArrow] = useState<string | null>(null);
  const [preview, setPreview] = useState<{ fen: string; last: { from: string; to: string } | null; index: number } | null>(null);
  const [retry, setRetry] = useState<Retry | null>(null);
  const [keyFilter, setKeyFilter] = useState<KeyFilter>('both');
  const [engineThreads, setEngineThreads] = useState<number | null>(null);
  const [branchedFrom, setBranchedFrom] = useState<{ study: Study; scores: PositionScore[]; ply: number } | null>(null);
  const engine = useRef<StockfishClient | null>(null);
  const epoch = useRef(0);

  const cancel = useCallback(() => { epoch.current++; engine.current?.cancelAll(); setBusy(false); setReviewing(false); }, []);
  const reset = useCallback((s: Study, m: Mode) => {
    cancel(); reviewId.current = null; setStudy(s); setPly(m === 'review' ? 0 : s.moves.length); setMode(m); setScores([]); setLive(null); setArrow(null); setError(''); setImportNote(s.note ?? '');
    setPreview(null); setRetry(null); setBranchedFrom(null);
  }, [cancel]);

  useEffect(() => {
    engine.current = new StockfishClient();
    // Load the engine while the page opens so the first analysis starts at once. Failures surface on the first search.
    const warm = engine.current;
    warm.init().then(() => { if (engine.current === warm) setEngineThreads(warm.threads); }).catch(() => {});
    try {
      const rows = loadLocalGames(); setGames(rows);
      const q = new URLSearchParams(window.location.search);
      const id = q.get('game'), fen = q.get('fen');
      const incoming = sessionStorage.getItem(ANALYSIS_IMPORT_KEY);
      const incomingId = sessionStorage.getItem(ANALYSIS_IMPORT_ID_KEY); sessionStorage.removeItem(ANALYSIS_IMPORT_ID_KEY);
      if (incoming) { sessionStorage.removeItem(ANALYSIS_IMPORT_KEY); reset(parseStudy(incoming, 'pgn'), 'review'); reviewId.current = incomingId; }
      else if (id) { const g = rows.find(r => r.id === id); if (g) { setGameId(id); reset(parseStudy(g.pgn, 'pgn'), 'review'); reviewId.current = id; } else setError('Saved game not found on this device. Import its PGN instead.'); }
      else if (fen) reset(parseStudy(fen, 'fen'), 'free');
      else if (tokenFromHash(window.location.hash)) openShared();
    } catch (e) { setError(String(e instanceof Error ? e.message : e)); }
    // A shared game travels in the #fragment, so it never reaches a server.
    function openShared() {
      const token = tokenFromHash(window.location.hash);
      if (!token) return;
      decodeGame(token).then(pgn => { reset(parseStudy(pgn, 'pgn'), 'review'); notify('Shared game opened', 'Start the review to see how it went.'); })
        .catch(e => setError(e instanceof Error ? e.message : String(e)));
    }
    window.addEventListener('hashchange', openShared);
    return () => { window.removeEventListener('hashchange', openShared); epoch.current++; engine.current?.terminate(); engine.current = null; };
  }, [reset]);

  const review = useMemo(() => (scores.length > 1 ? reviewGame(study, scores) : null), [study, scores]);
  const chess = useMemo(() => positionAt(study, ply), [study, ply]);
  const names = useMemo(() => playerNames(study), [study]);
  const studyPgn = useMemo(() => { try { return exportStudy(study); } catch { return ''; } }, [study]);
  const reviewed: ReviewedMove | undefined = review?.moves[ply - 1];
  const boardFen = retry ? retry.fen : preview ? preview.fen : chess.fen();
  const boardChess = useMemo(() => new Chess(boardFen), [boardFen]);
  const last = retry ? null : preview ? preview.last : study.moves[ply - 1] ? { from: study.moves[ply - 1].from, to: study.moves[ply - 1].to } : null;
  const check = boardChess.inCheck() ? boardChess.board().flat().find(p => p?.type === 'k' && p.color === boardChess.turn())?.square ?? null : null;
  const current = mode === 'free' ? live ?? scores[ply] ?? null : scores[ply] ?? live ?? null;

  // Stops a single-position search; a running full review keeps going while you browse.
  function cancelSearch() { if (!reviewing) { epoch.current++; engine.current?.cancelAll(); setBusy(false); } }
  function browse(n: number) {
    cancelSearch();
    setPly(Math.min(study.moves.length, Math.max(0, n)));
    setLive(null); setArrow(null); setPreview(null); setRetry(null);
  }

  // Arrow keys browse the game.
  useEffect(() => {
    const fn = (e: KeyboardEvent) => {
      // Fields and radio groups use the arrow keys themselves; a focused button (e.g. after clicking Next) does not.
      if ((e.target as HTMLElement)?.closest?.('input,textarea,select,[contenteditable]:not([contenteditable="false"]),[role="radio"]')) return;
      if (e.key === 'ArrowLeft' || e.key === 'ArrowRight') { e.preventDefault(); browse(ply + (e.key === 'ArrowRight' ? 1 : -1)); }
    };
    window.addEventListener('keydown', fn);
    return () => window.removeEventListener('keydown', fn);
  }, [ply, browse]);

  async function startReview() {
    if (!engine.current || !study.moves.length) return;
    cancel();
    const id = epoch.current;
    setReviewing(true); setChecking(null); setError(''); setMode('review'); setScores([]); setLive(null); setArrow(null); setPreview(null); setRetry(null);
    try {
      let latest: PositionScore[] = [];
      const depth = STRENGTH[strength].depth;
      await analyzeGame(engine.current, study, depth, s => { latest = s; if (id === epoch.current) setScores(s); }, () => id !== epoch.current, 2);
      if (id !== epoch.current) return;
      // Second pass: look again, deeper, at the moments that decide the labels.
      setChecking({ done: 0, total: 1 });
      const refined = await refineReview(engine.current, study, latest, depth, (done, total) => { if (id === epoch.current) setChecking({ done, total }); }, () => id !== epoch.current);
      if (id === epoch.current && reviewId.current && refined.scores.length === study.moves.length + 1) { try { saveReviewSummary(reviewId.current, reviewGame(study, refined.scores)); } catch { /* storage unavailable */ } }
      if (id === epoch.current) { setScores(refined.scores); notify('Game review ready', `${study.moves.length} half-moves reviewed.`); setPly(0); }
    } catch (e) { if (id === epoch.current) setError(e instanceof Error ? e.message : String(e)); }
    finally { if (id === epoch.current) { setReviewing(false); setChecking(null); } }
  }

  const runPosition = useCallback(async (fen?: string) => {
    if (!engine.current) return;
    epoch.current++; engine.current.cancelAll();
    const id = epoch.current;
    setBusy(true); setError('');
    try {
      const s: Study = fen ? { startFen: fen, moves: [], headers: {} } : study;
      // Partial results stream in while the search deepens, so the bar and lines move smoothly.
      const result = await evaluatePosition(engine.current, s, fen ? 0 : ply, depth, multiPV, 1800, partial => { if (id === epoch.current) { setLive(partial); setArrow(partial.bestmove); } });
      if (id === epoch.current) { setLive(result); setArrow(result.bestmove); }
    } catch (e) { if (id === epoch.current && !/cancelled/i.test(String(e))) setError(e instanceof Error ? e.message : String(e)); }
    finally { if (id === epoch.current) setBusy(false); }
  }, [study, ply, depth, multiPV]);

  // Live engine on the analysis board: analyse each new position after a short pause.
  useEffect(() => {
    if (mode !== 'free' || !liveEngine || reviewing || retry || preview || chess.isGameOver()) return;
    const t = setTimeout(() => { void runPosition(); }, 350);
    return () => clearTimeout(t);
  }, [mode, liveEngine, reviewing, retry, preview, chess, runPosition]);

  function play(from: string, to: string, promotion?: string) {
    if (retry) return retryMove(from, to, promotion);
    try {
      const next = appendMove(study, ply, { from, to, promotion });
      cancelSearch();
      if (scores.length && !branchedFrom) setBranchedFrom({ study, scores, ply });
      setStudy(next); setPly(ply + 1); setScores([]); setLive(null); setArrow(null); setError(''); setPreview(null);
      return true;
    } catch { return false; }
  }

  // ---- Retry: find a better move in the position before a key mistake.
  function startRetry(m: ReviewedMove) {
    if (!m.best) return;
    cancelSearch(); setPreview(null); setArrow(null);
    const beforeFen = study.moves[m.ply - 1].before;
    setPly(m.ply - 1);
    setRetry({ ply: m.ply, beforeFen, fen: beforeFen, side: m.side, best: m.best.uci, epBefore: m.epBefore, status: 'try', note: `Find a better move for ${m.side === 'w' ? 'White' : 'Black'}.` });
  }
  function retryMove(from: string, to: string, promotion?: string): boolean {
    if (!retry || retry.status === 'checking') return false;
    const c = new Chess(retry.beforeFen);
    let mv;
    try { mv = c.move({ from, to, promotion }); } catch { return false; }
    const played = mv.from + mv.to + (mv.promotion ?? '');
    if (played === retry.best) {
      playSound('correct');
      setRetry({ ...retry, fen: c.fen(), status: 'correct', note: `${mv.san} is the best move. Well found!` });
      return true;
    }
    setRetry({ ...retry, fen: c.fen(), status: 'checking', note: `Checking ${mv.san}…` });
    const id = ++epoch.current;
    engine.current?.cancelAll();
    (async () => {
      try {
        const r = await evaluatePosition(engine.current!, { startFen: retry.beforeFen, moves: [mv], headers: {} }, 1, 12, 1);
        if (id !== epoch.current) return;
        const loss = Math.max(0, retry.epBefore - expectedPoints(r.evaluation, retry.side));
        const fine = loss <= THRESHOLDS.good;
        playSound(fine ? 'correct' : 'wrong');
        setRetry(cur => cur && { ...cur, status: fine ? 'fine' : 'wrong', note: fine ? `${mv.san} works too — ${loss <= THRESHOLDS.excellent ? 'excellent' : 'a good move'}. Want to see the engine's first choice?` : `${mv.san} isn't better. Try again, or show the answer.` });
      } catch { if (id === epoch.current) setRetry(cur => cur && { ...cur, status: 'wrong', note: 'The engine could not check that move. Try again.' }); }
    })();
    return true;
  }
  const retryAgain = () => retry && setRetry({ ...retry, fen: retry.beforeFen, status: 'try', note: `Find a better move for ${retry.side === 'w' ? 'White' : 'Black'}.` });
  const retryAnswer = () => {
    if (!retry) return;
    const c = new Chess(retry.beforeFen); const m = c.move(moveInput(retry.best));
    setRetry({ ...retry, fen: c.fen(), status: 'correct', note: `The best move was ${m.san}.` });
  };

  // ---- Showing the engine's line on the board without changing the game.
  function showLine(line: string[], index: number, fromFen: string) {
    const c = new Chess(fromFen);
    let lastMove: { from: string; to: string } | null = null;
    for (const san of line.slice(0, index + 1)) { const m = c.move(san); lastMove = { from: m.from, to: m.to }; }
    setPreview({ fen: c.fen(), last: lastMove, index });
    setArrow(null);
  }

  const keyPlies = useMemo(() => (review?.keyPlies ?? []).filter(p => keyFilter === 'both' || review!.moves[p - 1].side === keyFilter), [review, keyFilter]);
  const nextKey = keyPlies.find(p => p > ply) ?? null;

  const targets = (sq: string) => boardChess.moves({ square: sq as never, verbose: true }).filter((m, i, a) => a.findIndex(x => x.to === m.to) === i).map(m => ({ square: m.to, capture: !!m.captured }));
  const interactive = retry ? (retry.status === 'try') : mode === 'free' && !preview && !chess.isGameOver();
  const badgeMove = !retry && !preview && reviewed ? reviewed : null;
  const badge = badgeMove ? { square: badgeMove.uci.slice(2, 4), symbol: CLASS_INFO[badgeMove.cls].symbol, color: CLASS_INFO[badgeMove.cls].color, label: CLASS_INFO[badgeMove.cls].label } : null;
  const boardArrows = arrow ? [{ from: arrow.slice(0, 2), to: arrow.slice(2, 4) }] : [];
  const opening = useMemo(() => (showOpening ? openingRows(games, chess.fen()) : []), [showOpening, games, chess]);
  const evalForBar = retry ? null : current?.evaluation ?? null;
  const total = study.moves.length;
  const hasGame = total > 0;
  const result = study.headers.Result && study.headers.Result !== '*' ? study.headers.Result : null;

  return (
    <section className="pt-6 lg:pt-10">
      <header className="grid items-end gap-4 sm:grid-cols-[minmax(0,1fr)_auto]">
        <div className="min-w-0">
          <p className="riya-eyebrow">Riya study studio · Standard chess</p>
          <h1 className="type-display mt-2 text-4xl">{mode === 'review' ? 'Game Review' : 'Analysis board'}</h1>
          <p className="mt-2 text-muted">
            {mode === 'review' && hasGame
              ? <>{names.w} vs {names.b}{result ? ` · ${result}` : ''}{review?.opening ? <> · <span className="text-ink">{review.opening.name}</span></> : ''}</>
              : 'Explore positions, compare continuations and learn from your games. Engine computation stays on your device.'}
          </p>
        </div>
        <div className="flex gap-2" role="group" aria-label="Mode">
          <button className={btn} aria-pressed={mode === 'review'} onClick={() => { cancelSearch(); setMode('review'); setArrow(null); setRetry(null); setPreview(null); }}>Game Review</button>
          <button className={btn} aria-pressed={mode === 'free'} onClick={() => { cancelSearch(); setMode('free'); setArrow(null); setRetry(null); setPreview(null); }}>Analysis board</button>
        </div>
      </header>

      {/* On phones both columns dissolve into one list ordered board → coach → moves → the rest. */}
      <div className="mt-6 grid gap-4 lg:grid-cols-[minmax(0,1.1fr)_minmax(320px,.9fr)] lg:gap-5">
        <div className="contents min-w-0 lg:block">
          <div className="order-1 min-w-0">
          <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
            <span className="font-semibold">{boardChess.turn() === 'w' ? 'White' : 'Black'} to move · {retry ? '—' : displayEval(current?.evaluation)}{preview ? <span className="ml-2 rounded bg-brass/15 px-2 py-0.5 text-xs text-brass">Previewing engine line</span> : null}</span>
            <button className={btn} onClick={() => setOrientation(o => (o === 'white' ? 'black' : 'white'))}>Flip board</button>
          </div>
          <Board id="analysis-board" fen={boardFen} orientation={orientation} interactive={interactive} movableColor={boardChess.turn()} getTargets={targets}
            lastMove={last} checkSquare={check} needsPromotion={(f, t) => boardChess.moves({ square: f as never, verbose: true }).some(m => m.to === t && !!m.promotion)}
            onMove={play} arrows={boardArrows} badge={badge} aside={<EvalBar evaluation={evalForBar} orientation={orientation} />} />
          </div>
          <div className="order-2 grid grid-cols-4 gap-2 lg:my-3">
            {([['|‹', 0, 'First position'], ['‹', ply - 1, 'Previous move'], ['›', ply + 1, 'Next move'], ['›|', total, 'Last position']] as const).map(([label, n, aria]) => (
              <button className={btn} key={aria} aria-label={aria} onClick={() => browse(n)}>{label}</button>
            ))}
          </div>
          <ShareTools className="order-2 mt-2 lg:-mt-1 lg:mb-2" pgn={studyPgn} fen={boardFen} orientation={orientation} lastMove={last} hasMoves={study.moves.length > 0}
            caption={`${names.w} vs ${names.b}${ply ? ` · after ${moveNumber(study.moves[ply - 1])}${study.moves[ply - 1].color === 'w' ? '.' : '...'} ${study.moves[ply - 1].san}` : ''}`} />
          {(scores.length > 0 || mode === 'review') && hasGame && <div className="order-5"><EvalGraph scores={scores} review={review} ply={ply} total={total} onSelect={browse} /></div>}
          {branchedFrom && (
            <div className="riya-card order-3 flex lg:mt-3 flex-wrap items-center justify-between gap-2 text-sm">
              <span>You are exploring a new line. The review is kept.</span>
              <button className={btn} onClick={() => { const b = branchedFrom; cancel(); setStudy(b.study); setScores(b.scores); setPly(b.ply); setMode('review'); setBranchedFrom(null); setLive(null); setArrow(null); }}>Back to review</button>
            </div>
          )}
          <details className="riya-card order-9 lg:mt-4" open={showOpening} onToggle={e => setShowOpening((e.target as HTMLDetailsElement).open)}>
            <summary className="cursor-pointer"><span className="type-wide text-lg">Opening explorer</span> <span className="text-sm text-muted">· your saved games</span></summary>
            <p className="mt-1 text-sm text-muted">Only your locally saved standard games. Positions match across transpositions; one occurrence per game.</p>
            {showOpening && (opening.length === 0 ? <p className="mt-4 text-sm">No saved games contain this position with a following move.</p> : (
              <div className="mt-3 overflow-x-auto"><table className="w-full text-left text-sm"><thead><tr><th>Move</th><th>Games</th><th>White / Draw / Black</th></tr></thead><tbody>
                {opening.map(r => <tr key={r.uci} className="border-t border-line"><td><button className="py-2 font-bold text-brass" onClick={() => { setArrow(r.uci); if (mode === 'free') play(r.uci.slice(0, 2), r.uci.slice(2, 4), r.uci[4]); }}>{r.san}</button></td><td>{r.games}</td><td>{r.white} / {r.draw} / {r.black}</td></tr>)}
              </tbody></table></div>
            ))}
          </details>
        </div>

        <aside className="contents min-w-0 lg:block lg:space-y-4">
          {mode === 'review' && hasGame && !reviewing && scores.length === 0 && (
            <div className="riya-card order-3">
              <h2 className="type-wide text-xl">Review this game</h2>
              <p className="mt-1 text-sm text-muted">Every move gets a verdict and a short explanation, plus accuracy and the key moments. It runs on this device.</p>
              <div className="mt-3 grid grid-cols-3 gap-2" role="radiogroup" aria-label="Review strength">
                {(Object.keys(STRENGTH) as Strength[]).map(s => (
                  <button key={s} role="radio" aria-checked={strength === s} className={`${btn} !flex-col !gap-0`} aria-pressed={strength === s} onClick={() => setStrength(s)}>
                    <span>{STRENGTH[s].label}</span><span className="text-[11px] font-normal text-muted">{STRENGTH[s].note}</span>
                  </button>
                ))}
              </div>
              <button className="riya-primary mt-3 w-full !min-h-12 text-base" onClick={startReview}>Start review</button>
            </div>
          )}

          {mode === 'review' && error && <p role="alert" className="riya-card order-3 border-danger/40 text-sm text-danger">{error}</p>}
          {importNote && hasGame && <p role="status" className="riya-card order-3 text-sm text-muted">{importNote}</p>}

          {reviewing && (
            <div className="riya-card order-3" role="status">
              <div className="flex items-center justify-between gap-2"><strong>{checking ? 'Double-checking key moments…' : 'Reviewing the game…'}</strong><button className={btn} onClick={cancel}>Stop</button></div>
              <div className="riya-timer mt-3"><span style={{ width: `${checking ? 85 + (checking.done / Math.max(1, checking.total)) * 15 : (scores.length / (total + 1)) * 85}%` }} /></div>
              <p className="mt-2 text-sm text-muted">{checking ? `Deeper search on the positions that decide the verdicts (${checking.done}/${checking.total}).` : `${scores.length}/${total + 1} positions analysed. You can already browse the moves that are done.`}</p>
            </div>
          )}

          {mode === 'review' && review && (
            <div className="order-3"><CoachCard
              review={review} reviewed={reviewed} moveNo={study.moves[ply - 1] ? moveNumber(study.moves[ply - 1]) : Math.ceil(ply / 2)} names={names} retry={retry} preview={preview} nextKey={nextKey} settled={!reviewing}
              keyFilter={keyFilter} onKeyFilter={setKeyFilter}
              onNextKey={() => nextKey !== null && browse(nextKey)}
              onShowBest={m => { setPreview(null); browse(m.ply - 1); setArrow(m.best!.uci); }}
              onShowLine={(m, i) => showLine(m.bestLine, i, study.moves[m.ply - 1].before)}
              onRetry={startRetry} onRetryAgain={retryAgain} onRetryAnswer={retryAnswer}
              onBackToReview={() => { const p = retry?.ply ?? ply; setRetry(null); setPreview(null); setArrow(null); setPly(p); }}
              onExitPreview={() => setPreview(null)}
            /></div>
          )}

          {mode === 'review' && review?.complete && !reviewing && <div className="order-6"><SummaryCard review={review} names={names} /></div>}

          {hasGame && (
            <div className="riya-card order-4">
              <h2 className="type-wide text-lg">Moves</h2>
              <div className="mt-2"><MoveTable moves={study.moves} review={review} ply={ply} onSelect={browse} /></div>
            </div>
          )}

          <details className="riya-card order-7" open={mode === 'free'}>
            <summary className="cursor-pointer type-wide text-lg">Engine lines</summary>
            <div className="mt-3 grid grid-cols-2 gap-3">
              <label className="text-sm">Target depth<select className="riya-input" value={depth} disabled={busy} onChange={e => setDepth(Number(e.target.value))}>{[8, 12, 16, 20].map(n => <option key={n}>{n}</option>)}</select></label>
              <label className="text-sm">Position lines<select className="riya-input" value={multiPV} disabled={busy} onChange={e => setMultiPV(Number(e.target.value))}>{[1, 2, 3, 4, 5].map(n => <option key={n}>{n}</option>)}</select></label>
            </div>
            <div className="mt-3 flex flex-wrap items-center gap-2">
              <button className="riya-primary" disabled={busy || reviewing} onClick={() => runPosition(retry || preview ? boardFen : undefined)}>Analyze position</button>
              {busy && <button className={btn} onClick={cancelSearch}>Stop</button>}
              {mode === 'free' && <label className="ml-auto flex items-center gap-2 text-sm"><input type="checkbox" className="size-5 accent-[var(--brass)]" checked={liveEngine} onChange={e => setLiveEngine(e.target.checked)} /> Live engine</label>}
            </div>
            {busy && <p className="mt-2 text-sm text-muted" role="status">Thinking…</p>}
            {error && <p className="mt-2 text-sm text-danger" role="alert">{error}</p>}
            {!current?.lines.length ? <p className="mt-3 text-sm text-muted">Analyze this position to show candidate moves. Terminal positions have no continuations.</p> : (
              <ol className="mt-3 space-y-2">
                {current.lines.map(l => (
                  <li key={l.multipv}>
                    <button className="w-full rounded-lg bg-surface-2 p-2 text-left text-sm hover:bg-line" onClick={() => setArrow(l.pv[0])}>
                      <span className="font-semibold">{l.mate !== null ? `M${l.mate}` : ((l.cp ?? 0) / 100).toFixed(2)} · depth {l.depth}</span>
                      <span className="block break-words text-muted">{sanLine(chess, l.pv)}</span>
                    </button>
                  </li>
                ))}
              </ol>
            )}
            <p className="mt-2 text-xs text-muted">Line scores are from the side to move; the bar and graph are from White&rsquo;s side. Each search is capped at 1.8 seconds.{engineThreads !== null && <span data-testid="engine-threads"> {engineThreads > 1 ? `Using ${engineThreads} processor cores.` : 'Using one processor core.'}</span>}</p>
          </details>

          <details className="riya-card order-8" open={!hasGame}>
            <summary className="cursor-pointer type-wide text-lg">{hasGame ? 'Load another game or export' : 'Load a game'}</summary>
            <label className="mt-3 block text-sm">Saved game<select className="riya-input" value={gameId} onChange={e => setGameId(e.target.value)}>
              <option value="">Choose a local game</option>
              {games.map(g => <option key={g.id} value={g.id}>{getBot(g.botId)?.name ?? g.botId} · {g.result} · {g.createdAt.slice(0, 10)}</option>)}
            </select></label>
            <button className={`${btn} mt-2`} disabled={!gameId} onClick={() => { const g = games.find(x => x.id === gameId); if (g) try { reset(parseStudy(g.pgn, 'pgn'), 'review'); reviewId.current = g.id; } catch (e) { setError(String(e)); } }}>Load game</button>
            <div className="mt-3 flex gap-2">
              <button className={btn} aria-pressed={kind === 'pgn'} onClick={() => setKind('pgn')}>PGN</button>
              <button className={btn} aria-pressed={kind === 'fen'} onClick={() => setKind('fen')}>FEN</button>
            </div>
            <textarea className="riya-input mt-2 min-h-24 resize-y font-mono text-xs" aria-label={`Import ${kind.toUpperCase()}`} value={input} onChange={e => setInput(e.target.value)} placeholder={kind === 'pgn' ? 'Paste PGN text…' : 'Paste a position FEN…'} />
            <div className="mt-2 flex flex-wrap gap-2">
              <button className="riya-primary" onClick={() => { try { reset(parseStudy(input, kind), kind === 'pgn' ? 'review' : 'free'); } catch (e) { setError(e instanceof Error ? e.message : String(e)); } }}>Load {kind.toUpperCase()}</button>
              <button className={btn} onClick={() => reset(blankStudy(), 'free')}>New board</button>
              <button className={btn} onClick={() => downloadPgn(exportStudy(study), 'riya-study')}>PGN export</button>
            </div>
            {error && !hasGame && <p className="mt-2 text-sm text-danger" role="alert">{error}</p>}
            <label className="mt-3 block text-xs text-muted">Current FEN<input className="riya-input font-mono text-xs" readOnly value={chess.fen()} onFocus={e => e.target.select()} /></label>
            <div className="mt-2 flex gap-4 text-sm"><Link href="/games/" className="text-brass underline">My games</Link><Link href={`/train/editor/?fen=${encodeURIComponent(chess.fen())}`} className="text-brass underline">Edit this position</Link></div>
          </details>
        </aside>
      </div>
    </section>
  );
}

function CoachCard({ review, reviewed, moveNo, names, retry, preview, nextKey, settled, keyFilter, onKeyFilter, onNextKey, onShowBest, onShowLine, onRetry, onRetryAgain, onRetryAnswer, onBackToReview, onExitPreview }: {
  review: Review; reviewed: ReviewedMove | undefined; moveNo: number; names: { w: string; b: string }; settled: boolean;
  retry: Retry | null; preview: { index: number } | null; nextKey: number | null; keyFilter: KeyFilter; onKeyFilter: (k: KeyFilter) => void;
  onNextKey: () => void; onShowBest: (m: ReviewedMove) => void; onShowLine: (m: ReviewedMove, index: number) => void;
  onRetry: (m: ReviewedMove) => void; onRetryAgain: () => void; onRetryAnswer: () => void; onBackToReview: () => void; onExitPreview: () => void;
}) {
  const fixable = (c: MoveClass) => c === 'inaccuracy' || c === 'mistake' || c === 'miss' || c === 'blunder';
  const keyFilterControl = (
    <label className="flex items-center gap-2 text-xs text-muted">Key moves for
      <select className="rounded-md border border-line bg-surface-2 px-2 py-1 text-xs text-ink" value={keyFilter} onChange={e => onKeyFilter(e.target.value as KeyFilter)}>
        <option value="both">both</option><option value="w">{names.w}</option><option value="b">{names.b}</option>
      </select>
    </label>
  );
  const next = <button className="riya-primary" disabled={nextKey === null} onClick={onNextKey}>{nextKey === null ? 'No more key moves' : 'Next key move ›'}</button>;

  if (retry) {
    const tone = retry.status === 'correct' || retry.status === 'fine' ? 'text-ok' : retry.status === 'wrong' ? 'text-danger' : 'text-ink';
    return (
      <div className="riya-card border-brass/60" data-testid="coach">
        <p className="riya-eyebrow">Retry</p>
        <p role="status" className={`mt-1 text-lg font-semibold ${tone}`}>{retry.note}</p>
        <div className="mt-3 flex flex-wrap gap-2">
          {retry.status !== 'try' && retry.status !== 'checking' && retry.status !== 'correct' && <button className="riya-button" onClick={onRetryAgain}>Try again</button>}
          {retry.status !== 'correct' && <button className="riya-button" onClick={onRetryAnswer}>Show answer</button>}
          <button className="riya-button" onClick={onBackToReview}>Back to review</button>
        </div>
      </div>
    );
  }
  if (!reviewed) {
    const w = review.sides.w.accuracy, b = review.sides.b.accuracy;
    return (
      <div className="riya-card" data-testid="coach">
        <p className="riya-eyebrow">Coach</p>
        <p className="mt-1 text-lg font-semibold">{review.complete && settled ? "Here's how the game went." : 'Reviewing…'}</p>
        <p className="mt-1 text-sm text-muted">
          {review.opening ? `The game opened with the ${review.opening.name}. ` : ''}
          {review.complete && settled && w !== null && b !== null ? `${names.w} played with ${w.toFixed(0)}% accuracy and ${names.b} with ${b.toFixed(0)}%. ` : ''}
          {review.keyPlies.length ? `There ${review.keyPlies.length === 1 ? 'is 1 key moment' : `are ${review.keyPlies.length} key moments`} to look at.` : 'Step through the moves to see every verdict.'}
        </p>
        <div className="mt-3 flex flex-wrap items-center justify-between gap-2">{next}{keyFilterControl}</div>
      </div>
    );
  }
  const info = CLASS_INFO[reviewed.cls];
  const better = reviewed.best && reviewed.best.uci !== reviewed.uci && reviewed.cls !== 'book';
  return (
    <div className="riya-card" data-testid="coach" data-class={reviewed.cls} style={{ borderColor: `${info.color}88` }}>
      <div className="flex items-start gap-3">
        <ClassIcon cls={reviewed.cls} size="lg" />
        <div className="min-w-0 flex-1">
          <p className="text-lg font-semibold leading-snug" style={{ color: info.color }}>{reviewed.coach.headline}</p>
          <p className="text-xs text-muted">Move {moveNo}{reviewed.side === 'b' ? '…' : '.'} · {reviewed.side === 'w' ? names.w : names.b} · {displayEval(reviewed.after)}</p>
        </div>
      </div>
      <div className="mt-2 space-y-1 text-sm">{reviewed.coach.detail.map((d, i) => <p key={i}>{d}</p>)}</div>
      {better && reviewed.bestLine.length > 0 && (
        <div className="mt-3 rounded-lg bg-surface-2 p-2 text-sm">
          <span className="text-xs text-muted">Engine line: </span>
          {reviewed.bestLine.map((san, i) => (
            <button key={i} className={`mx-0.5 rounded px-1 font-semibold hover:bg-line ${preview?.index === i ? 'bg-brass text-on-brass' : ''}`} onClick={() => onShowLine(reviewed, i)}>{san}</button>
          ))}
          {preview && <button className="ml-1 text-xs text-brass underline" onClick={onExitPreview}>back to game</button>}
        </div>
      )}
      <div className="mt-3 flex flex-wrap gap-2">
        {better && <button className="riya-button" onClick={() => onShowBest(reviewed)}>Show best move</button>}
        {fixable(reviewed.cls) && better && <button className="riya-button" onClick={() => onRetry(reviewed)}>Retry</button>}
        {next}
      </div>
      <div className="mt-3 flex justify-end">{keyFilterControl}</div>
    </div>
  );
}
