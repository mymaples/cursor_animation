/** The camera looks down at the lawn by this angle. Distances up and down the screen are shorter than on the ground. */
export const PITCH = (35 * Math.PI) / 180;
export const SQUASH = Math.sin(PITCH);

/** Direction on the ground for a movement on the screen. */
export const groundAngle = (dx: number, dy: number) => Math.atan2(dy / SQUASH, dx);

/** The short way round from one direction to another, between -PI and PI. */
export function turnBetween(from: number, to: number): number {
  const d = (to - from) % (Math.PI * 2);
  return d > Math.PI ? d - Math.PI * 2 : d < -Math.PI ? d + Math.PI * 2 : d;
}
