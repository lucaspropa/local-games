import { HostView } from './pages/HostView.tsx';
import { PlayerView } from './pages/PlayerView.tsx';

export default function App() {
  const isHost = window.location.pathname.startsWith('/host');

  if (isHost) {
    return <HostView />;
  }

  return <PlayerView />;
}
