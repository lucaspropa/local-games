import { Check, Copy, Download, Save, X } from 'lucide-react';
import { QRCodeSVG } from 'qrcode.react';
import { useMemo, useState } from 'react';
import {
  decodeRogueliteSaveCode,
  type ActionResult,
} from '@local-games/shared';

interface RogueliteSaveModalProps {
  open: boolean;
  exportCode: string | null;
  canImport: boolean;
  onImportCode?: (code: string, ack?: (res: ActionResult) => void) => void;
  onClose: () => void;
}

export function RogueliteSaveModal({
  open,
  exportCode,
  canImport,
  onImportCode,
  onClose,
}: RogueliteSaveModalProps) {
  const [copied, setCopied] = useState(false);
  const [inputCode, setInputCode] = useState('');
  const [submitError, setSubmitError] = useState<string | null>(null);
  const [submitSuccess, setSubmitSuccess] = useState(false);

  const preview = useMemo(() => {
    const trimmed = inputCode.trim();
    if (!trimmed) return null;
    return decodeRogueliteSaveCode(trimmed);
  }, [inputCode]);

  if (!open) return null;

  const handleCopy = async () => {
    if (!exportCode) return;
    try {
      if (navigator.clipboard?.writeText) {
        await navigator.clipboard.writeText(exportCode);
      } else {
        const el = document.createElement('textarea');
        el.value = exportCode;
        el.style.position = 'fixed';
        el.style.opacity = '0';
        document.body.appendChild(el);
        el.select();
        document.execCommand('copy');
        document.body.removeChild(el);
      }
      setCopied(true);
      setTimeout(() => setCopied(false), 2000);
    } catch {
      const el = document.createElement('textarea');
      el.value = exportCode;
      el.style.position = 'fixed';
      el.style.opacity = '0';
      document.body.appendChild(el);
      el.select();
      try {
        document.execCommand('copy');
        setCopied(true);
        setTimeout(() => setCopied(false), 2000);
      } finally {
        document.body.removeChild(el);
      }
    }
  };

  const handleApply = () => {
    const trimmed = inputCode.trim();
    if (!trimmed || !onImportCode) return;
    setSubmitError(null);
    setSubmitSuccess(false);
    onImportCode(trimmed, (res) => {
      if (res.ok) {
        setSubmitSuccess(true);
        setInputCode('');
      } else {
        setSubmitError(res.error ?? 'Não foi possível importar o código.');
      }
    });
  };

  const totalPreviewLevels =
    preview && preview.ok
      ? Object.values(preview.profile.upgrades).reduce((sum, lvl) => sum + lvl, 0)
      : 0;

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/80 p-4 backdrop-blur-sm"
      role="dialog"
      aria-modal="true"
      aria-label="Código de Save"
    >
      <div className="max-h-[92vh] w-full max-w-md overflow-y-auto rounded-3xl border border-slate-700 bg-slate-900 p-5 shadow-2xl">
        <div className="mb-4 flex items-center justify-between gap-3">
          <div className="flex items-center gap-2">
            <Save className="h-5 w-5 text-amber-400" />
            <h2 className="text-lg font-bold text-white">Código de Save</h2>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="flex h-8 w-8 items-center justify-center rounded-xl border border-slate-700 bg-slate-800 text-slate-300 transition hover:bg-slate-700 hover:text-white"
            aria-label="Fechar"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        {exportCode && (
          <div className="rounded-2xl border border-slate-800 bg-slate-950/70 p-4">
            <p className="mb-2 text-xs font-semibold uppercase tracking-wider text-slate-400">
              Seu código atual (exportar)
            </p>
            <div className="break-all rounded-xl border border-slate-700 bg-slate-900 px-3 py-2.5 text-center font-mono text-sm font-bold tracking-wide text-amber-300">
              {exportCode}
            </div>
            <button
              type="button"
              onClick={handleCopy}
              className="mt-3 flex w-full items-center justify-center gap-2 rounded-xl bg-amber-500 px-4 py-2.5 text-sm font-bold text-slate-950 transition hover:bg-amber-400"
            >
              {copied ? (
                <>
                  <Check className="h-4 w-4" />
                  Copiado!
                </>
              ) : (
                <>
                  <Copy className="h-4 w-4" />
                  Copiar código
                </>
              )}
            </button>

            <div className="mt-4 flex flex-col items-center">
              <div className="rounded-2xl bg-white p-3 shadow-inner">
                <QRCodeSVG value={exportCode} size={148} level="M" />
              </div>
              <p className="mt-2 text-center text-xs text-slate-400">
                Salvo automaticamente neste aparelho. Guarde o código para usar em outro celular.
              </p>
            </div>
          </div>
        )}

        {canImport && (
          <div className="mt-4 rounded-2xl border border-slate-800 bg-slate-950/70 p-4">
            <div className="mb-2 flex items-center gap-2">
              <Download className="h-4 w-4 text-emerald-400" />
              <p className="text-xs font-semibold uppercase tracking-wider text-slate-300">
                Carregar código (importar)
              </p>
            </div>

            <input
              type="text"
              value={inputCode}
              onChange={(e) => {
                setInputCode(e.target.value);
                setSubmitError(null);
                setSubmitSuccess(false);
              }}
              placeholder="LG1-XXXX-XXXX-XXXX-XXXX-XXXXX"
              className="w-full rounded-xl border border-slate-700 bg-slate-900 px-3 py-2.5 font-mono text-xs text-white placeholder-slate-500 outline-none focus:border-emerald-400"
              autoCapitalize="characters"
              autoCorrect="off"
              spellCheck={false}
            />

            {preview && preview.ok && (
              <div className="mt-2 rounded-xl border border-emerald-500/40 bg-emerald-500/10 p-3 text-xs text-emerald-200">
                <p className="font-bold">Código válido!</p>
                <div className="mt-1 grid grid-cols-2 gap-1 text-emerald-100/90">
                  <span>Essência: {preview.profile.essence}</span>
                  <span>Upgrades: {totalPreviewLevels} níveis</span>
                  <span>Recorde: Onda {preview.profile.bestWave}</span>
                  <span>Vitórias: {preview.profile.runsCompleted}</span>
                </div>
              </div>
            )}

            {preview && !preview.ok && (
              <p className="mt-2 rounded-xl border border-rose-500/40 bg-rose-500/10 px-3 py-2 text-xs text-rose-200">
                {preview.error}
              </p>
            )}

            {submitError && (
              <p className="mt-2 rounded-xl border border-rose-500/40 bg-rose-500/10 px-3 py-2 text-xs text-rose-200">
                {submitError}
              </p>
            )}

            {submitSuccess && (
              <p className="mt-2 rounded-xl border border-emerald-500/40 bg-emerald-500/10 px-3 py-2 text-xs font-semibold text-emerald-200">
                Progresso carregado com sucesso!
              </p>
            )}

            <button
              type="button"
              disabled={!preview || !preview.ok || !onImportCode}
              onClick={handleApply}
              className="mt-3 w-full rounded-xl bg-emerald-500 px-4 py-2.5 text-sm font-bold text-slate-950 transition hover:bg-emerald-400 disabled:opacity-40"
            >
              Aplicar Código
            </button>
          </div>
        )}
      </div>
    </div>
  );
}
