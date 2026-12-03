import { readFileSync } from 'node:fs';
import { runInNewContext } from 'node:vm';
import assert from 'node:assert/strict';

const html = readFileSync('index.html', 'utf8');
const app = readFileSync('app.js', 'utf8');
const bookMatch = app.match(/const BOOKS=(\[[\s\S]*?\]);/);
assert.ok(bookMatch, 'Não foi possível localizar a lista central de livros em app.js.');
const books = JSON.parse(bookMatch[1]);
assert.equal(books.length, 66, 'A lista central deve conter 66 livros.');
assert.equal(new Set(books.map(book => book.name)).size, 66, 'Há nomes de livros duplicados.');
assert.ok(books.every(book => Number.isInteger(book.chapters) && book.chapters > 0), 'Há livro com número de capítulos inválido.');

const scripts = [...html.matchAll(/<script[^>]+src=["']([^"']+)["']/g)]
  .map(match => match[1].split('?')[0])
  .filter(path => path.endsWith('.js') && path !== 'app.js' && path !== 'book-art.js');
const windowData = {};
for (const path of scripts) {
  const source = readFileSync(path, 'utf8');
  try {
    runInNewContext(source, { window: windowData, console });
  } catch (error) {
    throw new Error('Falha ao carregar script de dados ' + path + ': ' + error.message);
  }
}

let loadedChapters = 0;
let loadedVerses = 0;
const warnings = [];
for (let index = 0; index < books.length; index++) {
  const mapping = app.match(new RegExp('currentBook===' + index + '\\?([A-Z0-9_]+)_TEXT'));
  assert.ok(mapping, 'Livro sem mapeamento de texto em app.js: ' + books[index].name);
  const variable = mapping[1];
  const chapters = index === 0 ? windowData.GENESIS_TEXT : windowData[variable + '_TEXT'];
  assert.ok(chapters && typeof chapters === 'object', 'Fonte de texto ausente ou inválida para ' + books[index].name + ' (' + variable + ').');
  const keys = Object.keys(chapters).filter(key => /^\\d+$/.test(key));
  for (const key of keys) {
    const chapter = Number(key);
    assert.ok(chapter >= 1 && chapter <= books[index].chapters,
      books[index].name + ': capítulo fora do intervalo: ' + key);
    const verses = chapters[key];
    assert.ok(Array.isArray(verses), books[index].name + ' ' + key + ': capítulo não é uma lista de versículos.');
    assert.ok(verses.length > 0, books[index].name + ' ' + key + ': capítulo vazio.');
    verses.forEach((verse, position) => {
      assert.equal(typeof verse, 'string', books[index].name + ' ' + key + ' posição ' + (position + 1) + ': texto não é string.');
      assert.ok(verse.trim(), books[index].name + ' ' + key + ' posição ' + (position + 1) + ': entrada vazia.');
    });
    loadedChapters++;
    loadedVerses += verses.length;
  }
  const missing = Array.from({ length: books[index].chapters }, (_, i) => i + 1).filter(chapter => !Object.hasOwn(chapters, chapter));
  if (missing.length) warnings.push(books[index].name + ': ' + missing.length + '/' + books[index].chapters + ' capítulos sem texto-base (capítulos: ' + missing.join(', ') + ')');
}

console.log('Auditoria estrutural concluída:');
console.log('- Livros: ' + books.length + '/66 com mapeamento.');
console.log('- Capítulos com texto-base carregado: ' + loadedChapters + '.');
console.log('- Posições de texto não vazias: ' + loadedVerses + '.');
console.log('- Scripts de dados carregados: ' + scripts.length + '.');
if (warnings.length) {
  console.log('Avisos de cobertura (não são falhas técnicas):');
  warnings.forEach(warning => console.log('  • ' + warning));
}
