import { Settings2 } from 'lucide-react';
import type { WhoAmIConfig } from '@local-games/shared';

interface WhoAmIConfigPanelProps {
  config: WhoAmIConfig;
  onUpdateConfig: (patch: Partial<WhoAmIConfig>) => void;
}

export function WhoAmIConfigPanel({ config, onUpdateConfig }: WhoAmIConfigPanelProps) {
  return (
    <div className="rounded-3xl border border-slate-800 bg-slate-900/80 p-5">
      <div className="mb-4 flex items-center gap-2">
        <Settings2 className="h-5 w-5 text-indigo-400" />
        <h2 className="text-lg font-bold text-white">Configurações — Quem Sou Eu?</h2>
      </div>

      <label className="flex cursor-pointer items-center justify-between gap-3 rounded-2xl border border-slate-700/80 bg-slate-950/60 px-4 py-3 text-sm font-medium text-slate-200">
        <span>Pontuar por ordem de descoberta</span>
        <input
          type="checkbox"
          checked={config.allowSelfDiscoveryPoints}
          onChange={(e) => onUpdateConfig({ allowSelfDiscoveryPoints: e.target.checked })}
          className="h-5 w-5 accent-indigo-500"
        />
      </label>
      <p className="mt-2 text-xs text-slate-400">
        Mínimo de 3 jogadores para aprovação por pares sem spoilers.
      </p>
    </div>
  );
}
