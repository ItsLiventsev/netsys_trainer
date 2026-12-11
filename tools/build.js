/* ==========================================================================
   build.js — «упаковка» общих файлов внутрь каждой лаборатории.
 *
 * Каждая папка simulators/<id>/ должна быть полностью самодостаточной:
 * её можно скачать отдельно и открыть index.html, ничего не потеряв.
 * Поэтому общий код из shared/ копируется внутрь лаборатории:
 *
 *   shared/css/<name>.css  →  simulators/<id>/css/<name>.css
 *   shared/js/<name>.js    →  simulators/<id>/js/vendor/<name>.js
 *   shared/fonts/*.woff2   →  simulators/<id>/fonts/*.woff2
 *   favicon.svg            →  simulators/<id>/favicon.svg
 *
 * Состав копий у лабораторий разный: классические тренажёры используют
 * оболочку и отчёт, квест — только core и иконки, а его CSS свой.
 * Правим общий код только в shared/ — иначе `npm test` упадёт.
 *
 * После раскладки build.js пересчитывает версии `?v=` у стилей и скриптов
 * (tools/version-assets.js): ссылка на статику всегда несёт хэш содержимого,
 * поэтому браузер не может применить старый CSS к новому HTML.
 *
 *   node tools/build.js            пересобрать (перезаписать копии)
 *   node tools/build.js --check    только проверить, что копии актуальны
 */
'use strict';

const fs = require('node:fs');
const path = require('node:path');

const ROOT = path.resolve(__dirname, '..');

/** Состав лабораторий: какие общие файлы копируются внутрь. */
const LABS = {
  'twisted-pair': { css: ['tokens', 'base', 'components', 'report'], js: ['core', 'icons', 'shell', 'report'] },
  'network-socket': { css: ['tokens', 'base', 'components', 'report'], js: ['core', 'icons', 'shell', 'report'] },
  // у квестов свой стиль и своя иконка: копируются только общие скрипты
  'socket-quest': { css: [], js: ['core', 'icons'], favicon: false },
  'patch-panel': { css: [], js: ['core', 'icons'], favicon: false }
};

/** Файлы шрифтов, которые копируются вместе с tokens.css. Лицензии OFL лежат в shared/fonts. */
const FONTS = [
  'golos-text-cyrillic-wght-normal.woff2',
  'golos-text-latin-wght-normal.woff2',
  'jetbrains-mono-cyrillic-wght-normal.woff2',
  'jetbrains-mono-latin-wght-normal.woff2'
];

const BANNER = (from) =>
  '/* Сгенерировано из ' + from + ' скриптом tools/build.js — не редактируйте вручную. */\n';

/** Список копий для лаборатории: [{ from, to }] */
function vendoredFor(lab) {
  const cfg = LABS[lab];
  if (!cfg) throw new Error('неизвестная лаборатория: ' + lab);
  const items = cfg.css.map((name) => ({ from: 'shared/css/' + name + '.css', to: 'css/' + name + '.css' }));
  const js = cfg.js.map((name) => ({ from: 'shared/js/' + name + '.js', to: 'js/vendor/' + name + '.js' }));
  const out = items.concat(js);
  // Шрифты уезжают вместе со слоем токенов: без них @font-face в css/tokens.css
  // не найдёт файл, и тренажёр потеряет Golos Text / JetBrains Mono.
  if (cfg.css.includes('tokens')) {
    FONTS.forEach((name) => out.push({ from: 'shared/fonts/' + name, to: 'fonts/' + name }));
  }
  if (cfg.favicon !== false) out.push({ from: 'favicon.svg', to: 'favicon.svg' });
  return out;
}

/** Содержимое копии: баннер + исходник (для SVG баннер не нужен). */
function expected(from) {
  const body = fs.readFileSync(path.join(ROOT, from), 'utf8');
  return from.endsWith('.svg') || from.endsWith('.woff2') ? body : BANNER(from) + body;
}

const target = (lab, to) => path.join(ROOT, 'simulators', lab, to);

function build() {
  let changed = 0;
  Object.keys(LABS).forEach((lab) => {
    vendoredFor(lab).forEach((item) => {
      const file = target(lab, item.to);
      const next = expected(item.from);
      const prev = fs.existsSync(file) ? fs.readFileSync(file, 'utf8') : null;
      if (prev === next) return;
      fs.mkdirSync(path.dirname(file), { recursive: true });
      fs.writeFileSync(file, next);
      changed += 1;
      console.log('  обновлён simulators/' + lab + '/' + item.to);
    });
  });
  // Хэши в ссылках зависят от содержимого, поэтому считаются после раскладки.
  require('./version-assets').build();

  console.log(
    changed
      ? '✓ собрано: обновлено файлов — ' + changed
      : '✓ собрано: всё актуально, копии совпадают с shared/'
  );
}

function check() {
  const problems = [];
  Object.keys(LABS).forEach((lab) => {
    vendoredFor(lab).forEach((item) => {
      const file = target(lab, item.to);
      const want = expected(item.from);
      if (!fs.existsSync(file)) {
        problems.push('нет файла simulators/' + lab + '/' + item.to + ' (ожидается из ' + item.from + ')');
        return;
      }
      if (fs.readFileSync(file, 'utf8') !== want) {
        problems.push('устарел simulators/' + lab + '/' + item.to + ' — запустите npm run build');
      }
    });
  });
  if (problems.length) {
    problems.forEach((p) => console.error('✗ ' + p));
    process.exit(1);
  }
  console.log('✓ самодостаточность: копии общих файлов внутри лабораторий актуальны');
  require('./version-assets').check();
}

module.exports = { LABS, vendoredFor };

if (require.main === module) {
  if (process.argv.includes('--check')) check();
  else build();
}
