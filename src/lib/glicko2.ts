// Glicko-2 (Mark Glickman, "Example of the Glicko-2 system", 2012).
// Used for puzzle ratings now and for game ratings in Phase 3.

export interface GlickoRating {
  rating: number;
  rd: number;
  volatility: number;
}

export interface GlickoResult {
  opponent: { rating: number; rd: number };
  /** 1 = win, 0.5 = draw, 0 = loss */
  score: number;
}

export const DEFAULT_RATING: GlickoRating = { rating: 1500, rd: 350, volatility: 0.06 };

const SCALE = 173.7178;
const EPSILON = 0.000001;

export interface GlickoOptions {
  /** System constant: how much volatility may change. 0.3–1.2; lower is steadier. */
  tau?: number;
  minRd?: number;
  maxRd?: number;
}

const g = (phi: number) => 1 / Math.sqrt(1 + (3 * phi * phi) / (Math.PI * Math.PI));
const expected = (mu: number, muJ: number, phiJ: number) => 1 / (1 + Math.exp(-g(phiJ) * (mu - muJ)));

/** Rates one rating period. With no results only the deviation grows. */
export function glicko2(player: GlickoRating, results: GlickoResult[], options: GlickoOptions = {}): GlickoRating {
  const { tau = 0.5, minRd = 45, maxRd = 350 } = options;
  const mu = (player.rating - 1500) / SCALE;
  const phi = player.rd / SCALE;
  const sigma = player.volatility;

  if (results.length === 0) {
    const phiStar = Math.sqrt(phi * phi + sigma * sigma);
    return { ...player, rd: clamp(phiStar * SCALE, minRd, maxRd) };
  }

  let vInv = 0;
  let deltaSum = 0;
  for (const r of results) {
    const muJ = (r.opponent.rating - 1500) / SCALE;
    const phiJ = r.opponent.rd / SCALE;
    const e = expected(mu, muJ, phiJ);
    const gj = g(phiJ);
    vInv += gj * gj * e * (1 - e);
    deltaSum += gj * (r.score - e);
  }
  const v = 1 / vInv;
  const delta = v * deltaSum;

  // New volatility via the Illinois algorithm (step 5 of the paper).
  const a = Math.log(sigma * sigma);
  const f = (x: number) => {
    const ex = Math.exp(x);
    const d = phi * phi + v + ex;
    return (ex * (delta * delta - phi * phi - v - ex)) / (2 * d * d) - (x - a) / (tau * tau);
  };
  let A = a;
  let B: number;
  if (delta * delta > phi * phi + v) {
    B = Math.log(delta * delta - phi * phi - v);
  } else {
    let k = 1;
    while (f(a - k * tau) < 0) k++;
    B = a - k * tau;
  }
  let fA = f(A);
  let fB = f(B);
  for (let i = 0; i < 100 && Math.abs(B - A) > EPSILON; i++) {
    const C = A + ((A - B) * fA) / (fB - fA);
    const fC = f(C);
    if (fC * fB <= 0) {
      A = B;
      fA = fB;
    } else {
      fA /= 2;
    }
    B = C;
    fB = fC;
  }
  const sigmaNew = Math.exp(A / 2);

  const phiStar = Math.sqrt(phi * phi + sigmaNew * sigmaNew);
  const phiNew = 1 / Math.sqrt(1 / (phiStar * phiStar) + 1 / v);
  const muNew = mu + phiNew * phiNew * deltaSum;

  return {
    rating: muNew * SCALE + 1500,
    rd: clamp(phiNew * SCALE, minRd, maxRd),
    volatility: sigmaNew,
  };
}

/** A rating is provisional until its deviation has come down. */
export const isProvisional = (rd: number) => rd > 110;

function clamp(x: number, lo: number, hi: number) {
  return Math.min(hi, Math.max(lo, x));
}
