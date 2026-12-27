import type { Point } from './types';

export type ToyKind = 'ball' | 'treat';
const KINDS: ToyKind[] = ['ball', 'treat'];

/** The two picture buttons. Pressing one picks that toy for clicks on the grass, and uses it at once from the button. */
export function startToybar(onPress: (kind: ToyKind, from: Point) => void) {
  const button = (kind: ToyKind) => document.getElementById(kind)!;
  let picked: ToyKind = 'ball';
  for (const kind of KINDS) {
    button(kind).addEventListener('click', () => {
      picked = kind;
      for (const each of KINDS) button(each).setAttribute('aria-pressed', String(each === kind));
      const { left, width, top } = button(kind).getBoundingClientRect();
      onPress(kind, { x: left + width / 2, y: top });
    });
  }
  return {
    get picked() { return picked; },
    /** There is no room for another one: shake its button. */
    refuse(kind: ToyKind) {
      if (matchMedia('(prefers-reduced-motion: reduce)').matches) return;
      const picture = button(kind).firstElementChild!;
      for (const a of picture.getAnimations()) a.cancel();
      picture.animate({ translate: ['0', '-4px', '4px', '-3px', '2px', '0'] }, { duration: 350 });
    },
  };
}
