#!/usr/bin/env node
/**
 * file-protocol.test.js — проверка «скачал папку → открыл index.html».
 *
 * Страница загружается не из памяти и не по http, а прямо с диска по file://,
 * как это делает браузер при двойном щелчке: все стили и скрипты должны
 * подключиться из папки лаборатории, интерфейс — собраться без ошибок.
 * В этом режиме localStorage обычно запрещён, поэтому дополнительно проверяем,
 * что тренажёр продолжает работать без сохранения прогресса.
 */
'use strict';

const assert = require('node:assert');
const path = require('node:path');
const { JSDOM, VirtualConsole } = require('jsdom');
const { ROOT } = require('./helpers');

const LABS = [
  {
    id: 'twisted-pair',
    minSheets: 4,
    check: (doc, qa, window, lab) => {
      assert.strictEqual(qa('.step-pill').length, 7, lab.id + ': степпер не построен');
      assert.ok(qa('.tool-card').length >= 6, lab.id + ': панель инструментов пуста');
      assert.ok(qa('.checklist__item').length >= 6, lab.id + ': чек-лист пуст');
      assert.ok(qa('#theory .acc__head, #theory details').length > 0, lab.id + ': теория не отрисована');
      assert.match(doc.querySelector('.stage__title').textContent, /Подготовка кабеля|Инструменты/, lab.id + ': сцена шага не отрисована');
    }
  },
  {
    id: 'network-socket',
    minSheets: 4,
    check: (doc, qa, window, lab) => {
      assert.strictEqual(qa('.step-pill').length, 7, lab.id + ': степпер не построен');
      assert.ok(qa('.tool-card').length >= 6, lab.id + ': панель инструментов пуста');
      assert.ok(qa('.checklist__item').length >= 6, lab.id + ': чек-лист пуст');
      assert.ok(qa('#theory .acc__head, #theory details').length > 0, lab.id + ': теория не отрисована');
      assert.match(doc.querySelector('.stage__title').textContent, /Инструменты/, lab.id + ': сцена шага не отрисована');
    }
  },
  {
    id: 'socket-quest',
    minSheets: 2,
    minRules: 4,
    check: (doc, qa, window, lab) => {
      assert.strictEqual(qa('.rail-item').length, 7, lab.id + ': рельс эпизодов не построен');
      assert.ok(qa('.msg').length >= 4, lab.id + ': диалог не отрисован');
      assert.ok(qa('[data-choice]').length >= 3, lab.id + ': нет вариантов решения');
      assert.match(doc.querySelector('.episode__title').textContent, /Первое утро/, lab.id + ': эпизод не открылся');
      assert.strictEqual(doc.querySelector('#score-chip').textContent.trim(), '0 / 100', lab.id + ': стартовый балл');
    }
  }
];

async function checkLab(lab) {
  const file = path.join(ROOT, 'simulators', lab.id, 'index.html');
  const errors = [];
  const virtualConsole = new VirtualConsole();
  virtualConsole.on('jsdomError', (e) => errors.push(e.message));
  virtualConsole.on('error', (...args) => errors.push(args.join(' ')));

  const dom = await JSDOM.fromFile(file, {
    runScripts: 'dangerously',
    resources: 'usable',
    pretendToBeVisual: true,
    virtualConsole,
    // jsdom не умеет прокрутку — подменяем до запуска скриптов страницы
    beforeParse(window) {
      window.scrollTo = () => {};
    }
  });
  const { window } = dom;
  await new Promise((resolve) => setTimeout(resolve, 700));
  const doc = window.document;
  const qa = (sel) => Array.from(doc.querySelectorAll(sel));

  /* Стили подключились из папки, а не «пропали» */
  assert.ok(doc.styleSheets.length >= lab.minSheets, lab.id + ': подключилось стилей — ' + doc.styleSheets.length);
  // Адреса со ?v=<хэш>: сам файл на диске лежит без версии.
  const stripV = (href) => String(href).replace(/\?v=[^#]*$/, '');
  const cssHrefs = Array.from(doc.querySelectorAll('link[rel="stylesheet"]')).map((l) =>
    stripV(l.getAttribute('href'))
  );
  cssHrefs.forEach((href) => {
    const sheet = Array.from(doc.styleSheets).find((s) => stripV(s.href || '').endsWith(href));
    assert.ok(sheet, lab.id + ': таблица стилей не загрузилась по file:// — ' + href);
    // Слой токенов состоит только из @font-face и :root — правил в нём меньше,
    // чем в компонентах, но он не должен быть пустым: кириллица набирается
    // Golos Text из папки лаборатории, а не системным шрифтом.
    const min = /(^|\/)tokens\.css$/.test(href) ? 5 : lab.minRules || 10;
    assert.ok(sheet.cssRules.length >= min, lab.id + ': пустая таблица стилей — ' + href);
  });

  /* Скрипты исполнились: интерфейс собран */
  lab.check(doc, qa, window, lab);
  assert.strictEqual(typeof window.AppState, 'object', lab.id + ': модель состояния не загрузилась');
  assert.strictEqual(typeof window.AppState.computeScore().total, 'number', lab.id + ': баллы не считаются');
  assert.strictEqual(window.AppState.computeScore().total, 0, lab.id + ': стартовый балл должен быть 0');

  /* Без localStorage работа не ломается */
  if (window.AppState.canStore === false) {
    assert.ok(qa('.toast').length > 0, lab.id + ': нет предупреждения о недоступном хранилище');
  }

  /* Первое действие в сцене выполняется */
  const firstAction = doc.querySelector('.kterm, .kit-card, #cable-piece, .chip-wire, [data-act], [data-choice]');
  assert.ok(firstAction, lab.id + ': в сцене нет ни одного интерактивного элемента');
  firstAction.dispatchEvent(new window.MouseEvent('click', { bubbles: true, cancelable: true }));

  assert.deepStrictEqual(errors, [], lab.id + ': ошибки при загрузке по file:// — ' + errors.join('; '));
  window.close();
  return { id: lab.id, sheets: doc.styleSheets.length };
}

async function run() {
  const results = [];
  for (const lab of LABS) results.push(await checkLab(lab));
  results.forEach((r) => console.log('  · ' + r.id + ': file:// — стилей ' + r.sheets + ', интерфейс собран'));
  console.log('✓ по file://: все папки открываются и работают без сервера и без сохранения прогресса');
}

run().catch((err) => {
  console.error('✗ тест не пройден:', err.message);
  process.exit(1);
});
