import { Flame, Snowflake, ThermometerSun } from 'lucide-react';
import type { Score } from '../../types';

// Icon + text + colour, so the score never relies on colour alone.
const STYLE: Record<Score, { cls: string; Icon: typeof Flame }> = {
  HOT: { cls: 'bg-red-50 text-red-700 ring-red-200', Icon: Flame },
  WARM: { cls: 'bg-amber-50 text-amber-800 ring-amber-200', Icon: ThermometerSun },
  COLD: { cls: 'bg-sky-50 text-sky-800 ring-sky-200', Icon: Snowflake },
};

export function ScoreBadge({ score }: { score: Score }) {
  const { cls, Icon } = STYLE[score];
  return (
    <span className={`inline-flex items-center gap-1 rounded-full px-2.5 py-0.5 text-xs font-bold tracking-wide ring-1 ${cls}`}>
      <Icon className="h-3.5 w-3.5" aria-hidden="true" />
      {score}
    </span>
  );
}
