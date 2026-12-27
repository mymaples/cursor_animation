/** Who the dog is. This is all that gets saved on the device and all that travels in a link. */
export interface Identity { name: string; collar: string }

/** The ids are part of every link that has been sent, so never rename or remove one. */
export const COLLARS = [
  { id: 'red', label: 'Red', color: '#e04038' },
  { id: 'pink', label: 'Pink', color: '#f27ba5' },
  { id: 'yellow', label: 'Yellow', color: '#f7cf2e' },
  { id: 'green', label: 'Green', color: '#2f9e5b' },
  { id: 'blue', label: 'Blue', color: '#2b74d9' },
  { id: 'purple', label: 'Purple', color: '#7d4bc4' },
];
export const collarOf = (id: string) => COLLARS.find((c) => c.id === id) ?? COLLARS[0];

export const DEFAULT: Identity = { name: 'Biscuit', collar: COLLARS[0].id };

const LONGEST_NAME = 12;
/** The longest real emoji are about 20 code units. More than this is a stack of accents or a chain of joined emoji. */
const LONGEST_CHARACTER = 24;
/** Characters nobody can see, except those that hold emoji and some scripts together. */
const INVISIBLE = /(?![\u200C\u200D\uFE0E\uFE0F\u{E0020}-\u{E007F}])[\p{Cc}\p{Cf}\p{Cs}\p{Zl}\p{Zp}\p{DI}\u2800]/gu;
const ONLY_JOINERS = /^\p{DI}+$/u;

const letters = new Intl.Segmenter();
/** Splits a text into what a person would call characters: a family emoji is one. */
const split = (text: string) => Array.from(letters.segment(text.replace(INVISIBLE, '')), (s) => s.segment)
  .filter((c) => c.length <= LONGEST_CHARACTER && !ONLY_JOINERS.test(c));

/** For a field that is still being typed in: keeps a space at the end and may be empty. */
export const limitName = (typed: string) => split(typed).slice(0, LONGEST_NAME).join('');
export const cleanName = (typed: string) => limitName(split(typed).join('').trim()).trim() || DEFAULT.name;

/** Also escapes the marks that encodeURIComponent leaves alone, because chat apps use them for bold text or cut the link there. */
const escape = (text: string) => encodeURIComponent(text).replace(/[!'()*_~]/g, (c) => `%${c.charCodeAt(0).toString(16).toUpperCase()}`);

/** `home` is the full address of the site, ending in a slash. */
export const makeLink = (home: string, dog: Identity) => `${home}hi#n=${escape(dog.name)}&c=${dog.collar}`;

/** Whether a path is the page that a shared link opens. `base` is the folder the site is in, such as / or /folder/. */
export const isFriendsPage = (path: string, base: string) => path.startsWith(base) && /^hi(\.html)?\/?$/.test(path.slice(base.length));

/** Reads the part of a link after #. Whatever is missing or damaged becomes the default. */
export function readLink(hash: string): Identity {
  const parts = new URLSearchParams(hash.replace(/^#/, ''));
  const name = parts.get('n') ?? '';
  return { name: name.includes('\uFFFD') ? DEFAULT.name : cleanName(name), collar: collarOf(parts.get('c') ?? '').id };
}

/** Reads what was saved on the device. Returns null when there is no dog yet. */
export function parseSaved(text: string | null): Identity | null {
  let saved: unknown;
  try { saved = JSON.parse(text ?? ''); } catch { return null; }
  if (typeof saved !== 'object' || saved === null || Array.isArray(saved)) return null;
  const { name, collar } = saved as Record<string, unknown>;
  return { name: cleanName(typeof name === 'string' ? name : ''), collar: collarOf(typeof collar === 'string' ? collar : '').id };
}
