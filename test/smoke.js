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
    <p><div class="mermaid" id="d1"><svg viewBox="0 0 200 100" width="100%" style="max-width: 200px;"><g><rect width="200" height="100" fill="red"/></g></svg></div></p>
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
const mermaid = doc.querySelector('.mermaid');
check(!!mermaid && !!mermaid.querySelector('svg'), 'mermaid diagram present');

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
check(doc.querySelectorAll('.itk-thumb').length === 3, 'gallery navbar has 3 thumbnails (2 images + diagram)');
const toolbarEl = overlay.querySelector('.itk-toolbar');
check(toolbarEl.style.bottom !== '' && !isNaN(parseInt(toolbarEl.style.bottom, 10)), 'toolbar raised above navbar: bottom=' + toolbarEl.style.bottom);

/* collapsible navbar */
const navEl = overlay.querySelector('.itk-navbar');
const navToggle = navEl.querySelector('.itk-navbar-toggle');
check(!!navToggle, 'navbar has collapse toggle');
check(navEl.querySelectorAll('.itk-thumb').length === 3, 'thumbs inside strip');
click(navToggle);
check(navEl.classList.contains('itk-collapsed'), 'toggle collapses navbar');
check(toolbarEl.style.bottom !== '' && !isNaN(parseInt(toolbarEl.style.bottom, 10)), 'toolbar repositioned after collapse: bottom=' + toolbarEl.style.bottom);
key('g');
check(!navEl.classList.contains('itk-collapsed'), 'g key expands navbar');
key('G');
check(navEl.classList.contains('itk-collapsed'), 'G key collapses navbar');
key('g');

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

console.log('mermaid diagrams:');
/* clicking inside the svg should pop it up as an svg figure */
const rect = mermaid.querySelector('rect');
click(rect);
overlay = doc.querySelector('.itk-overlay');
check(!!overlay, 'clicking mermaid svg opens overlay');
stage = overlay && overlay.querySelector('img.itk-view');
check(!!stage && stage.src.indexOf('data:image/svg+xml') === 0, 'popup shows svg data URI');
check(stage.classList.contains('itk-svg'), 'svg stage has itk-svg class');
check(doc.querySelectorAll('.itk-thumb').length === 3, 'gallery navbar includes the diagram (3 thumbs)');
key('Escape');
check(!doc.querySelector('.itk-overlay'), 'Esc closes svg overlay');

/* mermaid's own zoom controls must not be hijacked */
const controls = doc.createElement('div');
controls.className = 'mermaid-zoom-controls';
const zoomBtn = doc.createElement('button');
zoomBtn.className = 'zoom-in-btn';
zoomBtn.textContent = '+';
controls.appendChild(zoomBtn);
mermaid.appendChild(controls);
click(zoomBtn);
check(!doc.querySelector('.itk-overlay'), 'mermaid zoom-controls click is not hijacked');

console.log('pin mode:');
/* switch config to pin mode via updateContent event (config is re-read) */
doc.getElementById('image-toolkit-config').dataset.config = JSON.stringify(Object.assign({}, CFG, { pinImage: true }));
win.dispatchEvent(new win.Event('vscode.markdown.updateContent'));

click(imgs[0]);
click(imgs[1]);
check(doc.querySelectorAll('.itk-pin').length === 2, 'two pinned images');
check(!doc.querySelector('.itk-overlay'), 'pin mode does not open overlay');

/* pin a mermaid diagram too */
click(mermaid.querySelector('rect'));
check(doc.querySelectorAll('.itk-pin').length === 3, 'mermaid diagram pinned');
const pinEl = doc.querySelectorAll('.itk-pin')[2];
check(pinEl.querySelector('img.itk-view').src.indexOf('data:image/svg+xml') === 0, 'pin shows svg data URI');
key('Escape');
check(doc.querySelectorAll('.itk-pin').length === 2, 'Esc closes svg pin');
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

/* ------------------------------------------------------------------ */
/* standalone image-file viewer (custom editor page)                   */
/* ------------------------------------------------------------------ */
console.log('standalone image file viewer:');
const dom2 = new JSDOM(
  `<!doctype html><html><body data-itk-standalone="1">
  <span id="image-toolkit-config" data-config='${JSON.stringify(CFG)}'></span>
  <img id="itk-source" src="file.png" alt="file.png" style="display:none">
  </body></html>`,
  { runScripts: 'outside-only', pretendToBeVisual: true, url: 'https://preview.test/file.png' }
);
const win2 = dom2.window;
const doc2 = win2.document;
win2.Element.prototype.setPointerCapture = function () { };
win2.Element.prototype.releasePointerCapture = function () { };
win2.eval(fs.readFileSync(path.join(__dirname, '..', 'media', 'main.js'), 'utf8'));

const overlay2 = doc2.querySelector('.itk-overlay');
check(!!overlay2, 'viewer auto-opens for standalone image');
const stage2 = overlay2 && overlay2.querySelector('img.itk-view');
check(!!stage2 && stage2.src.endsWith('file.png'), 'standalone popup shows the file');
check(doc2.querySelector('.itk-navbar').style.display === 'none', 'navbar hidden for single image');

/* clicking the mask must NOT close (nothing to close back to) */
overlay2.dispatchEvent(new win2.MouseEvent('click', { bubbles: true, cancelable: true }));
check(!!doc2.querySelector('.itk-overlay'), 'click on mask does not close in standalone');

/* Esc re-fits the view instead of closing */
doc2.dispatchEvent(new win2.KeyboardEvent('keydown', { key: 'Escape', bubbles: true, cancelable: true }));
check(!!doc2.querySelector('.itk-overlay'), 'Esc does not close in standalone');
const t2 = stage2.style.transform;
doc2.dispatchEvent(new win2.KeyboardEvent('keydown', { key: 'ArrowRight', bubbles: true, cancelable: true }));
check(stage2.style.transform !== t2, 'arrow keys pan in standalone');
doc2.dispatchEvent(new win2.KeyboardEvent('keydown', { key: 'r', bubbles: true, cancelable: true }));
check(/rotate\(-?90deg\)/.test(stage2.style.transform), 'rotate works in standalone');

console.log(failures === 0 ? '\nALL SMOKE TESTS PASSED (incl. standalone)' : `\n${failures} FAILURES`);
process.exit(failures === 0 ? 0 : 1);
