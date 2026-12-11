#!/usr/bin/env node
/**
 * version-assets.js — версии у стилей и скриптов: `?v=<хэш содержимого>`.
 *
 * Зачем. GitHub Pages отдаёт CSS и JS с `Cache-Control: max-age=600`, и адрес
 * файла при этом не меняется. Если поменять содержимое стилей, а разметку
 * обновить, браузер ещё десять минут держит в кэше старый CSS и применяет его
 * к новому HTML: классы не совпадают, страница выглядит «сломанной» без единого
 * оформления. Поэтому ссылка на статику несёт хэш содержимого: поменялся файл —
 * поменялся адрес, и кэш браузера не может отдать старое под новым именем.
 *
 * Что делает:
 *   index.html                      → href="shared/css/hub.css?v=1a2b3c4d5e"
 *   simulators/<id>/index.html      → href="css/base.css?v=…", src="js/app.js?v=…"
 *
 * Хэш — первые 10 символов sha256 содержимого файла (не дата и не ручное
 * число). Скрипт идемпотентен: повторный запуск пересчитывает версии заново.
 *
 *   node tools/version-assets.js            проставить актуальные версии
 *   node tools/version-assets.js --check    проверить, что версии актуальны
 */
'use strict';

const crypto = require('node:crypto');
const fs = require('node:fs');
const path = require('node:path');

const ROOT = path.resolve(__dirname, '..');
const VERSION_LEN = 10;

/** Страницы, у которых есть локальные ссылки на стили и скрипты. */
const PAGES = [
  'index.html',
  'simulators/twisted-pair/index.html',
  'simulators/network-socket/index.html',
  'simulators/socket-quest/index.html',
  'simulators/patch-panel/index.html'
];

/** Атрибуты со ссылкой на локальные css/js. Внешние адреса не трогаем. */
const REF_RE = /(href|src)="([^"?#]+\.(?:css|js))(?:\?v=([^"]*))?"/g;

const sha = (rel) =>
  crypto
    .createHash('sha256')
    .update(fs.readFileSync(path.join(ROOT, rel)))
    .digest('hex')
    .slice(0, VERSION_LEN);

/**
 * Переписывает ссылки страницы. Возвращает { next, stale } — новое содержимое
 * и список ссылок, у которых версия не совпала с ожидаемой.
 */
function stamp(page) {
  const html = fs.readFileSync(path.join(ROOT, page), 'utf8');
  const dir = path.dirname(page);
  const stale = [];

  const next = html.replace(REF_RE, (match, attr, ref, current) => {
    // Только локальные файлы: протокол-относительные и http(s) не трогаем.
    if (/^(?:[a-z]+:|\/\/|\/|#)/i.test(ref)) return match;
    const file = path.normalize(path.join(dir, ref)).split(path.sep).join('/');
    if (!fs.existsSync(path.join(ROOT, file))) return match; // битую ссылку поймают тесты
    const want = sha(file);
    if (current !== want) stale.push(ref + ' (было: ' + (current || 'без версии') + ', нужно: ' + want + ')');
    return attr + '="' + ref + '?v=' + want + '"';
  });

  return { next, stale, html };
}

function build() {
  let changed = 0;
  PAGES.forEach((page) => {
    const { next, html } = stamp(page);
    if (next === html) return;
    fs.writeFileSync(path.join(ROOT, page), next);
    changed += 1;
    console.log('  обновлены версии в ' + page);
  });
  console.log(
    changed
      ? '✓ версии статики: обновлено страниц — ' + changed
      : '✓ версии статики: всё актуально, хэши совпадают'
  );
}

function check() {
  const problems = [];
  PAGES.forEach((page) => {
    const { stale } = stamp(page);
    stale.forEach((s) => problems.push(page + ': устарела версия ' + s));
  });
  if (problems.length) {
    problems.forEach((p) => console.error('✗ ' + p));
    console.error('  запустите npm run build — версии считаются по содержимому файлов');
    process.exit(1);
  }
  console.log('✓ версии статики: ?v= везде совпадает с содержимым файлов');
}

module.exports = { PAGES, REF_RE, sha, stamp, build, check };

if (require.main === module) {
  if (process.argv.includes('--check')) check();
  else build();
}
