import { HostView } from './pages/HostView.tsx';

export default function App() {
  const isHost = window.location.pathname.startsWith('/host');

  if (isHost) {
    return <HostView />;
  }

  return (
    <main className="flex min-h-svh flex-col items-center justify-center bg-slate-950 p-6 text-slate-100">
      <h1 className="text-3xl font-bold tracking-tight">Local Games</h1>
      <p className="mt-2 text-slate-400">Tela do Jogador (em construção)</p>
    </main>
  );
}
