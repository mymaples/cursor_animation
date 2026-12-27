import type { AnimalConfig, State } from './types';

/** Below this speed (px per second, full-size animal) it counts as standing still. */
const STILL = 8;
/** It will not set off for a place this close, which stops it fidgeting at the edge of the lawn. */
const WORTH_MOVING = 24;
const ARRIVED = 3;

export interface Mind {
  state: State;
  /** Seconds in this state. Standing counts only while still, and sitting only while nobody moves the cursor. */
  time: number;
}

/** What the visitor did since the last step. */
export interface Signals {
  /** Moved the cursor, touched the screen or pressed a key */
  input: boolean;
  /** Clicked the animal */
  petted: boolean;
}

export interface Senses extends Signals {
  /** Cursor to the edge of the animal; Infinity when there is no cursor yet */
  gap: number;
  /** Animal to the place where it wants to stop */
  toGoal: number;
  speed: number;
  /** Not on the lawn: still walking in, or the controls have just taken over the place where it was */
  outside: boolean;
}

/** Chooses the next state. All lengths are for a full-size animal. */
export function decide(now: Mind, s: Senses, dt: number, cfg: AnimalConfig): Mind {
  const start = (state: State): Mind => ({ state, time: 0 });
  const stay: Mind = { state: now.state, time: now.time + dt };
  if (s.petted && now.state !== 'happy') return start('happy'); // more clicks during the reaction change nothing

  switch (now.state) {
    case 'run': return !s.outside && (s.gap <= cfg.chase.stop || s.toGoal <= ARRIVED) ? start('stand') : stay;
    case 'happy': return stay.time >= cfg.happyFor ? start('stand') : stay;
    case 'sleep': return s.input || s.outside ? start('wake') : stay;
    case 'wake': return stay.time >= cfg.rest.wake ? start('sit') : stay;
  }
  if (s.outside || (s.gap > cfg.chase.start && s.toGoal > WORTH_MOVING)) return start('run');
  if (now.state === 'stand') return s.speed >= STILL ? start('stand') : stay.time >= cfg.rest.sit ? start('sit') : stay;
  if (s.input) return start('sit');
  return stay.time >= cfg.rest.sleep ? start('sleep') : stay;
}
