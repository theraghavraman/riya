'use client';
// Riya's 3D board: an oblique projection drawn as SVG. Pieces glide between squares,
// follow the pointer while dragged, and take the chosen tile texture and 3D material.
import { useEffect, useId, useLayoutEffect, useMemo, useRef, useState, type PointerEvent } from 'react';
import { pieceFaces, rowScale, standardCoords, parseFenPieces, type Kind, type Material, type Tilt } from '@/spatial/geometry';
import type { BoardTheme, TileTexture } from '@/lib/boardThemes';
import { usePreferences } from '@/hooks/usePreferences';
import { material3d } from './pieceSets';

/** Unit star outline (radius 1), for lesson drills. */
const STAR: [number, number][] = Array.from({ length: 10 }, (_, i) => { const a = -Math.PI / 2 + (i * Math.PI) / 5, r = i % 2 ? .43 : 1; return [r * Math.cos(a), r * Math.sin(a)]; });
export interface Cell3D { id: string; row: number; col: number; kind?: Kind; material?: Material; hidden?: boolean; label?: string; selected?: boolean; target?: boolean; capture?: boolean; last?: boolean; check?: boolean; mark?: 'hint' | 'good' | 'bad' | 'star'; queued?: boolean }
const NAMES: Record<string, string> = { p: 'pawn', n: 'knight', b: 'bishop', r: 'rook', q: 'queen', k: 'king' };
export function standardCells(fen: string, orientation: 'white' | 'black', extra: Partial<Record<string, Partial<Cell3D>>> = {}): Cell3D[] { return cellsFromPieces(parseFenPieces(fen), orientation, extra); }
export function cellsFromPieces(pieces: Record<string, string>, orientation: 'white' | 'black', extra: Partial<Record<string, Partial<Cell3D>>> = {}): Cell3D[] {
  return Array.from({ length: 64 }, (_, i) => {
    const id = 'abcdefgh'[i % 8] + (8 - Math.floor(i / 8)), [col, row] = standardCoords(id, orientation), p = pieces[id], hidden = extra[id]?.hidden;
    const label = `${id}${hidden ? ' hidden' : p ? ` ${p === '*' ? 'duck' : p === p.toUpperCase() ? 'white' : 'black'} ${p === '*' ? '' : NAMES[p.toLowerCase()]}` : ' empty'}`;
    return { id, row, col, kind: p && !hidden ? p.toLowerCase() as Kind : undefined, material: p === '*' ? 'duck' : p === p?.toUpperCase() ? 'w' : 'b', label, ...extra[id] };
  });
}
/** A move-classification badge drawn on a square's top-right corner. */
export interface BoardBadge { square: string; symbol: string; color: string; label: string }
interface Props { cells: Cell3D[]; size: number; tilt: Tilt; theme: BoardTheme; interactive?: boolean; onSquare?: (s: string) => void; onDrag?: (from: string, to: string) => void; arrows?: { from: string; to: string; color?: string }[]; testId?: string; badge?: BoardBadge | null; drawnArrows?: { from: string; to: string; color?: string }[]; circles?: { square: string; color: string }[]; onAnnotate?: (from: string, to: string, mods: { shiftKey: boolean; ctrlKey: boolean; metaKey: boolean; altKey: boolean }) => void; /** Show position changes at once, without gliding. */ instant?: boolean }

const DURATION = { smooth: 230, fast: 120, off: 0 } as const;
const ease = (t: number) => 1 - Math.pow(1 - t, 3);
type XY = [number, number];

function prefersReducedMotion() { try { return window.matchMedia('(prefers-reduced-motion: reduce)').matches; } catch { return false; } }

/** "White: king e1, pawns e2 f2. Black: king e8." — a read-only board's text alternative. */
export function describePosition(cells: Cell3D[]): string {
  const sides: Record<string, string[]> = {};
  const order = 'kqrbnp';
  const pieces = cells.filter(c => c.kind && !c.hidden && c.kind !== '*' && (c.material === 'w' || c.material === 'b'));
  for (const side of ['w', 'b']) {
    const groups: string[] = [];
    for (const k of order) {
      const squares = pieces.filter(c => c.material === side && c.kind === k).map(c => c.id).sort();
      if (squares.length) groups.push(`${NAMES[k]}${squares.length > 1 ? 's' : ''} ${squares.join(' ')}`);
    }
    if (groups.length) sides[side] = groups;
  }
  const parts = [sides.w && `White: ${sides.w.join(', ')}.`, sides.b && `Black: ${sides.b.join(', ')}.`].filter(Boolean);
  return parts.length ? parts.join(' ') : 'Empty board.';
}

/** Matches pieces that moved between two placements (square → piece code). */
export function movedPieces(prev: Map<string, string>, next: Map<string, string>): { from: string; to: string }[] {
  const vanished = [...prev].filter(([sq, code]) => next.get(sq) !== code);
  const appeared = [...next].filter(([sq, code]) => prev.get(sq) !== code);
  const used = new Set<string>(), moves: { from: string; to: string }[] = [];
  const dist = (a: string, b: string) => Math.hypot(a.charCodeAt(0) - b.charCodeAt(0), Number(a.slice(1)) - Number(b.slice(1)));
  for (const [to, code] of appeared) {
    // Same piece first; a promoted piece comes from a pawn of its colour.
    let options = vanished.filter(([sq, c]) => c === code && !used.has(sq));
    if (!options.length) options = vanished.filter(([sq, c]) => c === `${code.split(':')[0]}:p` && !used.has(sq) && dist(sq, to) < 1.5);
    const best = options.sort((a, b) => dist(a[0], to) - dist(b[0], to))[0];
    if (best) { used.add(best[0]); moves.push({ from: best[0], to }); }
  }
  return moves;
}

function TexturePattern({ id, texture }: { id: string; texture: TileTexture }) {
  const line = (d: string, color: string, o: number, w = '.018') => <path d={d} fill="none" stroke={color} strokeOpacity={o} strokeWidth={w} />;
  switch (texture) {
    case 'wood': return <pattern id={id} patternUnits="userSpaceOnUse" width=".9" height=".16" patternTransform="rotate(3)">{line('M0 .04 Q.45 .01 .9 .05', '#4a2810', .22)}{line('M0 .11 Q.45 .14 .9 .10', '#fff3dd', .18, '.012')}</pattern>;
    case 'marble': return <pattern id={id} patternUnits="userSpaceOnUse" width="2.3" height="1.7">{line('M0 .3 C.6 .1 .9 .9 1.5 .7 S2.1 1.3 2.3 1.2', '#3c3c46', .2, '.022')}{line('M.2 1.6 C.8 1.2 1.2 1.5 2 .9', '#3c3c46', .12)}{line('M1 0 C1.1 .4 1.5 .5 1.7 .2', '#ffffff', .35, '.03')}</pattern>;
    case 'stone': return <pattern id={id} patternUnits="userSpaceOnUse" width=".37" height=".29"><circle cx=".08" cy=".07" r=".014" fill="#000" fillOpacity=".18" /><circle cx=".26" cy=".19" r=".012" fill="#fff" fillOpacity=".3" /><circle cx=".2" cy=".05" r=".008" fill="#000" fillOpacity=".14" /></pattern>;
    case 'linen': return <pattern id={id} patternUnits="userSpaceOnUse" width=".06" height=".06">{line('M0 .03H.06', '#000', .1, '.008')}{line('M.03 0V.06', '#000', .08, '.008')}</pattern>;
    case 'felt': return <pattern id={id} patternUnits="userSpaceOnUse" width=".05" height=".05"><circle cx=".025" cy=".025" r=".008" fill="#000" fillOpacity=".12" /></pattern>;
    default: return null;
  }
}

export function SpatialBoard({ cells, size, tilt, theme, interactive = false, onSquare, onDrag, arrows, testId = 'spatial-board', badge, drawnArrows, circles, onAnnotate, instant = false }: Props) {
  const prefs = usePreferences();
  const colors = material3d(prefs.material3d);
  // Once a board has taken input, its squares stay in the tab order while input pauses
  // (e.g. during the bot's turn), so keyboard focus isn't lost; key presses check `interactive`.
  const [focusable, setFocusable] = useState(interactive);
  if (interactive && !focusable) setFocusable(true);
  const id = useId().replace(/[^a-zA-Z0-9_-]/g, ''), svg = useRef<SVGSVGElement>(null);
  const down = useRef<{ square: string; pointer: number; x: number; y: number } | null>(null);
  const [drag, setDrag] = useState<{ from: string; x: number; y: number; over: string | null } | null>(null);
  const dropped = useRef(false);
  const instantRef = useRef(instant);
  instantRef.current = instant;
  const scale = rowScale(tilt), pad = .34, top = 1.05, thickness = .23;
  const point = (x: number, y: number): XY => [x + pad, y * scale + top];
  const xy = (c: Pick<Cell3D, 'col' | 'row'>): XY => point(c.col + .5, c.row + .57);
  const ordered = useMemo(() => [...cells].sort((a, b) => a.row - b.row || a.col - b.col), [cells]);
  const lookup = useMemo(() => new Map(cells.map(c => [c.id, c])), [cells]);
  const pos = useMemo(() => new Set(cells.map(c => `${c.col},${c.row}`)), [cells]);
  const colorFor = (m: Material) => (m === 'w' ? colors.w : m === 'b' ? colors.b : undefined);

  const shapeKeys = [...new Set(cells.filter(c => c.kind && !c.hidden).map(c => `${c.material ?? 'w'}:${c.kind}`))].sort().join('|');
  const shapes = useMemo(() => shapeKeys.split('|').filter(Boolean).map(key => { const [mat, kind] = key.split(':') as [Material, Kind]; return { key, faces: pieceFaces(kind, mat, tilt, colorFor(mat)) }; }),
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [shapeKeys, tilt, colors.w, colors.b]);

  // ---- Gliding moves: find pieces that changed squares and animate them from their old square.
  const placement = useMemo(() => new Map(cells.filter(c => c.kind && !c.hidden).map(c => [c.id, `${c.material}:${c.kind}`])), [cells]);
  const previous = useRef(placement);
  const [anim, setAnim] = useState<{ from: Map<string, XY>; start: number; duration: number } | null>(null);
  const [now, setNow] = useState(0);
  useLayoutEffect(() => {
    const prev = previous.current;
    previous.current = placement;
    if (prev === placement) return;
    const duration = prefersReducedMotion() ? 0 : DURATION[prefs.animation];
    const moves = movedPieces(prev, placement);
    // A dropped piece is already where it belongs; whole-board jumps (new game, browsing far) don't animate.
    if (instantRef.current || dropped.current || !duration || !moves.length || moves.length > 4) { dropped.current = false; setAnim(null); return; }
    const from = new Map<string, XY>();
    for (const m of moves) { const c = lookup.get(m.from); if (c) from.set(m.to, xy(c)); }
    const start = performance.now();
    setNow(start);
    setAnim({ from, start, duration });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [placement]);
  useEffect(() => {
    if (!anim) return;
    let frame = 0;
    const tick = (t: number) => { setNow(t); if (t - anim.start < anim.duration) frame = requestAnimationFrame(tick); else setAnim(null); };
    frame = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(frame);
  }, [anim]);
  const progress = anim ? Math.min(1, Math.max(0, (now - anim.start) / anim.duration)) : 1;

  // ---- Pointer input: click, or drag with the piece following the pointer.
  function target(el: Element | null) {
    const found = el?.closest('[data-square],[data-piece-square],[data-square-target]');
    return found && svg.current?.contains(found) ? found.getAttribute('data-square') ?? found.getAttribute('data-piece-square') ?? found.getAttribute('data-square-target') : null;
  }
  function svgPoint(e: PointerEvent<SVGSVGElement>): XY | null {
    const m = svg.current?.getScreenCTM();
    if (!m) return null;
    const p = new DOMPoint(e.clientX, e.clientY).matrixTransform(m.inverse());
    return [p.x, p.y];
  }
  const annot = useRef<string | null>(null);
  function start(e: PointerEvent<SVGSVGElement>) {
    if (e.button === 2 && onAnnotate) { annot.current = target(e.target as Element); return; }
    if (!interactive || e.button !== 0 || down.current) return;
    const s = target(e.target as Element);
    if (!s) return;
    const p = svgPoint(e) ?? [0, 0];
    down.current = { square: s, pointer: e.pointerId, x: p[0], y: p[1] };
    e.currentTarget.setPointerCapture(e.pointerId);
  }
  const moveFrame = useRef(0);
  function move(e: PointerEvent<SVGSVGElement>) {
    const d = down.current;
    if (!d || d.pointer !== e.pointerId || !onDrag) return;
    const p = svgPoint(e);
    if (!p) return;
    const c = lookup.get(d.square);
    if (!c?.kind || c.hidden) return;
    if (!drag && Math.hypot(p[0] - d.x, p[1] - d.y) < .18) return;
    const { clientX, clientY } = e;
    cancelAnimationFrame(moveFrame.current);
    moveFrame.current = requestAnimationFrame(() => setDrag({ from: d.square, x: p[0], y: p[1], over: target(document.elementFromPoint(clientX, clientY)) }));
  }
  function end(e: PointerEvent<SVGSVGElement>) {
    if (e.button === 2 && onAnnotate) {
      const a = annot.current; annot.current = null;
      const to = target(document.elementFromPoint(e.clientX, e.clientY));
      if (a && to) onAnnotate(a, to, { shiftKey: e.shiftKey, ctrlKey: e.ctrlKey, metaKey: e.metaKey, altKey: e.altKey });
      return;
    }
    const from = down.current;
    if (!from || from.pointer !== e.pointerId) return;
    down.current = null;
    cancelAnimationFrame(moveFrame.current);
    const wasDragging = !!drag;
    setDrag(null);
    const to = target(document.elementFromPoint(e.clientX, e.clientY));
    if (e.currentTarget.hasPointerCapture(e.pointerId)) e.currentTarget.releasePointerCapture(e.pointerId);
    if (!to) return;
    if (to === from.square || !onDrag) onSquare?.(to);
    else { dropped.current = wasDragging; onDrag(from.square, to); }
  }
  const cancelDrag = () => { down.current = null; setDrag(null); };

  // Pieces in painter's order by their current (possibly animated) position.
  const pieces = ordered.filter(c => c.kind && !c.hidden).map(c => {
    let [x, y] = xy(c);
    const from = anim?.from.get(c.id);
    let lift = 0;
    if (from && progress < 1) { const k = ease(progress); x = from[0] + (x - from[0]) * k; y = from[1] + (y - from[1]) * k; lift = Math.sin(progress * Math.PI) * .12; }
    return { c, x, y, lift, ghosted: drag?.from === c.id };
  }).sort((a, b) => a.y - b.y);
  const texture = theme.texture && theme.texture !== 'none' ? theme.texture : null;
  const dragCell = drag ? lookup.get(drag.from) : null;
  const pieceScale = size === 14 ? .83 : .93;

  return <svg ref={svg} data-testid={testId} data-tilt={tilt} data-animating={anim ? 'true' : undefined} viewBox={`0 0 ${size + pad * 2} ${top + size * scale + thickness + .38}`}
    className={`riya-spatial-board ${interactive ? 'riya-interactive-board' : ''} ${drag ? 'cursor-grabbing' : ''}`} role={focusable ? 'group' : 'img'} aria-label={focusable ? `${size} by ${size} three-dimensional chessboard` : `Chessboard. ${describePosition(cells)}`}
    onPointerDown={start} onPointerMove={move} onPointerUp={end} onPointerCancel={cancelDrag} onContextMenu={onAnnotate ? e => e.preventDefault() : undefined} onLostPointerCapture={() => { if (down.current) cancelDrag(); }}>
    <defs>
      <linearGradient id={`${id}-tile`} x1="0" x2="1" y1="0" y2="1"><stop stopColor="#fff" stopOpacity=".15" /><stop offset="1" stopColor="#25172e" stopOpacity=".1" /></linearGradient>
      <linearGradient id={`${id}-edge`} x1="0" x2="0" y1="0" y2="1"><stop stopColor="#74637c" /><stop offset="1" stopColor="#302739" /></linearGradient>
      <radialGradient id={`${id}-shadow`}><stop stopColor="#1b1328" stopOpacity=".45" /><stop offset="1" stopColor="#1b1328" stopOpacity="0" /></radialGradient>
      {texture && <TexturePattern id={`${id}-tex`} texture={texture} />}
      {shapes.map(s => <g key={s.key} id={`${id}-${s.key.replace(':', '-')}`}>{s.faces.map((face, i) => <polygon key={i} points={face.points} fill={face.fill} stroke={face.fill} strokeWidth=".0025" strokeLinejoin="round" />)}</g>)}
    </defs>
    {ordered.map(c => { const [x, y] = point(c.col, c.row); return !pos.has(`${c.col},${c.row + 1}`) ? <rect key={c.id} x={x} y={y + scale} width="1.002" height={thickness} fill={`url(#${id}-edge)`} stroke="#44394c" strokeWidth=".012" /> : null; })}
    {ordered.map(c => {
      const [x, y] = point(c.col, c.row), light = (c.col + c.row) % 2 === 0, fill = c.hidden ? '#51465f' : light ? theme.light : theme.dark;
      const highlight = !c.hidden && (c.last || c.selected || c.check || c.queued || c.mark);
      return <g key={c.id} data-square={c.id} data-piece={c.hidden ? undefined : c.kind} role={focusable ? 'button' : undefined} tabIndex={focusable ? 0 : undefined} aria-label={focusable ? c.label ?? c.id : undefined} aria-pressed={focusable ? !!c.selected : undefined} aria-disabled={focusable && !interactive ? true : undefined}
        onKeyDown={e => { if (interactive && (e.key === 'Enter' || e.key === ' ')) { e.preventDefault(); onSquare?.(c.id); } }} className={interactive ? 'riya-spatial-square' : undefined}>
        <rect x={x} y={y} width="1.001" height={scale + .001} fill={fill} />
        {texture && !c.hidden && <rect x={x} y={y} width="1" height={scale} fill={`url(#${id}-tex)`} pointerEvents="none" />}
        <rect x={x} y={y} width="1" height={scale} fill={`url(#${id}-tile)`} stroke="#392d49" strokeOpacity=".14" strokeWidth=".01" />
        {highlight && <rect x={x + .015} y={y + .015} width=".97" height={scale - .03} fill={c.check ? '#e15058aa' : c.selected ? theme.selected : c.queued ? '#508fe18c' : c.mark === 'good' ? '#2f8a5c99' : c.mark === 'bad' ? '#c83e2c99' : c.last ? theme.lastMove : 'none'} stroke={c.mark === 'hint' ? '#7542b2' : undefined} strokeWidth=".04" />}
        {c.mark === 'star' && !c.kind && <polygon data-star={c.id} points={STAR.map(([px, py]) => `${x + .5 + px * .34},${y + scale * (.5 + py * .34)}`).join(' ')} fill="#f2c94c" stroke="#9a6b12" strokeWidth=".025" strokeLinejoin="round" pointerEvents="none" />}
        {drag && drag.over === c.id && c.target && <rect x={x + .03} y={y + .03} width=".94" height={scale - .06} fill="none" stroke={theme.selected} strokeWidth=".07" rx=".04" pointerEvents="none" />}
        {!c.hidden && c.target && <ellipse cx={x + .5} cy={y + scale * .56} rx={c.capture ? .43 : .115} ry={c.capture ? scale * .42 : scale * .115} fill={c.capture ? 'none' : theme.hint} stroke={c.capture ? theme.hint : undefined} strokeWidth=".05" />}
      </g>;
    })}
    <g aria-hidden="true" pointerEvents="none">{ordered.map(c => {
      const [x, y] = point(c.col, c.row), light = (c.col + c.row) % 2 === 0, fill = c.hidden ? '#f2e9f5' : light ? '#51465f' : '#fff5e8';
      return <g key={c.id}>
        {!pos.has(`${c.col - 1},${c.row}`) && <text x={x + .06} y={y + .13} fontSize=".12" fontWeight="bold" fill={fill}>{c.id.replace(/^[a-z]+/, '')}</text>}
        {!pos.has(`${c.col},${c.row + 1}`) && <text x={x + .83} y={y + scale - .05} fontSize=".12" fontWeight="bold" fill={fill}>{c.id.replace(/\d+$/, '')}</text>}
      </g>;
    })}</g>
    {pieces.map(({ c, x, y, lift, ghosted }) => <g key={c.id} data-piece-square={c.id} aria-hidden="true" opacity={ghosted ? .35 : undefined}>
      <ellipse cx={x + .11} cy={y + .045} rx=".43" ry={scale * .29} fill={`url(#${id}-shadow)`} pointerEvents="none" />
      <use href={`#${id}-${c.material ?? 'w'}-${c.kind}`} transform={`translate(${x} ${y - lift}) scale(${pieceScale})`} />
    </g>)}
    {ordered.filter(c => c.target && !c.hidden).map(c => { const [x, y] = xy(c); return <ellipse key={c.id} data-square-target={c.id} cx={x} cy={y} rx={c.capture ? .43 : .135} ry={c.capture ? scale * .42 : scale * .135} fill={c.capture ? 'none' : '#513a72'} fillOpacity=".75" stroke={c.capture ? '#eacb8d' : '#f5e7da'} strokeWidth=".045" pointerEvents={c.capture ? 'none' : 'all'} aria-hidden="true" />; })}
    {!!arrows?.length && <g data-testid="analysis-arrows" pointerEvents="none">{arrows.map((a, i) => { const f = lookup.get(a.from), t = lookup.get(a.to); if (!f || !t) return null; const [x, y] = xy(f), [tx, ty] = xy(t), dx = tx - x, dy = ty - y, len = Math.hypot(dx, dy); if (!len) return null; const ux = dx / len, uy = dy / len, ex = tx - ux * .16, ey = ty - uy * .16, bx = ex - ux * .28, by = ey - uy * .28; return <g key={i} stroke="#fff4dc" strokeWidth=".025" opacity=".9" fill={a.color ?? '#7542b2'}><path d={`M${x - uy * .075} ${y + ux * .075} L${bx - uy * .075} ${by + ux * .075} L${bx - uy * .17} ${by + ux * .17} L${ex} ${ey} L${bx + uy * .17} ${by - ux * .17} L${bx + uy * .075} ${by - ux * .075} L${x + uy * .075} ${y - ux * .075}Z`} /></g>; })}</g>}
    {!!drawnArrows?.length && <g data-testid="drawn-arrows" pointerEvents="none">{drawnArrows.map((a, i) => { const f = lookup.get(a.from), t = lookup.get(a.to); if (!f || !t) return null; const [x, y] = xy(f), [tx, ty] = xy(t), dx = tx - x, dy = ty - y, len = Math.hypot(dx, dy); if (!len) return null; const ux = dx / len, uy = dy / len, ex = tx - ux * .16, ey = ty - uy * .16, bx = ex - ux * .28, by = ey - uy * .28; return <g key={i} stroke="#fff4dc" strokeWidth=".025" opacity=".9" fill={a.color ?? '#7542b2'}><path d={`M${x - uy * .075} ${y + ux * .075} L${bx - uy * .075} ${by + ux * .075} L${bx - uy * .17} ${by + ux * .17} L${ex} ${ey} L${bx + uy * .17} ${by - ux * .17} L${bx + uy * .075} ${by - ux * .075} L${x + uy * .075} ${y - ux * .075}Z`} /></g>; })}</g>}
    {!!circles?.length && <g data-testid="drawn-circles" pointerEvents="none">{circles.map(c => { const cell = lookup.get(c.square); if (!cell) return null; const [x, y] = point(cell.col, cell.row); return <ellipse key={c.square} cx={x + .5} cy={y + scale / 2} rx=".44" ry={scale * .44} fill="none" stroke={c.color} strokeWidth=".07" opacity=".9" />; })}</g>}
    {badge && lookup.get(badge.square) && (() => { const c = lookup.get(badge.square)!; const [x, y] = point(c.col, c.row); return <g data-testid="move-badge" data-label={badge.label} pointerEvents="none" aria-hidden="true"><circle cx={x + .86} cy={y + .06} r=".21" fill={badge.color} stroke="#fff" strokeWidth=".04" /><text x={x + .86} y={y + .06} textAnchor="middle" dominantBaseline="central" fontSize={badge.symbol.length > 1 ? '.2' : '.24'} fontWeight="800" fill="#fff">{badge.symbol}</text></g>; })()}
    {drag && dragCell?.kind && <g pointerEvents="none" aria-hidden="true" data-testid="drag-ghost">
      <ellipse cx={drag.x + .11} cy={drag.y + .12} rx=".4" ry={scale * .26} fill={`url(#${id}-shadow)`} />
      <use href={`#${id}-${dragCell.material ?? 'w'}-${dragCell.kind}`} transform={`translate(${drag.x} ${drag.y - .12}) scale(${pieceScale * 1.06})`} />
    </g>}
  </svg>;
}
