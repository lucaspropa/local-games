import {
  GameModeId,
  type AnyModeConfig,
  type ImpostorConfig,
  type MasterConfig,
  type MostLikelyConfig,
  type NeverHaveIEverConfig,
  type RogueliteConfig,
  type StopConfig,
  type TetrizConfig,
  type WavelengthConfig,
  type WhoAmIConfig,
} from '@local-games/shared';
import { ImpostorConfigPanel } from '../modes/impostor/ImpostorConfigPanel.tsx';
import { MasterConfigPanel } from '../modes/master/MasterConfigPanel.tsx';
import { MostLikelyConfigPanel } from '../modes/mostLikely/MostLikelyConfigPanel.tsx';
import { NeverHaveIEverConfigPanel } from '../modes/neverHaveIEver/NeverHaveIEverConfigPanel.tsx';
import { RogueliteConfigPanel } from '../modes/roguelite/RogueliteConfigPanel.tsx';
import { StopConfigPanel } from '../modes/stop/StopConfigPanel.tsx';
import { TetrizConfigPanel } from '../modes/tetriz/TetrizConfigPanel.tsx';
import { WavelengthConfigPanel } from '../modes/wavelength/WavelengthConfigPanel.tsx';
import { WhoAmIConfigPanel } from '../modes/whoAmI/WhoAmIConfigPanel.tsx';

interface ModeConfigPanelProps {
  selectedMode: GameModeId;
  modeConfig: AnyModeConfig;
  onUpdateConfig: (patch: Record<string, unknown>) => void;
}

export function ModeConfigPanel({
  selectedMode,
  modeConfig,
  onUpdateConfig,
}: ModeConfigPanelProps) {
  switch (selectedMode) {
    case GameModeId.MASTER:
      return (
        <MasterConfigPanel
          config={modeConfig as MasterConfig}
          onUpdateConfig={(patch) => onUpdateConfig(patch)}
        />
      );
    case GameModeId.STOP:
      return (
        <StopConfigPanel
          config={modeConfig as StopConfig}
          onUpdateConfig={(patch) => onUpdateConfig(patch)}
        />
      );
    case GameModeId.WHO_AM_I:
      return (
        <WhoAmIConfigPanel
          config={modeConfig as WhoAmIConfig}
          onUpdateConfig={(patch) => onUpdateConfig(patch)}
        />
      );
    case GameModeId.MOST_LIKELY:
      return (
        <MostLikelyConfigPanel
          config={modeConfig as MostLikelyConfig}
          onUpdateConfig={(patch) => onUpdateConfig(patch)}
        />
      );
    case GameModeId.NEVER_HAVE_I_EVER:
      return (
        <NeverHaveIEverConfigPanel
          config={modeConfig as NeverHaveIEverConfig}
          onUpdateConfig={(patch) => onUpdateConfig(patch)}
        />
      );
    case GameModeId.IMPOSTOR:
      return (
        <ImpostorConfigPanel
          config={modeConfig as ImpostorConfig}
          onUpdateConfig={(patch) => onUpdateConfig(patch)}
        />
      );
    case GameModeId.WAVELENGTH:
      return (
        <WavelengthConfigPanel
          config={modeConfig as WavelengthConfig}
          onUpdateConfig={(patch) => onUpdateConfig(patch)}
        />
      );
    case GameModeId.TETRIZ:
      return (
        <TetrizConfigPanel
          config={modeConfig as TetrizConfig}
          onUpdateConfig={(patch) => onUpdateConfig(patch)}
        />
      );
    case GameModeId.ROGUELITE:
      return (
        <RogueliteConfigPanel
          config={modeConfig as RogueliteConfig}
          onUpdateConfig={(patch) => onUpdateConfig(patch)}
        />
      );
    default:
      return null;
  }
}
