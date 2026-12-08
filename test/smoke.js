/**
 * Smoke test for media/main.js using jsdom.
 * Simulates the markdown preview webview and exercises the main flows.
 *
 * Run: node test/smoke.js
 */
'use strict';

const fs = require('fs');
const path = require('path');
const { JSDOM } = require('jsdom');

const CFG = {
  pinImage: false,
  maxPinned: 5,
  navbarEnabled: true,
  navbarBackground: 'rgba(0,0,0,.5)',
  navbarBorder: '#fff',
  moveModifier: 'none'
};

const dom = new JSDOM(
  `<!doctype html><html><body>
  <span id="image-toolkit-config" data-config='${JSON.stringify(CFG)}'></span>
  <div id="content">
    <p><img src="a.png" alt="A"></p>
    <p><img src="b.png" alt="B"></p>
  </div>
  </body></html>`,
  { runScripts: 'outside-only', pretendToBeVisual: true, url: 'https://preview.test/note.md' }
);

const win = dom.window;
const doc = win.document;

/* jsdom stubs */
win.Element.prototype.setPointerCapture = function () { };
win.Element.prototype.releasePointerCapture = function () { };

/* load the script under test */
win.eval(fs.readFileSync(path.join(__dirname, '..', 'media', 'main.js'), 'utf8'));

let failures = 0;
function check(cond, msg) {
  if (cond) { console.log('  ok -', msg); }
  else { failures++; console.log('  FAIL -', msg); }
}

function click(el) {
  el.dispatchEvent(new win.MouseEvent('click', { bubbles: true, cancelable: true }));
}
function key(k, opts) {
  doc.dispatchEvent(new win.KeyboardEvent('keydown', Object.assign({ key: k, bubbles: true, cancelable: true }, opts || {})));
}

console.log('normal mode:');
const imgs = Array.from(doc.querySelectorAll('#content img'));
check(imgs.length === 2, 'two images in note');

/* click on image should open overlay and hijack the event */
let clicked = false;
imgs[0].addEventListener('click', () => { clicked = true; });
click(imgs[0]);
check(clicked === false, 'image click is intercepted (stopPropagation in capture)');

let overlay = doc.querySelector('.itk-overlay');
check(!!overlay, 'overlay opened');
let stage = overlay && overlay.querySelector('img.itk-view');
check(!!stage, 'popup image exists');
check(stage.src.endsWith('a.png'), 'popup shows clicked image');
check(doc.querySelectorAll('.itk-thumb').length === 2, 'gallery navbar has 2 thumbnails');

/* wheel zoom changes the transform */
const before = stage.style.transform;
overlay.dispatchEvent(new win.WheelEvent('wheel', { bubbles: true, cancelable: true, deltaY: -120, clientX: 100, clientY: 100 }));
check(stage.style.transform !== before, 'wheel zoom applies transform: ' + stage.style.transform);

/* keyboard: arrow moves, + zooms, rotate, invert */
const t1 = stage.style.transform;
key('ArrowRight');
check(stage.style.transform !== t1, 'arrow key moves image');
key('+');
check(/scale/.test(stage.style.transform), 'zoom via + key');
key('r');
check(/rotate\(-?90deg\)/.test(stage.style.transform), 'rotate via r key: ' + stage.style.transform);
key('i');
check(stage.style.filter === 'invert(1)', 'invert via i key');

/* gallery navigation via , and . */
key('.');
check(stage.src.endsWith('b.png'), '. switches to next image');
key(',');
check(stage.src.endsWith('a.png'), ', switches back');

/* Esc closes */
key('Escape');
check(!doc.querySelector('.itk-overlay'), 'Esc closes overlay');

/* clicking outside (on overlay) closes */
click(imgs[1]);
overlay = doc.querySelector('.itk-overlay');
overlay.dispatchEvent(new win.MouseEvent('click', { bubbles: true, cancelable: true }));
check(!doc.querySelector('.itk-overlay'), 'click on mask closes overlay');

console.log('pin mode:');
/* switch config to pin mode via updateContent event (config is re-read) */
doc.getElementById('image-toolkit-config').dataset.config = JSON.stringify(Object.assign({}, CFG, { pinImage: true }));
win.dispatchEvent(new win.Event('vscode.markdown.updateContent'));

click(imgs[0]);
click(imgs[1]);
check(doc.querySelectorAll('.itk-pin').length === 2, 'two pinned images');
check(!doc.querySelector('.itk-overlay'), 'pin mode does not open overlay');

/* Esc closes the last pin */
key('Escape');
check(doc.querySelectorAll('.itk-pin').length === 1, 'Esc closes a pin');
const pin = doc.querySelector('.itk-pin');
check(!!pin.querySelector('.itk-pin-bar'), 'pin has hover bar');

/* right-click opens context menu */
pin.dispatchEvent(new win.MouseEvent('contextmenu', { bubbles: true, cancelable: true, clientX: 50, clientY: 50 }));
const menu = doc.querySelector('.itk-menu');
check(!!menu, 'context menu opened');
const items = menu ? Array.from(menu.querySelectorAll('.itk-menu-item span')).map(s => s.textContent) : [];
check(items.includes('Close'), 'menu has Close item');
check(items.includes('Rotate Right'), 'menu has Rotate Right item');

/* click a menu item (Close) */
if (menu) {
  const closeItem = Array.from(menu.querySelectorAll('.itk-menu-item')).find(mi => mi.textContent.trim() === 'Close');
  click(closeItem);
  check(!doc.querySelector('.itk-pin') && !doc.querySelector('.itk-menu'), 'Close menu item closes pin');
}

console.log(failures === 0 ? '\nALL SMOKE TESTS PASSED' : `\n${failures} FAILURES`);
process.exit(failures === 0 ? 0 : 1);
