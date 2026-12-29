import type { WavelengthGuessResult } from '@local-games/shared';

interface SpectrumBarProps {
  leftLabel: string;
  rightLabel: string;
  target: number | null;
  previewValue?: number | null;
  results?: WavelengthGuessResult[];
}

function clampPct(value: number): number {
  return Math.min(100, Math.max(0, value));
}

function zoneStyle(target: number, radius: number) {
  const left = clampPct(target - radius);
  const right = clampPct(target + radius);
  return {
    left: `${left}%`,
    width: `${Math.max(0, right - left)}%`,
  };
}

export function SpectrumBar({
  leftLabel,
  rightLabel,
  target,
  previewValue = null,
  results = [],
}: SpectrumBarProps) {
  return (
    <div className="w-full">
      <div className="mb-2 flex items-end justify-between gap-4 text-sm font-bold">
        <span className="max-w-[46%] text-left text-sky-300">{leftLabel}</span>
        <span className="max-w-[46%] text-right text-amber-300">{rightLabel}</span>
      </div>

      <div className="relative pt-7 pb-8">
        <div className="relative h-10 w-full overflow-hidden rounded-full border-2 border-slate-700 bg-slate-900 shadow-inner">
          {target !== null && (
            <>
              <div
                className="absolute inset-y-0 bg-sky-500/35"
                style={zoneStyle(target, 18)}
                title="Perto (+1 pt)"
              />
              <div
                className="absolute inset-y-0 bg-amber-400/55"
                style={zoneStyle(target, 10)}
                title="Muito perto (+3 pts)"
              />
              <div
                className="absolute inset-y-0 bg-emerald-400/90"
                style={zoneStyle(target, 4)}
                title="Na mosca (+4 pts)"
              />
            </>
          )}

          {/* Tick marks */}
          {[25, 50, 75].map((tick) => (
            <div
              key={tick}
              className="pointer-events-none absolute inset-y-0 w-px bg-slate-600/50"
              style={{ left: `${tick}%` }}
            />
          ))}
        </div>

        {/* Target needle */}
        {target !== null && (
          <div
            className="pointer-events-none absolute top-0 -translate-x-1/2"
            style={{ left: `${clampPct(target)}%` }}
          >
            <div className="rounded-md bg-emerald-400 px-1.5 py-0.5 font-mono text-[11px] font-black text-slate-950 shadow">
              {target}
            </div>
            <div className="mx-auto h-12 w-1 rounded-full bg-white shadow" />
          </div>
        )}

        {/* Preview slider marker */}
        {previewValue !== null && (
          <div
            className="pointer-events-none absolute top-6 -translate-x-1/2"
            style={{ left: `${clampPct(previewValue)}%` }}
          >
            <div className="h-12 w-1.5 rounded-full bg-indigo-400 shadow-lg ring-2 ring-white" />
            <div className="mt-1 rounded-md bg-indigo-500 px-1.5 py-0.5 font-mono text-[11px] font-bold text-white shadow">
              {previewValue}
            </div>
          </div>
        )}

        {/* Reveal player markers */}
        {results.map((r, idx) => (
          <div
            key={r.playerId}
            className="pointer-events-none absolute -translate-x-1/2"
            style={{
              left: `${clampPct(r.guess)}%`,
              top: idx % 2 === 0 ? '4.25rem' : '2.75rem',
            }}
          >
            <span className="block rounded-md border border-slate-600 bg-slate-950/95 px-1.5 py-0.5 text-[10px] font-bold whitespace-nowrap text-white shadow">
              {r.playerName} ({r.guess})
            </span>
          </div>
        ))}
      </div>

      <div className="flex justify-between font-mono text-[11px] text-slate-500">
        <span>0</span>
        <span>50</span>
        <span>100</span>
      </div>
    </div>
  );
}
