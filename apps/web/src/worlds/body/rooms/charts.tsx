import { formatDate } from "../api";

export const num = (v: number) => v.toLocaleString("it-IT", { maximumFractionDigits: 1 });

/** 3–6 round ticks covering [min, max]. Load and measurement axes do not start at zero: the exact values are always in a table or tooltip. */
export function niceTicks(min: number, max: number) {
  if (!Number.isFinite(min) || !Number.isFinite(max)) return [0, 1];
  if (min === max) { min -= Math.max(1, Math.abs(min) * 0.1); max += Math.max(1, Math.abs(max) * 0.1); }
  const raw = (max - min) / 4; const mag = 10 ** Math.floor(Math.log10(raw));
  const step = [1, 2, 2.5, 5, 10].map((m) => m * mag).find((s) => s >= raw) ?? 10 * mag;
  const out: number[] = [];
  for (let t = Math.floor(min / step) * step; t <= max + step * 0.001; t += step) out.push(Math.round(t * 100) / 100);
  if (out[out.length - 1]! < max) out.push(Math.round((out[out.length - 1]! + step) * 100) / 100);
  return out;
}

/** Units across the chart: fewer on a phone, so that its labels stay readable when the drawing shrinks. */
export const chartWidth = () => (window.matchMedia("(max-width: 720px)").matches ? 430 : 900);

export interface ChartSeries {
  key: string;
  className: string;
  /** One value per date (null = not recorded: the line skips it, nothing is drawn as zero). */
  values: (number | null)[];
  hollow?: boolean;
  title: (index: number, value: number) => string;
}

/**
 * Sprint 07 · single-axis line chart on a time scale (dates placed by day, so gaps stay visible).
 * Recessive grid, unit on the axis, a native tooltip on every point; identity is never colour alone (legend + dash).
 */
export function LineChart({ dates, series, unit, label, height = 260, width: w = 900 }: { dates: string[]; series: ChartSeries[]; unit: string; label: string; height?: number; width?: number }) {
  const all = series.flatMap((s) => s.values.filter((v): v is number => v !== null));
  const ticks = niceTicks(Math.min(...all, Infinity), Math.max(...all, -Infinity));
  const lo = ticks[0] ?? 0; const hi = ticks[ticks.length - 1] ?? 1;
  const left = 48; const right = 30; const top = 24; const bottom = 28;
  const times = dates.map((d) => new Date(`${d.slice(0, 10)}T12:00:00`).getTime());
  const t0 = Math.min(...times); const t1 = Math.max(...times);
  const x = (i: number) => (t1 === t0 ? (left + w - right) / 2 : left + ((times[i]! - t0) / (t1 - t0)) * (w - left - right));
  const y = (v: number) => top + (1 - (v - lo) / (hi - lo || 1)) * (height - top - bottom);
  const dateTicks = dates.length <= 4 ? dates.map((_, i) => i) : [0, Math.floor((dates.length - 1) / 2), dates.length - 1];
  return (
    <svg className="line-chart" viewBox={`0 0 ${w} ${height}`} role="img" aria-label={label}>
      <g className="line-chart__grid" aria-hidden="true">
        {ticks.map((t) => <g key={t}><line x1={left} x2={w - right} y1={y(t)} y2={y(t)} /><text x={left - 6} y={y(t) + 4}>{num(t)}</text></g>)}
        <text x={left - 6} y={12} className="line-chart__unit">{unit}</text>
        {dateTicks.map((i) => <text key={i} className="line-chart__date" x={x(i)} y={height - 8}>{formatDate(dates[i]).replace(/ \d{4}$/u, "")}</text>)}
      </g>
      {series.map((s) => (
        <g key={s.key} className={s.className}>
          <polyline points={s.values.map((v, i) => (v === null ? null : `${x(i)},${y(v)}`)).filter(Boolean).join(" ")} />
          {s.values.map((v, i) => v !== null && <circle key={i} className={s.hollow ? "is-hollow" : undefined} cx={x(i)} cy={y(v)} r={s.hollow ? 4 : 5}><title>{s.title(i, v)}</title></circle>)}
        </g>
      ))}
    </svg>
  );
}
