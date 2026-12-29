# HANDOFF.md — `local-games`

Resumo da entrega autônoma completa das 4 sprints definidas no [AGENTS.md](./AGENTS.md).

---

## 1. Entregas por Sprint e Commits

| Sprint | Commit | Resumo do que foi entregue |
| --- | --- | --- |
| **Sprint 1 — Fundação e Contratos** | `08b22c9` | `shared/src/index.ts` com `GamePhase`, `AnswerMode`, `MULTIPLE_CHOICE_OPTIONS`, `MasterConfig`, `GameState`, `NetworkInfo` e contratos Socket.IO tipados (`as const`, sem `enum`). `server/src/network.ts` priorizando `ap0`, `wlan0`, `eth0` e LANs privadas (ignorando `127.0.0.1`). Esqueleto Express 5 + Socket.IO em `server/src/index.ts` servindo `client/dist` e `/api/network-info`. Tailwind CSS v4 + proxy `/api` e `/socket.io` em `client/vite.config.ts`. Configuração Oxlint na raiz (`.oxlintrc.json`) e ajustes de compatibilidade com TypeScript 7.1.2. |
| **Sprint 2 — Motor do Jogo (`gameEngine.ts`)** | `7e203a1` | Máquina de estados completa do modo `MASTER` em `server/src/gameEngine.ts` (fonte única da verdade), normalização de texto livre (`trim()`, `toLowerCase()`, remoção de acentos via NFD), ordem circular fixa com sorteio aleatório do primeiro Mestre, timers configuráveis (`revealDurationSec`, `scoreDurationSec`, `earlyEndDelaySec`), proteção contra vazamento da resposta antes de `REVEAL_ANSWER`, reconexão via `playerId`, kick com reavaliação imediata da rodada e avanço de Mestre. Integração completa dos eventos Socket.IO em `server/src/index.ts` e 12 testes unitários em `server/src/gameEngine.test.ts`. |
| **Sprint 3 — Interface do Host (`/host`)** | `e9f463c` | `HostView.tsx` com Lobby em tela cheia (QR Code local via `qrcode.react`, URL e `IP:Porta`, controles editáveis das configs do modo `MASTER`, lista de jogadores e botão **Iniciar** fixo no rodapé). Burger menu pós-início com modal `QrModal.tsx` e retorno ao lobby. `PlayerQueueList.tsx` exibindo ordem circular fixa, highlight intermitente âmbar (`.animate-master-highlight`) durante `MASTER_CHOOSING` e status estável verde **Confirmado** para o Mestre e jogadores em `PLAYERS_ANSWERING`. `KickDialog.tsx` com confirmação dupla. Telas de revelação, distribuição de pontos (com barra de contagem regressiva) e pódio final (`GAME_OVER`). |
| **Sprint 4 — Interface do Jogador (`/`) e Polimento Offline** | `5136f0f` | `PlayerView.tsx` mobile-first com persistência de `playerId` no `localStorage` (`client/src/lib/playerId.ts` com fallback UUID compatível com HTTP LAN), reconexão automática sem perda de pontos ou posição na fila, aviso visual de desconexão e tratamento de `player:kicked`. Regra de exclusividade entre A/B/C/D e texto livre (ao preencher texto livre, A/B/C/D desaparecem imediatamente). Ocultação imediata da resposta do Mestre após confirmação e liberação do botão **Encerrar rodada antecipadamente** após `earlyEndDelaySec`. Auditoria confirmou **zero URLs externas** em `client/index.html` e `client/src/**`. |

---

## 2. Como Executar

### Modo Desenvolvimento
Em dois terminais separados:

```bash
# Terminal 1 — Servidor (Node + Socket.IO com watch)
npm run dev:server

# Terminal 2 — Cliente (Vite com proxy para /api e /socket.io)
npm run dev:client
```

### Modo Produção (100% Offline / Processo Único)
```bash
npm run build
npm start
```

Por padrão, o servidor sobe em `0.0.0.0:3000` (configurável via variável de ambiente `PORT`) e detecta automaticamente o IP da interface de rede/hotspot local:
- **Jogadores:** `http://<IP_LOCAL>:3000/`
- **Host:** `http://<IP_LOCAL>:3000/host`
- **Info de rede:** `http://<IP_LOCAL>:3000/api/network-info`

---

## 3. Verificações e Testes Executados

### Build, Lint e Auditoria Offline
- **`npm run lint`** (`oxlint -c .oxlintrc.json shared/src server/src client/src`): **0 warnings e 0 errors** em 14 arquivos.
- **`npm run build`** (`shared` + `client` + `server`): compilação limpa com TypeScript 7.1.2 e Vite 8.4.6.
- **Auditoria 100% offline**: varredura recursiva em `client/index.html` e `client/src` (11 arquivos `.html`, `.ts`, `.tsx`, `.css`) encontrou **0 ocorrências de `http://` ou `https://`**.

### Testes Unitários (`npm test` — `tsx --test src/gameEngine.test.ts`)
**12/12 testes aprovados** (2 suites):
- `normalizeFreeText`: remove espaços nas pontas, converte para minúsculas e remove acentos em português (`"  São Paulo  "` → `"sao paulo"`, `"ÁGUA"` → `"agua"`, `"Coração"` → `"coracao"`).
- Ordem circular fixa com sorteio aleatório do primeiro Mestre.
- Alternância exclusiva entre `MULTIPLE_CHOICE` (A/B/C/D) e `FREE_TEXT`, com ocultação da resposta do Mestre e das respostas dos jogadores antes de `REVEAL_ANSWER`.
- Pontuação de texto livre ignorando espaços, maiúsculas/minúsculas e acentos.
- Liberação de encerramento antecipado pelo Mestre somente após `earlyEndDelaySec`.
- Encerramento automático da rodada quando todos os jogadores ativos não-Mestre respondem.
- Kick do último jogador pendente encerrando imediatamente a rodada (`REVEAL_ANSWER`).
- Kick do Mestre atual avançando o turno imediatamente para o próximo Mestre da fila circular.
- Kick de jogador anterior ao `masterIndex` preservando o Mestre atual.
- Kick deixando menos de 2 jogadores retornando a sala ao `LOBBY` com segurança.
- Reconexão via `playerId` preservando pontuação, `orderIndex` e status de envio na rodada.
- Transição para `GAME_OVER` ao atingir `targetScore` e reinício limpo mantendo os jogadores na sala.

### Smoke Test HTTP Local (`node server/dist/index.js`)
- `GET /` → **HTTP 200** (`len=642`)
- `GET /host` → **HTTP 200** (`len=642`)
- `GET /api/network-info` → **HTTP 200** (`{"ip":"192.168.1.18","port":3000,"url":"http://192.168.1.18:3000","interfaceName":"Wi-Fi"}`)
- Processo do servidor encerrado após a validação.

---

## 4. Pontos de Atenção e Próximos Passos

- **UUID em HTTP LAN:** `crypto.randomUUID()` não está disponível em contextos HTTP inseguros em alguns navegadores móveis. `client/src/lib/playerId.ts` já inclui fallback via `crypto.getRandomValues` (e `Math.random` como último recurso).
- **Detecção de interface no Termux/Android:** `server/src/network.ts` prioriza `ap0` / `ap*` (hotspot), depois `wlan0` / `wlan*` e `eth0` / `eth*`, penalizando adaptadores virtuais (`vEthernet`, `WSL`, `Docker`, `Tailscale`, etc.). Caso o aparelho use um nome de interface diferente, basta ajustar `scoreInterface`.
- **Persistência em memória:** conforme especificado, todo o estado da partida fica em memória; reiniciar o processo Node.js reseta a sala.
- **Possíveis melhorias futuras:** teste manual E2E com múltiplos celulares reais no hotspot, efeitos sonoros locais (Web Audio API sem arquivos externos) e suporte a novos modos de jogo além de `MASTER`.
