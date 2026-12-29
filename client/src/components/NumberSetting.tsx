interface NumberSettingProps {
  id: string;
  label: string;
  suffix?: string;
  value: number;
  min: number;
  max: number;
  onChange: (next: number) => void;
}

export function NumberSetting({
  id,
  label,
  suffix,
  value,
  min,
  max,
  onChange,
}: NumberSettingProps) {
  return (
    <div className="flex items-center justify-between gap-3 rounded-2xl border border-slate-700/80 bg-slate-950/60 px-3.5 py-2.5">
      <label htmlFor={id} className="text-sm font-medium text-slate-200">
        {label}
      </label>
      <div className="flex items-center gap-1.5">
        <button
          type="button"
          onClick={() => onChange(Math.max(min, value - 1))}
          disabled={value <= min}
          className="flex h-8 w-8 items-center justify-center rounded-lg border border-slate-700 bg-slate-800 text-base font-bold text-slate-100 transition hover:bg-slate-700 disabled:opacity-40"
        >
          -
        </button>
        <input
          id={id}
          type="number"
          min={min}
          max={max}
          value={value}
          onChange={(e) => {
            const parsed = Number(e.target.value);
            if (Number.isInteger(parsed) && parsed >= min && parsed <= max) {
              onChange(parsed);
            }
          }}
          className="h-8 w-12 rounded-lg border border-slate-700 bg-slate-900 text-center font-mono text-sm font-bold text-white outline-none focus:border-indigo-400"
        />
        <button
          type="button"
          onClick={() => onChange(Math.min(max, value + 1))}
          disabled={value >= max}
          className="flex h-8 w-8 items-center justify-center rounded-lg border border-slate-700 bg-slate-800 text-base font-bold text-slate-100 transition hover:bg-slate-700 disabled:opacity-40"
        >
          +
        </button>
        {suffix && <span className="w-4 text-xs text-slate-400">{suffix}</span>}
      </div>
    </div>
  );
}
