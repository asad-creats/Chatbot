import { TriangleAlert } from 'lucide-react';
import type { FunnelStep } from '../../lib/analytics';

/**
 * Single-series horizontal funnel: one navy hue, thin rounded bars, values in
 * text ink, and the weakest step called out with an icon + label.
 */
export function Funnel({ steps, weakestId }: { steps: FunnelStep[]; weakestId?: string | null }) {
  return (
    <ol className="space-y-1">
      {steps.map((s) => {
        const weakest = s.id === weakestId;
        return (
          <li key={s.id}>
            {s.dropOff != null && (
              <p className={`flex items-center gap-1.5 py-1 pl-1 text-xs ${weakest ? 'font-semibold text-red-700' : 'text-slate-500'}`}>
                {weakest && <TriangleAlert className="h-3.5 w-3.5" aria-hidden="true" />}
                <span aria-hidden="true">↓</span> {s.dropOff}% drop-off{weakest ? ' — biggest leak' : ''}
              </p>
            )}
            <div
              className={`grid grid-cols-[minmax(0,10rem)_1fr_4.5rem] items-center gap-3 rounded-lg px-2 py-1.5 sm:grid-cols-[minmax(0,13rem)_1fr_5.5rem] ${weakest ? 'bg-red-50/60 ring-1 ring-red-100' : ''}`}
              title={`${s.label}: ${s.count} (${s.ofStart}% of start${s.dropOff != null ? `, ${s.dropOff}% lost at this step` : ''})`}
            >
              <span className="min-w-0">
                <span className="block truncate text-sm font-medium text-slate-800">{s.label}</span>
                {s.hint && <span className="block truncate text-[11px] text-slate-500">{s.hint}</span>}
              </span>
              <span className="h-3 rounded-[4px] bg-slate-100" aria-hidden="true">
                <span className="block h-full rounded-[4px] bg-navy transition-[width] duration-500" style={{ width: `${Math.max(s.ofStart, 1)}%` }} />
              </span>
              <span className="text-right text-sm tabular-nums text-slate-800">
                <span className="font-semibold">{s.count}</span> <span className="text-slate-500">· {s.ofStart}%</span>
              </span>
            </div>
          </li>
        );
      })}
    </ol>
  );
}
