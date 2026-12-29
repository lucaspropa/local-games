import { Check, Gamepad2, Users } from 'lucide-react';
import { GAME_MODES, type GameModeId } from '@local-games/shared';

interface ModeSelectorProps {
  selectedMode: GameModeId;
  availableModes: GameModeId[];
  onSelectMode: (mode: GameModeId) => void;
}

export function ModeSelector({
  selectedMode,
  availableModes,
  onSelectMode,
}: ModeSelectorProps) {
  return (
    <div className="rounded-3xl border border-slate-800 bg-slate-900/80 p-5">
      <div className="mb-4 flex items-center gap-2">
        <Gamepad2 className="h-5 w-5 text-amber-400" />
        <h2 className="text-lg font-bold text-white">Modo de Jogo</h2>
      </div>

      <div className="grid gap-2.5 sm:grid-cols-2">
        {GAME_MODES.map((mode) => {
          const isAvailable = availableModes.includes(mode.id);
          const isSelected = selectedMode === mode.id;

          return (
            <button
              key={mode.id}
              type="button"
              disabled={!isAvailable}
              onClick={() => onSelectMode(mode.id)}
              className={`relative flex flex-col items-start rounded-2xl border-2 p-3.5 text-left transition ${
                isSelected
                  ? 'border-indigo-400 bg-indigo-500/15 shadow-md shadow-indigo-500/10'
                  : isAvailable
                    ? 'border-slate-700/80 bg-slate-950/60 hover:border-slate-500'
                    : 'cursor-not-allowed border-slate-800/80 bg-slate-950/30 opacity-45'
              }`}
            >
              <div className="flex w-full items-center justify-between gap-2">
                <span className="text-sm font-bold text-white">{mode.name}</span>
                {isSelected ? (
                  <span className="flex h-5 w-5 items-center justify-center rounded-full bg-indigo-500 text-white">
                    <Check className="h-3.5 w-3.5" />
                  </span>
                ) : !isAvailable ? (
                  <span className="rounded-full bg-slate-800 px-2 py-0.5 text-[10px] font-semibold uppercase text-slate-400">
                    Em breve
                  </span>
                ) : (
                  <span className="inline-flex items-center gap-1 text-[11px] font-medium text-slate-400">
                    <Users className="h-3 w-3" />
                    {mode.minPlayers}+
                  </span>
                )}
              </div>
              <p className="mt-1 text-xs leading-snug text-slate-400">{mode.shortDescription}</p>
            </button>
          );
        })}
      </div>
    </div>
  );
}
