import assert from 'node:assert/strict';
import { test } from 'node:test';
import { fold, indexOf, linkIn, search, searchAll } from './search.ts';

const entry = (name: string, ...rest: string[]) => ({
  name,
  index: indexOf(name, rest[0] ?? '', rest[1] ?? ''),
});
const names = (query: string, ...entries: ReturnType<typeof entry>[]) =>
  search(entries, ({ index }) => index, query).map((hit) => hit.entry.name);

test('the way a letter was typed does not matter', () => {
  assert.equal(fold('آخر'), fold('اخر'));
  assert.equal(fold('محاضرة'), fold('محاضره'));
  assert.equal(fold('Björk'), 'bjork');
  assert.equal(fold("Don't Stop"), 'dont stop');
  assert.deepEqual(names('اخر', entry('آخر قطار'), entry('أول قطار')), ['آخر قطار']);
});

test('a match in the name comes before one in the artist', () => {
  assert.deepEqual(names('north', entry('Low Tide', 'North Pier'), entry('North')), ['North', 'Low Tide']);
});

test('every word has to be found, in any field', () => {
  const song = entry('Slack Water', 'Harbour Static', 'Low Tide');
  assert.deepEqual(names('harbour slack', song), ['Slack Water']);
  assert.deepEqual(names('harbour fog', song), []);
});

test('the kind with the best match is first, and a kind with none is left out', () => {
  const found = searchAll(
    [
      { title: 'Films', entries: [entry('The Long Settling')] },
      { title: 'Songs', entries: [entry('Fog')] },
      { title: 'Commands', entries: [entry('Settings'), entry('Set aside'), entry('Reset')] },
    ],
    'set',
    2,
  );
  assert.deepEqual(
    found.map((shelf) => [shelf.title, shelf.entries.map(({ name }) => name)]),
    [
      ['Commands', ['Settings', 'Set aside']],
      ['Films', ['The Long Settling']],
    ],
  );
});

test('nothing typed finds nothing', () => {
  assert.deepEqual(names(' - ', entry('Fog')), []);
});

test('a link is only a link when it is all there is', () => {
  assert.equal(linkIn(' https://example.com/film.mp4 '), 'https://example.com/film.mp4');
  assert.equal(linkIn('see https://example.com'), null);
  assert.equal(linkIn('ftp://example.com/film.mp4'), null);
  assert.equal(linkIn('https://'), null);
});
