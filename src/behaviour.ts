import type { AnimalConfig, Errand, State } from './types';

/** Below this speed (px per second, full-size animal) it counts as standing still. */
const STILL = 8;
/** It will not set off for a place this close, which stops it fidgeting at the edge of the lawn. */
const WORTH_MOVING = 24;
export const ARRIVED = 3;
/** Busy with a toy. Being petted does not interrupt this. */
export const BUSY: ReadonlySet<State> = new Set<State>(['fetch', 'pick', 'carry', 'give', 'eat']);
/** It carries a ball for at least this long, so that it is seen in its mouth. */
const SHOW_IT = 0.3;
/** It puts the ball down after this long, even if the cursor keeps it turning. */
const LET_GO = 1;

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
  /** The toy it should see to next */
  errand: Errand['kind'] | null;
  /** Its mouth can reach that toy now, and the toy has landed */
  there: boolean;
  /** Still turning on the spot */
  turning: boolean;
}

/** Chooses the next state. All lengths are for a full-size animal. */
export function decide(now: Mind, s: Senses, dt: number, cfg: AnimalConfig): Mind {
  const start = (state: State): Mind => ({ state, time: 0 });
  const stay: Mind = { state: now.state, time: now.time + dt };
  if (s.petted && now.state !== 'happy' && !BUSY.has(now.state)) return start('happy'); // more clicks during the reaction change nothing

  const toy = s.errand === 'ball' || s.errand === 'treat';
  const atCursor = !s.outside && (s.gap <= cfg.chase.stop || s.toGoal <= ARRIVED);
  switch (now.state) {
    case 'fetch': return !toy ? start('stand') : s.there ? start(s.errand === 'ball' ? 'pick' : 'eat') : stay;
    case 'pick': return stay.time >= cfg.pickFor ? start('carry') : stay;
    case 'carry': return stay.time >= cfg.carryFor ? start('stand') : stay.time >= SHOW_IT && atCursor ? start('give') : stay;
    case 'give': return stay.time >= cfg.pickFor && (!s.turning || stay.time >= LET_GO) ? start('stand') : stay;
    case 'eat': return stay.time >= cfg.eatFor ? start('stand') : stay;
    case 'run': if (!toy) return atCursor ? start('stand') : stay; break;
    case 'happy': return stay.time >= cfg.happyFor ? start('stand') : stay;
    case 'sleep': return s.input || s.outside || toy ? start('wake') : stay;
    case 'wake': return stay.time >= cfg.rest.wake ? start('sit') : stay;
  }
  if (toy) return start('fetch');
  if (s.outside || (s.gap > cfg.chase.start && s.toGoal > WORTH_MOVING)) return start('run');
  if (now.state === 'stand') return s.speed >= STILL ? start('stand') : stay.time >= cfg.rest.sit ? start('sit') : stay;
  if (s.input) return start('sit');
  return stay.time >= cfg.rest.sleep ? start('sleep') : stay;
}
