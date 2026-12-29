import { Settings2 } from 'lucide-react';
import type { MasterConfig } from '@local-games/shared';
import { NumberSetting } from '../../components/NumberSetting.tsx';

interface MasterConfigPanelProps {
  config: MasterConfig;
  onUpdateConfig: (patch: Partial<MasterConfig>) => void;
}

export function MasterConfigPanel({ config, onUpdateConfig }: MasterConfigPanelProps) {
  return (
    <div className="rounded-3xl border border-slate-800 bg-slate-900/80 p-5">
      <div className="mb-4 flex items-center gap-2">
        <Settings2 className="h-5 w-5 text-indigo-400" />
        <h2 className="text-lg font-bold text-white">Configurações — Master</h2>
      </div>

      <div className="grid gap-3 sm:grid-cols-2">
        <NumberSetting
          id="cfg-target"
          label="Pontos para vitória"
          value={config.targetScore}
          min={1}
          max={100}
          onChange={(targetScore) => onUpdateConfig({ targetScore })}
        />
        <NumberSetting
          id="cfg-reveal"
          label="Tempo de revelação"
          suffix="s"
          value={config.revealDurationSec}
          min={1}
          max={60}
          onChange={(revealDurationSec) => onUpdateConfig({ revealDurationSec })}
        />
        <NumberSetting
          id="cfg-score"
          label="Tempo de pontuação"
          suffix="s"
          value={config.scoreDurationSec}
          min={1}
          max={60}
          onChange={(scoreDurationSec) => onUpdateConfig({ scoreDurationSec })}
        />
        <NumberSetting
          id="cfg-early-end"
          label="Encerrar antecipado"
          suffix="s"
          value={config.earlyEndDelaySec}
          min={0}
          max={60}
          onChange={(earlyEndDelaySec) => onUpdateConfig({ earlyEndDelaySec })}
        />
      </div>
    </div>
  );
}
