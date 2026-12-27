/* VCS · M4 — lightweight SVG charts in the Teal & Emerald system.
   Categorical slots (validated light-mode, adjacent pairs): teal #0D9488, blue #257DE0, amber #F2A600 (relief: labels + table view), violet #6A4CE2.
   One y-axis per plot; different-scale measures are small multiples. Every chart has a legend (≥2 series), hover tooltip and a table view. */
import { useEffect, useRef, useState, type ReactNode } from 'react';
import { Icon } from '@/components/icons';
import { cx, focusRing } from '@/components/ui';

export const SERIES = ['#0D9488', '#257DE0', '#F2A600', '#6A4CE2'];
const nice = (max: number) => { if (!Number.isFinite(max) || max <= 0) return 1; const p = Math.pow(10, Math.floor(Math.log10(max || 1))); const n = max / p; return (n <= 1 ? 1 : n <= 2 ? 2 : n <= 2.5 ? 2.5 : n <= 5 ? 5 : 10) * p; };
/** Measures the container so the SVG uses real pixels (text stays 11px at any width). */
function useWidth(fallback = 600) {
  const ref = useRef<HTMLDivElement>(null);
  const [w, setW] = useState(fallback);
  useEffect(() => { const el = ref.current; if (!el) return; const ro = new ResizeObserver(([e]) => setW(Math.max(220, Math.round(e.contentRect.width)))); ro.observe(el); return () => ro.disconnect(); }, []);
  return [ref, w] as const;
}
const fmt = (v: number) => (v >= 10000 ? `${(v / 1000).toFixed(0)}k` : v >= 1000 ? `${(v / 1000).toFixed(1)}k` : String(v));

export function ChartCard({ title, subtitle, controls, legend, table, children, className }: { title: string; subtitle?: string; controls?: ReactNode; legend?: { name: string; color: string }[]; table: { head: string[]; rows: (string | number)[][] }; children: ReactNode; className?: string }) {
  const [asTable, setAsTable] = useState(false);
  return (
    <section className={cx('flex min-w-0 flex-col rounded-card border border-line bg-surface p-5 shadow-card', className)}>
      <header className="flex flex-wrap items-start justify-between gap-2">
        <div className="min-w-0"><h2 className="text-h3 font-semibold">{title}</h2>{subtitle && <p className="text-[12px] text-ink-3">{subtitle}</p>}</div>
        <div className="flex min-w-0 max-w-full flex-wrap items-center gap-2">{controls}
          <button onClick={() => setAsTable(!asTable)} aria-pressed={asTable} className={cx('inline-flex h-8 items-center gap-1.5 rounded-control border border-line px-2.5 text-[12px] font-medium text-ink-2 hover:bg-surface-2 cursor-pointer', focusRing)}><Icon name={asTable ? 'chart' : 'list'} size={14} />{asTable ? 'Chart' : 'Table'}</button>
        </div>
      </header>
      {legend && legend.length > 1 && !asTable && (
        <ul className="mt-3 flex flex-wrap gap-x-4 gap-y-1" aria-label="Legend">{legend.map((l) => <li key={l.name} className="flex items-center gap-1.5 text-[12px] text-ink-2"><span className="h-2.5 w-2.5 rounded-sm" style={{ background: l.color }} />{l.name}</li>)}</ul>
      )}
      <div className="mt-3 min-w-0 flex-1">
        {asTable ? (
          <div className="relative overflow-x-auto"><table className="w-full text-[13px]"><thead><tr className="border-b border-line">{table.head.map((h, i) => <th key={h} scope="col" className={cx('py-2 font-semibold text-ink-3', i ? 'text-end' : 'text-start')}>{h}</th>)}</tr></thead>
            <tbody>{table.rows.map((r) => <tr key={String(r[0])} className="border-b border-line/60 last:border-0">{r.map((c, i) => <td key={i} className={cx('py-1.5 tabular', i ? 'text-end' : 'text-start text-ink-2')}>{typeof c === 'number' ? c.toLocaleString() : c}</td>)}</tr>)}</tbody></table></div>
        ) : children}
      </div>
    </section>
  );
}

/** Line chart; pass several `panels` to get small multiples sharing the x-axis and crosshair. */
export function LineMultiples({ labels, panels, height = 120, format }: { labels: string[]; panels: { name: string; color: string; values: number[] }[]; height?: number; /** Optional value formatter for tooltips (e.g. currency). */ format?: (v: number) => string }) {
  const [hover, setHover] = useState<number | null>(null);
  const [ref, W] = useWidth();
  const padL = 40, padR = 12, padT = 8, padB = 6;
  const x = (i: number) => padL + (i * (W - padL - padR)) / (labels.length - 1);
  const every = Math.max(1, Math.ceil((labels.length * 44) / (W - padL)));
  return (
    <div ref={ref} className="relative" onMouseLeave={() => setHover(null)}>
      {panels.map((p, pi) => {
        const max = nice(Math.max(...p.values) * 1.1), H = height;
        const y = (v: number) => padT + (1 - v / max) * (H - padT - padB);
        const ticks = [0, max / 2, max];
        const d = p.values.map((v, i) => `${i ? 'L' : 'M'}${x(i)},${y(v)}`).join(' ');
        return (
          <div key={p.name} className={cx(pi > 0 && 'mt-2')}>
            <p className="mb-0.5 flex items-center gap-1.5 text-[12px] font-medium text-ink-2"><span className="h-0.5 w-3 rounded" style={{ background: p.color }} />{p.name}</p>
            <svg viewBox={`0 0 ${W} ${H}`} width={W} height={H} className="block max-w-full overflow-visible" role="img" aria-label={`${p.name}: ${labels.map((l, i) => `${l} ${p.values[i]}`).join(', ')}`}>
              {ticks.map((t) => <g key={t}><line x1={padL} x2={W - padR} y1={y(t)} y2={y(t)} stroke="#E2E8F0" strokeDasharray={t ? '3 3' : undefined} /><text x={padL - 6} y={y(t) + 4} textAnchor="end" fontSize="11" fill="#64748B">{fmt(t)}</text></g>)}
              <path d={`${d} L${x(p.values.length - 1)},${y(0)} L${x(0)},${y(0)} Z`} fill={p.color} opacity="0.08" />
              <path d={d} fill="none" stroke={p.color} strokeWidth="2" strokeLinejoin="round" strokeLinecap="round" vectorEffect="non-scaling-stroke" />
              {hover != null && <><line x1={x(hover)} x2={x(hover)} y1={padT} y2={H - padB} stroke="#94A3B8" strokeWidth="1" /><circle cx={x(hover)} cy={y(p.values[hover])} r="4.5" fill={p.color} stroke="#fff" strokeWidth="2" /></>}
              {labels.map((_, i) => { const half = (W - padL - padR) / (labels.length - 1) / 2; const x0 = Math.max(0, x(i) - half); const x1 = Math.min(W, x(i) + half); /* hit areas stay inside the chart, so they never widen the page */ return <rect key={i} x={x0} y={0} width={Math.max(0, x1 - x0)} height={H} fill="transparent" onMouseEnter={() => setHover(i)} />; })}
            </svg>
          </div>
        );
      })}
      <svg viewBox={`0 0 ${W} 18`} width={W} height={18} className="block max-w-full" aria-hidden="true">{labels.map((l, i) => i % every === 0 && <text key={l} x={x(i)} y="13" textAnchor="middle" fontSize="11" fill="#64748B">{l}</text>)}</svg>
      {hover != null && (
        <div className="pointer-events-none absolute top-6 z-10 rounded-control border border-line bg-surface px-3 py-2 text-[12px] shadow-pop" style={{ insetInlineStart: `min(calc(${(x(hover) / W) * 100}% + 10px), calc(100% - 170px))` }}>
          <p className="font-semibold text-ink">{labels[hover]}</p>
          {panels.map((p) => <p key={p.name} className="flex items-center gap-1.5 text-ink-2"><span className="h-2 w-2 rounded-sm" style={{ background: p.color }} />{p.name}: <b className="font-semibold text-ink tabular">{format ? format(p.values[hover]) : p.values[hover].toLocaleString()}</b></p>)}
        </div>
      )}
    </div>
  );
}

/** Grouped vertical bars (one shared axis), 2px surface gap between adjacent bars, rounded data-end. */
export function GroupedBars({ labels, series, height = 150, unit, format }: { labels: string[]; series: { name: string; color: string; values: number[] }[]; height?: number; unit?: string; format?: (v: number) => string }) {
  const [hover, setHover] = useState<number | null>(null);
  const [ref, W] = useWidth();
  const padL = 34, padR = 8, padT = 10, padB = 20, H = height;
  const max = nice(Math.max(...series.flatMap((s) => s.values)) * 1.1);
  const y = (v: number) => padT + (1 - v / max) * (H - padT - padB);
  const gw = (W - padL - padR) / labels.length, bw = Math.min(22, (gw * 0.62) / series.length);
  return (
    <div ref={ref} className="relative" onMouseLeave={() => setHover(null)}>
      <svg viewBox={`0 0 ${W} ${H}`} width={W} height={H} className="block max-w-full" role="img" aria-label={series.map((s) => `${s.name}: ${s.values.join(', ')}`).join('; ')}>
        {[0, max / 2, max].map((t) => <g key={t}><line x1={padL} x2={W - padR} y1={y(t)} y2={y(t)} stroke="#E2E8F0" strokeDasharray={t ? '3 3' : undefined} /><text x={padL - 6} y={y(t) + 4} textAnchor="end" fontSize="11" fill="#64748B">{fmt(t)}</text></g>)}
        {labels.map((l, i) => {
          const gx = padL + i * gw + (gw - bw * series.length - 2 * (series.length - 1)) / 2;
          return (
            <g key={l} onMouseEnter={() => setHover(i)}>
              <rect x={padL + i * gw} y={0} width={gw} height={H} fill={hover === i ? '#F1F5F9' : 'transparent'} />
              {series.map((s, si) => { const h = y(0) - y(s.values[i]); const bx = gx + si * (bw + 2); return <path key={s.name} d={`M${bx},${y(0)} V${y(0) - Math.max(0, h - 3)} q0,-3 3,-3 h${bw - 6} q3,0 3,3 V${y(0)} Z`} fill={s.color} />; })}
              <text x={padL + i * gw + gw / 2} y={H - 5} textAnchor="middle" fontSize="11" fill="#64748B">{l}</text>
            </g>
          );
        })}
      </svg>
      {hover != null && (
        <div className="pointer-events-none absolute top-0 z-10 rounded-control border border-line bg-surface px-3 py-2 text-[12px] shadow-pop" style={{ insetInlineStart: `min(calc(${((padL + (hover + 1) * gw) / W) * 100}% + 4px), calc(100% - 170px))` }}>
          <p className="font-semibold">{labels[hover]}</p>
          {series.map((s) => <p key={s.name} className="flex items-center gap-1.5 text-ink-2"><span className="h-2 w-2 rounded-sm" style={{ background: s.color }} />{s.name}: <b className="font-semibold text-ink tabular">{format ? format(s.values[hover]) : `${s.values[hover]}${unit ?? ''}`}</b></p>)}
        </div>
      )}
    </div>
  );
}

/** Horizontal bars with direct labels (value + share). Single series = single color; status bars pass their own status color + icon. */
export function HBarList({ items, color = SERIES[0], format }: { items: { k: string; v: number; color?: string; icon?: ReactNode }[]; color?: string; format?: (v: number) => string }) {
  const f = format ?? ((v: number) => v.toLocaleString());
  const total = items.reduce((a, b) => a + b.v, 0) || 1, max = Math.max(...items.map((i) => i.v)) || 1;
  return (
    <ul className="space-y-3">
      {items.map((it) => (
        <li key={it.k} title={`${it.k}: ${f(it.v)} (${((it.v / total) * 100).toFixed(1)}%)`}>
          <div className="flex items-baseline justify-between gap-2 text-[13px]"><span className="flex items-center gap-1.5 text-ink-2">{it.icon}{it.k}</span><span className="tabular text-ink"><b className="font-semibold">{f(it.v)}</b> <span className="text-ink-3">· {((it.v / total) * 100).toFixed(it.v / total < 0.01 ? 1 : 0)}%</span></span></div>
          <div className="mt-1 h-2.5 rounded-full bg-surface-2"><div className="h-full rounded-full" style={{ width: `${Math.max(1.5, (it.v / max) * 100)}%`, background: it.color ?? color }} /></div>
        </li>
      ))}
    </ul>
  );
}
