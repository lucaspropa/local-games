import {
  Crosshair,
  Crown,
  FastForward,
  Flame,
  Heart,
  Leaf,
  Moon,
  RotateCcw,
  Shield,
  Skull,
  Sparkles,
  Sword,
  Target,
  Trophy,
  Zap,
} from 'lucide-react';
import { useEffect, useMemo, useState } from 'react';
import type {
  RogueliteBattleEvent,
  RogueliteBattleReplay,
  RogueliteBattleUnitSnapshot,
} from '@local-games/shared';

interface BattleArenaProps {
  replay: RogueliteBattleReplay;
  compact?: boolean;
}

interface LiveUnit extends RogueliteBattleUnitSnapshot {
  mana: number;
  alive: boolean;
  burned: boolean;
  stunned: boolean;
}

function renderUnitIcon(icon: string, className: string) {
  switch (icon) {
    case 'shield':
      return <Shield className={className} />;
    case 'sparkles':
      return <Sparkles className={className} />;
    case 'crosshair':
      return <Crosshair className={className} />;
    case 'heart':
      return <Heart className={className} />;
    case 'moon':
      return <Moon className={className} />;
    case 'flame':
      return <Flame className={className} />;
    case 'sword':
      return <Sword className={className} />;
    case 'skull':
      return <Skull className={className} />;
    case 'zap':
      return <Zap className={className} />;
    case 'crown':
      return <Crown className={className} />;
    case 'target':
      return <Target className={className} />;
    case 'leaf':
      return <Leaf className={className} />;
    default:
      return <Sword className={className} />;
  }
}

function getEventBadgeText(event: RogueliteBattleEvent): string {
  if (event.type === 'HEAL') return `+${event.amount}`;
  if (event.type === 'SHIELD') return `+${event.amount} Esc`;
  if (event.type === 'STUN') return 'Atordoado';
  if (event.type === 'DEATH') return 'Caiu!';
  if (event.amount === 0 && event.label) return event.label;
  if (event.crit) return `-${event.amount}!`;
  return `-${event.amount}`;
}

function getEventBadgeStyle(event: RogueliteBattleEvent): string {
  if (event.type === 'HEAL') return 'bg-emerald-500 text-slate-950';
  if (event.type === 'SHIELD') return 'bg-sky-400 text-slate-950';
  if (event.type === 'BURN') return 'bg-orange-500 text-slate-950';
  if (event.type === 'STUN') return 'bg-violet-400 text-slate-950';
  if (event.type === 'DEATH') return 'bg-slate-900 text-rose-300 border border-rose-500';
  if (event.crit) return 'bg-amber-400 text-slate-950';
  if (event.type === 'ABILITY') return 'bg-fuchsia-500 text-white';
  return 'bg-rose-500 text-white';
}

export function BattleArena({ replay, compact = false }: BattleArenaProps) {
  const [playback, setPlayback] = useState(() => ({
    replayId: replay.id,
    step: 0,
  }));
  const [speed, setSpeed] = useState<1 | 2>(1);

  const step = playback.replayId === replay.id ? playback.step : 0;
  const totalEvents = replay.events.length;
  const finished = step >= totalEvents;

  const stepIntervalMs = useMemo(() => {
    if (totalEvents === 0) return 300;
    const base = replay.durationMs / Math.max(1, totalEvents);
    const clamped = Math.max(140, Math.min(480, base));
    return Math.round(clamped / speed);
  }, [replay.durationMs, totalEvents, speed]);

  useEffect(() => {
    if (finished) return;
    const timer = window.setTimeout(() => {
      setPlayback((prev) => {
        if (prev.replayId !== replay.id) {
          return { replayId: replay.id, step: 1 };
        }
        return {
          replayId: replay.id,
          step: Math.min(totalEvents, prev.step + 1),
        };
      });
    }, stepIntervalMs);
    return () => window.clearTimeout(timer);
  }, [replay.id, step, totalEvents, finished, stepIntervalMs]);

  const { unitMap, activeEvent, tickerText } = useMemo(() => {
    const map = new Map<string, LiveUnit>();
    for (const snap of replay.initialUnits) {
      map.set(snap.uid, {
        ...snap,
        mana: 0,
        alive: true,
        burned: false,
        stunned: false,
      });
    }

    const sliceEnd = Math.min(step, replay.events.length);
    for (let i = 0; i < sliceEnd; i++) {
      const evt = replay.events[i];
      if (!evt) continue;
      const source = map.get(evt.sourceUid);
      const target = map.get(evt.targetUid);

      if (evt.type === 'ATTACK') {
        if (source) source.mana = Math.min(source.maxMana, source.mana + 18);
        if (target && evt.amount > 0) {
          let rem = evt.amount;
          if (target.shield > 0) {
            const abs = Math.min(target.shield, rem);
            target.shield -= abs;
            rem -= abs;
          }
          target.hp = Math.max(0, target.hp - rem);
        }
      } else if (evt.type === 'ABILITY') {
        if (source && evt.label !== 'Explosão Final') source.mana = 0;
        if (target && evt.amount > 0) {
          let rem = evt.amount;
          if (target.shield > 0) {
            const abs = Math.min(target.shield, rem);
            target.shield -= abs;
            rem -= abs;
          }
          target.hp = Math.max(0, target.hp - rem);
        }
      } else if (evt.type === 'BURN') {
        if (target) {
          target.burned = true;
          let rem = evt.amount;
          if (target.shield > 0) {
            const abs = Math.min(target.shield, rem);
            target.shield -= abs;
            rem -= abs;
          }
          target.hp = Math.max(0, target.hp - rem);
        }
      } else if (evt.type === 'HEAL') {
        if (target) {
          target.hp = Math.min(target.maxHp, target.hp + evt.amount);
        }
      } else if (evt.type === 'SHIELD') {
        if (target) {
          target.shield += evt.amount;
        }
      } else if (evt.type === 'STUN') {
        if (target) {
          target.stunned = true;
        }
      } else if (evt.type === 'DEATH') {
        if (target) {
          target.hp = 0;
          target.alive = false;
        }
      }
    }

    const latest = sliceEnd > 0 ? (replay.events[sliceEnd - 1] ?? null) : null;
    let text = 'Batalha iniciada!';
    if (finished) {
      text =
        replay.winnerSide === 'ALLY'
          ? `Vitória de ${replay.allyLabel}!`
          : `Vitória de ${replay.enemyLabel}!`;
    } else if (latest) {
      const srcName = map.get(latest.sourceUid)?.name ?? '';
      const tgtName = map.get(latest.targetUid)?.name ?? '';
      if (latest.type === 'DEATH') {
        text = `${tgtName} foi derrotado!`;
      } else if (latest.type === 'HEAL') {
        text = `${tgtName} recuperou ${latest.amount} HP${latest.label ? ` (${latest.label})` : ''}`;
      } else if (latest.type === 'SHIELD') {
        text = `${tgtName} recebeu +${latest.amount} escudo`;
      } else if (latest.type === 'STUN') {
        text = `${tgtName} ficou atordoado!`;
      } else if (latest.type === 'BURN') {
        text = `${tgtName} sofreu ${latest.amount} de queimadura`;
      } else if (latest.type === 'ABILITY') {
        text = `${srcName} usou ${latest.label ?? 'Habilidade'} em ${tgtName} (${latest.amount})`;
      } else if (latest.amount === 0 && latest.label) {
        text = `${tgtName}: ${latest.label}!`;
      } else {
        text = `${srcName} → ${tgtName}: ${latest.amount}${latest.crit ? ' CRÍTICO!' : ''}`;
      }
    }

    return { unitMap: map, activeEvent: latest, tickerText: text };
  }, [replay, step, finished]);

  const allies = useMemo(
    () => Array.from(unitMap.values()).filter((u) => u.side === 'ALLY'),
    [unitMap],
  );
  const enemies = useMemo(
    () => Array.from(unitMap.values()).filter((u) => u.side === 'ENEMY'),
    [unitMap],
  );

  const renderUnitCard = (unit: LiveUnit) => {
    const isAttacker = activeEvent?.sourceUid === unit.uid && activeEvent.type !== 'DEATH';
    const isTarget = activeEvent?.targetUid === unit.uid;
    const hpPct = Math.max(0, Math.min(100, (unit.hp / Math.max(1, unit.maxHp)) * 100));
    const shieldPct = Math.max(0, Math.min(100, (unit.shield / Math.max(1, unit.maxHp)) * 100));
    const manaPct = Math.max(0, Math.min(100, (unit.mana / Math.max(1, unit.maxMana)) * 100));

    const sideBorder =
      unit.side === 'ALLY'
        ? 'border-sky-500/50 bg-slate-900/95'
        : unit.isBoss
          ? 'border-amber-400/80 bg-rose-950/90'
          : 'border-rose-500/50 bg-slate-900/95';

    const ringClass = isAttacker
      ? 'ring-2 ring-amber-400 scale-[1.04] z-10'
      : isTarget
        ? 'ring-2 ring-rose-400 z-10'
        : '';

    return (
      <div
        key={unit.uid}
        className={`relative rounded-2xl border transition-all duration-150 ${sideBorder} ${ringClass} ${
          unit.alive ? '' : 'opacity-30 grayscale'
        } ${compact ? 'p-1.5' : 'p-2.5'}`}
      >
        {isTarget && activeEvent && (
          <span
            className={`absolute -top-2.5 left-1/2 z-20 -translate-x-1/2 whitespace-nowrap rounded-full px-1.5 py-0.5 text-[10px] font-black shadow ${getEventBadgeStyle(activeEvent)}`}
          >
            {getEventBadgeText(activeEvent)}
          </span>
        )}

        <div className="mb-1 flex items-center justify-between gap-1">
          <div className="flex items-center gap-1 min-w-0">
            {unit.isBoss && <Crown className="h-3.5 w-3.5 shrink-0 text-amber-400" />}
            {renderUnitIcon(
              unit.icon,
              `${compact ? 'h-3.5 w-3.5' : 'h-4 w-4'} shrink-0 ${
                unit.side === 'ALLY' ? 'text-sky-300' : unit.isBoss ? 'text-amber-300' : 'text-rose-300'
              }`,
            )}
            <span
              className={`truncate font-bold text-slate-100 ${
                compact ? 'text-[10px]' : 'text-xs'
              }`}
            >
              {unit.name}
            </span>
          </div>
          <span className="shrink-0 text-[10px] font-black text-amber-400">
            {'★'.repeat(unit.stars)}
          </span>
        </div>

        <div className="space-y-1">
          <div className="relative h-2 overflow-hidden rounded-full bg-slate-800">
            <div
              className={`h-full transition-all duration-150 ${
                unit.side === 'ALLY' ? 'bg-emerald-400' : 'bg-rose-400'
              }`}
              style={{ width: `${hpPct}%` }}
            />
            {shieldPct > 0 && (
              <div
                className="absolute inset-y-0 left-0 bg-sky-300/70 transition-all duration-150"
                style={{ width: `${shieldPct}%` }}
              />
            )}
          </div>
          <div className="h-1 overflow-hidden rounded-full bg-slate-800">
            <div
              className="h-full bg-indigo-400 transition-all duration-150"
              style={{ width: `${manaPct}%` }}
            />
          </div>
        </div>

        {!compact && (
          <div className="mt-1 flex items-center justify-between text-[10px] text-slate-400">
            <span>
              {unit.hp}/{unit.maxHp}
              {unit.shield > 0 ? ` (+${unit.shield})` : ''}
            </span>
            <span className="font-mono text-amber-300/90">ATK {unit.atk}</span>
          </div>
        )}
      </div>
    );
  };

  const renderGridSide = (units: LiveUnit[], side: 'ALLY' | 'ENEMY', label: string) => {
    const maxCol = Math.max(3, ...units.map((u) => u.col));
    const cols = Array.from({ length: maxCol + 1 }, (_, i) => i);
    // In compact vertical mode: Enemy back row top, front row bottom; Ally front row top, back row bottom
    const rows: readonly (0 | 1)[] =
      side === 'ENEMY' ? [1, 0] : [0, 1];

    const colStyle = { gridTemplateColumns: `repeat(${cols.length}, minmax(0, 1fr))` };

    return (
      <div
        className={`rounded-2xl border p-2.5 ${
          side === 'ALLY'
            ? 'border-sky-500/30 bg-sky-950/20'
            : 'border-rose-500/30 bg-rose-950/20'
        }`}
      >
        <div className="mb-2 flex items-center justify-between">
          <span
            className={`text-xs font-bold uppercase tracking-wider ${
              side === 'ALLY' ? 'text-sky-300' : 'text-rose-300'
            }`}
          >
            {label}
          </span>
          <span className="text-[11px] font-semibold text-slate-400">
            {units.filter((u) => u.alive).length}/{units.length} vivos
          </span>
        </div>
        <div className="space-y-2">
          {rows.map((row) => (
            <div key={row} className="grid gap-1.5" style={colStyle}>
              {cols.map((col) => {
                const unit = units.find((u) => u.row === row && u.col === col);
                if (!unit) {
                  return (
                    <div
                      key={`${row}-${col}`}
                      className={`rounded-2xl border border-dashed border-slate-800/70 bg-slate-950/30 ${
                        compact ? 'h-12' : 'h-[72px]'
                      }`}
                    />
                  );
                }
                return renderUnitCard(unit);
              })}
            </div>
          ))}
        </div>
      </div>
    );
  };

  const progressPct = totalEvents > 0 ? Math.round((step / totalEvents) * 100) : 100;

  return (
    <div className="rounded-3xl border border-slate-800 bg-slate-900/90 p-3 sm:p-4">
      <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
        <div className="min-w-0">
          <h3 className="truncate text-sm font-bold text-white sm:text-base">
            {replay.title}
          </h3>
          <p className="truncate text-xs text-slate-400">{tickerText}</p>
        </div>
        <div className="flex items-center gap-1.5">
          <button
            type="button"
            onClick={() => setSpeed((prev) => (prev === 1 ? 2 : 1))}
            className={`inline-flex items-center gap-1 rounded-xl border px-2.5 py-1.5 text-xs font-bold transition ${
              speed === 2
                ? 'border-amber-400 bg-amber-500/20 text-amber-200'
                : 'border-slate-700 bg-slate-800 text-slate-200 hover:bg-slate-700'
            }`}
          >
            <FastForward className="h-3.5 w-3.5" />
            {speed}x
          </button>
          <button
            type="button"
            onClick={() => setPlayback({ replayId: replay.id, step: 0 })}
            className="inline-flex items-center gap-1 rounded-xl border border-slate-700 bg-slate-800 px-2.5 py-1.5 text-xs font-bold text-slate-200 transition hover:bg-slate-700"
            aria-label="Rever batalha"
          >
            <RotateCcw className="h-3.5 w-3.5" />
            Rever
          </button>
        </div>
      </div>

      <div className={`grid gap-3 ${compact ? 'grid-cols-1' : 'lg:grid-cols-2'}`}>
        {compact ? (
          <>
            {renderGridSide(enemies, 'ENEMY', replay.enemyLabel)}
            {renderGridSide(allies, 'ALLY', replay.allyLabel)}
          </>
        ) : (
          <>
            {renderGridSide(allies, 'ALLY', replay.allyLabel)}
            {renderGridSide(enemies, 'ENEMY', replay.enemyLabel)}
          </>
        )}
      </div>

      <div className="mt-3 flex items-center gap-3">
        <div className="h-1.5 flex-1 overflow-hidden rounded-full bg-slate-800">
          <div
            className="h-full bg-amber-400 transition-all duration-150"
            style={{ width: `${progressPct}%` }}
          />
        </div>
        <span className="shrink-0 font-mono text-[11px] text-slate-400">
          {step}/{totalEvents}
        </span>
      </div>

      {finished && (
        <div
          className={`mt-3 flex items-center justify-center gap-2 rounded-2xl border px-4 py-2 text-sm font-bold ${
            replay.winnerSide === 'ALLY'
              ? 'border-emerald-500/50 bg-emerald-500/15 text-emerald-200'
              : 'border-rose-500/50 bg-rose-500/15 text-rose-200'
          }`}
        >
          <Trophy className="h-4 w-4" />
          {replay.winnerSide === 'ALLY'
            ? `Vitória de ${replay.allyLabel}!`
            : `Vitória de ${replay.enemyLabel}!`}
        </div>
      )}
    </div>
  );
}
