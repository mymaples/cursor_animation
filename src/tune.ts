import type { AnimalConfig, Dog } from './types';

type Slider = [label: string, min: number, max: number, step: number, get: (c: AnimalConfig) => number, set: (c: AnimalConfig, v: number) => void];

const SLIDERS: Slider[] = [
  ['Top speed', 200, 1400, 20, (c) => c.topSpeed, (c, v) => { c.topSpeed = v; }],
  ['Grip', 2000, 9000, 100, (c) => c.grip, (c, v) => { c.grip = v; }],
  ['Braking', 500, 1950, 50, (c) => c.brake, (c, v) => { c.brake = v; }],
  ['Starts at', 80, 300, 5, (c) => c.chase.start, (c, v) => { c.chase.start = v; }],
  ['Stops at', 10, 75, 5, (c) => c.chase.stop, (c, v) => { c.chase.stop = v; }],
  ['Turning', 4, 24, 1, (c) => c.turnSpeed, (c, v) => { c.turnSpeed = v; }],
  ['Stride', 16, 60, 1, (c) => c.stride, (c, v) => { c.stride = v; }],
];

/** Settings panel for trying things out. Returns a function to call once a frame. */
export function openPanel(cfg: AnimalConfig, original: AnimalConfig, dog: () => Dog, sharpness: () => number) {
  const panel = document.createElement('form');
  panel.id = 'panel';
  panel.innerHTML = `
    <output id="stats"></output>
    ${SLIDERS.map(([label, min, max, step], i) => `<label class="slider"><span>${label}</span><input type="range" data-i="${i}" min="${min}" max="${max}" step="${step}"><output></output></label>`).join('')}
    <button type="button">Reset</button>`;
  document.body.append(panel);

  const show = () => {
    panel.querySelectorAll<HTMLInputElement>('[data-i]').forEach((el) => {
      const value = SLIDERS[Number(el.dataset.i)][4](cfg);
      el.value = String(value);
      (el.nextElementSibling as HTMLOutputElement).value = String(value);
    });
  };
  panel.addEventListener('input', (e) => {
    const el = e.target as HTMLInputElement;
    SLIDERS[Number(el.dataset.i)][5](cfg, Number(el.value));
    show();
  });
  panel.querySelector('button')!.addEventListener('click', () => { Object.assign(cfg, structuredClone(original)); show(); });
  show();

  const stats = panel.querySelector<HTMLOutputElement>('#stats')!;
  let frames = 0, time = 0;
  return (seconds: number) => {
    frames++; time += seconds;
    if (time < 0.25) return;
    const d = dog();
    stats.value = `${Math.round(frames / time)} fps · ${d.state} · ${Math.round(Math.hypot(d.vx, d.vy))} px/s · sharpness ${sharpness()}`;
    frames = 0; time = 0;
  };
}
