import { cleanName, COLLARS, collarOf, DEFAULT, isFriendsPage, limitName, makeLink, parseSaved, readLink, type Identity } from './identity';

const $ = <T extends HTMLElement>(id: string) => document.getElementById(id) as T;

const KEY = 'cursor-animals:dog'; // other sites on the same github.io address share this storage
const load = () => { try { return parseSaved(localStorage.getItem(KEY)); } catch { return null; } };
const save = (dog: Identity) => { try { localStorage.setItem(KEY, JSON.stringify(dog)); } catch { /* storage is blocked, so it lasts for this visit only */ } };

const HOME_TITLE = 'A corgi that follows your cursor'; // the same as in index.html
const BASE = import.meta.env.BASE_URL;
const visiting = () => isFriendsPage(location.pathname, BASE);
const touch = matchMedia('(pointer: coarse)');
const calm = matchMedia('(prefers-reduced-motion: reduce)');

/** The name tag, the buttons and the panels. Calls `onDog` whenever another dog, or another collar, is on screen. */
export function startControls(onDog: (dog: Identity) => void) {
  const naming = $<HTMLFormElement>('naming'), field = $<HTMLInputElement>('name-field');
  const link = $<HTMLFormElement>('link'), linkField = $<HTMLInputElement>('link-field');
  const parts = [$('buttons'), naming, link];
  /** The visitor's own dog, once they have made one */
  let mine = load();
  let shown = mine ?? DEFAULT;

  field.placeholder = DEFAULT.name;
  $('collars').append(...COLLARS.map(({ id, label, color }) => {
    const choice = document.createElement('label');
    choice.style.setProperty('--color', color);
    choice.innerHTML = `<input type="radio" name="collar" value="${id}"><i></i>${label}`;
    return choice;
  }));

  const open = (part: HTMLElement) => { for (const p of parts) p.hidden = p !== part; };

  const swing = () => {
    const tag = $('tag');
    for (const a of tag.getAnimations()) a.cancel();
    if (!calm.matches) tag.animate({ rotate: ['0deg', '7deg', '-5deg', '3deg', '-1deg', '0deg'] }, { duration: 1100, easing: 'ease-in-out' });
  };

  function show(dog: Identity) {
    if (dog.collar !== shown.collar) swing();
    shown = dog;
    const friends = visiting();
    document.documentElement.dataset.dog = friends ? 'friend' : 'mine';
    document.documentElement.style.setProperty('--collar', collarOf(dog.collar).color);
    for (const el of document.querySelectorAll('.name')) el.textContent = dog.name;
    if (friends) {
      const name = document.createElement('bdi');
      name.textContent = mine?.name ?? '';
      $('own').replaceChildren(...(mine ? ['Back to ', name] : ['Make your own']));
    }
    onDog(dog);
  }

  function keep(dog: Identity) { mine = dog; save(dog); show(dog); }

  function openNaming() {
    open(naming);
    field.value = shown.name;
    naming.querySelector<HTMLInputElement>(`[value="${shown.collar}"]`)!.checked = true;
    // On phones the keyboard would cover the collars, so it waits until the field is tapped
    if (touch.matches) naming.focus();
    else { field.focus(); field.select(); }
  }
  function closePanel() {
    const from = naming.hidden ? $('share') : $('rename');
    open($('buttons'));
    from.focus();
  }

  function edited(e: Event) {
    if (!(e as InputEvent).isComposing) { // leave the text alone while Chinese, Japanese and others are being composed
      const limited = limitName(field.value), caret = field.selectionStart ?? limited.length;
      if (limited !== field.value) { field.value = limited; field.setSelectionRange(caret, caret); }
    }
    keep({ name: cleanName(field.value), collar: String(new FormData(naming).get('collar')) });
  }
  naming.addEventListener('input', edited);
  naming.addEventListener('compositionend', edited);
  naming.addEventListener('submit', (e) => { edited(e); swing(); });
  for (const panel of [naming, link]) {
    panel.addEventListener('submit', (e) => { e.preventDefault(); closePanel(); });
    panel.addEventListener('keydown', (e) => { if (e.key === 'Escape' && !e.isComposing) closePanel(); });
  }
  $('rename').addEventListener('click', openNaming);

  $('own').addEventListener('click', () => {
    history.replaceState(null, '', BASE);
    document.title = HOME_TITLE;
    show(mine ?? DEFAULT);
    if (mine) $('rename').focus();
    else openNaming();
  });

  let clear = 0;
  function say(text: string) {
    clearTimeout(clear);
    $('status').textContent = text;
    clear = window.setTimeout(() => { $('status').textContent = ''; }, 2500);
  }

  $('share').addEventListener('click', async () => {
    const url = makeLink(location.origin + BASE, shown);
    if (touch.matches && 'share' in navigator) {
      try { return await navigator.share({ text: `Meet ${shown.name}!`, url }); } catch (e) {
        if ((e as Error).name === 'AbortError') return; // the visitor closed the sheet
      }
    }
    try {
      await navigator.clipboard.writeText(url);
      say('Link copied');
    } catch {
      open(link);
      linkField.value = url;
      linkField.focus();
      linkField.setSelectionRange(0, url.length, 'backward'); // backward, so the start of the link is in view
    }
  });

  const arrive = () => { open($('buttons')); show(visiting() ? readLink(location.hash) : mine ?? DEFAULT); };
  addEventListener('hashchange', () => { if (visiting()) arrive(); }); // another friend's link in the same tab
  arrive();
}
