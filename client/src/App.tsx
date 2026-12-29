export default function App() {
  const isHost = window.location.pathname.startsWith('/host');

  return (
    <main className="flex min-h-svh flex-col items-center justify-center bg-slate-950 p-6 text-slate-100">
      <h1 className="text-3xl font-bold tracking-tight">Local Games</h1>
      <p className="mt-2 text-slate-400">
        {isHost ? 'Painel do Host (em construção)' : 'Tela do Jogador (em construção)'}
      </p>
    </main>
  );
}
