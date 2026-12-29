import {
  GameModeId,
  type AnyModeConfig,
  type MasterConfig,
  type StopConfig,
  type WhoAmIConfig,
} from '@local-games/shared';
import { MasterConfigPanel } from '../modes/master/MasterConfigPanel.tsx';
import { StopConfigPanel } from '../modes/stop/StopConfigPanel.tsx';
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
    default:
      return null;
  }
}
