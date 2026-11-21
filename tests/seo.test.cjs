const { test } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');

const root = path.resolve(__dirname, '..');
const read = (file) => fs.readFileSync(path.join(root, file), 'utf8');
const base = 'https://ledexsoft.com';
const directory = '/Proyectos/PymepediaWeb/';

function tags(html, name) {
  return Array.from(html.matchAll(new RegExp('<' + name + '\\b[^>]*>', 'gi')), ([tag]) =>
    Object.fromEntries(Array.from(tag.matchAll(/([\w:-]+)="([^"]*)"/g), ([, key, value]) => [key, value])));
}

test('Spanish and Brazilian Portuguese pages have reciprocal, self-canonical URLs', () => {
  const sitemap = read('sitemap.xml');
  for (const [es, pt] of [['/', '/pt-br/'], [directory, '/pt-br/pymepedia/']]) {
    for (const [locale, route] of [['es', es], ['pt-BR', pt]]) {
      const html = read(route.slice(1) + 'index.html');
      assert.ok(html.includes('<html lang="' + locale + '">'));
      const links = tags(html, 'link');
      assert.deepEqual(links.filter((link) => link.rel === 'canonical').map((link) => link.href), [base + route]);
      assert.deepEqual(Object.fromEntries(links.filter((link) => link.hreflang).map((link) => [link.hreflang, link.href])),
        { es: base + es, 'pt-BR': base + pt, 'x-default': base + es });
      assert.equal(tags(html, 'meta').find((meta) => meta.property === 'og:url')?.content, base + route);
      assert.ok(sitemap.includes('<loc>' + base + route + '</loc>'));
      assert.ok(tags(html, 'a').some((link) => link.hreflang === (locale === 'es' ? 'pt-BR' : 'es')));
    }
  }
});

test('Pymepedia socials point to an existing asset and copy distinguishes web from beta features', () => {
  const html = read(directory.slice(1) + 'index.html');
  const metas = tags(html, 'meta');
  const image = metas.find((meta) => meta.property === 'og:image').content;
  assert.equal(new URL(image).origin, base);
  assert.ok(fs.existsSync(path.join(root, new URL(image).pathname)));
  assert.match(html, /app en beta/);
  assert.match(html, /href="#explora">Ver los sectores/);
  assert.match(html, /href="#beta">Solicitar acceso a la beta/);
  assert.ok(!html.includes('pymepedia.ledexsoft.com'));
});

test('beta product detail stays crawlable but noindex and outside sitemap', () => {
  assert.match(read('p.html'), /<meta name="robots" content="noindex,follow">/);
  assert.doesNotMatch(read('sitemap.xml'), /\/p\.html|\/oferta[s]?\//);
  assert.doesNotMatch(read('robots.txt'), /Disallow:\s*\/p\.html/);
});

test('new Portuguese entry points serve assets and navigation without language rewriting', () => {
  for (const route of ['/pt-br/', '/pt-br/pymepedia/']) {
    const html = read(route.slice(1) + 'index.html');
    assert.doesNotMatch(html, /site-language|googletagmanager/);
    const ids = new Set(Array.from(html.matchAll(/\bid="([^"]+)"/g), ([, id]) => id));
    for (const [tag, attribute] of [['a', 'href'], ['img', 'src'], ['script', 'src'], ['link', 'href']]) {
      for (const attrs of tags(html, tag)) {
        const target = attrs[attribute];
        if (!target || /^([a-z]+:|\/\/)/i.test(target)) continue;
        if (target.startsWith('#')) {
          assert.ok(ids.has(target.slice(1)), route + ' missing fragment ' + target);
          continue;
        }
        const url = new URL(target, base + route);
        const local = url.pathname.endsWith('/') ? url.pathname + 'index.html' : url.pathname;
        assert.ok(fs.existsSync(path.join(root, local)), route + ' missing ' + local);
      }
    }
  }
});

test('Pymepedia mobile button keeps Portuguese accessibility labels on toggle', () => {
  const vm = require('node:vm');
  const attributes = new Map([['aria-expanded', 'false']]);
  let click;
  let keydown;
  const button = {
    setAttribute: (key, value) => attributes.set(key, value),
    getAttribute: (key) => attributes.get(key),
    addEventListener: (event, callback) => { if (event === 'click') click = callback; },
  };
  const navigation = { classList: { toggle() {} }, addEventListener() {} };
  vm.runInNewContext(read(directory.slice(1) + 'js/main.js'), {
    document: {
      documentElement: { lang: 'pt-BR', classList: { add() {} } },
      querySelector: (selector) => ({ '.menu-toggle': button, '#main-nav': navigation })[selector],
      querySelectorAll: () => [],
      addEventListener: (event, callback) => { if (event === 'keydown') keydown = callback; },
    },
    window: { addEventListener() {} },
  });
  click();
  assert.equal(attributes.get('aria-expanded'), 'true');
  assert.equal(attributes.get('aria-label'), 'Fechar menu');
  keydown({ key: 'Escape' });
  assert.equal(attributes.get('aria-expanded'), 'false');
  assert.equal(attributes.get('aria-label'), 'Abrir menu');
});
