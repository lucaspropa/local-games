import { Settings2 } from 'lucide-react';
import type { ImpostorConfig } from '@local-games/shared';
import { NumberSetting } from '../../components/NumberSetting.tsx';

interface ImpostorConfigPanelProps {
  config: ImpostorConfig;
  onUpdateConfig: (patch: Partial<ImpostorConfig>) => void;
}

export function ImpostorConfigPanel({
  config,
  onUpdateConfig,
}: ImpostorConfigPanelProps) {
  return (
    <div className="rounded-3xl border border-slate-800 bg-slate-900/80 p-5">
      <div className="mb-4 flex items-center gap-2">
        <Settings2 className="h-5 w-5 text-indigo-400" />
        <h2 className="text-lg font-bold text-white">Configurações — Impostor</h2>
      </div>

      <div className="mb-3 grid grid-cols-2 gap-2.5">
        <button
          type="button"
          onClick={() => onUpdateConfig({ impostorCount: 1 })}
          className={`rounded-2xl border-2 px-3 py-2.5 text-sm font-bold transition ${
            config.impostorCount === 1
              ? 'border-indigo-400 bg-indigo-500/20 text-white'
              : 'border-slate-700 bg-slate-950/60 text-slate-400 hover:border-slate-500'
          }`}
        >
          1 Impostor
        </button>
        <button
          type="button"
          onClick={() => onUpdateConfig({ impostorCount: 2 })}
          className={`rounded-2xl border-2 px-3 py-2.5 text-sm font-bold transition ${
            config.impostorCount === 2
              ? 'border-indigo-400 bg-indigo-500/20 text-white'
              : 'border-slate-700 bg-slate-950/60 text-slate-400 hover:border-slate-500'
          }`}
        >
          2 Impostores (5+)
        </button>
      </div>

      <div className="grid gap-3 sm:grid-cols-2">
        <NumberSetting
          id="imp-rounds"
          label="Rodadas"
          value={config.totalRounds}
          min={1}
          max={20}
          onChange={(totalRounds) => onUpdateConfig({ totalRounds })}
        />
        <label className="flex cursor-pointer items-center justify-between gap-3 rounded-2xl border border-slate-700/80 bg-slate-950/60 px-3.5 py-2.5 text-sm font-medium text-slate-200">
          <span>Dica da categoria</span>
          <input
            type="checkbox"
            checked={config.showCategoryToImpostor}
            onChange={(e) => onUpdateConfig({ showCategoryToImpostor: e.target.checked })}
            className="h-5 w-5 accent-indigo-500"
          />
        </label>
      </div>
    </div>
  );
}
