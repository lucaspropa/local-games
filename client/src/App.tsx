import { useCallback, useEffect, useState } from 'react';
import { HostView } from './pages/HostView.tsx';
import { PlayerView } from './pages/PlayerView.tsx';

export default function App() {
  const [pathname, setPathname] = useState(() => window.location.pathname);

  useEffect(() => {
    const handlePopState = () => {
      setPathname(window.location.pathname);
    };
    window.addEventListener('popstate', handlePopState);
    return () => window.removeEventListener('popstate', handlePopState);
  }, []);

  const navigate = useCallback((nextPath: string) => {
    if (window.location.pathname !== nextPath) {
      window.history.pushState({}, '', nextPath);
    }
    setPathname(nextPath);
  }, []);

  if (pathname.startsWith('/host')) {
    return <HostView onSwitchToPlayer={() => navigate('/')} />;
  }

  return <PlayerView onSwitchToHost={() => navigate('/host')} />;
}
