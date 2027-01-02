import {
  Check,
  Clock,
  Coins,
  Crosshair,
  Crown,
  Flame,
  Heart,
  Leaf,
  Lock,
  Moon,
  RefreshCw,
  Save,
  Shield,
  Skull,
  Sparkles,
  Sword,
  Target,
  Trash2,
  Unlock,
  Wrench,
  Zap,
} from 'lucide-react';
import { useEffect, useMemo, useState } from 'react';
import {
  ROGUELITE_META_UPGRADES,
  RoguelitePhase,
  decodeRogueliteSaveCode,
  getMetaUpgradeCost,
  type ActionResult,
  type RogueliteConfig,
  type RogueliteMetaProfile,
  type RogueliteModeState,
  type RogueliteOwnedUnit,
  type RogueliteUnitDef,
  type RoomPlayer,
} from '@local-games/shared';
import { BattleArena } from './BattleArena.tsx';
import { RogueliteSaveModal } from './RogueliteSaveModal.tsx';

const LOCAL_SAVE_KEY = 'local-games:roguelite-save-v1';

interface RoguelitePlayerViewProps {
  playerId: string;
  players: RoomPlayer[];
  config: RogueliteConfig;
  modeState: RogueliteModeState;
  connected: boolean;
  onAction: (
    type: string,
    payload: unknown,
    ack?: (res: ActionResult) => void,
  ) => void;
}

function getProfileScore(profile: RogueliteMetaProfile | null): number {
  if (!profile) return 0;
  const levels = Object.values(profile.upgrades).reduce((sum, lvl) => sum + lvl, 0);
  return levels * 1000 + profile.runsCompleted * 500 + profile.bestWave * 50 + profile.essence;
}

function renderIcon(icon: string, className: string) {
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

export function RoguelitePlayerView({
  playerId,
  players: _players,
  config: _config,
  modeState,
  connected,
  onAction,
}: RoguelitePlayerViewProps) {
  const [saveModalOpen, setSaveModalOpen] = useState(false);
  const [selectedUid, setSelectedUid] = useState<string | null>(null);
  const [feedbackError, setFeedbackError] = useState<string | null>(null);
  const [dismissedLocalSave, setDismissedLocalSave] = useState(false);
  const [nowMs, setNowMs] = useState(() => Date.now());
  const [savedLocalCode] = useState<string | null>(() => {
    try {
      return window.localStorage.getItem(LOCAL_SAVE_KEY);
    } catch {
      return null;
    }
  });

  useEffect(() => {
    if (!modeState.phaseEndsAt) return;
    const id = window.setInterval(() => setNowMs(Date.now()), 250);
    return () => window.clearInterval(id);
  }, [modeState.phaseEndsAt]);

  // Persist meaningful export codes so entering Workshop fresh doesn't wipe an older save
  useEffect(() => {
    if (!modeState.myExportCode) return;
    if (getProfileScore(modeState.myProfile) <= 0) return;
    try {
      window.localStorage.setItem(LOCAL_SAVE_KEY, modeState.myExportCode);
    } catch {
      // Ignore storage quota/privacy failures
    }
  }, [modeState.myExportCode, modeState.myProfile]);

  const decodedLocalSave = useMemo(() => {
    if (!savedLocalCode) return null;
    const decoded = decodeRogueliteSaveCode(savedLocalCode);
    return decoded.ok ? decoded.profile : null;
  }, [savedLocalCode]);

  const showLocalSaveBanner =
    modeState.phase === RoguelitePhase.WORKSHOP &&
    !dismissedLocalSave &&
    savedLocalCode !== null &&
    decodedLocalSave !== null &&
    getProfileScore(decodedLocalSave) > getProfileScore(modeState.myProfile);

  const unitMap = useMemo(() => {
    const map = new Map<string, RogueliteUnitDef>();
    for (const def of modeState.unitCatalog) {
      map.set(def.id, def);
    }
    return map;
  }, [modeState.unitCatalog]);

  const mySummary = modeState.playersSummary.find((p) => p.playerId === playerId);
  const alive = mySummary?.alive ?? true;
  const boardUnits = modeState.myUnits.filter((u) => u.location === 'BOARD');
  const benchUnits = modeState.myUnits.filter((u) => u.location === 'BENCH');
  const selectedUnit: RogueliteOwnedUnit | null =
    modeState.myUnits.find((u) => u.uid === selectedUid) ?? null;

  const hasRerollRelic = modeState.myRelicIds.includes('reroll_barato');
  const rerollCost = Math.max(0, 2 - (hasRerollRelic ? 1 : 0));

  const secondsLeft = modeState.phaseEndsAt
    ? Math.max(0, Math.ceil((modeState.phaseEndsAt - nowMs) / 1000))
    : null;

  const sendAction = (
    type: string,
    payload: unknown = {},
    customAck?: (res: ActionResult) => void,
  ) => {
    setFeedbackError(null);
    onAction(type, payload, (res) => {
      if (!res.ok) {
        setFeedbackError(res.error ?? 'Ação não permitida.');
      }
      customAck?.(res);
    });
  };

  const handleLoadLocalSave = () => {
    if (!savedLocalCode) return;
    sendAction('IMPORT_SAVE_CODE', { code: savedLocalCode }, (res) => {
      if (res.ok) {
        setDismissedLocalSave(true);
      }
    });
  };

  const handleBoardCellClick = (row: 0 | 1, col: number) => {
    const occupant = boardUnits.find((u) => u.row === row && u.col === col);
    if (!selectedUnit) {
      if (occupant) setSelectedUid(occupant.uid);
      return;
    }
    if (occupant && occupant.uid === selectedUnit.uid) {
      setSelectedUid(null);
      return;
    }
    sendAction(
      'MOVE_UNIT',
      { uid: selectedUnit.uid, location: 'BOARD', row, col },
      (res) => {
        if (res.ok) setSelectedUid(null);
      },
    );
  };

  const handleBenchSlotClick = (benchIndex: number) => {
    const occupant = benchUnits.find((u) => u.benchIndex === benchIndex);
    if (!selectedUnit) {
      if (occupant) setSelectedUid(occupant.uid);
      return;
    }
    if (occupant && occupant.uid === selectedUnit.uid) {
      setSelectedUid(null);
      return;
    }
    sendAction(
      'MOVE_UNIT',
      { uid: selectedUnit.uid, location: 'BENCH', benchIndex },
      (res) => {
        if (res.ok) setSelectedUid(null);
      },
    );
  };

  const activeReplay =
    modeState.battleReplays.find((r) => r.id === modeState.myBattleReplayId) ??
    modeState.battleReplays[0] ??
    null;

  const isFusionOffer = (defId: string): boolean => {
    const star1Count = modeState.myUnits.filter(
      (u) => u.defId === defId && u.stars === 1,
    ).length;
    return star1Count >= 2;
  };

  const saveModal = (
    <RogueliteSaveModal
      open={saveModalOpen}
      exportCode={modeState.myExportCode}
      canImport={modeState.phase === RoguelitePhase.WORKSHOP}
      onImportCode={(code, ack) =>
        sendAction('IMPORT_SAVE_CODE', { code }, ack)
      }
      onClose={() => setSaveModalOpen(false)}
    />
  );

  const errorBanner = feedbackError ? (
    <div className="mb-2 rounded-xl border border-rose-500/50 bg-rose-500/15 px-3 py-2 text-xs font-semibold text-rose-200">
      {feedbackError}
    </div>
  ) : null;

  if (modeState.phase === RoguelitePhase.WORKSHOP) {
    const profile = modeState.myProfile;
    return (
      <div className="space-y-3 pb-20">
        {saveModal}
        <div className="rounded-3xl border border-slate-800 bg-slate-900/90 p-4">
          <div className="flex items-start justify-between gap-2">
            <div>
              <div className="flex items-center gap-2">
                <Wrench className="h-5 w-5 text-amber-400" />
                <h2 className="text-base font-extrabold text-white">
                  Oficina Eterna
                </h2>
              </div>
              <p className="mt-1 text-xs text-slate-400">
                Essência:{' '}
                <span className="font-bold text-amber-300">
                  {profile?.essence ?? 0}
                </span>{' '}
                · Recorde: Onda {profile?.bestWave ?? 0} · Vitórias:{' '}
                {profile?.runsCompleted ?? 0}
              </p>
            </div>
            <button
              type="button"
              onClick={() => setSaveModalOpen(true)}
              className="inline-flex shrink-0 items-center gap-1.5 rounded-xl border border-amber-400/50 bg-amber-500/15 px-3 py-2 text-xs font-bold text-amber-200 transition hover:bg-amber-500/25"
            >
              <Save className="h-3.5 w-3.5" />
              Salvar / Carregar
            </button>
          </div>

          {!modeState.metaUpgradesActive && (
            <p className="mt-3 rounded-xl border border-slate-700 bg-slate-950/70 px-3 py-2 text-xs text-slate-300">
              Nesta Arena Versus os meta-upgrades ficam desativados em combate, mas sua Essência continua sendo salva.
            </p>
          )}
        </div>

        {errorBanner}

        {showLocalSaveBanner && decodedLocalSave && (
          <div className="flex items-center justify-between gap-2 rounded-2xl border border-emerald-500/40 bg-emerald-500/15 p-3">
            <div className="min-w-0 text-xs text-emerald-100">
              <p className="font-bold">Save local encontrado!</p>
              <p className="truncate text-emerald-200/80">
                Essência {decodedLocalSave.essence} · Recorde Onda{' '}
                {decodedLocalSave.bestWave}
              </p>
            </div>
            <button
              type="button"
              onClick={handleLoadLocalSave}
              disabled={!connected}
              className="shrink-0 rounded-xl bg-emerald-500 px-3 py-2 text-xs font-bold text-slate-950 transition hover:bg-emerald-400 disabled:opacity-40"
            >
              Carregar último save local
            </button>
          </div>
        )}

        <div className="grid grid-cols-2 gap-2.5">
          {ROGUELITE_META_UPGRADES.map((def) => {
            const level = profile?.upgrades[def.id] ?? 0;
            const maxed = level >= def.maxLevel;
            const cost = getMetaUpgradeCost(def, level);
            const canAfford = (profile?.essence ?? 0) >= cost && !maxed;

            return (
              <div
                key={def.id}
                className="flex flex-col justify-between rounded-2xl border border-slate-800 bg-slate-900/85 p-3"
              >
                <div>
                  <p className="text-xs font-bold text-white">{def.name}</p>
                  <p className="mt-0.5 text-[11px] leading-tight text-slate-400">
                    {def.description}
                  </p>
                  <div className="mt-2 flex gap-1">
                    {Array.from({ length: def.maxLevel }, (_, idx) => (
                      <span
                        key={idx}
                        className={`h-1.5 flex-1 rounded-full ${
                          idx < level ? 'bg-amber-400' : 'bg-slate-800'
                        }`}
                      />
                    ))}
                  </div>
                </div>
                <button
                  type="button"
                  disabled={!canAfford || !connected}
                  onClick={() =>
                    sendAction('BUY_META_UPGRADE', { upgradeId: def.id })
                  }
                  className="mt-2.5 w-full rounded-xl bg-slate-800 px-2 py-1.5 text-[11px] font-bold text-amber-300 transition hover:bg-amber-500 hover:text-slate-950 disabled:opacity-40"
                >
                  {maxed ? 'MÁXIMO' : `${cost} Essência`}
                </button>
              </div>
            );
          })}
        </div>

        <div className="fixed inset-x-0 bottom-0 z-20 border-t border-slate-800 bg-slate-950/95 p-3 backdrop-blur">
          <button
            type="button"
            disabled={!connected || modeState.myReady}
            onClick={() => sendAction('READY_WORKSHOP')}
            className={`flex w-full items-center justify-center gap-2 rounded-2xl px-4 py-3 text-sm font-extrabold transition ${
              modeState.myReady
                ? 'bg-emerald-500/20 text-emerald-300 border border-emerald-500/50'
                : 'bg-amber-500 text-slate-950 hover:bg-amber-400'
            } disabled:opacity-70`}
          >
            <Check className="h-4 w-4" />
            {modeState.myReady ? 'Aguardando jogadores...' : 'Pronto para Run'}
          </button>
        </div>
      </div>
    );
  }

  if (modeState.phase === RoguelitePhase.SHOP) {
    if (!alive) {
      return (
        <div className="space-y-4">
          {saveModal}
          <div className="rounded-3xl border border-rose-500/40 bg-rose-950/40 p-6 text-center">
            <Skull className="mx-auto h-10 w-10 text-rose-400" />
            <h2 className="mt-2 text-lg font-extrabold text-white">
              Você foi eliminado
            </h2>
            <p className="mt-1 text-sm text-slate-300">
              Acompanhe o restante da Arena Versus pelo Host.
            </p>
            <button
              type="button"
              onClick={() => setSaveModalOpen(true)}
              className="mt-4 inline-flex items-center gap-2 rounded-2xl bg-amber-500 px-4 py-2.5 text-sm font-bold text-slate-950"
            >
              <Save className="h-4 w-4" />
              Ver Código de Save
            </button>
          </div>
        </div>
      );
    }

    return (
      <div className="space-y-3 pb-24">
        {saveModal}

        {/* Compact Top HUD */}
        <div className="flex flex-wrap items-center justify-between gap-2 rounded-2xl border border-slate-800 bg-slate-900/95 px-3 py-2">
          <div className="flex items-center gap-2.5 text-xs font-bold">
            <span className="text-white">
              Onda {modeState.waveNumber}/{modeState.totalWaves}
            </span>
            <span className="inline-flex items-center gap-1 text-rose-300">
              <Heart className="h-3.5 w-3.5 fill-rose-400 text-rose-400" />
              {mySummary?.hearts ?? modeState.teamHearts}
            </span>
            <span className="inline-flex items-center gap-1 text-amber-300">
              <Coins className="h-3.5 w-3.5" />
              {modeState.myGold}
            </span>
            <span className="text-sky-300">
              {boardUnits.length}/{modeState.myMaxBoardSlots}
            </span>
          </div>
          <div className="flex items-center gap-1.5">
            {secondsLeft !== null && (
              <span className="inline-flex items-center gap-1 rounded-lg bg-slate-950 px-2 py-1 font-mono text-xs font-bold text-amber-300">
                <Clock className="h-3 w-3" />
                {secondsLeft}s
              </span>
            )}
            <button
              type="button"
              onClick={() => setSaveModalOpen(true)}
              className="flex h-7 w-7 items-center justify-center rounded-lg border border-slate-700 bg-slate-800 text-amber-300"
              aria-label="Código de save"
            >
              <Save className="h-3.5 w-3.5" />
            </button>
          </div>
        </div>

        {errorBanner}

        {/* Active Synergies */}
        {modeState.mySynergies.length > 0 && (
          <div className="flex gap-1.5 overflow-x-auto pb-0.5">
            {modeState.mySynergies.map((syn) => (
              <span
                key={syn.trait}
                className={`shrink-0 rounded-lg border px-2 py-1 text-[10px] font-bold ${
                  syn.tier === 2
                    ? 'border-amber-400 bg-amber-500/20 text-amber-200'
                    : syn.tier === 1
                      ? 'border-sky-400/70 bg-sky-500/20 text-sky-200'
                      : 'border-slate-800 bg-slate-900 text-slate-400'
                }`}
                title={syn.bonusText}
              >
                {syn.name} {syn.count}
              </span>
            ))}
          </div>
        )}

        {/* Board 2x4 */}
        <div className="rounded-2xl border border-slate-800 bg-slate-900/80 p-2.5">
          <div className="mb-1.5 flex items-center justify-between text-[10px] font-semibold uppercase tracking-wider text-slate-400">
            <span>Campo ({boardUnits.length}/{modeState.myMaxBoardSlots})</span>
            <span>
              {selectedUnit
                ? 'Toque no destino para mover/trocar'
                : 'Toque para selecionar'}
            </span>
          </div>
          <div className="space-y-1.5">
            {([1, 0] as const).map((row) => (
              <div key={row}>
                <p className="mb-1 text-[9px] uppercase tracking-wider text-slate-500">
                  {row === 0 ? 'Frente' : 'Retaguarda'}
                </p>
                <div className="grid grid-cols-4 gap-1.5">
                  {[0, 1, 2, 3].map((col) => {
                    const unit = boardUnits.find((u) => u.row === row && u.col === col);
                    const def = unit ? unitMap.get(unit.defId) : undefined;
                    const isSelected = unit?.uid === selectedUid;
                    return (
                      <button
                        key={`${row}-${col}`}
                        type="button"
                        onClick={() => handleBoardCellClick(row, col)}
                        className={`flex h-14 flex-col items-center justify-center rounded-xl border px-1 transition ${
                          isSelected
                            ? 'border-amber-400 bg-amber-500/25 ring-2 ring-amber-400/50'
                            : unit
                              ? 'border-sky-500/50 bg-slate-950/90'
                              : selectedUnit
                                ? 'border-dashed border-sky-400/60 bg-sky-950/20'
                                : 'border-dashed border-slate-800 bg-slate-950/40'
                        }`}
                      >
                        {unit && def ? (
                          <>
                            <div className="flex items-center gap-0.5">
                              {renderIcon(def.icon, 'h-3.5 w-3.5 text-sky-300')}
                              <span className="text-[9px] font-black text-amber-400">
                                {'★'.repeat(unit.stars)}
                              </span>
                            </div>
                            <span className="mt-0.5 w-full truncate text-center text-[9px] font-semibold text-slate-200">
                              {def.name.split(' ')[0]}
                            </span>
                          </>
                        ) : (
                          <span className="text-[10px] text-slate-700">+</span>
                        )}
                      </button>
                    );
                  })}
                </div>
              </div>
            ))}
          </div>

          {/* Bench 4 slots */}
          <p className="mt-2.5 mb-1 text-[9px] uppercase tracking-wider text-slate-500">
            Banco
          </p>
          <div className="grid grid-cols-4 gap-1.5">
            {[0, 1, 2, 3].map((benchIndex) => {
              const unit = benchUnits.find((u) => u.benchIndex === benchIndex);
              const def = unit ? unitMap.get(unit.defId) : undefined;
              const isSelected = unit?.uid === selectedUid;
              return (
                <button
                  key={benchIndex}
                  type="button"
                  onClick={() => handleBenchSlotClick(benchIndex)}
                  className={`flex h-12 flex-col items-center justify-center rounded-xl border px-1 transition ${
                    isSelected
                      ? 'border-amber-400 bg-amber-500/25 ring-2 ring-amber-400/50'
                      : unit
                        ? 'border-slate-600 bg-slate-950'
                        : selectedUnit
                          ? 'border-dashed border-amber-400/60 bg-amber-950/20'
                          : 'border-dashed border-slate-800 bg-slate-950/30'
                  }`}
                >
                  {unit && def ? (
                    <>
                      <div className="flex items-center gap-0.5">
                        {renderIcon(def.icon, 'h-3 w-3 text-slate-300')}
                        <span className="text-[9px] font-black text-amber-400">
                          {'★'.repeat(unit.stars)}
                        </span>
                      </div>
                      <span className="w-full truncate text-center text-[9px] font-semibold text-slate-300">
                        {def.name.split(' ')[0]}
                      </span>
                    </>
                  ) : (
                    <span className="text-[10px] text-slate-700">-</span>
                  )}
                </button>
              );
            })}
          </div>
        </div>

        {/* Selected unit detail + Sell */}
        {selectedUnit && (() => {
          const def = unitMap.get(selectedUnit.defId);
          if (!def) return null;
          const sellValue = Math.max(1, def.cost * selectedUnit.stars);
          return (
            <div className="flex items-center justify-between gap-2 rounded-2xl border border-amber-500/40 bg-slate-900 p-2.5">
              <div className="min-w-0">
                <p className="truncate text-xs font-bold text-white">
                  {def.name}{' '}
                  <span className="text-amber-400">
                    {'★'.repeat(selectedUnit.stars)}
                  </span>
                </p>
                <p className="truncate text-[10px] text-slate-400">
                  {def.traits.join(' · ')} — {def.abilityName}
                </p>
              </div>
              <button
                type="button"
                onClick={() =>
                  sendAction('SELL_UNIT', { uid: selectedUnit.uid }, (res) => {
                    if (res.ok) setSelectedUid(null);
                  })
                }
                className="inline-flex shrink-0 items-center gap-1 rounded-xl border border-rose-500/50 bg-rose-500/20 px-2.5 py-1.5 text-xs font-bold text-rose-200"
              >
                <Trash2 className="h-3.5 w-3.5" />
                +{sellValue}
              </button>
            </div>
          );
        })()}

        {/* Shop Offers */}
        <div className="rounded-2xl border border-slate-800 bg-slate-900/90 p-2.5">
          <div className="mb-2 flex items-center justify-between gap-2">
            <span className="text-xs font-bold text-white">Loja</span>
            <div className="flex items-center gap-1.5">
              <button
                type="button"
                onClick={() => sendAction('TOGGLE_LOCK_SHOP')}
                className={`inline-flex items-center gap-1 rounded-xl border px-2.5 py-1.5 text-[11px] font-bold transition ${
                  modeState.myShopLocked
                    ? 'border-amber-400 bg-amber-500/20 text-amber-200'
                    : 'border-slate-700 bg-slate-800 text-slate-300'
                }`}
              >
                {modeState.myShopLocked ? (
                  <Lock className="h-3 w-3" />
                ) : (
                  <Unlock className="h-3 w-3" />
                )}
                {modeState.myShopLocked ? 'Travada' : 'Travar'}
              </button>
              <button
                type="button"
                disabled={
                  !connected ||
                  (modeState.myFreeRerollsLeft <= 0 &&
                    modeState.myGold < rerollCost)
                }
                onClick={() => sendAction('REROLL_SHOP')}
                className="inline-flex items-center gap-1 rounded-xl border border-indigo-400/50 bg-indigo-500/20 px-2.5 py-1.5 text-[11px] font-bold text-indigo-200 disabled:opacity-40"
              >
                <RefreshCw className="h-3 w-3" />
                {modeState.myFreeRerollsLeft > 0
                  ? `Grátis (${modeState.myFreeRerollsLeft})`
                  : `${rerollCost} ouro`}
              </button>
            </div>
          </div>

          <div className="grid grid-cols-2 gap-2">
            {modeState.myShopOffers.map((offer) => {
              const def = unitMap.get(offer.defId);
              if (!def) return null;
              const fusion = !offer.bought && isFusionOffer(offer.defId);
              const affordable = !offer.bought && modeState.myGold >= offer.cost;

              return (
                <button
                  key={offer.offerIndex}
                  type="button"
                  disabled={offer.bought || !affordable || !connected}
                  onClick={() =>
                    sendAction('BUY_UNIT', { offerIndex: offer.offerIndex })
                  }
                  className={`relative flex flex-col justify-between rounded-2xl border p-2.5 text-left transition ${
                    offer.bought
                      ? 'border-slate-800/70 bg-slate-950/30 opacity-35'
                      : fusion
                        ? 'border-amber-400 bg-amber-500/15 ring-1 ring-amber-400/60'
                        : 'border-slate-700 bg-slate-950/80 hover:border-sky-400'
                  } disabled:cursor-not-allowed`}
                >
                  {fusion && (
                    <span className="absolute -top-2 right-2 rounded-full bg-amber-400 px-1.5 py-0.5 text-[9px] font-black text-slate-950">
                      ★ FUSÃO!
                    </span>
                  )}
                  <div className="flex items-start justify-between gap-1">
                    <div className="flex items-center gap-1 min-w-0">
                      {renderIcon(def.icon, 'h-4 w-4 shrink-0 text-sky-300')}
                      <span className="truncate text-xs font-bold text-white">
                        {def.name}
                      </span>
                    </div>
                    <span className="inline-flex shrink-0 items-center gap-0.5 rounded-lg bg-amber-500/20 px-1.5 py-0.5 text-[10px] font-bold text-amber-300">
                      {offer.cost}
                    </span>
                  </div>
                  <p className="mt-1 text-[10px] text-slate-400">
                    {def.traits.join(' · ')}
                  </p>
                  <div className="mt-1 flex items-center justify-between text-[10px] text-slate-300">
                    <span>HP {def.maxHp}</span>
                    <span>ATK {def.atk}</span>
                  </div>
                  <p className="mt-0.5 truncate text-[10px] text-indigo-300">
                    {def.abilityName}
                  </p>
                </button>
              );
            })}
          </div>
        </div>

        {/* Fixed bottom ready bar */}
        <div className="fixed inset-x-0 bottom-0 z-20 border-t border-slate-800 bg-slate-950/95 p-3 backdrop-blur">
          <button
            type="button"
            disabled={!connected || modeState.myReady}
            onClick={() => sendAction('READY_SHOP')}
            className={`flex w-full items-center justify-center gap-2 rounded-2xl px-4 py-3 text-sm font-extrabold transition ${
              modeState.myReady
                ? 'border border-emerald-500/50 bg-emerald-500/20 text-emerald-300'
                : 'bg-emerald-500 text-slate-950 hover:bg-emerald-400'
            } disabled:opacity-70`}
          >
            <Check className="h-4 w-4" />
            {modeState.myReady ? 'Pronto! Aguardando batalha...' : 'Pronto!'}
          </button>
        </div>
      </div>
    );
  }

  if (modeState.phase === RoguelitePhase.BATTLE) {
    return (
      <div className="space-y-3 pb-20">
        {saveModal}
        <div className="flex items-center justify-between gap-2">
          <span className="rounded-xl border border-slate-700 bg-slate-900 px-3 py-1.5 text-xs font-bold text-white">
            Onda {modeState.waveNumber}/{modeState.totalWaves}
          </span>
          <button
            type="button"
            onClick={() => setSaveModalOpen(true)}
            className="inline-flex items-center gap-1 rounded-xl border border-slate-700 bg-slate-800 px-2.5 py-1.5 text-xs font-bold text-amber-300"
          >
            <Save className="h-3.5 w-3.5" />
            Código
          </button>
        </div>

        {modeState.lastWaveOutcome && (
          <div className="rounded-2xl border border-slate-700 bg-slate-900 px-3 py-2 text-center text-xs font-bold text-amber-200">
            {modeState.lastWaveOutcome}
          </div>
        )}

        {activeReplay && <BattleArena replay={activeReplay} compact />}

        {alive && (
          <div className="fixed inset-x-0 bottom-0 z-20 border-t border-slate-800 bg-slate-950/95 p-3 backdrop-blur">
            <button
              type="button"
              disabled={!connected || modeState.myReady}
              onClick={() => sendAction('SKIP_BATTLE')}
              className={`w-full rounded-2xl px-4 py-3 text-sm font-extrabold transition ${
                modeState.myReady
                  ? 'border border-emerald-500/50 bg-emerald-500/20 text-emerald-300'
                  : 'bg-indigo-500 text-white hover:bg-indigo-400'
              } disabled:opacity-70`}
            >
              {modeState.myReady
                ? 'Aguardando próximos jogadores...'
                : 'Pular / Próximo'}
            </button>
          </div>
        )}
      </div>
    );
  }

  // RELIC_DRAFT
  return (
    <div className="space-y-3">
      {saveModal}
      <div className="flex items-center justify-between rounded-2xl border border-slate-800 bg-slate-900/90 px-4 py-3">
        <div className="flex items-center gap-2">
          <Sparkles className="h-5 w-5 text-amber-400" />
          <h2 className="text-base font-extrabold text-white">
            Escolha 1 Relíquia
          </h2>
        </div>
        {secondsLeft !== null && (
          <span className="font-mono text-sm font-bold text-amber-300">
            {secondsLeft}s
          </span>
        )}
      </div>

      {errorBanner}

      {modeState.myReady ? (
        <div className="rounded-3xl border border-emerald-500/40 bg-emerald-500/10 p-6 text-center text-sm font-bold text-emerald-200">
          Relíquia escolhida! Aguardando próxima onda...
        </div>
      ) : (
        <div className="space-y-2.5">
          {modeState.myRelicChoices.map((relic) => (
            <button
              key={relic.id}
              type="button"
              disabled={!connected || !alive}
              onClick={() => sendAction('PICK_RELIC', { relicId: relic.id })}
              className="flex w-full items-center gap-3 rounded-2xl border border-slate-700 bg-slate-900/90 p-4 text-left transition hover:border-amber-400 hover:bg-amber-500/10 disabled:opacity-40"
            >
              <div className="flex h-11 w-11 shrink-0 items-center justify-center rounded-xl bg-amber-500/20 text-amber-300">
                {renderIcon(relic.icon, 'h-6 w-6')}
              </div>
              <div>
                <p className="text-sm font-bold text-white">{relic.name}</p>
                <p className="mt-0.5 text-xs text-slate-300">
                  {relic.description}
                </p>
              </div>
            </button>
          ))}
        </div>
      )}

      {modeState.myRelicIds.length > 0 && (
        <div className="rounded-2xl border border-slate-800 bg-slate-950/60 p-3">
          <p className="mb-1.5 text-[10px] font-semibold uppercase tracking-wider text-slate-400">
            Suas relíquias ({modeState.myRelicIds.length})
          </p>
          <div className="flex flex-wrap gap-1.5">
            {modeState.myRelicIds.map((id) => {
              const relic = modeState.relicCatalog.find((r) => r.id === id);
              return (
                <span
                  key={id}
                  className="rounded-lg border border-amber-500/30 bg-amber-500/10 px-2 py-1 text-[11px] font-semibold text-amber-200"
                >
                  {relic?.name ?? id}
                </span>
              );
            })}
          </div>
        </div>
      )}
    </div>
  );
}
