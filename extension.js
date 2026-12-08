/**
 * Image Toolkit for VS Code Markdown Preview
 *
 * Extension host side. Runs in the extension host process and:
 *  1. Registers a markdown-it plugin that marks every image with a class
 *     (so the preview script can style/hook them) and injects the current
 *     extension settings into the rendered HTML as a hidden span.
 *  2. Refreshes open markdown previews when the settings change, so the
 *     injected config stays in sync.
 *
 * The actual viewer (popup, zoom, rotate, flip, invert, copy, pin mode,
 * gallery navbar) lives in media/main.js, which runs inside the preview
 * webview.
 */
'use strict';

const vscode = require('vscode');

const CONFIG_SECTION = 'image-toolkit';
const CONFIG_ID = 'image-toolkit-config';

/** Read all settings that the webview script needs. */
function getConfig() {
    const c = vscode.workspace.getConfiguration(CONFIG_SECTION);
    return {
        pinImage: !!c.get('pinImage', false),
        maxPinned: c.get('maxPinnedImages', 5),
        navbarEnabled: !!c.get('galleryNavbar.enabled', true),
        navbarBackground: String(c.get('galleryNavbar.backgroundColor', 'rgba(24, 24, 28, 0.78)')),
        navbarBorder: String(c.get('galleryNavbar.selectedBorderColor', '#4da3ff')),
        moveModifier: String(c.get('moveKeyModifier', 'none'))
    };
}

/** Escape a string so it is safe to embed inside a double-quoted HTML attribute. */
function escapeAttr(s) {
    return String(s)
        .replace(/&/g, '&amp;')
        .replace(/"/g, '&quot;')
        .replace(/</g, '&lt;')
        .replace(/>/g, '&gt;');
}

/**
 * markdown-it plugin: injects the current settings as a hidden span at the
 * top of the rendered markdown. The webview script reads it back with
 * document.getElementById(CONFIG_ID).dataset.config.
 */
function injectConfigPlugin(md) {
    const originalRender = md.renderer.render;
    md.renderer.render = function () {
        const json = escapeAttr(JSON.stringify(getConfig()));
        return (
            '<span id="' + CONFIG_ID + '" aria-hidden="true" style="display:none" data-config="' + json + '"></span>\n' +
            originalRender.apply(this, arguments)
        );
    };
    return md;
}

/**
 * markdown-it plugin: add a marker class to every image token so the preview
 * script / CSS can target them (e.g. zoom-in cursor).
 */
function tagImagesPlugin(md) {
    const defaultImage = md.renderer.rules.image;
    if (defaultImage) {
        md.renderer.rules.image = function (tokens, idx, options, env, self) {
            const token = tokens[idx];
            const cls = token.attrGet('class') || '';
            if (cls.indexOf('itk-image') === -1) {
                token.attrJoin('class', 'itk-image');
            }
            return defaultImage(tokens, idx, options, env, self);
        };
    }
    return md;
}

function extendMarkdownIt(md) {
    if (md.__imageToolkit) {
        return md;
    }
    md.__imageToolkit = true;
    tagImagesPlugin(md);
    injectConfigPlugin(md);
    return md;
}

/* ------------------------------------------------------------------ */
/* Standalone image file viewer (custom editor)                        */
/* ------------------------------------------------------------------ */

function basename(uri) {
    return uri.path.split('/').pop() || uri.path;
}

/**
 * dirname of a vscode.Uri. (Not using vscode.Utils.dirname — the Utils
 * namespace is not exposed on the vscode module in the extension host.)
 */
function uriDirname(uri) {
    const path = uri.path;
    const i = path.lastIndexOf('/');
    if (i <= 0) { return uri.with({ path: '/' }); }
    return uri.with({ path: path.slice(0, i) });
}

/**
 * Opens image files (png, jpg, gif, svg, ...) in the Image Toolkit
 * viewer webview. The page reuses media/main.js + media/main.css: the body
 * carries data-itk-standalone="1", which makes the viewer auto-open the
 * single image and disables "close" behaviors (Esc re-fits instead).
 */
class StandaloneImageViewer {
    constructor(context) {
        this._context = context;
    }

    openCustomDocument(uri) {
        return { uri, dispose() { } };
    }

    resolveCustomEditor(document, panel) {
        try {
            const webview = panel.webview;
            webview.options = {
                enableScripts: true,
                localResourceRoots: [
                    vscode.Uri.joinPath(this._context.extensionUri, 'media'),
                    uriDirname(document.uri)
                ]
            };

        const js = webview.asWebviewUri(vscode.Uri.joinPath(this._context.extensionUri, 'media', 'main.js'));
        const css = webview.asWebviewUri(vscode.Uri.joinPath(this._context.extensionUri, 'media', 'main.css'));
        const src = webview.asWebviewUri(document.uri);
        const name = escapeAttr(basename(document.uri));
        const cfg = escapeAttr(JSON.stringify(getConfig()));

        panel.title = basename(document.uri) + ' — Image Toolkit';

            webview.html = [
                '<!DOCTYPE html>',
                '<html lang="en">',
                '<head>',
                '<meta charset="UTF-8">',
                '<meta http-equiv="Content-Security-Policy" content="default-src \'none\'; ' +
                'img-src ' + webview.cspSource + ' data: blob:; ' +
                'style-src ' + webview.cspSource + ' \'unsafe-inline\'; ' +
                'script-src ' + webview.cspSource + ';">',
                '<link rel="stylesheet" href="' + css + '">',
                '</head>',
                '<body data-itk-standalone="1">',
                '<span id="' + CONFIG_ID + '" aria-hidden="true" style="display:none" data-config="' + cfg + '"></span>',
                '<img id="itk-source" src="' + src + '" alt="' + name + '" style="display:none">',
                '<script src="' + js + '"></script>',
                '</body>',
                '</html>'
            ].join('\n');
        } catch (err) {
            /* log first, then try to show a readable error in the panel */
            console.error('Image Toolkit: resolveCustomEditor failed', err);
            const msg = (err && err.message) ? err.message : String(err);
            if (panel && panel.webview) {
                panel.webview.html = '<!DOCTYPE html><html><body style="font-family:var(--vscode-font-family);' +
                    'color:var(--vscode-errorForeground);padding:12px">Image Toolkit failed to open this image:<br>' +
                    escapeAttr(msg) + '</body></html>';
            }
        }
    }
}

function activate(context) {
    // Refresh open markdown previews when our settings change so the
    // config injected into the preview HTML is updated.
    context.subscriptions.push(vscode.workspace.onDidChangeConfiguration(e => {
        if (e.affectsConfiguration(CONFIG_SECTION)) {
            vscode.commands.executeCommand('markdown.preview.refresh').then(undefined, () => { });
        }
    }));

    context.subscriptions.push(
        vscode.commands.registerCommand('image-toolkit.togglePinMode', async () => {
            const c = vscode.workspace.getConfiguration(CONFIG_SECTION);
            const current = !!c.get('pinImage', false);
            await c.update('pinImage', !current, vscode.ConfigurationTarget.Global);
            vscode.window.setStatusBarMessage(
                'Image Toolkit: pin mode ' + (!current ? 'enabled' : 'disabled'),
                3000
            );
        }),

        vscode.commands.registerCommand('image-toolkit.openSettings', () => {
            vscode.commands.executeCommand('workbench.action.openSettings', CONFIG_SECTION).then(undefined, () => { });
        })
    );

    /* Standalone image file viewer */
    context.subscriptions.push(vscode.window.registerCustomEditorProvider(
        'image-toolkit.imageViewer',
        new StandaloneImageViewer(context),
        {
            supportsMultipleEditorsPerDocument: false,
            webviewOptions: { retainContextWhenHidden: true }
        }
    ));

    // VS Code looks for extendMarkdownIt on the extension exports (and the
    // official docs pattern is to return it from activate) — support both.
    return { extendMarkdownIt };
}

// Exported directly as well, for VS Code versions that resolve the plugin
// from module.exports.
module.exports = { activate, extendMarkdownIt };
