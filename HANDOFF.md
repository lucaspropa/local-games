# HANDOFF.md — `local-games`

Resumo completo da plataforma `local-games` (100% offline, LAN multiplayer), incluindo as 4 sprints originais, melhorias de Host/PIN/Scoreboard e a expansão multi-modo das **7 fases (Fase 0 até Fase 6)**.

---

## 1. Histórico de Fases e Commits

### Expansão Multi-Modo (7 Modos de Jogo)

| Fase | Commit | Entrega |
| --- | --- | --- |
| **Fase 0 — Arquitetura Multi-Modo** | `d5ac2e7` | Interface `GameModeEngine<TConfig, TState>` (`server/src/modes/types.ts`), `RoomManager` (`server/src/roomManager.ts`), catálogo `GAME_MODES` e contratos `mode:action` / `host:select_mode` / `host:mode_action` em `shared/src/index.ts`. Isolamento de segredos por socket (`getRoomStateForPlayer(id)` vs `getRoomStateForHost()`) em `server/src/index.ts`. Migração do `MASTER` para `server/src/modes/master.ts` e `client/src/modes/master/`. Seletor de modo no Lobby (`ModeSelector.tsx`). |
| **Fase 1 — Modo `STOP`** | `6824c83` | `StopModeEngine` (`server/src/modes/stop.ts`) com presets locais (*Clássico*, *Pop/Geek*, *Caos*), categorias editáveis, exclusão opcional de `K, W, Y`, escrita privada com botão **STOP!** (ou timer), auditoria categoria por categoria com contestação (>50% invalida) e pontuação `10 / 5 / 0` normalizada. Views em `client/src/modes/stop/`. |
| **Fase 2 — Modo `WHO_AM_I`** | `9864a8f` | `WhoAmIModeEngine` (`server/src/modes/whoAmI.ts`, mín. 3 jogadores) com pareamento circular secreto, aprovação por pares (rejeição ≥ metade volta para revisão do autor), identidade própria nunca enviada ao jogador (nem ao Host durante `PLAYING`), botões toggle olho aberto/fechado para os demais e **Descobri!** com confirmação. Views em `client/src/modes/whoAmI/`. |
| **Fase 3 — Modo `MOST_LIKELY`** | `c3d1f2b` | Banco local com **66 situações** em português (`server/src/data/mostLikelyPrompts.ts`), `MostLikelyModeEngine` (`server/src/modes/mostLikely.ts`) com modo *Banco local* ou *Jogadores escrevem* (com sugestão aleatória), votação secreta, consenso (+1 pt para quem votou na maioria, inclusive empates). Views em `client/src/modes/mostLikely/`. |
| **Fase 4 — Modo `NEVER_HAVE_I_EVER`** | `7e66059` | Banco local com **45 sugestões** (`server/src/data/neverHaveIEverSuggestions.ts`), `NeverHaveIEverModeEngine` (`server/src/modes/neverHaveIEver.ts`) com escrita simultânea, embaralhamento estritamente anônimo (autor removido), votação **Eu já** / **Eu nunca**, opção para exibir nomes ou só contagem e +1 pt para quem marcou **Eu já**. Views em `client/src/modes/neverHaveIEver/`. |
| **Fase 5 — Modo `IMPOSTOR`** | `7f10ac0` | Banco local com **85 palavras** em 5 categorias (`server/src/data/impostorWords.ts`), `ImpostorModeEngine` (`server/src/modes/impostor.ts`, mín. 3 jogadores) com 1 ou 2 impostores (5+), dica opcional de categoria, cartão toggle de privacidade, votação aberta por maioria ou Host, chance final normalizada do Impostor descoberto e isolamento estrito da palavra secreta. Views em `client/src/modes/impostor/`. |
| **Fase 6 — Modo `WAVELENGTH` (Sintonia)** | `485311d` | Banco local com **55 pares** de extremos (`server/src/data/wavelengthPairs.ts`), `WavelengthModeEngine` (`server/src/modes/wavelength.ts`) com ordem circular de Mestre, alvo secreto `0..100` visível apenas para o Mestre, slider tátil, componente `SpectrumBar.tsx`, pontuação `+4` (≤4), `+3` (≤10), `+1` (≤18) e bônus `+2` ao Mestre quando ≥ metade acerta a ≤12. Views em `client/src/modes/wavelength/`. |

### Fundação e Melhorias Anteriores
- `c1c694d` — Scoreboard modal (`ScoreboardModal.tsx`) na barra superior do jogador, status ao vivo nas telas de espera e modo **Host-como-Jogador** com burger menu integrado.
- `c96de9a` — Foco no placar do `/host` e controle de acesso por **PIN** (`1701`, configurável via `HOST_PIN`) com persistência em `sessionStorage`.
- `5136f0f` — Interface do Jogador (`PlayerView`) e polimento offline.
- `e9f463c` — Interface do Host (`HostView`), `QrModal`, `KickDialog` (confirmação dupla) e pódio.
- `7e203a1` — Motor original do modo `MASTER` e testes.
- `08b22c9` — Fundação do monorepo, contratos compartilhados, `network.ts` e Tailwind v4.

---

## 2. Como Executar

### Modo Desenvolvimento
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

- **Jogadores:** `http://<IP_LOCAL>:3000/`
- **Painel do Host (PIN padrão `1701`, ou `HOST_PIN`):** `http://<IP_LOCAL>:3000/host`
- **Host-como-Jogador:** acesse `/host`, autentique com o PIN e clique em **Entrar como Jogador** (no rodapé do Lobby ou no burger menu pós-início).
- **Info de rede:** `http://<IP_LOCAL>:3000/api/network-info`

---

## 3. Verificações e Testes Executados

- **Auditoria 100% offline:** varredura recursiva em `client/index.html` e `client/src` (**41 arquivos** `.html`, `.ts`, `.tsx`, `.css`) encontrou **0 URLs externas (`http://` ou `https://`)**.
- **`npm run lint`** (`oxlint -c .oxlintrc.json shared/src server/src client/src`): **0 warnings e 0 errors** em 64 arquivos.
- **`npm run build`** (`shared` + `client` + `server`): compilação limpa com TypeScript 7.1.2 e Vite 8.4.6.
- **`npm test`** (`tsx --test src/modes/*.test.ts`): **25/25 testes aprovados** em 8 suites:
  - `normalizeText` (1)
  - `MasterModeEngine + RoomManager` (6)
  - `StopModeEngine` (4)
  - `WhoAmIModeEngine` (3)
  - `MostLikelyModeEngine` (3)
  - `NeverHaveIEverModeEngine` (2)
  - `ImpostorModeEngine` (3)
  - `WavelengthModeEngine` (3)
- **Smoke test HTTP** (`node server/dist/index.js`, encerrado após validação):
  - `GET /` → **HTTP 200** (`len=642`)
  - `GET /host` → **HTTP 200** (`len=642`)
  - `GET /api/network-info` → **HTTP 200** (`{"ip":"192.168.1.18","port":3000,"url":"http://192.168.1.18:3000","interfaceName":"Wi-Fi"}`)

---

## 4. Guia Rápido de Teste dos 7 Modos

1. **Mestre (`MASTER`, mín. 2 jogadores):** No Lobby, selecione **Mestre** e inicie. O Mestre vê A/B/C/D e texto livre (exclusivos: digitar texto esconde A/B/C/D). Após confirmar, a resposta oculta no aparelho do Mestre e o botão **Encerrar rodada antecipadamente** libera após `earlyEndDelaySec`.
2. **STOP (`STOP`, mín. 2 jogadores):** Escolha um preset (*Clássico*, *Pop/Geek*, *Caos*) ou edite categorias. Preencha tudo (ou aguarde 10s) e aperte **STOP!**. Na auditoria categoria por categoria, teste **Contestar** (>50% invalida para `0 pts`) e confira pontuação `10 / 5 / 0` normalizada.
3. **Quem Sou Eu? (`WHO_AM_I`, mín. 3 jogadores):** Cada jogador define a identidade de outro em cadeia circular. Na aprovação, teste **Pedir troca** (o autor revisa e reenvia). Em `PLAYING`, confirme que seu próprio card mostra `???` e que os outros começam ocultos com toggle de olho; aperte **Descobri!** ou encerre pelo Host.
4. **Mais Provável (`MOST_LIKELY`, mín. 2 jogadores):** Teste tanto *Banco local* quanto *Jogadores escrevem* (com botão **Sugestão aleatória**). Vote secretamente e confira o destaque dos mais votados e `+1 pt` para consenso (inclusive empates).
5. **Eu Nunca (`NEVER_HAVE_I_EVER`, mín. 2 jogadores):** Escreva frases simultaneamente (ou use **Me dê uma ideia**). Confira que as frases aparecem embaralhadas e sem autor. Alterne a opção **Mostrar quem marcou "Eu já"** no Lobby e valide pontuação `+1 pt`.
6. **Impostor (`IMPOSTOR`, mín. 3 jogadores):** Toque no cartão de privacidade para ver seu papel (Inocente vê a palavra; Impostor vê apenas `VOCÊ É O IMPOSTOR` e opcionalmente a categoria). Use **Ir para votação** (maioria ou Host), vote no Impostor e teste o palpite final normalizado (ou **Pular / Abster**).
7. **Sintonia (`WAVELENGTH`, mín. 2 jogadores):** O Mestre vê a barra `0–100` com o alvo destacado e envia dica opcional. Os demais ajustam o slider e confirmam. No `REVEAL`, verifique os marcadores de todos, pontuação `+4 / +3 / +1` e bônus `+2` para o Mestre.

---

## 5. Pontos de Atenção

- **UUID em HTTP LAN:** `client/src/lib/playerId.ts` inclui fallback via `crypto.getRandomValues` / `Math.random` para funcionar em navegadores móveis sobre `http://<IP>:<PORTA>`.
- **Host-como-Jogador:** se o Host entrar como jogador e se expulsar pelo `KickDialog`, `server/src/index.ts` preserva o socket autenticado de Host (`authorizedHostSockets`) para não perder o controle da sala.
- **Estado em memória:** reiniciar o processo Node.js reseta a sala (conforme especificação offline sem banco de dados).
