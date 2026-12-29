import { Wifi, X } from 'lucide-react';
import { QRCodeSVG } from 'qrcode.react';
import type { NetworkInfo } from '@local-games/shared';

interface QrModalProps {
  open: boolean;
  networkInfo: NetworkInfo | null;
  onClose: () => void;
}

export function QrModal({ open, networkInfo, onClose }: QrModalProps) {
  if (!open) return null;

  const fallbackUrl = window.location.origin;
  const displayUrl = networkInfo?.url ?? fallbackUrl;
  const hostPortLabel = networkInfo ? `${networkInfo.ip}:${networkInfo.port}` : window.location.host;

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/85 p-4 backdrop-blur-sm"
      role="dialog"
      aria-modal="true"
      aria-label="QR Code para entrar na sala"
      onClick={onClose}
    >
      <div
        className="relative flex w-full max-w-md flex-col items-center rounded-3xl border border-slate-700 bg-slate-900 p-6 text-center shadow-2xl"
        onClick={(e) => e.stopPropagation()}
      >
        <button
          type="button"
          onClick={onClose}
          className="absolute top-4 right-4 rounded-xl border border-slate-700 bg-slate-800 p-2 text-slate-300 transition hover:bg-slate-700 hover:text-white"
          aria-label="Fechar QR Code"
        >
          <X className="h-5 w-5" />
        </button>

        <div className="mb-3 inline-flex items-center gap-2 rounded-full bg-indigo-500/15 px-3 py-1 text-xs font-medium text-indigo-300">
          <Wifi className="h-3.5 w-3.5" />
          <span>Rede local (LAN)</span>
        </div>

        <h2 className="text-2xl font-bold text-white">Entrar na Sala</h2>
        <p className="mt-1 text-sm text-slate-400">
          Escaneie o QR Code conectado ao mesmo Wi-Fi
        </p>

        <div className="mt-5 rounded-2xl bg-white p-4 shadow-lg">
          <QRCodeSVG value={displayUrl} size={232} level="M" includeMargin={false} />
        </div>

        <div className="mt-5 w-full rounded-2xl border border-slate-700/80 bg-slate-950/70 px-4 py-3">
          <p className="text-xs uppercase tracking-wider text-slate-400">Endereço</p>
          <p className="mt-1 font-mono text-lg font-bold break-all text-amber-300">
            {displayUrl}
          </p>
          <p className="mt-0.5 font-mono text-xs text-slate-400">
            {hostPortLabel}
            {networkInfo?.interfaceName ? ` (${networkInfo.interfaceName})` : ''}
          </p>
        </div>
      </div>
    </div>
  );
}
