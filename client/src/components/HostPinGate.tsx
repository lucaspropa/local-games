import { AlertCircle, ArrowRight, Delete, Lock } from 'lucide-react';
import { type FormEvent, useState } from 'react';
import type { ActionResult } from '@local-games/shared';

export const HOST_PIN_STORAGE_KEY = 'local-games:host-pin';
const MAX_PIN_LENGTH = 8;
const KEYPAD_DIGITS = ['1', '2', '3', '4', '5', '6', '7', '8', '9'] as const;

interface HostPinGateProps {
  onAuthenticated: (pin: string) => void;
  initialError?: string | null;
}

export function HostPinGate({ onAuthenticated, initialError = null }: HostPinGateProps) {
  const [pin, setPin] = useState('');
  const [errorMsg, setErrorMsg] = useState<string | null>(initialError);
  const [submitting, setSubmitting] = useState(false);

  const appendDigit = (digit: string) => {
    setErrorMsg(null);
    setPin((prev) => (prev.length >= MAX_PIN_LENGTH ? prev : prev + digit));
  };

  const handleBackspace = () => {
    setErrorMsg(null);
    setPin((prev) => prev.slice(0, -1));
  };

  const handleClear = () => {
    setErrorMsg(null);
    setPin('');
  };

  const submitPin = async (candidate: string) => {
    const trimmed = candidate.trim();
    if (!trimmed) {
      setErrorMsg('Digite o PIN para continuar.');
      return;
    }

    setErrorMsg(null);
    setSubmitting(true);

    try {
      const response = await fetch('/api/host/auth', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ pin: trimmed }),
      });

      const data = (await response.json().catch(() => null)) as ActionResult | null;

      if (response.ok && data?.ok) {
        try {
          window.sessionStorage.setItem(HOST_PIN_STORAGE_KEY, trimmed);
        } catch {
          // Ignore sessionStorage restrictions
        }
        onAuthenticated(trimmed);
        return;
      }

      setErrorMsg(data?.error ?? 'PIN incorreto. Tente novamente.');
      setPin('');
    } catch {
      setErrorMsg('Não foi possível validar o PIN. Verifique a conexão com o servidor.');
    } finally {
      setSubmitting(false);
    }
  };

  const handleFormSubmit = (e: FormEvent) => {
    e.preventDefault();
    void submitPin(pin);
  };

  return (
    <main className="flex min-h-svh flex-col items-center justify-center bg-slate-950 p-5 text-slate-100">
      <div className="w-full max-w-sm rounded-3xl border border-slate-800 bg-slate-900/95 p-6 shadow-2xl">
        <div className="mb-5 flex flex-col items-center text-center">
          <div className="mb-3 flex h-14 w-14 items-center justify-center rounded-2xl bg-indigo-500/15 text-indigo-400">
            <Lock className="h-7 w-7" />
          </div>
          <h1 className="text-2xl font-extrabold tracking-tight text-white">Acesso do Host</h1>
          <p className="mt-1 text-sm text-slate-400">
            Digite o PIN numérico para abrir o painel
          </p>
        </div>

        <form onSubmit={handleFormSubmit} className="flex flex-col gap-4">
          <input
            type="password"
            inputMode="numeric"
            pattern="[0-9]*"
            autoComplete="one-time-code"
            autoFocus
            maxLength={MAX_PIN_LENGTH}
            aria-label="PIN do Host"
            placeholder="••••"
            value={pin}
            onChange={(e) => {
              const digitsOnly = e.target.value.replace(/\D/g, '').slice(0, MAX_PIN_LENGTH);
              setErrorMsg(null);
              setPin(digitsOnly);
            }}
            className="w-full rounded-2xl border-2 border-slate-700 bg-slate-950 px-4 py-3.5 text-center font-mono text-3xl font-bold tracking-[0.45em] text-white placeholder-slate-600 outline-none focus:border-indigo-400"
          />

          {errorMsg && (
            <div
              role="alert"
              className="flex items-center gap-2 rounded-2xl border border-rose-500/40 bg-rose-950/60 px-3.5 py-2.5 text-sm font-medium text-rose-200"
            >
              <AlertCircle className="h-4 w-4 shrink-0 text-rose-400" />
              <span>{errorMsg}</span>
            </div>
          )}

          <div className="grid grid-cols-3 gap-2.5">
            {KEYPAD_DIGITS.map((digit) => (
              <button
                key={digit}
                type="button"
                disabled={submitting}
                onClick={() => appendDigit(digit)}
                className="flex h-14 items-center justify-center rounded-2xl border border-slate-700/80 bg-slate-800/90 font-mono text-2xl font-bold text-white transition hover:bg-slate-700 active:scale-95 disabled:opacity-50"
              >
                {digit}
              </button>
            ))}

            <button
              type="button"
              disabled={submitting || pin.length === 0}
              onClick={handleClear}
              className="flex h-14 items-center justify-center rounded-2xl border border-slate-800 bg-slate-900 text-xs font-bold uppercase tracking-wider text-slate-400 transition hover:bg-slate-800 hover:text-slate-200 active:scale-95 disabled:opacity-40"
            >
              Limpar
            </button>

            <button
              type="button"
              disabled={submitting}
              onClick={() => appendDigit('0')}
              className="flex h-14 items-center justify-center rounded-2xl border border-slate-700/80 bg-slate-800/90 font-mono text-2xl font-bold text-white transition hover:bg-slate-700 active:scale-95 disabled:opacity-50"
            >
              0
            </button>

            <button
              type="button"
              disabled={submitting || pin.length === 0}
              onClick={handleBackspace}
              aria-label="Apagar último dígito"
              className="flex h-14 items-center justify-center rounded-2xl border border-slate-800 bg-slate-900 text-slate-300 transition hover:bg-slate-800 hover:text-white active:scale-95 disabled:opacity-40"
            >
              <Delete className="h-6 w-6" />
            </button>
          </div>

          <button
            type="submit"
            disabled={submitting || pin.length === 0}
            className="mt-1 flex w-full items-center justify-center gap-2 rounded-2xl bg-indigo-500 px-6 py-4 text-lg font-bold text-white shadow-lg shadow-indigo-500/25 transition hover:bg-indigo-400 disabled:cursor-not-allowed disabled:bg-slate-800 disabled:text-slate-500 disabled:shadow-none"
          >
            <span>{submitting ? 'Verificando...' : 'Entrar'}</span>
            {!submitting && <ArrowRight className="h-5 w-5" />}
          </button>
        </form>
      </div>
    </main>
  );
}
