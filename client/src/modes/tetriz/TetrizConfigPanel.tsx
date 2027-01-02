import { Settings2 } from 'lucide-react';
import type { TetrizConfig } from '@local-games/shared';
import { NumberSetting } from '../../components/NumberSetting.tsx';

interface TetrizConfigPanelProps {
  config: TetrizConfig;
  onUpdateConfig: (patch: Partial<TetrizConfig>) => void;
}

const SOLO_GOAL_PRESETS = [0, 20, 40, 100, 150] as const;

export function TetrizConfigPanel({ config, onUpdateConfig }: TetrizConfigPanelProps) {
  return (
    <div className="rounded-3xl border border-slate-800 bg-slate-900/80 p-5">
      <div className="mb-4 flex items-center gap-2">
        <Settings2 className="h-5 w-5 text-cyan-400" />
        <h2 className="text-lg font-bold text-white">Configurações — Tetriz Arena</h2>
      </div>

      <div className="grid gap-3 sm:grid-cols-2">
        <NumberSetting
          id="tetriz-start-level"
          label="Nível inicial"
          value={config.startLevel}
          min={1}
          max={10}
          onChange={(startLevel) => onUpdateConfig({ startLevel })}
        />

        <div className="flex flex-col justify-center gap-2 rounded-2xl border border-slate-700/80 bg-slate-950/60 px-3.5 py-2.5">
          <span className="text-sm font-medium text-slate-200">Meta de linhas (Solo)</span>
          <div className="flex flex-wrap gap-1.5">
            {SOLO_GOAL_PRESETS.map((preset) => {
              const active = config.soloGoalLines === preset;
              return (
                <button
                  key={preset}
                  type="button"
                  onClick={() => onUpdateConfig({ soloGoalLines: preset })}
                  className={`rounded-lg border px-2.5 py-1 text-xs font-bold transition ${
                    active
                      ? 'border-cyan-400 bg-cyan-500/20 text-cyan-200'
                      : 'border-slate-700 bg-slate-800 text-slate-300 hover:bg-slate-700'
                  }`}
                >
                  {preset === 0 ? 'Infinito' : `${preset}L`}
                </button>
              );
            })}
          </div>
        </div>
      </div>

      {config.soloGoalLines > 0 && (
        <div className="mt-3">
          <NumberSetting
            id="tetriz-solo-goal"
            label="Ajustar meta solo"
            suffix="lin"
            value={config.soloGoalLines}
            min={20}
            max={200}
            onChange={(soloGoalLines) => onUpdateConfig({ soloGoalLines })}
          />
        </div>
      )}

      <div className="mt-3 grid gap-2.5">
        <label className="flex cursor-pointer items-center justify-between rounded-2xl border border-slate-700/80 bg-slate-950/60 px-3.5 py-2.5 text-sm font-medium text-slate-200">
          <span>Enviar 1 linha de lixo em Dupla (2 linhas)</span>
          <input
            type="checkbox"
            checked={config.garbageOnDouble}
            onChange={(e) => onUpdateConfig({ garbageOnDouble: e.target.checked })}
            className="h-5 w-5 accent-cyan-500"
          />
        </label>

        <label className="flex cursor-pointer items-center justify-between rounded-2xl border border-slate-700/80 bg-slate-950/60 px-3.5 py-2.5 text-sm font-medium text-slate-200">
          <span>Bônus de lixo em combos consecutivos</span>
          <input
            type="checkbox"
            checked={config.comboBonus}
            onChange={(e) => onUpdateConfig({ comboBonus: e.target.checked })}
            className="h-5 w-5 accent-cyan-500"
          />
        </label>

        <label className="flex cursor-pointer items-center justify-between rounded-2xl border border-slate-700/80 bg-slate-950/60 px-3.5 py-2.5 text-sm font-medium text-slate-200">
          <span>Permitir cancelar lixo ao limpar linhas</span>
          <input
            type="checkbox"
            checked={config.cancelGarbage}
            onChange={(e) => onUpdateConfig({ cancelGarbage: e.target.checked })}
            className="h-5 w-5 accent-cyan-500"
          />
        </label>
      </div>
    </div>
  );
}
