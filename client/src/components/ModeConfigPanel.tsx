import { GameModeId, type AnyModeConfig, type MasterConfig } from '@local-games/shared';
import { MasterConfigPanel } from '../modes/master/MasterConfigPanel.tsx';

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
    default:
      return null;
  }
}
