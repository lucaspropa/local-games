# AGENTS.md — local-games

## 1. Visão Geral do Projeto
`local-games` é uma aplicação web de jogos multiplayer em rede local (LAN), projetada para rodar **100% sem conexão com a internet**.
Um dispositivo central (**Host** — ex.: Xiaomi Mi 8 SE via Termux/Node.js criando um Roteador Wi-Fi/Hotspot) hospeda o servidor HTTP + WebSocket em um IP local. Os jogadores conectam no Wi-Fi do Host e acessam o jogo pelo navegador do celular via QR Code (`http://<IP>:<PORTA>`).

---

## 2. Arquitetura do Monorepo (npm workspaces)
- `shared/` (`@local-games/shared`): Tipos TypeScript compartilhados, enums de estado, contratos de eventos Socket.IO e constantes.
- `server/` (`@local-games/server`): Backend em Node.js + Express + Socket.IO + TypeScript. Serve o build estático de `client/dist` na mesma porta (processo único) e mantém todo o estado da partida em memória.
- `client/` (`@local-games/client`): Frontend em React + Vite + TypeScript + Tailwind CSS + `lucide-react` + `qrcode.react` + `socket.io-client`.

---

## 3. Regras Obrigatórias (Invioláveis)
1. **100% Offline / Zero CDN:**
   - **NUNCA** adicione links externos (Google Fonts, CDNs de CSS/JS, APIs externas de QR Code ou imagens remotas).
   - Todos os ícones devem vir de `lucide-react` (SVG inline no bundle).
   - Use fontes do sistema ou arquivos `.woff2` locais em `client/public/fonts/`.
   - O QR Code deve ser gerado localmente no cliente via `qrcode.react`.
2. **Servidor como Fonte Única da Verdade:**
   - Toda a lógica de máquina de estados, timers, validação de respostas, normalização de texto livre, ordem de turnos, pontuação e expulsão (kick) deve residir exclusivamente em `server/src/gameEngine.ts`.
   - O cliente nunca deve receber a resposta correta do Mestre antes da fase `REVEAL_ANSWER`.
3. **Resiliência e Reconexão:**
   - Cada jogador gera/persiste um `playerId` (UUID) no `localStorage` do navegador.
   - Ao reconectar, o servidor re-hidrata imediatamente o estado atual da sala e da tela do jogador sem perda de pontos ou posição na fila.
4. **Qualidade e Verificação:**
   - Linter oficial: **Oxlint** (`npm run lint`).
   - Sempre valide alterações rodando `npm run lint`, `npm test` e `npm run build` antes de concluir uma tarefa ou commitar.
   - Mantenha TypeScript estrito (sem `any` implícito ou explícito desnecessário).

---

## 4. Git Flow e Regras de Branching (Obrigatório)
Qualquer agente **DEVE** seguir estas regras antes de editar arquivos ou fazer commits:

1. **Proibição de commits diretos na `main`:**
   - **NUNCA** faça commits ou push direto na branch `main`.
   - Antes de iniciar qualquer alteração, execute `git branch --show-current`. Se estiver na `main`, troque imediatamente para `develop` (ou crie uma branch a partir dela) antes de editar qualquer arquivo.
2. **Estrutura de Branches (Git Flow):**
   - `main`: Produção estável. Recebe alterações exclusivamente via Pull Request (merge de `develop` ou `hotfix/*`) e origina as tags de release (`v*.*.*`).
   - `develop`: Branch padrão de integração contínua.
   - `feature/<nome>`, `fix/<nome>`, `ci/<nome>`, `chore/<nome>`, `docs/<nome>`: Branches de trabalho criadas sempre a partir de `develop` atualizada (`git checkout develop && git pull && git checkout -b <tipo>/<nome>`).
   - `hotfix/<nome>`: Uso exclusivo para correções emergenciais em produção, criada a partir de `main` e mergeada de volta em `main` e `develop`.
3. **Fluxo Obrigatório para Agentes:**
   - Sempre trabalhar em uma branch derivada de `develop` (ou diretamente em `develop` apenas se explicitamente solicitado pelo usuário).
   - Seguir **Conventional Commits** (`feat:`, `fix:`, `ci:`, `refactor:`, `docs:`, `chore:`).
   - Rodar `npm run lint`, `npm test` e `npm run build` antes de commitar.
   - **Nunca** criar ou mover tags (`v*.*.*`) sem solicitação explícita do usuário.

---

## 5. Especificação do Modo de Jogo: `MASTER`

### Configurações da Sala (Editáveis pelo Host no Lobby)
- `targetScore`: Limite de pontos para vitória (ex.: padrão `10`).
- `revealDurationSec`: Tempo de apresentação da resposta do Mestre em segundos (ex.: padrão `5`).
- `scoreDurationSec`: Tempo de distribuição/exibição de pontos em segundos (ex.: padrão `5`).
- `earlyEndDelaySec`: Tempo após a confirmação do Mestre para liberar o botão de encerramento antecipado (padrão `5`).

### Fluxo da Tela do Host (`/host`)
1. **Lobby (`LOBBY`):**
   - Exibe em **tela cheia** o QR Code apontando para `http://<IP_LOCAL>:<PORTA>`, o endereço em texto legível, configurações do modo `MASTER`, lista de jogadores conectados e o botão **Iniciar** fixo na parte inferior.
   - O servidor deve detectar automaticamente o IP da interface de rede/hotspot (priorizando `ap0`, `wlan0`, `eth0` e ignorando loopback `127.0.0.1`).
2. **Menu Pós-Início:**
   - Assim que a partida inicia, exibe um **burger menu** no canto superior esquerdo contendo a opção **QRCode**, que abre um modal/overlay com o QR Code e `IP:Porta` para entradas tardias ou reconexões.
3. **Lista de Jogadores e Kick:**
   - Exibe todos os jogadores na ordem fixa da fila e suas pontuações atuais.
   - Clicar em um jogador abre um menu de ações com a opção **Expulsar (Kick)** protegida por **confirmação dupla**.
   - Ao confirmar o kick: o jogador é desconectado/removido imediatamente e o servidor reavalia a rodada (se todos os jogadores restantes já tiverem respondido, a rodada encerra automaticamente; se o expulso era o Mestre, avança para o próximo Mestre).
4. **Indicadores Visuais na Rodada:**
   - **Mestre escolhendo (`MASTER_CHOOSING`):** o Mestre atual recebe um **highlight intermitente** (animação de destaque).
   - **Jogadores respondendo (`PLAYERS_ANSWERING`):** após o Mestre confirmar, o highlight intermitente dá lugar a um **status visual de confirmado**. Conforme os demais jogadores enviam suas respostas, recebem o mesmo status visual de confirmado.

### Fluxo do Jogador (`/`)
1. **Entrada:** Informa apelido e entra na sala.
2. **Ordem dos Turnos:** Sequência fixa (lista circular), com o Mestre da primeira rodada sorteado aleatoriamente ao iniciar a sessão.
3. **Vez do Mestre (`MASTER_CHOOSING` -> `PLAYERS_ANSWERING`):**
   - O Mestre faz a pergunta em voz alta (fora do app).
   - Na tela, escolhe a resposta correta entre **A, B, C ou D** OU digita no campo de **texto livre**.
   - **Regra de exclusividade:** se o Mestre preencher o campo de texto livre, as opções A, B, C e D desaparecem imediatamente (tanto para o Mestre quanto para os demais jogadores naquela rodada).
   - Ao clicar em **Confirmar**:
     - A resposta escolhida é **imediatamente ocultada** na tela do Mestre.
     - Os demais jogadores são liberados para responder.
     - Após `earlyEndDelaySec` (padrão 5s), aparece no aparelho do Mestre o botão **Encerrar rodada antecipadamente**.
4. **Vez dos Demais Jogadores (`PLAYERS_ANSWERING`):**
   - Respondem com A/B/C/D ou texto livre (conforme definido pelo Mestre).
   - Quando todos os jogadores ativos responderem (ou o Mestre acionar o encerramento antecipado), a rodada termina automaticamente.
5. **Revelação e Pontuação (`REVEAL_ANSWER` -> `SCORE_DISTRIBUTION`):**
   - O Host exibe a resposta oficial do Mestre durante `revealDurationSec`.
   - Em seguida, credita pontos aos jogadores cuja resposta coincidir com a do Mestre durante `scoreDurationSec`.
   - **Normalização de texto livre:** comparar respostas aplicando `trim()`, `toLowerCase()` e remoção de acentos (`normalize('NFD').replace(/[\u0300-\u036f]/g, '')`).
6. **Vitória (`GAME_OVER`):**
   - Se algum jogador atingir ou ultrapassar `targetScore`, vai para a tela de pódio com opção de iniciar nova partida mantendo os jogadores na sala. Caso contrário, avança o Mestre para o próximo da fila circular.

---

## 6. Plano de Implementação (Sprints)
Execute uma sprint por vez, validando `npm run lint` e `npm run build` ao final de cada uma:

- **Sprint 1 — Fundação e Contratos:**
  - Implementar `shared/src/index.ts` com todos os tipos, estados (`GamePhase`), configurações (`MasterConfig`) e payloads de eventos Socket.IO.
  - Implementar `server/src/network.ts` (detecção de IP local/hotspot) e `server/src/index.ts` (Express servindo `client/dist` + Socket.IO + rota `/api/network-info`).
  - Configurar Tailwind CSS v4 e proxy de `/socket.io` e `/api` em `client/vite.config.ts`.
- **Sprint 2 — Motor do Jogo (`gameEngine.ts`):**
  - Implementar a máquina de estados completa do modo `MASTER` em `server/src/gameEngine.ts`, incluindo normalização de texto livre, ordem circular, timers configuráveis, kick com reavaliação e reconexão via `playerId`.
  - Criar testes unitários cobrindo todos os fluxos e edge cases (ex.: kick do último pendente, kick do Mestre, texto livre com acentos/maiúsculas).
- **Sprint 3 — Interface do Host (`/host`):**
  - Criar `HostView.tsx` com Lobby em tela cheia (QR Code + IP:Porta + configs + botão Iniciar), Burger Menu com modal `QrModal.tsx`, lista de jogadores com highlight intermitente / status confirmado, `KickDialog.tsx` (confirmação dupla), telas de revelação, pontuação e pódio.
- **Sprint 4 — Interface do Jogador (`/`) e Polimento Offline:**
  - Criar `PlayerView.tsx` com persistência de `playerId` no `localStorage`, alternância exclusiva A/B/C/D vs texto livre, ocultação da resposta do Mestre após confirmação, botão de encerramento antecipado após `earlyEndDelaySec` e feedback visual de reconexão.
  - Validar que o build final (`npm run build && npm start`) funciona 100% offline sem requisições externas.
