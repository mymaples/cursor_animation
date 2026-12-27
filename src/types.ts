export interface Point { x: number; y: number }

/** Where the dog's feet may go, in window pixels. */
export interface Lawn { left: number; right: number; top: number; bottom: number }

export type Side = 1 | -1;

/** Lengths are for a full-size animal. Phones shrink everything, speed included, by the same factor. */
export interface AnimalConfig {
  id: string;
  label: string;
  width: { desktop: number; phone: number };
  /** px per second */
  topSpeed: number;
  /** How hard it can push off or change direction, px per second squared */
  grip: number;
  /** How early it starts slowing down; lower is earlier. Must stay below grip or it overshoots. */
  brake: number;
  /** Distance from the cursor to the edge of the clickable area */
  chase: { start: number; stop: number };
  /** Seconds: standing still before it sits, then sitting with no input before it yawns and sleeps; and how long waking takes */
  rest: { sit: number; yawn: number; sleep: number; wake: number };
  /** Seconds the reaction to a click lasts */
  happyFor: number;
  /** Seconds it takes to pick up a ball or put it down, the longest it carries one, and how long it eats a treat */
  pickFor: number;
  carryFor: number;
  eatFor: number;
  /** Along the ground from its feet to its mouth, when the head is down */
  reach: number;
  /** Clickable area: an ellipse whose centre is `up` above the feet */
  hit: { rx: number; ry: number; up: number };
  /** Height of the nose above the feet, so it stops with the cursor in front of its face */
  noseUp: number;
  /** How quickly it turns round, radians per second */
  turnSpeed: number;
  /** How far a paw travels on the ground at top speed */
  stride: number;
}

export type State = 'run' | 'stand' | 'sit' | 'sleep' | 'wake' | 'happy'
  /** Running to a toy, picking up the ball, bringing it to the cursor, putting it down there, eating a treat */
  | 'fetch' | 'pick' | 'carry' | 'give' | 'eat';

/** What the toys on the lawn ask of the dog: go to a ball or a treat, or bring the ball it holds to the cursor. */
export interface Errand {
  kind: 'ball' | 'treat' | 'bring';
  /** Where the toy lies, or is going to land */
  spot: Point;
  /** It has landed */
  ready: boolean;
}

/** Where to stand, and which way to face, for its mouth to reach a spot. */
export interface Place extends Point { yaw: number; spot: Point }

export interface Dog {
  /** The point on the ground under the middle of the body */
  x: number; y: number;
  vx: number; vy: number;
  state: State;
  /** Seconds in this state, see Mind in behaviour.ts */
  time: number;
  /** Direction it faces on the ground, in radians: 0 is right, a quarter turn is towards the viewer */
  yaw: number;
  /** Turning on the spot to face the cursor */
  turning: boolean;
  /** Which way it will face once it arrives: 1 means it stops to the left of the cursor */
  side: Side;
  /** Where it is going to stand for the toy it is after */
  place: Place | null;
}
