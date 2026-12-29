import { useEffect, useState } from 'react';

export function useCountdown(phaseEndsAt: number | null, totalDurationSec: number) {
  const [nowMs, setNowMs] = useState(() => Date.now());

  useEffect(() => {
    if (!phaseEndsAt) {
      return;
    }

    const id = window.setInterval(() => {
      setNowMs(Date.now());
    }, 100);
    return () => window.clearInterval(id);
  }, [phaseEndsAt]);

  const remainingMs = phaseEndsAt ? Math.max(0, phaseEndsAt - nowMs) : 0;
  const totalMs = Math.max(1000, totalDurationSec * 1000);
  const progressPct = phaseEndsAt ? Math.min(100, Math.max(0, (remainingMs / totalMs) * 100)) : 0;
  const secondsLeft = Math.min(totalDurationSec, Math.ceil(remainingMs / 1000));

  return { secondsLeft, progressPct, remainingMs };
}
