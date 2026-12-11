#!/usr/bin/env node
/**
 * hub.test.js — витрина тренажёров оформлена в общем языке СиСА.
 *
 * Проверяем:
 *   1. в шапке витрины есть общее меню разделов сайта — те же семь ссылок,
 *      что на itsliventsev.github.io и netsys_drive;
 *   2. страница подключает слой токенов и шрифты Golos Text / JetBrains Mono
 *      из своей папки, без CDN;
 *   3. карточки ведут на существующие тренажёры и материалы, а не в пустоту;
 *   4. витрина не тянет внешние стили, скрипты и картинки;
 *   5. ссылки на стили и скрипты несут ?v= с хэшем содержимого — иначе браузер
 *      десять минут держит старый CSS и применяет его к новому HTML.
 */
'use strict';

const assert = require('node:assert');
const fs = require('node:fs');
const path = require('node:path');
const { ROOT } = require('./helpers');

const read = (rel) => fs.readFileSync(path.join(ROOT, rel), 'utf8');

/* Общее меню сайта: подпись и адрес. Порядок пунктов — как на диске. */
const NAV = [
  ['Обзор', 'https://itsliventsev.github.io/'],
  ['Пространства', 'https://itsliventsev.github.io/stands/index.html'],
  ['Проекты', 'https://itsliventsev.github.io/projects.html'],
  ['Статьи', 'https://itsliventsev.github.io/articles.html'],
  ['Заметки', 'https://itsliventsev.github.io/blog.html'],
  ['Архив', 'https://itsliventsev.github.io/archive.html'],
  ['Справка', 'https://itsliventsev.github.io/faq.html']
];

/* Карточки витрины: адрес и заголовок. */
const CARDS = [
  ['simulators/twisted-pair/', 'Обжим витой пары'],
  ['simulators/network-socket/', 'Монтаж сетевых розеток'],
  ['simulators/socket-quest/', 'Смена в СетьПолисе'],
  ['simulators/patch-panel/', 'Монтаж коммутационной панели'],
  ['lessons/patch-panel/', 'Сценарий урока: монтаж панели'],
  ['materials/patch-panel/README.md', 'Методическая записка'],
  ['materials/patch-panel/sheets.html', 'Раздатки для бригад'],
  ['materials/patch-panel/scenario.docx', 'Сценарий проведения урока']
];

function run() {
  const html = read('index.html');

  /* 1. Общее меню сверху */
  const navBlock = html.match(/<nav class="topnav"[\s\S]*?<\/nav>/);
  assert.ok(navBlock, 'в шапке витрины нет общего меню .topnav');
  NAV.forEach(([label, href]) => {
    const link = '<a class="topnav__link" href="' + href + '"';
    assert.ok(navBlock[0].includes(link), 'в меню нет пункта «' + label + '» — ' + href);
    assert.ok(
      new RegExp('href="' + href.replace(/[.*+?^${}()|[\]\\]/g, '\\$&') + '"[^>]*>' + label + '<').test(navBlock[0]),
      'пункт «' + label + '» подписан иначе'
    );
  });
  assert.strictEqual(
    (navBlock[0].match(/class="topnav__link"/g) || []).length,
    NAV.length,
    'в меню лишние или недостающие пункты'
  );

  /* 2. Слой токенов и локальные шрифты */
  ['shared/css/tokens.css', 'shared/css/base.css', 'shared/css/hub.css'].forEach((css) => {
    assert.ok(html.includes('href="' + css + '?v='), 'не подключён ' + css + ' (с версией ?v=)');
  });
  const tokens = read('shared/css/tokens.css');
  ['golos-text-cyrillic-wght-normal.woff2', 'golos-text-latin-wght-normal.woff2',
    'jetbrains-mono-cyrillic-wght-normal.woff2', 'jetbrains-mono-latin-wght-normal.woff2'
  ].forEach((font) => {
    assert.ok(tokens.includes('fonts/' + font), 'в tokens.css не объявлен ' + font);
    assert.ok(fs.existsSync(path.join(ROOT, 'shared/fonts', font)), 'нет файла shared/fonts/' + font);
  });
  assert.ok(tokens.includes('#a8391d'), 'акцент должен быть глиняным #a8391d');
  assert.ok(tokens.includes('#efeee9'), 'подложка должна быть бумажной #efeee9');

  /* 3. Карточки ведут на существующие материалы */
  CARDS.forEach(([href, title]) => {
    assert.ok(html.includes('href="' + href + '"'), 'нет карточки на ' + href);
    assert.ok(html.includes('>' + title + '<'), 'нет заголовка «' + title + '»');
    const local = path.join(ROOT, href);
    assert.ok(fs.existsSync(local), 'карточка ведёт в пустоту: ' + href);
  });
  // Якоря секций, на которые ссылается skip-link и меню разделов
  ['trainers', 'materials'].forEach((id) => {
    assert.ok(html.includes('id="' + id + '"'), 'нет якоря #' + id);
  });

  /* 4. Версии статики: свежий HTML не может получить старый CSS из кэша */
  const versioned = [...html.matchAll(/(?:href|src)="([^"]+?\.(?:css|js))(\?v=([^"]+))?"/g)];
  assert.ok(versioned.length >= 3, 'в витрине не найдены ссылки на свои стили');
  versioned.forEach(([, ref, , v]) => {
    assert.ok(v, 'ссылка без ?v= закэшируется на 10 минут: ' + ref);
  });
  // Тот же контракт у страниц лабораторий
  const { PAGES } = require('../tools/version-assets');
  PAGES.forEach((page) => {
    const body = read(page);
    assert.strictEqual(
      /(?:href|src)="(?!https?:|\/\/)[^"]+?\.(?:css|js)"/.test(body),
      false,
      page + ': есть ссылка на статику без ?v='
    );
  });

  /* 5. Никаких внешних запросов за статикой */
  assert.strictEqual(
    /(src|href)\s*=\s*["']\/\//i.test(html) || /<(script|link)[^>]+https?:\/\//i.test(html.replace(/<a [^>]*>/g, '')),
    false,
    'витрина тянет внешний скрипт, стиль или иконку'
  );

  console.log('✓ Витрина: общее меню из ' + NAV.length + ' разделов, 8 карточек, токены СиСА и локальные шрифты');
}

try {
  run();
} catch (err) {
  console.error('✗ тест не пройден:', err.message);
  process.exit(1);
}
