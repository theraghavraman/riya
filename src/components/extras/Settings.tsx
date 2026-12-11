'use client';
import { useEffect, useState } from 'react';
import { DEFAULT_POSITION } from 'chess.js';
import { HERE } from '@/lib/appShell';
import { Board } from '@/components/board/Board';
import { setBoardTheme, ThemeSwatch, useBoardTheme } from '@/components/board/BoardAppearance';
import { MATERIALS_3D, PIECE_SETS } from '@/components/board/pieceSets';
import { usePreferences } from '@/hooks/usePreferences';
import { ACCENTS, getAccent, setAccent, type AccentId } from '@/lib/appTheme';
import { BOARD_THEMES } from '@/lib/boardThemes';
import { DEFAULT_PREFERENCES, setPreferences } from '@/lib/preferences';
import { isMuted, onMuteChange, setMuted } from '@/lib/sounds';
import { storageKey } from '@/lib/sitePaths';

const GROUPS = ['Riya', 'Natural', 'Calm', 'Bold'] as const;

/** Briefly fade colours so switching themes feels smooth rather than abrupt. */
function fade() {
  const html = document.documentElement;
  if (window.matchMedia?.('(prefers-reduced-motion: reduce)').matches) return;
  html.classList.add('riya-theme-fade');
  window.setTimeout(() => html.classList.remove('riya-theme-fade'), 320);
}

export function Settings() {
  const prefs = usePreferences();
  const board = useBoardTheme();
  const [muted, setSoundState] = useState(false), [dark, setDark] = useState(false), [accent, setAccentState] = useState<AccentId>('orchid');
  useEffect(() => {
    setSoundState(isMuted()); setAccentState(getAccent());
    const off = onMuteChange(setSoundState);
    const update = () => setDark(document.documentElement.classList.contains('dark'));
    update();
    const observer = new MutationObserver(update);
    observer.observe(document.documentElement, { attributes: true, attributeFilter: ['class'] });
    return () => { observer.disconnect(); off(); };
  }, []);
  function theme(next: boolean) { fade(); document.documentElement.classList.toggle('dark', next); try { localStorage.setItem(storageKey('theme'), next ? 'dark' : 'light'); } catch { /* unavailable */ } setDark(next); }
  function pickAccent(id: AccentId) { fade(); setAccent(id); setAccentState(id); }
  const toggles = [
    { id: 'sound', title: 'Sound effects', desc: 'Play original move, capture, check and result sounds.', value: !muted, change: (v: boolean) => setMuted(!v) },
    { id: 'auto-queen', title: 'Auto-queen', desc: 'Promote automatically to a queen. Turn off when a puzzle needs underpromotion.', value: prefs.autoQueen, change: (v: boolean) => setPreferences({ autoQueen: v }) },
    { id: 'premoves', title: 'Premoves against bots', desc: 'Queue one geometric move while the standard chess bot is thinking. It executes only if legal after the bot’s reply.', value: prefs.premoves, change: (v: boolean) => setPreferences({ premoves: v }) },
    { id: 'speak', title: 'Speak moves', desc: 'Read each move aloud in bot games (“knight takes e5, check”). Uses a voice on your device where one is available.', value: prefs.speakMoves, change: (v: boolean) => setPreferences({ speakMoves: v }) },
    { id: 'confirm', title: 'Confirm resignation', desc: 'Ask for confirmation before ending a bot or variant game.', value: prefs.confirmResign, change: (v: boolean) => setPreferences({ confirmResign: v }) },
    { id: 'notices', title: 'Local notifications', desc: 'Record game finishes, completed analysis, duels and local events in your inbox.', value: prefs.notifications, change: (v: boolean) => setPreferences({ notifications: v }) },
  ];

  return (
    <section className="pt-6 lg:pt-10">
      <p className="riya-eyebrow">Make it yours</p>
      <h1 className="type-display mt-2 text-4xl">Settings</h1>
      <p className="mt-2 text-muted">Pick a board, pieces and colours. Changes apply everywhere at once and are saved {HERE}; they are not synced across devices.</p>
      <div className="mt-6 grid items-start gap-5 lg:grid-cols-[minmax(0,26rem)_minmax(0,1fr)]">
        <div className="riya-card lg:sticky lg:top-4">
          <h2 className="type-wide text-xl">Preview</h2>
          <div className="mx-auto mt-4 max-w-[440px]"><Board id="settings-board" fen={DEFAULT_POSITION} orientation="white" /></div>
          <p className="mt-3 text-sm text-muted"><strong className="text-ink">{board.name}</strong> · {PIECE_SETS.find(s => s.id === prefs.pieces)?.name} pieces · {prefs.boardView === '3d' ? `3D ${MATERIALS_3D.find(m => m.id === prefs.material3d)?.name}` : '2D'}</p>
          <p className="mt-4 text-sm font-semibold">Board view</p>
          <div className="mt-2 grid grid-cols-2 gap-2">
            <button className="riya-button" aria-pressed={prefs.boardView === '2d'} onClick={() => setPreferences({ boardView: '2d' })}>2D</button>
            <button className="riya-button" aria-pressed={prefs.boardView === '3d'} onClick={() => setPreferences({ boardView: '3d' })}>3D</button>
          </div>
          {prefs.boardView === '3d' && <div className="mt-2 grid grid-cols-2 gap-2">
            <button className="riya-button" aria-pressed={prefs.boardTilt === 'low'} onClick={() => setPreferences({ boardTilt: 'low' })}>Table</button>
            <button className="riya-button" aria-pressed={prefs.boardTilt === 'high'} onClick={() => setPreferences({ boardTilt: 'high' })}>Overhead</button>
          </div>}
        </div>

        <div className="space-y-4">
          <div className="riya-card">
            <h2 className="type-wide text-xl">Board finish</h2>
            <p className="mt-1 text-sm text-muted">{BOARD_THEMES.length} finishes, some with wood, marble, stone, linen or felt tiles.</p>
            {GROUPS.map(g => (
              <div key={g} className="mt-4">
                <p className="riya-eyebrow">{g}</p>
                <div className="mt-2 grid grid-cols-3 gap-2 sm:grid-cols-5">
                  {BOARD_THEMES.filter(t => t.group === g).map(t => (
                    <button key={t.id} type="button" className="riya-gallery-item" aria-label={t.name} title={t.name} aria-pressed={board.id === t.id} onClick={() => setBoardTheme(t.id)}>
                      <ThemeSwatch theme={t} size="lg" /><span className="w-full truncate text-center">{t.name}</span>
                    </button>
                  ))}
                </div>
              </div>
            ))}
          </div>

          <div className="riya-card">
            <h2 className="type-wide text-xl">Pieces</h2>
            <p className="mt-1 text-sm text-muted">2D piece sets, all drawn for Riya.</p>
            <div className="mt-3 grid grid-cols-2 gap-2 sm:grid-cols-4">
              {PIECE_SETS.map(s => (
                <button key={s.id} type="button" className="riya-gallery-item" aria-pressed={prefs.pieces === s.id} onClick={() => setPreferences({ pieces: s.id })}>
                  <span className="grid grid-cols-4 overflow-hidden rounded-md" aria-hidden="true" style={{ background: board.light }}>
                    {['wK', 'wN', 'bQ', 'bP'].map((p, i) => <span key={p} className="block size-9" style={{ background: i % 2 ? board.dark : board.light }}>{s.pieces[p]()}</span>)}
                  </span>
                  <span>{s.name} <span className="font-normal text-muted">· {s.note}</span></span>
                </button>
              ))}
            </div>
            <p className="mt-4 text-sm font-semibold">3D material</p>
            <div className="mt-2 grid grid-cols-3 gap-2 sm:grid-cols-6">
              {MATERIALS_3D.map(m => (
                <button key={m.id} type="button" className="riya-gallery-item" aria-pressed={prefs.material3d === m.id} onClick={() => setPreferences({ material3d: m.id, boardView: '3d' })}>
                  <span aria-hidden="true" className="flex"><span className="size-6 rounded-full border border-black/20" style={{ background: `radial-gradient(circle at 35% 30%, #fff8, ${m.w} 60%)` }} /><span className="-ml-2 size-6 rounded-full border border-black/20" style={{ background: `radial-gradient(circle at 35% 30%, #fff6, ${m.b} 60%)` }} /></span>
                  <span className="text-center">{m.name}</span>
                </button>
              ))}
            </div>
          </div>

          <div className="riya-card">
            <h2 className="type-wide text-xl">Interface</h2>
            <p className="mt-3 text-sm font-semibold">Colour theme</p>
            <div className="mt-2 grid grid-cols-3 gap-2 sm:grid-cols-6">
              {ACCENTS.map(a => (
                <button key={a.id} type="button" className="riya-gallery-item" aria-pressed={accent === a.id} onClick={() => pickAccent(a.id)}>
                  <span aria-hidden="true" className="relative size-8 rounded-full border border-black/10" style={{ background: a.swatch[1] }}><span className="absolute inset-1.5 rounded-full" style={{ background: a.swatch[0] }} /></span>{a.name}
                </button>
              ))}
            </div>
            <p className="mt-4 text-sm font-semibold">Mode</p>
            <div className="mt-2 grid grid-cols-2 gap-2"><button className="riya-button" aria-pressed={!dark} onClick={() => theme(false)}>Light</button><button className="riya-button" aria-pressed={dark} onClick={() => theme(true)}>Dark</button></div>
            <p className="mt-4 text-sm font-semibold">Piece movement</p>
            <div className="mt-2 grid grid-cols-3 gap-2">
              {([['smooth', 'Smooth'], ['fast', 'Fast'], ['off', 'Instant']] as const).map(([v, l]) => <button key={v} className="riya-button" aria-pressed={prefs.animation === v} onClick={() => setPreferences({ animation: v })}>{l}</button>)}
            </div>
            <p className="mt-1 text-xs text-muted">Pieces glide on 2D and 3D boards. Your system&rsquo;s reduced-motion setting always turns animation off.</p>
          </div>

          <div className="riya-card">
            <h2 className="type-wide text-xl">Gameplay</h2>
            {toggles.map(item => (
              <label key={item.id} className="flex items-start gap-3 border-b border-line py-4 last:border-0">
                <span className="flex-1"><strong className="block text-sm">{item.title}</strong><span className="block text-xs text-muted">{item.desc}</span></span>
                <input id={item.id} type="checkbox" checked={item.value} onChange={e => item.change(e.target.checked)} className="mt-1 size-5 accent-[var(--brass)]" />
              </label>
            ))}
          </div>
          <div className="riya-card">
            <h2 className="type-wide">Reset preferences</h2>
            <p className="mt-2 text-sm text-muted">Restore gameplay and appearance defaults and sound. This does not delete saved games, puzzle progress or event records.</p>
            <button className="riya-button mt-3" onClick={() => { setPreferences(DEFAULT_PREFERENCES); setMuted(false); setBoardTheme('dusk'); pickAccent('orchid'); }}>Restore defaults</button>
          </div>
        </div>
      </div>
    </section>
  );
}
