import { Settings2 } from 'lucide-react';
import type { WavelengthConfig } from '@local-games/shared';
import { NumberSetting } from '../../components/NumberSetting.tsx';

interface WavelengthConfigPanelProps {
  config: WavelengthConfig;
  onUpdateConfig: (patch: Partial<WavelengthConfig>) => void;
}

export function WavelengthConfigPanel({
  config,
  onUpdateConfig,
}: WavelengthConfigPanelProps) {
  return (
    <div className="rounded-3xl border border-slate-800 bg-slate-900/80 p-5">
      <div className="mb-4 flex items-center gap-2">
        <Settings2 className="h-5 w-5 text-indigo-400" />
        <h2 className="text-lg font-bold text-white">Configurações — Sintonia</h2>
      </div>

      <div className="grid gap-3 sm:grid-cols-2">
        <NumberSetting
          id="wl-target"
          label="Limite de pontos"
          value={config.targetScore}
          min={5}
          max={100}
          onChange={(targetScore) => onUpdateConfig({ targetScore })}
        />
        <NumberSetting
          id="wl-reveal"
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
