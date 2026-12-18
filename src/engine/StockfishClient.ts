// A small UCI client for Stockfish. In the browser the engine runs as a separate
// program inside a Web Worker (public/engine, GPL v3); we only exchange UCI text
// lines with it. The transport is pluggable so the same client can be driven by
// the Node build of the engine in tests.

import { publicAsset } from "../lib/sitePaths";

/** Single-threaded build: runs everywhere, no special page setup. */
export const ENGINE_SCRIPT_URL = publicAsset("/engine/stockfish-19-lite-single.js");
/** Multi-threaded build of the same engine: needs a cross-origin isolated page (SharedArrayBuffer). */
export const THREADED_ENGINE_SCRIPT_URL = publicAsset("/engine/stockfish-19-lite.js");

export interface EngineTransport {
  send(command: string): void;
  onLine(listener: (line: string) => void): void;
  onError(listener: (message: string) => void): void;
  terminate(): void;
  /** Which build is running, for diagnostics and fallback. */
  flavor?: "single" | "threaded";
  /** UCI commands sent once after the handshake (e.g. Threads and Hash). */
  setup?: string[];
  /** Search threads the build was asked to use. */
  threads?: number;
}

export interface EngineFlavor {
  url: string;
  flavor: "single" | "threaded";
  threads: number;
  hashMb: number;
}

let threadedFailed = false;

// A multi-threaded build that broke once on this device is skipped on later visits
// too, for a week, so a page reload doesn't run into the same stall again.
const THREADED_FAILED_KEY = "riya-engine-threaded-failed";
const THREADED_RETRY_MS = 7 * 24 * 60 * 60 * 1000;

function deviceStorage(): Storage | null {
  try { return (globalThis as typeof globalThis & { localStorage?: Storage }).localStorage ?? null; } catch { return null; }
}

function threadedFailedOnThisDevice(): boolean {
  try {
    const at = Number(deviceStorage()?.getItem(THREADED_FAILED_KEY));
    return Number.isFinite(at) && at > 0 && Date.now() - at < THREADED_RETRY_MS;
  } catch { return false; }
}

/** Called when the multi-threaded build fails or stalls; later engines, also after a reload, use the single-threaded one. */
export function markThreadedEngineUnavailable(): void {
  threadedFailed = true;
  try { deviceStorage()?.setItem(THREADED_FAILED_KEY, String(Date.now())); } catch { /* storage is optional */ }
}

/**
 * Chooses the engine build for this page. The multi-threaded build is used when
 * the page is cross-origin isolated (the site's service worker adds the headers
 * GitHub Pages can't), the device has cores to spare, and it hasn't failed before.
 * One core is left for the page itself so the board stays responsive.
 */
export function chooseEngineFlavor(env: { isolated?: boolean; cores?: number; memoryGb?: number; singleThreaded?: boolean } = {}): EngineFlavor {
  const g = globalThis as typeof globalThis & { crossOriginIsolated?: boolean; navigator?: Navigator & { deviceMemory?: number } };
  const isolated = env.isolated ?? (g.crossOriginIsolated === true && typeof SharedArrayBuffer !== "undefined");
  const cores = env.cores ?? g.navigator?.hardwareConcurrency ?? 1;
  const memoryGb = env.memoryGb ?? g.navigator?.deviceMemory;
  const threads = Math.max(1, Math.min(cores - 1, 8));
  if (env.singleThreaded || !isolated || threadedFailed || threads < 2 || (env.isolated === undefined && threadedFailedOnThisDevice())) return { url: ENGINE_SCRIPT_URL, flavor: "single", threads: 1, hashMb: 16 };
  // Hash sized to the device. Only some browsers report deviceMemory (in GB); when
  // it's unknown (e.g. Safari) the smaller table is used to stay clear of memory limits.
  return { url: THREADED_ENGINE_SCRIPT_URL, flavor: "threaded", threads, hashMb: memoryGb !== undefined && memoryGb >= 4 ? 64 : 32 };
}

export interface UciOption {
  type: string;
  default?: string;
  min?: number;
  max?: number;
}

export interface PvLine {
  multipv: number;
  depth: number;
  /** Centipawns from the side to move's point of view (null when a mate score). */
  cp: number | null;
  /** Moves to mate; positive = side to move mates. */
  mate: number | null;
  pv: string[];
}

export interface SearchRequest {
  /** Starting position FEN plus the UCI moves played since (keeps repetition history). */
  fen: string;
  moves: string[];
  options?: Record<string, string | number | boolean>;
  go: { depth?: number; movetime?: number; nodes?: number };
  /** Called with the current lines while the search deepens (at most about every 100 ms). */
  onInfo?: (lines: PvLine[]) => void;
  /** Deadline for this search once it starts, in ms (defaults to the client's search timeout). */
  timeoutMs?: number;
}

export interface SearchResult {
  bestmove: string | null;
  lines: PvLine[];
  cancelled: boolean;
}

export function workerTransport(choice: EngineFlavor = chooseEngineFlavor()): EngineTransport {
  const worker = new Worker(choice.url);
  return {
    flavor: choice.flavor,
    threads: choice.threads,
    setup: choice.flavor === "threaded"
      ? [`setoption name Threads value ${choice.threads}`, `setoption name Hash value ${choice.hashMb}`]
      : [],
    send: (command) => worker.postMessage(command),
    onLine: (listener) => {
      worker.addEventListener("message", (e: MessageEvent) => {
        // The build also posts non-string progress objects while loading; skip those.
        if (typeof e.data === "string") e.data.split("\n").forEach((l) => l && listener(l));
      });
    },
    onError: (listener) => {
      worker.addEventListener("error", (e: ErrorEvent) => listener(e.message || "Engine worker failed to start"));
    },
    terminate: () => worker.terminate(),
  };
}

export function parseInfo(line: string): PvLine | null {
  if (!line.startsWith("info ") || !line.includes(" pv ")) return null;
  if (line.includes(" lowerbound") || line.includes(" upperbound")) return null;
  const t = line.trim().split(/\s+/);
  const at = (key: string) => t.indexOf(key);
  const num = (key: string) => {
    const i = at(key);
    return i >= 0 ? Number(t[i + 1]) : NaN;
  };
  const depth = num("depth");
  const multipv = num("multipv");
  const s = at("score");
  if (s < 0 || Number.isNaN(depth)) return null;
  const kind = t[s + 1];
  const value = Number(t[s + 2]);
  const pv = t.slice(at("pv") + 1);
  return {
    multipv: Number.isNaN(multipv) ? 1 : multipv,
    depth,
    cp: kind === "cp" ? value : null,
    mate: kind === "mate" ? value : null,
    pv,
  };
}

// ---- deadlines that survive a sleeping phone or a background tab ----
//
// When a phone locks or the tab goes to the background, the browser can freeze
// the page and the engine worker together. On return, an overdue timer may run
// before the worker gets the chance to answer, which used to kill the engine
// with a false "timed out". A deadline therefore never expires while the page is
// hidden, within a short grace period after it becomes visible again, or when the
// timer itself fires far later than scheduled (the event loop was suspended).

const RESUME_GRACE_MS = 5_000;
const LATE_TIMER_MS = 1_500;
let resumedAt = -Infinity;
let watchingVisibility = false;

function watchVisibility() {
  if (watchingVisibility || typeof document === "undefined" || typeof window === "undefined") return;
  watchingVisibility = true;
  const mark = () => { if (!document.hidden) resumedAt = Date.now(); };
  document.addEventListener("visibilitychange", mark);
  document.addEventListener("resume", mark);
  window.addEventListener("pageshow", mark);
  window.addEventListener("focus", mark);
}

function pageWasPaused(): boolean {
  if (typeof document === "undefined") return false;
  return document.hidden || Date.now() - resumedAt < RESUME_GRACE_MS;
}

/** setTimeout that waits while the page is hidden or has just been resumed. Returns a cancel function. */
export function pageAwareTimeout(ms: number, onExpire: () => void): () => void {
  watchVisibility();
  let timer: ReturnType<typeof setTimeout>;
  const arm = (delay: number) => {
    const armedAt = Date.now();
    timer = setTimeout(() => {
      const late = Date.now() - armedAt - delay > LATE_TIMER_MS;
      if (late || pageWasPaused()) arm(RESUME_GRACE_MS);
      else onExpire();
    }, delay);
  };
  arm(ms);
  return () => clearTimeout(timer);
}

export class StockfishClient {
  private transport: EngineTransport | null = null;
  private listeners = new Set<(line: string) => void>();
  private pending = new Set<(error: Error) => void>();
  private readyPromise: Promise<void> | null = null;
  private ready = false;
  private searching = false;
  private queue: Promise<unknown> = Promise.resolve();
  private epoch = 0;
  readonly options = new Map<string, UciOption>();
  /** The build that answered the handshake ("single" until one has). */
  flavor: "single" | "threaded" = "single";
  /** Search threads in use once loaded. */
  threads = 1;

  constructor(
    private readonly createTransport: () => EngineTransport = () => workerTransport(),
    private readonly timeouts = { ready: 10_000, search: 30_000 },
  ) {}

  get isLoaded(): boolean { return this.ready; }

  /** One UCI handshake per worker, including concurrent callers. */
  init(timeoutMs = 20_000): Promise<void> {
    if (this.readyPromise) return this.readyPromise;
    if (typeof WebAssembly === "undefined") return Promise.reject(new Error("WebAssembly is unavailable."));
    let transport: EngineTransport;
    try { transport = this.createTransport(); }
    catch (err) { return Promise.reject(err); }
    this.transport = transport;
    transport.onLine((line) => {
      if (this.transport === transport) this.listeners.forEach((l) => l(line.trim()));
    });
    transport.onError((message) => this.fail(transport, new Error(message)));
    const promise = this.exchange<void>(transport, "engine initialization", timeoutMs, (line, done) => {
      if (line.startsWith("option name ")) this.recordOption(line);
      if (line === "uciok") {
        for (const command of transport.setup ?? []) transport.send(command);
        transport.send("isready");
      }
      if (line === "readyok") done(undefined);
    }, () => transport.send("uci")).then(() => {
      if (this.transport !== transport) throw new Error("Engine was replaced.");
      this.ready = true;
      this.flavor = transport.flavor ?? "single";
      this.threads = transport.threads ?? 1;
    }).catch((err: unknown) => {
      // fail() also retires a multi-threaded build that can't start (memory,
      // browser limits); the next attempt uses the single-threaded build.
      this.fail(transport, asError(err));
      if (this.readyPromise === promise && !this.transport) this.readyPromise = null;
      throw err;
    });
    this.readyPromise = promise;
    return promise;
  }

  clampOption(name: string, value: number): number {
    const o = this.options.get(name);
    return Math.min(o?.max ?? value, Math.max(o?.min ?? value, value));
  }

  newGame(): Promise<void> {
    const epoch = this.epoch;
    return this.enqueue(async () => {
      if (epoch !== this.epoch) throw new Error("New game cancelled.");
      await this.init();
      if (epoch !== this.epoch) throw new Error("New game cancelled.");
      const transport = this.requireTransport();
      transport.send("ucinewgame");
      await this.isReady(transport);
    });
  }

  search(req: SearchRequest): Promise<SearchResult> {
    const epoch = this.epoch;
    const cancelled = (): SearchResult => ({ bestmove: null, lines: [], cancelled: true });
    return this.enqueue(async () => {
      if (epoch !== this.epoch) return cancelled();
      await this.init();
      if (epoch !== this.epoch) return cancelled();
      const transport = this.requireTransport();
      try {
        for (const [name, value] of Object.entries(req.options ?? {})) {
          transport.send(`setoption name ${name} value ${value}`);
        }
        await this.isReady(transport);
        if (epoch !== this.epoch) return cancelled();
        const position = `position fen ${req.fen}${req.moves.length ? ` moves ${req.moves.join(" ")}` : ""}`;
        // A missing or broken limit (NaN, Infinity) would crash or hang the engine, so it's left out;
        // with no usable limit at all the search gets one second.
        const go = Object.entries(req.go).filter(([, v]) => typeof v === "number" && Number.isFinite(v))
          .map(([k, v]) => `${k} ${Math.max(1, Math.round(v as number))}`).join(" ") || "movetime 1000";
        const lines = new Map<number, PvLine>();
        let lastInfo = 0;
        this.searching = true;
        const timeoutMs = req.timeoutMs !== undefined && Number.isFinite(req.timeoutMs) && req.timeoutMs > 0 ? req.timeoutMs : this.timeouts.search;
        return await this.exchange<SearchResult>(transport, "engine search", timeoutMs, (line, done) => {
          const info = parseInfo(line);
          if (info) {
            lines.set(info.multipv, info);
            const t = Date.now();
            if (req.onInfo && epoch === this.epoch && t - lastInfo >= 100 && info.multipv === lines.size) {
              lastInfo = t;
              try { req.onInfo([...lines.values()].sort((a, b) => a.multipv - b.multipv)); } catch { /* listener errors never stop a search */ }
            }
          }
          else if (line.startsWith("bestmove")) {
            const move = line.split(/\s+/)[1];
            done({ bestmove: move && move !== "(none)" && move !== "0000" ? move : null,
              lines: [...lines.values()].sort((a, b) => a.multipv - b.multipv), cancelled: epoch !== this.epoch });
          }
        }, () => { transport.send(position); transport.send(`go ${go}`); });
      } catch (err) {
        this.fail(transport, asError(err));
        throw err;
      } finally { if (this.transport === transport) this.searching = false; }
    });
  }

  /** Cancel active searches, then wait for their bestmove before the next search. */
  cancelAll(): void {
    this.epoch++;
    const transport = this.transport;
    if (transport && this.searching) {
      try { transport.send("stop"); } catch (err) { this.fail(transport, asError(err)); }
    }
  }

  terminate(): void {
    this.epoch++;
    if (this.transport) this.fail(this.transport, new Error("The engine was shut down."), false);
  }

  /** Replaces the worker with a fresh one and waits for its handshake. Pending searches are cancelled. */
  restart(timeoutMs?: number): Promise<void> {
    this.terminate();
    return this.init(timeoutMs);
  }

  /** `broken` is false for a deliberate shutdown; a broken multi-threaded engine isn't used again. */
  private fail(transport: EngineTransport, error: Error, broken = true): void {
    if (this.transport !== transport) return;
    if (broken && transport.flavor === "threaded") markThreadedEngineUnavailable();
    this.transport = null;
    this.ready = false;
    this.searching = false;
    this.readyPromise = null;
    this.options.clear();
    for (const reject of [...this.pending]) reject(error);
    this.listeners.clear();
    try { transport.terminate(); } catch { /* already stopped */ }
  }

  private requireTransport(): EngineTransport {
    if (!this.transport) throw new Error("Engine is not running.");
    return this.transport;
  }

  private enqueue<T>(task: () => Promise<T>): Promise<T> {
    const run = this.queue.then(task, task);
    this.queue = run.catch(() => undefined);
    return run;
  }

  private isReady(transport: EngineTransport): Promise<void> {
    return this.exchange<void>(transport, "engine readiness", this.timeouts.ready,
      (line, done) => { if (line === "readyok") done(undefined); }, () => transport.send("isready"))
      .catch((err: unknown) => { this.fail(transport, asError(err)); throw err; });
  }

  /** Every wait has a deadline and is rejected on transport failure or shutdown. */
  private exchange<T>(transport: EngineTransport, label: string, timeoutMs: number,
    handle: (line: string, done: (value: T) => void) => void, start: () => void): Promise<T> {
    return new Promise<T>((resolve, reject) => {
      if (this.transport !== transport) { reject(new Error("Engine was replaced.")); return; }
      let settled = false;
      const cleanup = () => { cancelTimer(); this.listeners.delete(listener); this.pending.delete(fail); };
      const done = (value: T) => { if (!settled) { settled = true; cleanup(); resolve(value); } };
      const fail = (err: Error) => { if (!settled) { settled = true; cleanup(); reject(err); } };
      const listener = (line: string) => {
        try {
          if (line.startsWith("error ")) fail(new Error(line.slice(6)));
          else handle(line, done);
        } catch (err) { fail(asError(err)); }
      };
      const cancelTimer = pageAwareTimeout(timeoutMs, () => fail(new Error(`${label} timed out.`)));
      this.listeners.add(listener);
      this.pending.add(fail);
      try { start(); } catch (err) { fail(asError(err)); }
    });
  }

  private recordOption(line: string) {
    const m = line.match(/^option name (.+?) type (\S+)(.*)$/);
    if (!m) return;
    const rest = m[3];
    const get = (k: string) => rest.match(new RegExp(`\\b${k} (\\S+)`))?.[1];
    this.options.set(m[1], { type: m[2], default: get("default"),
      min: get("min") !== undefined ? Number(get("min")) : undefined,
      max: get("max") !== undefined ? Number(get("max")) : undefined });
  }
}

function asError(value: unknown): Error {
  return value instanceof Error ? value : new Error(String(value));
}
