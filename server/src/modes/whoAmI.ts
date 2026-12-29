import {
  DEFAULT_WHO_AM_I_CONFIG,
  GameModeId,
  WhoAmIPhase,
  type ActionResult,
  type RoomPlayerStatus,
  type WhoAmIConfig,
  type WhoAmIIdentityCard,
  type WhoAmIModeState,
  type WhoAmIProposalStatus,
  type WhoAmIProposalView,
} from '@local-games/shared';
import type {
  GameModeEngine,
  ModeAction,
  ModeCallbacks,
  ModePlayerInfo,
  ModeRuntimeDeps,
} from './types.js';

const MAX_IDENTITY_LENGTH = 60;

interface AssignmentRecord {
  targetId: string;
  authorId: string;
  identity: string | null;
  status: WhoAmIProposalStatus;
  votes: Map<string, boolean>; // validatorId -> true (approve) / false (reject)
}

export class WhoAmIModeEngine implements GameModeEngine<WhoAmIConfig, WhoAmIModeState> {
  public readonly id = GameModeId.WHO_AM_I;
  public readonly minPlayers = 2;

  private readonly deps: ModeRuntimeDeps;
  private config: WhoAmIConfig = { ...DEFAULT_WHO_AM_I_CONFIG };
  private callbacks: ModeCallbacks | null = null;

  private active = false;
  private gameEnded = false;
  private players: ModePlayerInfo[] = [];
  private phase: WhoAmIPhase = WhoAmIPhase.ASSIGNING;
  private assignments = new Map<string, AssignmentRecord>(); // key: targetId
  private discoveredOrder: string[] = [];

  constructor(deps: ModeRuntimeDeps) {
    this.deps = deps;
  }

  public getDefaultConfig(): WhoAmIConfig {
    return { ...DEFAULT_WHO_AM_I_CONFIG };
  }

  public getConfig(): WhoAmIConfig {
    return { ...this.config };
  }

  public updateConfig(partial: Record<string, unknown>): ActionResult {
    const next = { ...this.config };
    if (partial.allowSelfDiscoveryPoints !== undefined) {
      if (typeof partial.allowSelfDiscoveryPoints !== 'boolean') {
        return { ok: false, error: 'Configuração inválida.' };
      }
      next.allowSelfDiscoveryPoints = partial.allowSelfDiscoveryPoints;
    }
    this.config = next;
    return { ok: true };
  }

  public start(players: ModePlayerInfo[], callbacks: ModeCallbacks): ActionResult {
    if (players.length < this.minPlayers) {
      return { ok: false, error: 'É necessário pelo menos 2 jogadores para iniciar.' };
    }

    this.cleanup();
    this.callbacks = callbacks;
    this.active = true;
    this.gameEnded = false;
    this.players = players.map((p) => ({ ...p }));
    this.phase = WhoAmIPhase.ASSIGNING;
    this.discoveredOrder = [];

    const shuffled = [...this.players];
    for (let i = shuffled.length - 1; i > 0; i--) {
      const r = Math.min(Math.max(this.deps.random(), 0), 0.999999999999);
      const j = Math.floor(r * (i + 1));
      const tmp = shuffled[i];
      const swap = shuffled[j];
      if (tmp && swap) {
        shuffled[i] = swap;
        shuffled[j] = tmp;
      }
    }

    for (let i = 0; i < shuffled.length; i++) {
      const author = shuffled[i];
      const target = shuffled[(i + 1) % shuffled.length];
      if (author && target) {
        this.assignments.set(target.id, {
          targetId: target.id,
          authorId: author.id,
          identity: null,
          status: 'PENDING',
          votes: new Map<string, boolean>(),
        });
      }
    }

    return { ok: true };
  }

  public handleAction(playerId: string, action: ModeAction): ActionResult {
    if (!this.active) {
      return { ok: false, error: 'A partida não está em andamento.' };
    }
    if (!this.players.some((p) => p.id === playerId)) {
      return { ok: false, error: 'Jogador não encontrado.' };
    }

    const payload = (action.payload ?? {}) as Record<string, unknown>;

    switch (action.type) {
      case 'SUBMIT_IDENTITY': {
        const identity = typeof payload.identity === 'string' ? payload.identity : '';
        return this.submitIdentity(playerId, identity);
      }
      case 'VOTE_PROPOSAL': {
        const targetId = typeof payload.targetId === 'string' ? payload.targetId : '';
        const approve = payload.approve;
        if (typeof approve !== 'boolean') {
          return { ok: false, error: 'Voto inválido.' };
        }
        return this.voteProposal(playerId, targetId, approve);
      }
      case 'MARK_DISCOVERED':
        return this.markDiscovered(playerId);
      default:
        return { ok: false, error: 'Ação inválida para o modo Quem Sou Eu?.' };
    }
  }

  public handleHostAction(action: ModeAction): ActionResult {
    if (!this.active) {
      return { ok: false, error: 'A partida não está em andamento.' };
    }
    if (action.type === 'HOST_END_GAME') {
      this.endGame();
      return { ok: true };
    }
    return { ok: false, error: 'Ação de Host inválida.' };
  }

  public onPlayerRemoved(playerId: string, remainingPlayers: ModePlayerInfo[]): void {
    if (!this.active) return;

    this.players = remainingPlayers.map((p) => ({ ...p }));
    this.assignments.delete(playerId);
    this.discoveredOrder = this.discoveredOrder.filter((id) => id !== playerId);

    for (const record of this.assignments.values()) {
      record.votes.delete(playerId);
    }

    if (this.players.length < this.minPlayers) {
      const cb = this.callbacks;
      this.cleanup();
      cb?.returnToLobby();
      return;
    }

    // Heal orphaned author->target link if a player was removed mid-assignment
    const remainingIds = new Set(this.players.map((p) => p.id));
    const orphanedAuthor = this.players.find(
      (p) => !Array.from(this.assignments.values()).some((r) => r.authorId === p.id),
    );
    const orphanedTarget = this.players.find((p) => !this.assignments.has(p.id));
    if (orphanedAuthor && orphanedTarget && remainingIds.has(orphanedTarget.id)) {
      this.assignments.set(orphanedTarget.id, {
        targetId: orphanedTarget.id,
        authorId: orphanedAuthor.id,
        identity: null,
        status: 'PENDING',
        votes: new Map<string, boolean>(),
      });
    }

    if (this.phase === WhoAmIPhase.ASSIGNING) {
      if (this.allAssignmentsSubmitted()) {
        this.advanceAfterAssigning();
      }
      this.callbacks?.emitState();
      return;
    }

    if (this.phase === WhoAmIPhase.APPROVING) {
      if (this.players.length <= 2) {
        if (this.allAssignmentsSubmitted()) {
          for (const record of this.assignments.values()) {
            record.status = 'APPROVED';
          }
          this.phase = WhoAmIPhase.PLAYING;
        } else {
          this.phase = WhoAmIPhase.ASSIGNING;
        }
        this.callbacks?.emitState();
        return;
      }
      for (const record of this.assignments.values()) {
        this.evaluateProposal(record);
      }
      if (this.allAssignmentsApproved()) {
        this.phase = WhoAmIPhase.PLAYING;
      }
      this.callbacks?.emitState();
      return;
    }

    if (
      this.phase === WhoAmIPhase.PLAYING &&
      this.players.every((p) => this.discoveredOrder.includes(p.id))
    ) {
      this.endGame();
      return;
    }

    this.callbacks?.emitState();
  }

  public getPlayerStatuses(): Record<string, RoomPlayerStatus> {
    const statuses: Record<string, RoomPlayerStatus> = {};
    for (const p of this.players) {
      if (this.phase === WhoAmIPhase.ASSIGNING) {
        const record = this.findAssignmentByAuthor(p.id);
        statuses[p.id] = record?.identity ? 'confirmed' : 'waiting';
      } else if (this.phase === WhoAmIPhase.APPROVING) {
        const myWritten = this.findAssignmentByAuthor(p.id);
        if (myWritten?.status === 'NEEDS_REVISION') {
          statuses[p.id] = 'master_choosing';
        } else {
          const pendingToVote = this.getVisibleProposals(p.id).some(
            (prop) => prop.status === 'PENDING' && prop.myVote === null,
          );
          statuses[p.id] = pendingToVote ? 'waiting' : 'confirmed';
        }
      } else {
        statuses[p.id] = this.discoveredOrder.includes(p.id) ? 'confirmed' : 'waiting';
      }
    }
    return statuses;
  }

  public getStateForHost(): WhoAmIModeState | null {
    return this.buildState(null);
  }

  public getStateForPlayer(playerId: string): WhoAmIModeState | null {
    return this.buildState(playerId);
  }

  public cleanup(): void {
    this.active = false;
    this.gameEnded = false;
    this.players = [];
    this.phase = WhoAmIPhase.ASSIGNING;
    this.assignments.clear();
    this.discoveredOrder = [];
    this.callbacks = null;
  }

  private buildState(playerId: string | null): WhoAmIModeState | null {
    if (!this.active && !this.gameEnded) return null;

    const myWritten = playerId ? this.findAssignmentByAuthor(playerId) : null;
    const myTarget = myWritten ? this.players.find((p) => p.id === myWritten.targetId) : null;

    const records = Array.from(this.assignments.values());
    const assignedCount = records.filter((r) => r.identity !== null).length;
    const approvedCount = records.filter((r) => r.status === 'APPROVED').length;
    const revisionCount = records.filter((r) => r.status === 'NEEDS_REVISION').length;

    const cards: WhoAmIIdentityCard[] = this.players.map((p) => {
      const record = this.assignments.get(p.id);
      const isSelf = playerId === p.id;
      const discoveredIdx = this.discoveredOrder.indexOf(p.id);
      const isDiscovered = discoveredIdx !== -1;

      let identity: string | null = null;
      if (this.gameEnded) {
        identity = record?.identity ?? null;
      } else if (this.phase === WhoAmIPhase.PLAYING) {
        if (playerId === null) {
          // Host screen never spoils identities during PLAYING
          identity = isDiscovered ? (record?.identity ?? null) : null;
        } else {
          // Player NEVER receives their own identity until discovered or game ended
          identity = isSelf && !isDiscovered ? null : (record?.identity ?? null);
        }
      }

      return {
        playerId: p.id,
        playerName: p.name,
        identity,
        discoveredOrder: isDiscovered ? discoveredIdx + 1 : null,
        isSelf,
      };
    });

    return {
      mode: GameModeId.WHO_AM_I,
      phase: this.phase,
      myTargetId: myTarget?.id ?? null,
      myTargetName: myTarget?.name ?? null,
      mySubmittedIdentity: myWritten?.identity !== null && myWritten !== null,
      needsMyRevision: myWritten?.status === 'NEEDS_REVISION',
      proposalsToVote:
        playerId && this.phase === WhoAmIPhase.APPROVING
          ? this.getVisibleProposals(playerId)
          : [],
      cards,
      assignedCount,
      approvedCount,
      revisionCount,
      discoveredCount: this.discoveredOrder.length,
      totalCount: this.players.length,
    };
  }

  private findAssignmentByAuthor(authorId: string): AssignmentRecord | null {
    for (const record of this.assignments.values()) {
      if (record.authorId === authorId) return record;
    }
    return null;
  }

  private getValidators(record: AssignmentRecord): ModePlayerInfo[] {
    return this.players.filter((p) => p.id !== record.targetId && p.id !== record.authorId);
  }

  private getVisibleProposals(playerId: string): WhoAmIProposalView[] {
    const views: WhoAmIProposalView[] = [];
    for (const record of this.assignments.values()) {
      if (record.targetId === playerId || record.authorId === playerId) continue;
      if (record.identity === null) continue;
      const target = this.players.find((p) => p.id === record.targetId);
      if (!target) continue;

      const validators = this.getValidators(record);
      let approveCount = 0;
      let rejectCount = 0;
      for (const v of validators) {
        const vote = record.votes.get(v.id);
        if (vote === true) approveCount += 1;
        else if (vote === false) rejectCount += 1;
      }
      const myRawVote = record.votes.get(playerId);

      views.push({
        targetId: record.targetId,
        targetName: target.name,
        identity: record.identity,
        status: record.status,
        approveCount,
        rejectCount,
        validatorCount: validators.length,
        myVote: myRawVote === true ? 'approve' : myRawVote === false ? 'reject' : null,
      });
    }
    return views;
  }

  private submitIdentity(authorId: string, rawIdentity: string): ActionResult {
    const clean = rawIdentity.trim();
    if (!clean) {
      return { ok: false, error: 'Escreva quem/o que o jogador será.' };
    }
    if (clean.length > MAX_IDENTITY_LENGTH) {
      return { ok: false, error: `Máximo de ${MAX_IDENTITY_LENGTH} caracteres.` };
    }

    const record = this.findAssignmentByAuthor(authorId);
    if (!record) {
      return { ok: false, error: 'Alvo não encontrado.' };
    }

    if (this.phase === WhoAmIPhase.ASSIGNING) {
      record.identity = clean;
      record.status = 'PENDING';
      record.votes.clear();
      if (this.allAssignmentsSubmitted()) {
        this.advanceAfterAssigning();
      }
      this.callbacks?.emitState();
      return { ok: true };
    }

    if (this.phase === WhoAmIPhase.APPROVING && record.status === 'NEEDS_REVISION') {
      record.identity = clean;
      record.status = 'PENDING';
      record.votes.clear();
      this.callbacks?.emitState();
      return { ok: true };
    }

    return { ok: false, error: 'Não é possível editar a identidade agora.' };
  }

  private voteProposal(validatorId: string, targetId: string, approve: boolean): ActionResult {
    if (this.phase !== WhoAmIPhase.APPROVING) {
      return { ok: false, error: 'Não está em fase de aprovação.' };
    }
    const record = this.assignments.get(targetId);
    if (!record || record.identity === null) {
      return { ok: false, error: 'Proposta não encontrada.' };
    }
    if (validatorId === record.targetId || validatorId === record.authorId) {
      return { ok: false, error: 'Você não pode votar nesta proposta.' };
    }
    if (record.status !== 'PENDING') {
      return { ok: false, error: 'Esta proposta já foi decidida.' };
    }

    record.votes.set(validatorId, approve);
    this.evaluateProposal(record);

    if (this.allAssignmentsApproved()) {
      this.phase = WhoAmIPhase.PLAYING;
    }

    this.callbacks?.emitState();
    return { ok: true };
  }

  private evaluateProposal(record: AssignmentRecord): void {
    if (record.identity === null) return;
    const validators = this.getValidators(record);
    if (validators.length === 0) {
      record.status = 'APPROVED';
      return;
    }

    let approveCount = 0;
    let rejectCount = 0;
    for (const v of validators) {
      const vote = record.votes.get(v.id);
      if (vote === true) approveCount += 1;
      else if (vote === false) rejectCount += 1;
    }

    const rejectThreshold = Math.ceil(validators.length / 2);
    if (rejectCount >= rejectThreshold) {
      record.status = 'NEEDS_REVISION';
    } else if (approveCount > validators.length - rejectThreshold) {
      record.status = 'APPROVED';
    } else if (approveCount + rejectCount === validators.length) {
      record.status = rejectCount >= rejectThreshold ? 'NEEDS_REVISION' : 'APPROVED';
    }
  }

  private markDiscovered(playerId: string): ActionResult {
    if (this.phase !== WhoAmIPhase.PLAYING) {
      return { ok: false, error: 'A partida não está em andamento.' };
    }
    if (this.discoveredOrder.includes(playerId)) {
      return { ok: false, error: 'Você já registrou que descobriu.' };
    }

    this.discoveredOrder.push(playerId);
    if (this.config.allowSelfDiscoveryPoints) {
      const rankIndex = this.discoveredOrder.length - 1;
      const pts = Math.max(1, this.players.length - rankIndex);
      this.callbacks?.awardPoints({ [playerId]: pts });
    }

    if (this.players.every((p) => this.discoveredOrder.includes(p.id))) {
      this.endGame();
      return { ok: true };
    }

    this.callbacks?.emitState();
    return { ok: true };
  }

  private allAssignmentsSubmitted(): boolean {
    if (this.assignments.size === 0) return false;
    for (const record of this.assignments.values()) {
      if (record.identity === null) return false;
    }
    return true;
  }

  private allAssignmentsApproved(): boolean {
    if (this.assignments.size === 0) return false;
    for (const record of this.assignments.values()) {
      if (record.status !== 'APPROVED') return false;
    }
    return true;
  }

  private advanceAfterAssigning(): void {
    if (this.players.length <= 2) {
      for (const record of this.assignments.values()) {
        record.status = 'APPROVED';
      }
      this.phase = WhoAmIPhase.PLAYING;
      return;
    }
    this.phase = WhoAmIPhase.APPROVING;
  }

  private endGame(): void {
    this.active = false;
    this.gameEnded = true;
    this.callbacks?.finishGame();
  }
}
