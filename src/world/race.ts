import type { Vector3 } from 'three';
import type { Gate } from './gates';

/**
 * Lap logic. Gates must be flown in order. Gate 1 is start/finish: the first
 * pass starts the clock; passing it again after all the others completes a lap.
 * Times are in simulation seconds, so pausing doesn't count.
 */
export class Race {
  /** Index of the gate to fly through next. */
  next = 0;
  /** Laps completed this run. */
  laps = 0;
  /** Sim time the current lap started, or null before the first pass of gate 1. */
  lapStart: number | null = null;
  lastLap: number | null = null;
  bestLap: number | null = null;
  private readonly passed: boolean[];

  constructor(private readonly gates: Gate[]) {
    this.passed = gates.map(() => false);
  }

  get gateCount(): number {
    return this.gates.length;
  }

  /** Back to the start: clock stopped, all gates unlit. Best lap is kept. */
  reset(): void {
    this.next = 0;
    this.laps = 0;
    this.lapStart = null;
    this.passed.fill(false);
  }

  /**
   * Call once per physics step with the drone's motion for that step.
   * Returns 'lap' when a lap is completed, 'gate' for any other gate passed, else null.
   */
  check(from: Vector3, to: Vector3, simTime: number): 'gate' | 'lap' | null {
    const gate = this.gates[this.next];
    if (!gate || !gate.crossed(from, to)) return null;
    let event: 'gate' | 'lap' = 'gate';

    if (this.next === 0) {
      if (this.lapStart !== null) {
        const lap = simTime - this.lapStart;
        this.lastLap = lap;
        this.bestLap = this.bestLap === null ? lap : Math.min(this.bestLap, lap);
        this.laps++;
        event = 'lap';
      }
      this.lapStart = simTime;
      this.passed.fill(false);
    }
    this.passed[this.next] = true;
    this.next = (this.next + 1) % this.gates.length;
    return event;
  }

  /** Update gate colours: passed = green, next = pulsing, others idle. */
  updateLooks(time: number): void {
    const pulse = 0.5 + 0.5 * Math.sin(time * 6);
    this.gates.forEach((g, i) => g.setLook(this.passed[i] ? 'passed' : i === this.next ? 'next' : 'idle', pulse));
  }
}
