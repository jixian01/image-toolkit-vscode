/**
 * Image Toolkit for VS Code Markdown Preview — webview script.
 *
 * Runs inside the built-in Markdown preview. Clicking any image in the note
 * pops it up, Obsidian-Image-Toolkit style:
 *
 *  Normal mode: one image over a dark mask. Zoom (mouse wheel / toolbar),
 *    drag to move, arrow keys to move, rotate/flip/invert/copy, full screen,
 *    gallery navbar with thumbnails of all images in the note.
 *    Close with Esc or by clicking outside the image.
 *
 *  Pin mode (image-toolkit.pinImage): popped-up images float over the
 *    preview without a mask so you can keep reading the note. Up to
 *    `maxPinnedImages` at a time. Right-click for the context menu.
 *
 * Settings are injected into the preview HTML by extension.js as
 * <span id="image-toolkit-config" data-config="..."> and re-read every time
 * the preview content is updated.
 */
(function () {
  'use strict';

  /* ------------------------------------------------------------------ */
  /* Config                                                              */
  /* ------------------------------------------------------------------ */

  var CONFIG_ID = 'image-toolkit-config';
  var DEFAULTS = {
    pinImage: false,
    maxPinned: 5,
    navbarEnabled: true,
    navbarBackground: 'rgba(24, 24, 28, 0.78)',
    navbarBorder: '#4da3ff',
    moveModifier: 'none'
  };

  var config = readConfig();

  /* Standalone image-file viewer (custom editor): the page contains a single
     image and the viewer opens automatically. Close behaviors become
     "reset view" instead, since there is nothing to close back to. */
  var STANDALONE = !!(document.body && document.body.hasAttribute &&
    document.body.hasAttribute('data-itk-standalone'));

  function readConfig() {
    var c = Object.assign({}, DEFAULTS);
    try {
      var el = document.getElementById(CONFIG_ID);
      if (el && el.dataset && el.dataset.config) {
        c = Object.assign(c, JSON.parse(el.dataset.config));
      }
    } catch (e) { /* fall back to defaults */ }
    return c;
  }

  /* ------------------------------------------------------------------ */
  /* Icons (inline SVG, currentColor)                                    */
  /* ------------------------------------------------------------------ */

  function svg(body) {
    return '<svg viewBox="0 0 16 16" fill="none" stroke="currentColor" ' +
      'stroke-width="1.5" stroke-linecap="round" stroke-linejoin="round" ' +
      'aria-hidden="true">' + body + '</svg>';
  }

  var ICONS = {
    zoomIn: svg('<circle cx="6.5" cy="6.5" r="4.2"/><path d="M10 10l3.5 3.5M6.5 4.6v3.8M4.6 6.5h3.8"/>'),
    zoomOut: svg('<circle cx="6.5" cy="6.5" r="4.2"/><path d="M10 10l3.5 3.5M4.6 6.5h3.8"/>'),
    fit: svg('<path d="M5.5 2v3.5H2M10.5 2v3.5H14M14 10.5h-3.5V14M5.5 14v-3.5H2"/>'),
    full: svg('<path d="M2 5.5V2h3.5M10.5 2H14v3.5M14 10.5V14h-3.5M5.5 14H2v-3.5"/>'),
    rotateRight: svg('<path d="M13 8a5 5 0 1 1-1.7-3.75"/><path d="M11.3 1.5v2.9h2.9"/>'),
    rotateLeft: svg('<path d="M3 8a5 5 0 1 0 1.7-3.75"/><path d="M4.7 1.5v2.9H1.8"/>'),
    flipH: svg('<path d="M8 1.5v13" stroke-dasharray="2 2"/><path d="M4.5 5.5L2 8l2.5 2.5M11.5 5.5L14 8l-2.5 2.5"/>'),
    flipV: svg('<path d="M1.5 8h13" stroke-dasharray="2 2"/><path d="M5.5 4.5L8 2l2.5 2.5M5.5 11.5L8 14l2.5-2.5"/>'),
    invert: svg('<circle cx="8" cy="8" r="5.5"/><path d="M8 2.5a5.5 5.5 0 0 1 0 11z" fill="currentColor" stroke="none"/>'),
    copy: svg('<rect x="5.5" y="5.5" width="8" height="8" rx="1"/><path d="M3 10.5V3.5a1 1 0 0 1 1-1h7"/>'),
    reload: svg('<path d="M13.5 8A5.5 5.5 0 1 1 11.6 3.9"/><path d="M11.5 1.2v2.9h2.9"/>'),
    close: svg('<path d="M3.5 3.5l9 9M12.5 3.5l-9 9"/>'),
    chevronDown: svg('<path d="M3 6l5 5 5-5"/>'),
    menu: '<svg viewBox="0 0 16 16" fill="currentColor" aria-hidden="true"><circle cx="8" cy="3.5" r="1.3"/><circle cx="8" cy="8" r="1.3"/><circle cx="8" cy="12.5" r="1.3"/></svg>'
  };

  /* ------------------------------------------------------------------ */
  /* Small helpers                                                       */
  /* ------------------------------------------------------------------ */

  var _root = null;
  function root() {
    if (!_root) {
      _root = document.createElement('div');
      _root.className = 'itk-root';
      document.body.appendChild(_root);
    }
    return _root;
  }

  function div(cls) {
    var d = document.createElement('div');
    d.className = cls;
    return d;
  }

  function mkBtn(icon, title, fn, textLabel) {
    var b = document.createElement('button');
    b.className = 'itk-btn' + (textLabel ? ' itk-text' : '');
    b.title = title;
    b.setAttribute('aria-label', title);
    b.innerHTML = textLabel || icon;
    if (fn) { b.addEventListener('click', fn); }
    return b;
  }

  var MIN_SCALE = 0.02;
  var MAX_SCALE = 40;

  function clampScale(s) {
    return Math.max(MIN_SCALE, Math.min(MAX_SCALE, s));
  }

  /* Per-image viewer state, persisted across popups by image src. */
  var stateBySrc = new Map();
  function stateFor(src) {
    if (stateBySrc.size > 128) { stateBySrc.clear(); }
    if (!stateBySrc.has(src)) {
      stateBySrc.set(src, { scale: 1, x: 0, y: 0, rot: 0, flipH: false, flipV: false, invert: false });
    }
    return stateBySrc.get(src);
  }

  /* Apply the transform for a state object to an <img> element. */
  function applyTo(el, st) {
    var sx = st.scale * (st.flipH ? -1 : 1);
    var sy = st.scale * (st.flipV ? -1 : 1);
    el.style.transform = 'translate(' + st.x + 'px, ' + st.y + 'px) ' +
      'rotate(' + st.rot + 'deg) ' +
      'scale(' + sx + ', ' + sy + ')';
    el.style.filter = st.invert ? 'invert(1)' : 'none';
  }

  /**
   * Zoom by factor k while keeping the viewport point (clientX, clientY)
   * anchored to the same spot on the image. `base` is the *untransformed*
   * center of the image element in viewport coordinates.
   *
   * With transform = translate(x,y) rotate(r) scale(...), the visual center
   * is base + (x, y) and the linear part scales uniformly, so:
   *   newCenter = cursor - k * (cursor - oldCenter)
   */
  function zoomAt(base, st, clientX, clientY, k) {
    var newScale = clampScale(st.scale * k);
    var ke = newScale / st.scale;
    if (ke === 1) { return; }
    var vx = base.x + st.x;
    var vy = base.y + st.y;
    st.x = clientX - ke * (clientX - vx) - base.x;
    st.y = clientY - ke * (clientY - vy) - base.y;
    st.scale = newScale;
  }

  /* Fit display size of an image element inside max bounds. Returns fit scale. */
  function fitSize(el, maxW, maxH) {
    var nw = el.naturalWidth || 300;
    var nh = el.naturalHeight || 200;
    var s = Math.min(1, maxW / nw, maxH / nh);
    if (!isFinite(s) || s <= 0) { s = 1; }
    el.style.width = Math.round(nw * s) + 'px';
    el.style.height = Math.round(nh * s) + 'px';
    return s;
  }

  function modifierMatches(e, mod) {
    switch (mod) {
      case 'ctrl': return e.ctrlKey && !e.altKey && !e.shiftKey;
      case 'alt': return e.altKey && !e.ctrlKey && !e.shiftKey;
      case 'shift': return e.shiftKey && !e.ctrlKey && !e.altKey;
      default: return !e.ctrlKey && !e.altKey && !e.shiftKey;
    }
  }

  function basename(src) {
    try {
      var u = new URL(src, location.href);
      var last = u.pathname.split('/').pop() || '';
      return decodeURIComponent(last) || 'image';
    } catch (e) {
      return 'image';
    }
  }

  /* ------------------------------------------------------------------ */
  /* Toast                                                               */
  /* ------------------------------------------------------------------ */

  function toast(msg) {
    var t = div('itk-toast');
    t.textContent = msg;
    root().appendChild(t);
    setTimeout(function () { t.classList.add('itk-toast-out'); }, 1700);
    setTimeout(function () { t.remove(); }, 2200);
  }

  /* ------------------------------------------------------------------ */
  /* Copy image to clipboard                                             */
  /* ------------------------------------------------------------------ */

  function copyImage(imgEl) {
    try {
      var w = imgEl.naturalWidth;
      var h = imgEl.naturalHeight;
      if (!w || !h) { throw new Error('not loaded'); }
      var canvas = document.createElement('canvas');
      canvas.width = w;
      canvas.height = h;
      var ctx = canvas.getContext('2d');
      ctx.drawImage(imgEl, 0, 0);
      canvas.toBlob(function (blob) {
        if (!blob || typeof ClipboardItem === 'undefined' || !navigator.clipboard) {
          toast('Copy failed (unsupported image)');
          return;
        }
        navigator.clipboard.write([new ClipboardItem({ 'image/png': blob })])
          .then(function () { toast('Image copied to clipboard'); },
            function () { toast('Copy failed'); });
      }, 'image/png');
    } catch (e) {
      toast('Copy failed');
    }
  }

  function reloadImage(imgEl) {
    var src = imgEl.src;
    imgEl.src = src; // forces a re-load (usually cached)
    toast('Image reloaded');
  }

  /* ------------------------------------------------------------------ */
  /* Image scanning                                                      */
  /* ------------------------------------------------------------------ */

  function scanFigures() {
    var out = [];
    var nodes = document.querySelectorAll('img, .mermaid');
    for (var i = 0; i < nodes.length; i++) {
      var el = nodes[i];
      if (el.closest('.itk-root')) { continue; }
      if (el.tagName === 'IMG') {
        if (!el.getAttribute('src')) { continue; }
        out.push({ el: el, src: el.src, kind: 'img' });
      } else {
        /* rendered mermaid diagram */
        var src = svgToDataURI(el);
        if (src) { out.push({ el: el, src: src, kind: 'svg' }); }
      }
    }
    return out;
  }

  /* ------------------------------------------------------------------ */
  /* Mermaid (inline SVG) figures                                        */
  /* ------------------------------------------------------------------ */

  /* Cache data URIs per rendered svg so repeated scans are cheap. */
  var svgSrcCache = new WeakMap();

  /**
   * Convert a rendered mermaid container (div.mermaid > svg) into an image
   * data URI so it can be shown in the regular <img> based viewer.
   */
  function svgToDataURI(container) {
    var svg = container.querySelector('svg');
    if (!svg) { return null; }
    var cached = svgSrcCache.get(svg);
    if (cached) { return cached; }
    try {
      var clone = svg.cloneNode(true);
      if (!clone.getAttribute('xmlns')) {
        clone.setAttribute('xmlns', 'http://www.w3.org/2000/svg');
      }
      if (!clone.getAttribute('xmlns:xlink')) {
        clone.setAttribute('xmlns:xlink', 'http://www.w3.org/1999/xlink');
      }

      /* Intrinsic size: prefer the viewBox (mermaid always sets it), then a
         pixel width attribute, then the rendered size. Percentages and
         max-width styles are ignored so the img has a real natural size. */
      function num(v) {
        return (v && /^[0-9.]+$/.test(v.trim())) ? parseFloat(v) : NaN;
      }
      var vb = (clone.getAttribute('viewBox') || '').trim().split(/[\s,]+/);
      var w = num(clone.getAttribute('width'));
      if (!isFinite(w)) { w = vb.length === 4 ? num(vb[2]) : NaN; }
      if (!isFinite(w)) { w = svg.getBoundingClientRect().width; }
      var h = num(clone.getAttribute('height'));
      if (!isFinite(h)) { h = vb.length === 4 ? num(vb[3]) : NaN; }
      if (!isFinite(h)) { h = svg.getBoundingClientRect().height; }
      if (!isFinite(w) || w <= 0) { w = 300; }
      if (!isFinite(h) || h <= 0) { h = 200; }
      clone.setAttribute('width', String(Math.round(w)));
      clone.setAttribute('height', String(Math.round(h)));
      clone.removeAttribute('style'); /* drop mermaid's max-width sizing */

      var str = new XMLSerializer().serializeToString(clone);
      var uri = 'data:image/svg+xml;charset=utf-8,' + encodeURIComponent(str);
      svgSrcCache.set(svg, uri);
      return uri;
    } catch (e) {
      return null;
    }
  }

  /**
   * Figure the user clicked on: a note image, or a rendered mermaid
   * diagram. Returns { el, src, kind } or null.
   */
  function figureFromTarget(t) {
    if (t.closest('.itk-root')) { return null; }
    /* let markdown-mermaid's own zoom/pan controls work untouched */
    if (t.closest('.mermaid-zoom-controls')) { return null; }

    var img = t.closest('img');
    if (img && img.getAttribute('src')) {
      return { el: img, src: img.src, kind: 'img' };
    }

    var mc = t.closest('.mermaid');
    if (mc) {
      var src = svgToDataURI(mc);
      if (src) { return { el: mc, src: src, kind: 'svg' }; }
    }
    return null;
  }

  /* ------------------------------------------------------------------ */
  /* Context menu                                                        */
  /* ------------------------------------------------------------------ */

  var menu = null;

  function hideMenu() {
    if (menu) {
      menu.remove();
      menu = null;
    }
  }

  function showMenu(x, y, items) {
    hideMenu();
    menu = div('itk-menu');
    menu.addEventListener('contextmenu', function (e) { e.preventDefault(); });
    items.forEach(function (it) {
      if (it === '-') {
        menu.appendChild(div('itk-menu-sep'));
        return;
      }
      var mi = div('itk-menu-item');
      mi.innerHTML = (it.icon ? it.icon : '') + '<span></span>';
      mi.lastChild.textContent = it.label;
      mi.addEventListener('click', function () {
        hideMenu();
        it.run();
      });
      menu.appendChild(mi);
    });
    root().appendChild(menu);
    var vw = window.innerWidth;
    var vh = window.innerHeight;
    var mw = menu.offsetWidth;
    var mh = menu.offsetHeight;
    menu.style.left = Math.max(8, Math.min(x, vw - mw - 8)) + 'px';
    menu.style.top = Math.max(8, Math.min(y, vh - mh - 8)) + 'px';
  }

  /* Common menu items for a viewer context (overlay or pin). */
  function viewerMenuItems(ctx) {
    return [
      { label: 'Zoom In', icon: ICONS.zoomIn, run: ctx.zoomIn },
      { label: 'Zoom Out', icon: ICONS.zoomOut, run: ctx.zoomOut },
      { label: 'Fit View', icon: ICONS.fit, run: ctx.fit },
      { label: 'Actual Size (1:1)', icon: ICONS.zoomIn, run: ctx.oneToOne },
      '-',
      { label: 'Rotate Left', icon: ICONS.rotateLeft, run: function () { ctx.rotate(-90); } },
      { label: 'Rotate Right', icon: ICONS.rotateRight, run: function () { ctx.rotate(90); } },
      { label: 'Flip Horizontal', icon: ICONS.flipH, run: ctx.flipH },
      { label: 'Flip Vertical', icon: ICONS.flipV, run: ctx.flipV },
      { label: 'Invert Colors', icon: ICONS.invert, run: ctx.invert },
      '-',
      { label: 'Copy Image', icon: ICONS.copy, run: ctx.copy },
      { label: 'Reload', icon: ICONS.reload, run: ctx.reload },
      '-',
      { label: 'Full Screen', icon: ICONS.full, run: ctx.fullscreen },
      { label: 'Close', icon: ICONS.close, run: ctx.close }
    ];
  }

  /* ------------------------------------------------------------------ */
  /* Normal mode: full overlay viewer                                    */
  /* ------------------------------------------------------------------ */

  var overlay = null;      /* .itk-overlay                              */
  var stage = null;        /* the popup <img>                           */
  var toolbar = null;      /* toolbar (raised above navbar by JS)       */
  var navbar = null;       /* gallery navbar                            */
  var navbarCollapsed = false; /* collapse state, per preview session    */
  var curState = null;
  var curSrc = null;
  var curKind = 'img';
  var currentList = [];
  var currentIdx = -1;
  var fsMode = false;
  var overlayFromPin = null; /* pin that opened us in full screen mode  */
  var chromeTimer = 0;

  function buildOverlay() {
    if (overlay) { return; }

    overlay = div('itk-overlay');

    stage = document.createElement('img');
    stage.className = 'itk-view';
    stage.draggable = false;
    overlay.appendChild(stage);

    /* toolbar */
    var bar = div('itk-toolbar');
    toolbar = bar;
    bar.appendChild(mkBtn(ICONS.zoomOut, 'Zoom out (wheel down / -)', function () { overlayZoomCenter(0.8); }));
    bar.appendChild(mkBtn(ICONS.zoomIn, 'Zoom in (wheel up / +)', function () { overlayZoomCenter(1.25); }));
    bar.appendChild(mkBtn('', 'Actual size (1:1) (0)', function () { overlayOneToOne(); }, '1:1'));
    bar.appendChild(mkBtn(ICONS.fit, 'Fit view (double-click / 0)', function () { overlayFit(); }));
    bar.appendChild(mkBtn(ICONS.full, 'Full screen (F)', function () { setFs(!fsMode); }));
    bar.appendChild(div('itk-sep'));
    bar.appendChild(mkBtn(ICONS.rotateLeft, 'Rotate left (Shift+R)', function () { overlayRotate(-90); }));
    bar.appendChild(mkBtn(ICONS.rotateRight, 'Rotate right (R)', function () { overlayRotate(90); }));
    bar.appendChild(mkBtn(ICONS.flipH, 'Flip horizontal', function () { overlayFlip('flipH'); }));
    bar.appendChild(mkBtn(ICONS.flipV, 'Flip vertical', function () { overlayFlip('flipV'); }));
    var invertBtn = mkBtn(ICONS.invert, 'Invert colors (I)', function () { overlayInvert(); });
    invertBtn.id = 'itk-invert-btn';
    bar.appendChild(invertBtn);
    bar.appendChild(div('itk-sep'));
    bar.appendChild(mkBtn(ICONS.copy, 'Copy image (C)', function () { copyImage(stage); }));
    bar.appendChild(mkBtn(ICONS.reload, 'Reload image', function () { reloadImage(stage); }));
    bar.appendChild(mkBtn(ICONS.close, 'Close (Esc)', function () { closeOverlay(); }));
    overlay.appendChild(bar);

    /* gallery navbar */
    navbar = div('itk-navbar');
    overlay.appendChild(navbar);

    /* interactions ---------------------------------------------------- */

    /* click on the mask (outside image) closes — except in standalone mode */
    overlay.addEventListener('click', function (e) {
      if (e.target === overlay && !STANDALONE) { closeOverlay(); }
    });

    /* wheel: zoom anchored at the cursor */
    overlay.addEventListener('wheel', function (e) {
      e.preventDefault();
      var k = e.ctrlKey ? 1.2 : 1.12;
      if (e.deltaY > 0) { k = 1 / k; }
      overlayZoomAt(e.clientX, e.clientY, k);
    }, { passive: false });

    /* drag the image to move */
    stage.addEventListener('pointerdown', function (e) {
      if (e.button !== 0) { return; }
      startDrag(e, stage, function (dx, dy) {
        if (!curState) { return; }
        curState.x += dx;
        curState.y += dy;
        applyTo(stage, curState);
      });
    });

    /* double click: toggle fit <-> 1:1 */
    stage.addEventListener('dblclick', function () {
      if (!curState) { return; }
      if (Math.abs(curState.scale - 1) < 0.001) {
        overlayOneToOne();
      } else {
        overlayFit();
      }
    });

    /* context menu on the image */
    stage.addEventListener('contextmenu', function (e) {
      e.preventDefault();
      e.stopPropagation();
      showMenu(e.clientX, e.clientY, viewerMenuItems(overlayCtx()));
    });

    /* no native context menu on the rest of our UI */
    overlay.addEventListener('contextmenu', function (e) {
      e.preventDefault();
    });

    stage.addEventListener('error', function () {
      toast('Failed to load image');
      if (!STANDALONE) { closeOverlay(); }
    });

    /* full screen chrome auto-hide */
    overlay.addEventListener('mousemove', function () {
      if (fsMode) { showChrome(); }
    });

    root().appendChild(overlay);
  }

  function overlayCtx() {
    return {
      zoomIn: function () { overlayZoomCenter(1.25); },
      zoomOut: function () { overlayZoomCenter(0.8); },
      fit: overlayFit,
      oneToOne: overlayOneToOne,
      rotate: overlayRotate,
      flipH: function () { overlayFlip('flipH'); },
      flipV: function () { overlayFlip('flipV'); },
      invert: overlayInvert,
      copy: function () { copyImage(stage); },
      reload: function () { reloadImage(stage); },
      fullscreen: function () { setFs(true); },
      close: closeOverlay
    };
  }

  function overlayBase() {
    var r = overlay.getBoundingClientRect();
    return { x: r.left + r.width / 2, y: r.top + r.height / 2 };
  }

  function overlayZoomAt(cx, cy, k) {
    if (!curState) { return; }
    zoomAt(overlayBase(), curState, cx, cy, k);
    applyTo(stage, curState);
  }

  function overlayZoomCenter(k) {
    if (!curState) { return; }
    var b = overlayBase();
    overlayZoomAt(b.x, b.y, k);
  }

  function overlayFit() {
    if (!curState) { return; }
    curState.scale = 1;
    curState.x = 0;
    curState.y = 0;
    applyTo(stage, curState);
  }

  function overlayOneToOne() {
    if (!curState || !stage._fitScale) { return; }
    curState.scale = 1 / stage._fitScale;
    curState.x = 0;
    curState.y = 0;
    applyTo(stage, curState);
  }

  function overlayRotate(deg) {
    if (!curState) { return; }
    curState.rot = ((curState.rot + deg) % 360 + 360) % 360;
    if (curState.rot > 180) { curState.rot -= 360; }
    if (curState.rot < -180) { curState.rot += 360; }
    applyTo(stage, curState);
  }

  function overlayFlip(axis) {
    if (!curState) { return; }
    curState[axis] = !curState[axis];
    applyTo(stage, curState);
  }

  function overlayInvert() {
    if (!curState) { return; }
    curState.invert = !curState.invert;
    applyTo(stage, curState);
    var b = document.getElementById('itk-invert-btn');
    if (b) { b.classList.toggle('itk-active', curState.invert); }
  }

  function sizeStage() {
    var r = overlay.getBoundingClientRect();
    stage._fitScale = fitSize(stage, r.width * 0.9, r.height * 0.72);
  }

  function showStage() {
    stage.style.width = '';
    stage.style.height = '';
    stage.style.transform = 'none';
    stage.style.filter = 'none';
    stage.src = curSrc;
    stage.classList.toggle('itk-svg', curKind === 'svg');
    var invertBtn = document.getElementById('itk-invert-btn');
    if (invertBtn) { invertBtn.classList.toggle('itk-active', curState && curState.invert); }
    var apply = function () {
      sizeStage();
      if (curState) { applyTo(stage, curState); }
    };
    if (stage.complete && stage.naturalWidth) {
      apply();
    } else {
      stage.addEventListener('load', apply, { once: true });
    }
    updateNavbar();
  }

  function switchImage(i) {
    if (!currentList.length) { return; }
    if (i < 0) { i = currentList.length - 1; }
    if (i >= currentList.length) { i = 0; }
    currentIdx = i;
    curSrc = currentList[i].src;
    curKind = currentList[i].kind;
    curState = stateFor(curSrc);
    showStage();
  }

  function updateNavbar() {
    if (!navbar) { return; }
    navbar.innerHTML = '';
    navbar.style.setProperty('--itk-navbar-bg', config.navbarBackground);
    navbar.style.setProperty('--itk-navbar-border', config.navbarBorder);
    var show = config.navbarEnabled && !fsMode && !overlayFromPin && currentList.length > 1;
    navbar.style.display = show ? 'flex' : 'none';
    if (!show) {
      positionToolbar(false);
      return;
    }

    /* collapse / expand toggle (chevron) */
    var toggle = document.createElement('button');
    toggle.className = 'itk-navbar-toggle';
    toggle.title = navbarCollapsed ? 'Show image gallery (G)' : 'Hide image gallery (G)';
    toggle.setAttribute('aria-label', toggle.title);
    toggle.innerHTML = ICONS.chevronDown;
    toggle.addEventListener('click', function (e) {
      e.stopPropagation();
      navbarCollapsed = !navbarCollapsed;
      applyNavbarCollapsed();
    });
    navbar.appendChild(toggle);

    /* thumbnail strip (scrolls independently, toggle stays fixed) */
    var strip = div('itk-navbar-thumbs');
    currentList.forEach(function (fig, i) {
      var b = document.createElement('button');
      b.className = 'itk-thumb' + (i === currentIdx ? ' itk-active' : '');
      var t = document.createElement('img');
      t.src = fig.src;
      t.draggable = false;
      b.appendChild(t);
      b.title = fig.kind === 'svg'
        ? 'Mermaid diagram'
        : (fig.el.alt ? (fig.el.alt + ' — ' + basename(fig.src)) : basename(fig.src));
      b.addEventListener('click', function (e) {
        e.stopPropagation();
        switchImage(i);
      });
      strip.appendChild(b);
      if (i === currentIdx) {
        try { b.scrollIntoView({ block: 'nearest', inline: 'center' }); } catch (err) { /* jsdom */ }
      }
    });
    navbar.appendChild(strip);
    applyNavbarCollapsed();
  }

  function applyNavbarCollapsed() {
    if (!navbar) { return; }
    navbar.classList.toggle('itk-collapsed', navbarCollapsed);
    /* reposition the toolbar so it always clears the navbar, in either state */
    positionToolbar(navbar.style.display !== 'none');
  }

  function positionToolbar(navbarShown) {
    if (!toolbar || !navbar) { return; }
    toolbar.style.bottom = navbarShown ? (10 + navbar.offsetHeight + 8) + 'px' : '16px';
  }

  function showChrome() {
    if (!overlay) { return; }
    overlay.classList.add('itk-chrome');
    clearTimeout(chromeTimer);
    chromeTimer = setTimeout(function () {
      if (overlay && overlay.classList.contains('itk-fs')) {
        overlay.classList.remove('itk-chrome');
      }
    }, 1400);
  }

  function setFs(on) {
    fsMode = on;
    if (!overlay) { return; }
    overlay.classList.toggle('itk-fs', on);
    if (on) {
      showChrome();
      if (overlay.requestFullscreen) {
        try {
          var p = overlay.requestFullscreen();
          if (p && p.catch) { p.catch(function () { /* webviews may block native fullscreen */ }); }
        } catch (e) { /* ignore */ }
      }
    } else if (document.fullscreenElement && document.exitFullscreen) {
      try {
        var q = document.exitFullscreen();
        if (q && q.catch) { q.catch(function () { }); }
      } catch (e) { /* ignore */ }
    }
    updateNavbar();
  }

  function openViewer(fig) {
    overlayFromPin = null;
    fsMode = false;
    currentList = scanFigures();
    currentIdx = findFigureIndex(currentList, fig);
    if (currentIdx < 0) {
      currentList.push(fig);
      currentIdx = currentList.length - 1;
    }
    curSrc = fig.src;
    curKind = fig.kind;
    curState = stateFor(curSrc);
    buildOverlay();
    showStage();
  }

  function findFigureIndex(list, fig) {
    for (var i = 0; i < list.length; i++) {
      if (list[i].el === fig.el || list[i].src === fig.src) { return i; }
    }
    return -1;
  }

  function openFullscreenPin(pin) {
    overlayFromPin = pin;
    fsMode = true;
    currentList = [pin._img];
    currentIdx = 0;
    curSrc = pin._img.src;
    curState = pin._state;
    buildOverlay();
    overlay.classList.add('itk-fs');
    showChrome();
    showStage();
  }

  function closeOverlay() {
    if (!overlay) { return; }
    clearTimeout(chromeTimer);
    overlay.remove();
    overlay = null;
    stage = null;
    toolbar = null;
    navbar = null;
    curState = null;
    curSrc = null;
    fsMode = false;
    overlayFromPin = null;
    hideMenu();
  }

  /* ------------------------------------------------------------------ */
  /* Pin mode                                                            */
  /* ------------------------------------------------------------------ */

  var pins = [];
  var hoverPin = null;

  function pinBase(pin) {
    var left = parseFloat(pin.style.left) || 0;
    var top = parseFloat(pin.style.top) || 0;
    return { x: left + pin.offsetWidth / 2, y: top + pin.offsetHeight / 2 };
  }

  function applyPin(pin) {
    applyTo(pin._img, pin._state);
  }

  function pinCtx(pin) {
    return {
      zoomIn: function () { pinZoomCenter(pin, 1.25); },
      zoomOut: function () { pinZoomCenter(pin, 0.8); },
      fit: function () { pin._state.scale = 1; pin._state.x = 0; pin._state.y = 0; applyPin(pin); },
      oneToOne: function () {
        if (pin._fitScale) {
          pin._state.scale = 1 / pin._fitScale;
          pin._state.x = 0;
          pin._state.y = 0;
          applyPin(pin);
        }
      },
      rotate: function (deg) { pin._state.rot += deg; applyPin(pin); },
      flipH: function () { pin._state.flipH = !pin._state.flipH; applyPin(pin); },
      flipV: function () { pin._state.flipV = !pin._state.flipV; applyPin(pin); },
      invert: function () { pin._state.invert = !pin._state.invert; applyPin(pin); },
      copy: function () { copyImage(pin._img); },
      reload: function () { reloadImage(pin._img); },
      fullscreen: function () { openFullscreenPin(pin); },
      close: function () { closePin(pin); }
    };
  }

  function pinZoomCenter(pin, k) {
    var b = pinBase(pin);
    zoomPin(pin, b.x + pin._state.x, b.y + pin._state.y, k);
  }

  function zoomPin(pin, cx, cy, k) {
    zoomAt(pinBase(pin), pin._state, cx, cy, k);
    applyPin(pin);
  }

  function closePin(pin) {
    var i = pins.indexOf(pin);
    if (i >= 0) { pins.splice(i, 1); }
    if (hoverPin === pin) { hoverPin = null; }
    if (overlayFromPin === pin) { closeOverlay(); }
    pin.remove();
  }

  function openPin(fig) {
    if (pins.length >= config.maxPinned) {
      toast('Pin limit reached (' + config.maxPinned + ' images)');
      return null;
    }

    var pin = div('itk-pin');
    var im = document.createElement('img');
    im.className = 'itk-view' + (fig.kind === 'svg' ? ' itk-svg' : '');
    im.draggable = false;
    im.src = fig.src;
    pin.appendChild(im);

    /* small hover toolbar (menu / close) */
    var bar = div('itk-pin-bar');
    bar.appendChild(mkBtn(ICONS.menu, 'Menu (right-click)', function (e) {
      e.stopPropagation();
      var r = pin.getBoundingClientRect();
      showMenu(r.right - 6, r.top + 4, viewerMenuItems(pinCtx(pin)));
    }));
    bar.appendChild(mkBtn(ICONS.close, 'Close (Esc)', function (e) {
      e.stopPropagation();
      closePin(pin);
    }));
    pin.appendChild(bar);

    pin._img = im;
    pin._state = stateFor(fig.src);

    root().appendChild(pin);
    pins.push(pin);

    function init() {
      var nw = im.naturalWidth || 300;
      var nh = im.naturalHeight || 200;
      var maxDim = Math.min(window.innerWidth, window.innerHeight) * 0.4;
      var s = Math.min(1, maxDim / Math.max(nw, nh));
      pin._fitScale = s;
      pin.style.width = Math.round(nw * s) + 'px';
      pin.style.height = Math.round(nh * s) + 'px';
      /* cascade the pins a little */
      var n = pins.length - 1;
      var vw = window.innerWidth;
      var vh = window.innerHeight;
      var cx = Math.max(40 + nw * s / 2, Math.min(vw - 40 - nw * s / 2, vw * 0.5 + n * 42));
      var cy = Math.max(60 + nh * s / 2, Math.min(vh - 70 - nh * s / 2, vh * 0.3 + n * 34));
      pin.style.left = Math.round(cx - nw * s / 2) + 'px';
      pin.style.top = Math.round(cy - nh * s / 2) + 'px';
      applyPin(pin);
    }

    if (im.complete && im.naturalWidth) {
      init();
    } else {
      im.addEventListener('load', init, { once: true });
    }
    im.addEventListener('error', function () {
      closePin(pin);
      toast('Failed to load image');
    });

    /* drag to move the pin */
    pin.addEventListener('pointerdown', function (e) {
      if (e.button !== 0) { return; }
      if (e.target.closest('.itk-pin-bar')) { return; }
      startPinDrag(pin, e);
    });

    /* wheel: zoom */
    pin.addEventListener('wheel', function (e) {
      e.preventDefault();
      e.stopPropagation();
      var k = e.ctrlKey ? 1.2 : 1.12;
      if (e.deltaY > 0) { k = 1 / k; }
      zoomPin(pin, e.clientX, e.clientY, k);
    }, { passive: false });

    /* right-click: context menu */
    pin.addEventListener('contextmenu', function (e) {
      e.preventDefault();
      e.stopPropagation();
      showMenu(e.clientX, e.clientY, viewerMenuItems(pinCtx(pin)));
    });

    /* track hover so Esc closes the right pin */
    pin.addEventListener('pointerenter', function () { hoverPin = pin; });
    pin.addEventListener('pointerleave', function () { if (hoverPin === pin) { hoverPin = null; } });

    return pin;
  }

  function startPinDrag(pin, e) {
    pin.setPointerCapture(e.pointerId);
    pin.classList.add('itk-dragging');
    var lastX = e.clientX;
    var lastY = e.clientY;
    function onMove(ev) {
      var dx = ev.clientX - lastX;
      var dy = ev.clientY - lastY;
      lastX = ev.clientX;
      lastY = ev.clientY;
      var left = (parseFloat(pin.style.left) || 0) + dx;
      var top = (parseFloat(pin.style.top) || 0) + dy;
      var vw = window.innerWidth;
      var vh = window.innerHeight;
      left = Math.max(-pin.offsetWidth + 60, Math.min(vw - 60, left));
      top = Math.max(-pin.offsetHeight + 60, Math.min(vh - 60, top));
      pin.style.left = left + 'px';
      pin.style.top = top + 'px';
    }
    function onUp(ev) {
      pin.releasePointerCapture(ev.pointerId);
      pin.removeEventListener('pointermove', onMove);
      pin.removeEventListener('pointerup', onUp);
      pin.removeEventListener('pointercancel', onUp);
      pin.classList.remove('itk-dragging');
    }
    pin.addEventListener('pointermove', onMove);
    pin.addEventListener('pointerup', onUp);
    pin.addEventListener('pointercancel', onUp);
  }

  /* ------------------------------------------------------------------ */
  /* Drag helper for the overlay image                                   */
  /* ------------------------------------------------------------------ */

  function startDrag(e, el, onDelta) {
    el.setPointerCapture(e.pointerId);
    el.classList.add('itk-dragging');
    var lastX = e.clientX;
    var lastY = e.clientY;
    function onMove(ev) {
      var dx = ev.clientX - lastX;
      var dy = ev.clientY - lastY;
      lastX = ev.clientX;
      lastY = ev.clientY;
      if (dx || dy) { onDelta(dx, dy); }
    }
    function onUp(ev) {
      el.releasePointerCapture(ev.pointerId);
      el.removeEventListener('pointermove', onMove);
      el.removeEventListener('pointerup', onUp);
      el.removeEventListener('pointercancel', onUp);
      el.classList.remove('itk-dragging');
    }
    el.addEventListener('pointermove', onMove);
    el.addEventListener('pointerup', onUp);
    el.addEventListener('pointercancel', onUp);
  }

  /* ------------------------------------------------------------------ */
  /* Global event wiring                                                 */
  /* ------------------------------------------------------------------ */

  /* Close the context menu when clicking anywhere else (capture, so it
     runs before other handlers). */
  document.addEventListener('click', function (e) {
    if (menu && !(e.target.closest && e.target.closest('.itk-menu'))) {
      hideMenu();
    }
  }, true);

  /* Intercept clicks on images / mermaid diagrams in the note (capture, so
     the preview's own link handling does not fire). */
  document.addEventListener('click', function (e) {
    if (e.defaultPrevented) { return; }
    var t = e.target;
    if (!t || !t.closest) { return; }
    var fig = figureFromTarget(t);
    if (!fig) { return; }
    e.preventDefault();
    e.stopPropagation();
    if (config.pinImage) {
      openPin(fig);
    } else {
      openViewer(fig);
    }
  }, true);

  /* Keyboard */
  document.addEventListener('keydown', function (e) {
    /* Esc: menu -> fullscreen -> overlay -> pin */
    if (e.key === 'Escape') {
      if (menu) { hideMenu(); e.preventDefault(); return; }
      if (overlay) {
        if (fsMode) { setFs(false); }
        else if (STANDALONE) { overlayFit(); } /* no popup to close: reset view */
        else { closeOverlay(); }
        e.preventDefault();
        return;
      }
      if (pins.length) {
        closePin(hoverPin || pins[pins.length - 1]);
        e.preventDefault();
        return;
      }
      return;
    }

    if (overlay) {
      handleOverlayKey(e);
      return;
    }
  });

  function handleOverlayKey(e) {
    if (!curState) { return; }
    var k = e.key;

    /* arrow keys move the image */
    if (k === 'ArrowLeft' || k === 'ArrowRight' || k === 'ArrowUp' || k === 'ArrowDown') {
      if (!modifierMatches(e, config.moveModifier)) { return; }
      var step = 40;
      if (k === 'ArrowLeft') { curState.x -= step; }
      if (k === 'ArrowRight') { curState.x += step; }
      if (k === 'ArrowUp') { curState.y -= step; }
      if (k === 'ArrowDown') { curState.y += step; }
      applyTo(stage, curState);
      e.preventDefault();
      return;
    }

    /* gallery navigation */
    if (k === ',' || k === 'PageUp') { switchImage(currentIdx - 1); e.preventDefault(); return; }
    if (k === '.' || k === 'PageDown') { switchImage(currentIdx + 1); e.preventDefault(); return; }

    /* modifiers held? then skip the single-letter shortcuts */
    if (e.ctrlKey || e.altKey || e.metaKey) { return; }

    if (k === '+' || k === '=') { overlayZoomCenter(1.25); e.preventDefault(); return; }
    if (k === '-' || k === '_') { overlayZoomCenter(0.8); e.preventDefault(); return; }
    if (k === '0') { overlayFit(); e.preventDefault(); return; }
    if (k === 'f' || k === 'F') { setFs(!fsMode); e.preventDefault(); return; }
    if (k === 'g' || k === 'G') { navbarCollapsed = !navbarCollapsed; applyNavbarCollapsed(); e.preventDefault(); return; }
    if (k === 'r') { overlayRotate(90); e.preventDefault(); return; }
    if (k === 'R') { overlayRotate(-90); e.preventDefault(); return; }
    if (k === 'i' || k === 'I') { overlayInvert(); e.preventDefault(); return; }
    if (k === 'c' || k === 'C') { copyImage(stage); e.preventDefault(); return; }
  }

  /* ------------------------------------------------------------------ */
  /* Content update handling                                             */
  /* ------------------------------------------------------------------ */

  function refreshImages() {
    if (overlay) {
      /* content changed while the viewer is open: refresh the gallery */
      var src = curSrc;
      currentList = scanFigures();
      currentIdx = -1;
      for (var i = 0; i < currentList.length; i++) {
        if (currentList[i].src === src) { currentIdx = i; break; }
      }
      if (currentIdx < 0 && currentList.length) { currentIdx = 0; }
      updateNavbar();
    } else if (STANDALONE) {
      maybeAutoOpen();
    }
  }

  /** Standalone mode: open the single image as soon as it exists. */
  function maybeAutoOpen() {
    if (!STANDALONE || overlay) { return; }
    var figs = scanFigures();
    if (figs.length) {
      openViewer(figs[0]);
    }
  }

  /* Fired by VS Code's markdown preview whenever the rendered content is
     replaced. Also our chance to pick up freshly injected settings. */
  window.addEventListener('vscode.markdown.updateContent', function () {
    config = readConfig();
    refreshImages();
  });

  /* Backup: watch for DOM changes (e.g. images loading lazily). */
  var scanTimer = 0;
  function scheduleScan() {
    clearTimeout(scanTimer);
    scanTimer = setTimeout(refreshImages, 250);
  }
  try {
    var mo = new MutationObserver(function (muts) {
      for (var i = 0; i < muts.length; i++) {
        var t = muts[i].target;
        if (t && t.nodeType === 1 && t.closest && t.closest('.itk-root')) { continue; }
        scheduleScan();
        return;
      }
    });
    mo.observe(document.documentElement, { childList: true, subtree: true });
  } catch (e) { /* MutationObserver unavailable */ }

  /* initial config in case the script runs before the span exists */
  if (!document.getElementById(CONFIG_ID)) {
    document.addEventListener('DOMContentLoaded', function () {
      config = readConfig();
    });
  }

  /* standalone image-file viewer: open the image immediately. The script
     runs at the end of <body>, so the image is already parsed; retry on
     DOMContentLoaded in case it is not. */
  maybeAutoOpen();
  if (STANDALONE && document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', function () { maybeAutoOpen(); });
  }
})();
