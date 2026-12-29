import type { ModeRuntimeDeps, TimerHandle } from '../modes/types.js';

interface ScheduledTask {
  id: number;
  runAt: number;
  fn: () => void;
  cancelled: boolean;
}

export class FakeClock {
  private currentMs = 1_000_000;
  private nextId = 1;
  private tasks: ScheduledTask[] = [];

  public now = (): number => this.currentMs;

  public setTimer = (fn: () => void, ms: number): TimerHandle => {
    const task: ScheduledTask = {
      id: this.nextId++,
      runAt: this.currentMs + ms,
      fn,
      cancelled: false,
    };
    this.tasks.push(task);
    return task.id as unknown as TimerHandle;
  };

  public clearTimer = (handle: TimerHandle): void => {
    const targetId = handle as unknown as number;
    const task = this.tasks.find((t) => t.id === targetId);
    if (task) {
      task.cancelled = true;
    }
  };

  public advance(ms: number): void {
    const targetMs = this.currentMs + ms;

    while (true) {
      const next = this.tasks
        .filter((t) => !t.cancelled && t.runAt <= targetMs)
        .sort((a, b) => a.runAt - b.runAt || a.id - b.id)[0];

      if (!next) break;
      next.cancelled = true;
      this.currentMs = next.runAt;
      next.fn();
    }

    this.currentMs = targetMs;
  }

  public runtimeDeps(randomValue = 0): ModeRuntimeDeps {
    return {
      random: () => randomValue,
      now: this.now,
      setTimer: this.setTimer,
      clearTimer: this.clearTimer,
    };
  }
}
