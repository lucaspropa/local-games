import { Settings2, Shield, Swords } from 'lucide-react';
import { RogueliteVariant, type RogueliteConfig } from '@local-games/shared';
import { NumberSetting } from '../../components/NumberSetting.tsx';

interface RogueliteConfigPanelProps {
  config: RogueliteConfig;
  onUpdateConfig: (patch: Partial<RogueliteConfig>) => void;
}

export function RogueliteConfigPanel({
  config,
  onUpdateConfig,
}: RogueliteConfigPanelProps) {
  return (
    <div className="rounded-3xl border border-slate-800 bg-slate-900/80 p-5">
      <div className="mb-4 flex items-center gap-2">
        <Settings2 className="h-5 w-5 text-amber-400" />
        <h2 className="text-lg font-bold text-white">
          Configurações — Legião Infinita
        </h2>
      </div>

      <div className="mb-4">
        <p className="mb-2 text-xs font-semibold uppercase tracking-wider text-slate-400">
          Formato da partida
        </p>
        <div className="grid grid-cols-2 gap-2">
          <button
            type="button"
            onClick={() => onUpdateConfig({ variant: RogueliteVariant.COOP })}
            className={`flex items-center justify-center gap-2 rounded-2xl border px-3 py-2.5 text-sm font-semibold transition ${
              config.variant === RogueliteVariant.COOP
                ? 'border-amber-400 bg-amber-500/20 text-amber-200'
                : 'border-slate-700 bg-slate-950/60 text-slate-300 hover:border-slate-600'
            }`}
          >
            <Shield className="h-4 w-4" />
            Co-op / Solo
          </button>
          <button
            type="button"
            onClick={() => onUpdateConfig({ variant: RogueliteVariant.VERSUS })}
            className={`flex items-center justify-center gap-2 rounded-2xl border px-3 py-2.5 text-sm font-semibold transition ${
              config.variant === RogueliteVariant.VERSUS
                ? 'border-rose-400 bg-rose-500/20 text-rose-200'
                : 'border-slate-700 bg-slate-950/60 text-slate-300 hover:border-slate-600'
            }`}
          >
            <Swords className="h-4 w-4" />
            Arena Versus
          </button>
        </div>
        <p className="mt-2 text-xs text-slate-400">
          {config.variant === RogueliteVariant.COOP
            ? 'Com 1 jogador roda Solo; com 2+ todos lutam juntos contra ondas e chefes.'
            : 'Duelos 1v1 entre jogadores a cada onda (com 1 jogador roda automaticamente Solo).'}
        </p>
      </div>

      <div className="grid gap-3 sm:grid-cols-2">
        <NumberSetting
          id="roguelite-waves"
          label="Total de ondas"
          value={config.totalWaves}
          min={5}
          max={15}
          onChange={(totalWaves) => onUpdateConfig({ totalWaves })}
        />
        <NumberSetting
          id="roguelite-shop-sec"
          label="Tempo da loja"
          suffix="s"
          value={config.shopDurationSec}
          min={20}
          max={90}
          onChange={(shopDurationSec) => onUpdateConfig({ shopDurationSec })}
        />
        <NumberSetting
          id="roguelite-hearts"
          label="Corações iniciais"
          value={config.startingHearts}
          min={1}
          max={5}
          onChange={(startingHearts) => onUpdateConfig({ startingHearts })}
        />
      </div>

      <label className="mt-3 flex cursor-pointer items-center justify-between gap-3 rounded-2xl border border-slate-700/80 bg-slate-950/60 px-3.5 py-2.5 text-sm font-medium text-slate-200">
        <span>Permitir meta-upgrades no modo Arena Versus</span>
        <input
          type="checkbox"
          checked={config.allowMetaUpgradesInVersus}
          onChange={(e) =>
            onUpdateConfig({ allowMetaUpgradesInVersus: e.target.checked })
          }
          className="h-5 w-5 shrink-0 accent-amber-500"
        />
      </label>
    </div>
  );
}
