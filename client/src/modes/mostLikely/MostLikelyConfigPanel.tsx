import { Settings2 } from 'lucide-react';
import type { MostLikelyConfig } from '@local-games/shared';
import { NumberSetting } from '../../components/NumberSetting.tsx';

interface MostLikelyConfigPanelProps {
  config: MostLikelyConfig;
  onUpdateConfig: (patch: Partial<MostLikelyConfig>) => void;
}

export function MostLikelyConfigPanel({
  config,
  onUpdateConfig,
}: MostLikelyConfigPanelProps) {
  return (
    <div className="rounded-3xl border border-slate-800 bg-slate-900/80 p-5">
      <div className="mb-4 flex items-center gap-2">
        <Settings2 className="h-5 w-5 text-indigo-400" />
        <h2 className="text-lg font-bold text-white">Configurações — Mais Provável</h2>
      </div>

      <div className="mb-3 grid grid-cols-2 gap-2.5">
        <button
          type="button"
          onClick={() => onUpdateConfig({ promptSource: 'BANK' })}
          className={`rounded-2xl border-2 px-3 py-2.5 text-sm font-bold transition ${
            config.promptSource === 'BANK'
              ? 'border-indigo-400 bg-indigo-500/20 text-white'
              : 'border-slate-700 bg-slate-950/60 text-slate-400 hover:border-slate-500'
          }`}
        >
          Banco local
        </button>
        <button
          type="button"
          onClick={() => onUpdateConfig({ promptSource: 'PLAYERS' })}
          className={`rounded-2xl border-2 px-3 py-2.5 text-sm font-bold transition ${
            config.promptSource === 'PLAYERS'
              ? 'border-indigo-400 bg-indigo-500/20 text-white'
              : 'border-slate-700 bg-slate-950/60 text-slate-400 hover:border-slate-500'
          }`}
        >
          Jogadores escrevem
        </button>
      </div>

      <div className="grid gap-3 sm:grid-cols-2">
        <NumberSetting
          id="ml-rounds"
          label="Rodadas"
          value={config.totalRounds}
          min={1}
          max={30}
          onChange={(totalRounds) => onUpdateConfig({ totalRounds })}
        />
        <NumberSetting
          id="ml-reveal"
          label="Tempo de revelação"
          suffix="s"
          value={config.revealDurationSec}
          min={2}
          max={30}
          onChange={(revealDurationSec) => onUpdateConfig({ revealDurationSec })}
        />
      </div>
    </div>
  );
}
