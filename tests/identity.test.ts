import { describe, expect, it } from 'vitest';
import { cleanName, isFriendsPage, limitName, makeLink, parseSaved, readLink } from '../src/identity';

const FAMILY = '👨‍👩‍👧‍👦'; // one visible character, 11 code units
const SCOTLAND = '\u{1F3F4}\u{E0067}\u{E0062}\u{E0073}\u{E0063}\u{E0074}\u{E007F}'; // a flag built from invisible tag characters

describe('names', () => {
  it.each([
    ['Mochi', 'Mochi'],
    ['  Mochi \u3000', 'Mochi'],
    ['小 麻糬', '小 麻糬'],
    ['मोची', 'मोची'],
    ['O\'Neil & "C"', 'O\'Neil & "C"'],
    ['<b>Rex</b>', '<b>Rex</b>'],
    [`${FAMILY}❤️${SCOTLAND}`, `${FAMILY}❤️${SCOTLAND}`],
  ])('keeps what was typed, apart from spaces at the ends: %j', (typed, name) => {
    expect(cleanName(typed)).toBe(name);
  });

  it.each([
    ['line break and tab', 'Mo\n\tchi'],
    ['right-to-left override', '\u202EMochi\u2066'],
    ['zero-width space and byte order mark', 'Mo\u200Bchi\uFEFF'],
    ['half of an emoji', 'Mochi\uD83D'],
    ['blank Hangul letter', 'Mochi\u3164'],
    ['joiner with nothing to join', '\u200DMochi'],
  ])('removes invisible characters: %s', (_, typed) => {
    expect(cleanName(typed)).toBe('Mochi');
  });

  it.each(['', '   ', '\u200B\u200D', '\u3164', '\uFE0F'])('uses the default when nothing visible is left: %j', (typed) => {
    expect(cleanName(typed)).toBe('Biscuit');
  });

  it('counts visible characters, not bytes, up to 12', () => {
    expect(cleanName('abcdefghijklm')).toBe('abcdefghijkl');
    expect(cleanName(FAMILY.repeat(13))).toBe(FAMILY.repeat(12));
    expect(cleanName('abcdefghijk m')).toBe('abcdefghijk');
  });

  it('refuses a character with a tower of accents on it', () => {
    expect(cleanName(`Rex${'e' + '\u0301'.repeat(200)}`)).toBe('Rex');
  });

  it('leaves a space at the end alone while someone is still typing', () => {
    expect(limitName('Mr ')).toBe('Mr ');
    expect(limitName('Mr Biscuit the 3rd')).toBe('Mr Biscuit t');
    expect(limitName('')).toBe('');
  });
});

describe('links', () => {
  it('looks like the one in the PRD', () => {
    expect(makeLink('https://dog.example/', { name: 'Mochi', collar: 'red' })).toBe('https://dog.example/hi#n=Mochi&c=red');
  });

  it('stays inside the folder the site is in', () => {
    expect(makeLink('https://dog.example/some/folder/', { name: 'Mochi', collar: 'red' })).toBe('https://dog.example/some/folder/hi#n=Mochi&c=red');
  });

  it.each([
    ['/hi', '/', true], ['/hi.html', '/', true], ['/hi/', '/', true], ['/', '/', false], ['/index.html', '/', false],
    ['/folder/hi', '/folder/', true], ['/folder/hi.html', '/folder/', true], ['/folder/', '/folder/', false],
    ['/hi', '/folder/', false], ['/folder/high', '/folder/', false], ['/folder/other/hi', '/folder/', false],
  ])('knows a friend\'s page: %s in %s is %s', (path, base, friends) => {
    expect(isFriendsPage(path, base)).toBe(friends);
  });

  it('leaves no character in it that a chat app could cut off or turn into bold text', () => {
    const link = makeLink('https://dog.example/', { name: "*_~(Ab)!'. ", collar: 'blue' });
    expect(link.split('#')[1]).toMatch(/^n=[A-Za-z0-9%.-]+&c=blue$/);
  });

  it.each(['Mochi', '小 麻糬', 'A+B & C=D#1', '100%', "*_~(Ab)!'", '<b>Rex</b>', `${FAMILY}❤️${SCOTLAND}`, 'مشمش'])('brings the name back unchanged: %s', (name) => {
    expect(readLink(new URL(makeLink('https://dog.example/', { name, collar: 'green' })).hash)).toEqual({ name, collar: 'green' });
  });

  it.each([
    ['nothing at all', '', 'Biscuit', 'red'],
    ['only #', '#', 'Biscuit', 'red'],
    ['no name', '#c=blue', 'Biscuit', 'blue'],
    ['no colour', '#n=Mochi', 'Mochi', 'red'],
    ['unknown colour', '#n=Mochi&c=plaid', 'Mochi', 'red'],
    ['a colour that is a built-in word', '#n=Mochi&c=constructor', 'Mochi', 'red'],
    ['a name cut off in the middle of a character', '#n=%E9%BA%BB%E7%B3&c=blue', 'Biscuit', 'blue'],
    ['a stray percent sign', '#n=%&c=blue', '%', 'blue'],
    ['a name that is far too long', `#n=${'x'.repeat(5000)}&c=blue`, 'xxxxxxxxxxxx', 'blue'],
  ])('copes with %s', (_, hash, name, collar) => {
    expect(readLink(hash)).toEqual({ name, collar });
  });
});

describe('the dog saved on this device', () => {
  it('comes back as it was', () => {
    expect(parseSaved('{"name":"Mochi","collar":"blue"}')).toEqual({ name: 'Mochi', collar: 'blue' });
  });

  it.each([null, '', 'Mochi', 'null', '7', '[]'])('is nobody when the saved text is %j', (text) => {
    expect(parseSaved(text)).toBeNull();
  });

  it('repairs the damaged half only', () => {
    expect(parseSaved('{"name":5,"collar":"blue"}')).toEqual({ name: 'Biscuit', collar: 'blue' });
    expect(parseSaved('{"name":"Mochi","collar":["red"]}')).toEqual({ name: 'Mochi', collar: 'red' });
  });
});
