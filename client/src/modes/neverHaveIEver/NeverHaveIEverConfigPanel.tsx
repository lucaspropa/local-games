import { Settings2 } from 'lucide-react';
import type { NeverHaveIEverConfig } from '@local-games/shared';
import { NumberSetting } from '../../components/NumberSetting.tsx';

interface NeverHaveIEverConfigPanelProps {
  config: NeverHaveIEverConfig;
  onUpdateConfig: (patch: Partial<NeverHaveIEverConfig>) => void;
}

export function NeverHaveIEverConfigPanel({
  config,
  onUpdateConfig,
}: NeverHaveIEverConfigPanelProps) {
  return (
    <div className="rounded-3xl border border-slate-800 bg-slate-900/80 p-5">
      <div className="mb-4 flex items-center gap-2">
        <Settings2 className="h-5 w-5 text-indigo-400" />
        <h2 className="text-lg font-bold text-white">Configurações — Eu Nunca</h2>
      </div>

      <div className="grid gap-3 sm:grid-cols-2">
        <NumberSetting
          id="nhie-cycles"
          label="Ciclos de escrita"
          value={config.totalCycles}
          min={1}
          max={10}
          onChange={(totalCycles) => onUpdateConfig({ totalCycles })}
        />
        <NumberSetting
          id="nhie-reveal"
          label="Tempo de revelação"
          suffix="s"
          value={config.revealDurationSec}
          min={2}
          max={30}
          onChange={(revealDurationSec) => onUpdateConfig({ revealDurationSec })}
        />
      </div>

      <label className="mt-3 flex cursor-pointer items-center justify-between gap-3 rounded-2xl border border-slate-700/80 bg-slate-950/60 px-3.5 py-2.5 text-sm font-medium text-slate-200">
        <span>Mostrar quem marcou &ldquo;Eu já&rdquo;</span>
        <input
          type="checkbox"
          checked={config.showResponders}
          onChange={(e) => onUpdateConfig({ showResponders: e.target.checked })}
          className="h-5 w-5 accent-indigo-500"
        />
      </label>
    </div>
  );
}
