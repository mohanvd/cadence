import assert from 'node:assert/strict';
import { test } from 'node:test';
import { describeBeside, readSuffix } from './beside.ts';
import { formatLanguage } from './format.ts';

const names = (film: string, ...files: string[]) =>
  describeBeside(`D:\\Films\\${film}`, files.map((file) => `D:\\Films\\${file}`)).map(
    ({ name }) => name,
  );

test('a language is read from a code or a word', () => {
  assert.equal(readSuffix('.ar').language, 'ar');
  assert.equal(readSuffix('.eng').language, 'eng');
  assert.equal(readSuffix('.pt-BR').language, 'pt-BR');
  assert.equal(readSuffix('_pt_BR').language, 'pt-BR');
  assert.equal(readSuffix('-en').language, 'en');
  assert.equal(readSuffix(' [French]').language, 'fr');
  assert.equal(readSuffix('.2_English').language, 'en');
  assert.equal(readSuffix('.ar.2').language, 'ar');
});

test('a language is read in Arabic', () => {
  for (const word of ['عربي', 'عربية', 'العربية']) {
    assert.equal(readSuffix(`.${word}`).language, 'ar', word);
  }
  for (const word of ['انجليزي', 'إنجليزي', 'الإنجليزية']) {
    assert.equal(readSuffix(`.${word}`).language, 'en', word);
  }
});

test('what is not a language is not taken for one', () => {
  assert.deepEqual(readSuffix(''), {});
  assert.deepEqual(readSuffix('.commentary'), {});
  assert.deepEqual(readSuffix('.1080p.BluRay'), {});
});

test('signs and sounds are told from the language', () => {
  assert.deepEqual(readSuffix('.en.forced'), { language: 'en', kind: 'signs only' });
  assert.deepEqual(readSuffix('.en-sdh'), { language: 'en', kind: 'with sounds' });
  assert.deepEqual(readSuffix('.en.hi'), { language: 'en', kind: 'with sounds' });
  assert.deepEqual(readSuffix('.hi'), { language: 'hi' });
});

test('files are listed by language, and one that names none is last', () => {
  assert.deepEqual(names('Film.mkv', 'Film.srt', 'Film.en.ass', 'Film.ar.srt'), [
    formatLanguage('ar'),
    formatLanguage('en'),
    'Film.srt',
  ]);
});

test('two in one language can be told apart', () => {
  const english = formatLanguage('en');
  assert.deepEqual(names('Film.mkv', 'Film.en.ass', 'Film.en.srt'), [
    `${english}, en.ass`,
    `${english}, en.srt`,
  ]);
  assert.deepEqual(names('Film.mkv', 'Film.en.forced.srt', 'Film.en.srt'), [english, english]);
});

test('an Arabic film is read like any other', () => {
  assert.deepEqual(names('الفيلم الأول.mkv', 'الفيلم الأول.srt', 'الفيلم الأول.عربي.srt'), [
    formatLanguage('ar'),
    'الفيلم الأول.srt',
  ]);
});
