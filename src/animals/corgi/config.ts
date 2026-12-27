import type { AnimalConfig } from '../../types';

export const corgi: AnimalConfig = {
  id: 'corgi',
  label: 'corgi',
  width: { desktop: 120, phone: 88 },
  topSpeed: 700,
  grip: 3200,
  brake: 1900,
  chase: { start: 120, stop: 60 },
  rest: { sit: 0.3, yawn: 6, sleep: 8, wake: 0.35 },
  happyFor: 0.8,
  pickFor: 0.3,
  carryFor: 5,
  eatFor: 1,
  reach: 56,
  hit: { rx: 54, ry: 38, up: 40 },
  noseUp: 52,
  turnSpeed: 13,
  stride: 38,
};
