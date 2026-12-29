import os from 'node:os';
import type { NetworkInfo } from '@local-games/shared';

interface CandidateAddress {
  interfaceName: string;
  address: string;
  score: number;
}

function isPrivateRfc1918(ip: string): boolean {
  const parts = ip.split('.').map(Number);
  if (parts.length !== 4 || parts.some((n) => Number.isNaN(n) || n < 0 || n > 255)) {
    return false;
  }
  const [a, b] = parts;
  if (a === 192 && b === 168) return true;
  if (a === 10) return true;
  if (a === 172 && b !== undefined && b >= 16 && b <= 31) return true;
  return false;
}

function isLinkLocal(ip: string): boolean {
  return ip.startsWith('169.254.');
}

function isVirtualAdapter(name: string): boolean {
  return /vethernet|wsl|docker|tailscale|zerotier|virtualbox|vmware|vbox|loopback|hyper-v|hamachi|tun|tap/i.test(
    name,
  );
}

function scoreInterface(name: string, address: string): number {
  const lower = name.toLowerCase();
  const isPrivate = isPrivateRfc1918(address);

  if (lower === 'ap0') return 1000 + (isPrivate ? 10 : 0);
  if (/^ap\d+/.test(lower) || lower.startsWith('ap')) return 950 + (isPrivate ? 10 : 0);
  if (lower === 'wlan0') return 900 + (isPrivate ? 10 : 0);
  if (lower.startsWith('wlan')) return 850 + (isPrivate ? 10 : 0);
  if (lower === 'eth0') return 800 + (isPrivate ? 10 : 0);
  if (lower.startsWith('eth')) return 750 + (isPrivate ? 10 : 0);

  if (isVirtualAdapter(name)) {
    return isLinkLocal(address) ? 10 : 100;
  }

  if (isLinkLocal(address)) {
    return 50;
  }

  if (/^(wi-?fi|wireless|en0|en\d+)/i.test(name)) {
    return 700 + (isPrivate ? 10 : 0);
  }
  if (/^ethernet/i.test(name)) {
    return 650 + (isPrivate ? 10 : 0);
  }

  return isPrivate ? 500 : 300;
}

export function detectLocalNetwork(port: number): NetworkInfo {
  const interfaces = os.networkInterfaces();
  const candidates: CandidateAddress[] = [];

  for (const [interfaceName, entries] of Object.entries(interfaces)) {
    if (!entries) continue;
    for (const entry of entries) {
      const isIPv4 = entry.family === 'IPv4';
      if (!isIPv4 || entry.internal || entry.address === '127.0.0.1') {
        continue;
      }
      candidates.push({
        interfaceName,
        address: entry.address,
        score: scoreInterface(interfaceName, entry.address),
      });
    }
  }

  candidates.sort((a, b) => b.score - a.score);
  const best = candidates[0];

  if (!best) {
    return {
      ip: '127.0.0.1',
      port,
      url: `http://127.0.0.1:${port}`,
      interfaceName: null,
    };
  }

  return {
    ip: best.address,
    port,
    url: `http://${best.address}:${port}`,
    interfaceName: best.interfaceName,
  };
}
