import type { Pose } from './pose';
import type { Point } from './types';
import { PITCH } from './view';

const HEART = '<svg viewBox="0 0 24 22"><path d="M12 21C5 15.5 1.5 12 1.5 7.3A5.6 5.6 0 0 1 12 4.6a5.6 5.6 0 0 1 10.5 2.7C22.5 12 19 15.5 12 21Z" fill="#e5484d"/><ellipse cx="7" cy="7" rx="2.2" ry="1.6" fill="#fff" opacity=".6" transform="rotate(-35 7 7)"/></svg>';

/** Hearts and sleepy letters that float up from the head and then remove themselves. */
export function createEffects(host: HTMLElement) {
  const float = (kind: 'heart' | 'z', at: Point, k: number, drift: number, delay: number, size: number) => {
    const el = document.createElement('span');
    el.className = `float ${kind}`;
    el.setAttribute('aria-hidden', 'true');
    el.innerHTML = kind === 'heart' ? HEART : 'z';
    el.style.cssText = `left:${at.x}px;top:${at.y}px;--drift:${drift * k}px;--size:${size * k}px;--k:${k};animation-delay:${delay}s`;
    el.addEventListener('animationend', () => el.remove());
    host.append(el);
  };
  /** Where the top of the head is on the screen. */
  const head = (dog: Point, p: Pose, k: number): Point => ({
    x: dog.x + p.headAt[0] * k,
    y: dog.y - (p.headAt[1] * Math.cos(PITCH) - p.headAt[2] * Math.sin(PITCH) + 30) * k,
  });
  return {
    hearts(dog: Point, p: Pose, k: number) {
      const at = head(dog, p, k);
      // The middle one goes first and the outer ones follow, so they fan out evenly
      for (let i = -2; i <= 2; i++) float('heart', at, k, i * 24 + Math.random() * 10 - 5, Math.abs(i) * 0.1, 14 + Math.random() * 9);
    },
    snore(dog: Point, p: Pose, k: number) { float('z', head(dog, p, k), k, 26, 0, 20); },
  };
}
