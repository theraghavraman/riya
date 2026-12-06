/** Puzzle rating over time as a plain SVG line (no chart library needed). */
export function RatingChart({ points }: { points: number[] }) {
  if (points.length < 2) {
    return <p className="text-sm text-muted">Solve a few rated puzzles to see your rating graph.</p>;
  }
  const W = 640;
  const H = 180;
  const PAD = { l: 44, r: 10, t: 12, b: 20 };
  const lo = Math.floor((Math.min(...points) - 20) / 50) * 50;
  const hi = Math.ceil((Math.max(...points) + 20) / 50) * 50;
  const x = (i: number) => PAD.l + (i / (points.length - 1)) * (W - PAD.l - PAD.r);
  const y = (r: number) => PAD.t + (1 - (r - lo) / (hi - lo || 1)) * (H - PAD.t - PAD.b);
  const step = Math.max(50, Math.ceil((hi - lo) / 4 / 50) * 50);
  const ticks: number[] = [];
  for (let t = lo; t <= hi; t += step) ticks.push(t);
  const path = points.map((r, i) => `${i ? "L" : "M"}${x(i).toFixed(1)},${y(r).toFixed(1)}`).join(" ");

  return (
    <div className="overflow-x-auto">
      <svg viewBox={`0 0 ${W} ${H}`} className="w-full min-w-[22rem]" role="img" aria-label={`Puzzle rating over your last ${points.length} rated puzzles, from ${Math.round(points[0])} to ${Math.round(points.at(-1)!)}`}>
        {ticks.map((t) => (
          <g key={t}>
            <line x1={PAD.l} x2={W - PAD.r} y1={y(t)} y2={y(t)} stroke="var(--line)" strokeWidth="1" />
            <text x={PAD.l - 8} y={y(t) + 4} textAnchor="end" fontSize="11" fill="var(--muted)">
              {t}
            </text>
          </g>
        ))}
        <path d={path} fill="none" stroke="var(--brass)" strokeWidth="2.5" strokeLinejoin="round" strokeLinecap="round" />
        <circle cx={x(points.length - 1)} cy={y(points.at(-1)!)} r="4" fill="var(--brass)" />
        <text x={PAD.l} y={H - 4} fontSize="11" fill="var(--muted)">
          oldest
        </text>
        <text x={W - PAD.r} y={H - 4} fontSize="11" fill="var(--muted)" textAnchor="end">
          latest
        </text>
      </svg>
    </div>
  );
}
