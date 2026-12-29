import { Plus, Settings2, X } from 'lucide-react';
import { type FormEvent, useState } from 'react';
import { STOP_PRESETS, type StopConfig } from '@local-games/shared';
import { NumberSetting } from '../../components/NumberSetting.tsx';

interface StopConfigPanelProps {
  config: StopConfig;
  onUpdateConfig: (patch: Partial<StopConfig>) => void;
}

export function StopConfigPanel({ config, onUpdateConfig }: StopConfigPanelProps) {
  const [newCategory, setNewCategory] = useState('');

  const handleAddCategory = (e: FormEvent) => {
    e.preventDefault();
    const trimmed = newCategory.trim();
    if (!trimmed) return;
    if (config.categories.includes(trimmed)) {
      setNewCategory('');
      return;
    }
    if (config.categories.length >= 12) return;
    onUpdateConfig({ categories: [...config.categories, trimmed] });
    setNewCategory('');
  };

  const handleRemoveCategory = (category: string) => {
    if (config.categories.length <= 2) return;
    onUpdateConfig({ categories: config.categories.filter((c) => c !== category) });
  };

  return (
    <div className="rounded-3xl border border-slate-800 bg-slate-900/80 p-5">
      <div className="mb-4 flex items-center gap-2">
        <Settings2 className="h-5 w-5 text-indigo-400" />
        <h2 className="text-lg font-bold text-white">Configurações — STOP</h2>
      </div>

      <div className="grid gap-3 sm:grid-cols-2">
        <NumberSetting
          id="stop-duration"
          label="Tempo por rodada"
          suffix="s"
          value={config.roundDurationSec}
          min={20}
          max={300}
          onChange={(roundDurationSec) => onUpdateConfig({ roundDurationSec })}
        />
        <NumberSetting
          id="stop-audit-duration"
          label="Tempo de auditoria"
          suffix="s"
          value={config.auditCategoryDurationSec}
          min={5}
          max={120}
          onChange={(auditCategoryDurationSec) =>
            onUpdateConfig({ auditCategoryDurationSec })
          }
        />
        <NumberSetting
          id="stop-rounds"
          label="Número de rodadas"
          value={config.totalRounds}
          min={1}
          max={20}
          onChange={(totalRounds) => onUpdateConfig({ totalRounds })}
        />
      </div>

      <label className="mt-3 flex cursor-pointer items-center justify-between rounded-2xl border border-slate-700/80 bg-slate-950/60 px-3.5 py-2.5 text-sm font-medium text-slate-200">
        <span>Excluir letras K, W e Y</span>
        <input
          type="checkbox"
          checked={config.excludeRareLetters}
          onChange={(e) => onUpdateConfig({ excludeRareLetters: e.target.checked })}
          className="h-5 w-5 accent-indigo-500"
        />
      </label>

      <div className="mt-4">
        <p className="mb-2 text-xs font-semibold uppercase tracking-wider text-slate-400">
          Presets de categorias
        </p>
        <div className="flex flex-wrap gap-2">
          {STOP_PRESETS.map((preset) => (
            <button
              key={preset.id}
              type="button"
              onClick={() => onUpdateConfig({ categories: [...preset.categories] })}
              className="rounded-xl border border-slate-700 bg-slate-800 px-3 py-1.5 text-xs font-semibold text-slate-200 transition hover:border-indigo-400 hover:bg-indigo-500/20"
            >
              {preset.name}
            </button>
          ))}
        </div>
      </div>

      <div className="mt-4">
        <p className="mb-2 text-xs font-semibold uppercase tracking-wider text-slate-400">
          Categorias ({config.categories.length}/12)
        </p>
        <div className="flex flex-wrap gap-2">
          {config.categories.map((cat) => (
            <span
              key={cat}
              className="inline-flex items-center gap-1.5 rounded-xl border border-slate-700 bg-slate-950 px-3 py-1.5 text-xs font-medium text-slate-100"
            >
              {cat}
              <button
                type="button"
                disabled={config.categories.length <= 2}
                onClick={() => handleRemoveCategory(cat)}
                className="text-slate-400 hover:text-rose-400 disabled:opacity-30"
                aria-label={`Remover ${cat}`}
              >
                <X className="h-3.5 w-3.5" />
              </button>
            </span>
          ))}
        </div>

        <form onSubmit={handleAddCategory} className="mt-3 flex gap-2">
          <input
            type="text"
            maxLength={40}
            placeholder="Nova categoria..."
            value={newCategory}
            onChange={(e) => setNewCategory(e.target.value)}
            className="flex-1 rounded-xl border border-slate-700 bg-slate-950 px-3 py-2 text-sm text-white placeholder-slate-500 outline-none focus:border-indigo-400"
          />
          <button
            type="submit"
            disabled={!newCategory.trim() || config.categories.length >= 12}
            className="inline-flex items-center gap-1 rounded-xl bg-indigo-500 px-3.5 py-2 text-sm font-semibold text-white transition hover:bg-indigo-400 disabled:opacity-40"
          >
            <Plus className="h-4 w-4" />
            Adicionar
          </button>
        </form>
      </div>
    </div>
  );
}
