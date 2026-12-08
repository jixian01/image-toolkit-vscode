# Image Toolkit for VS Code Markdown Preview

An **[Obsidian Image Toolkit](https://github.com/obsidian-community/obsidian-image-toolkit)-style** image viewer for VS Code.

![Image Toolkit viewer](docs/screenshot.png)

- **In the built-in Markdown preview**: click any image (or **mermaid diagram**) and it pops up — zoom, move, rotate, flip, invert, copy, or pin it.
- **Standalone image files**: `.png`, `.jpg`, `.gif`, `.webp`, `.bmp`, `.svg`, `.avif`, `.ico`, `.tiff` open in the same viewer (custom editor) — with all the same tools.

> Mermaid support requires the [Markdown Preview Mermaid Support](https://marketplace.visualstudio.com/items?itemName=bierner.markdown-mermaid) extension. Clicking a rendered diagram pops it up; the diagram's own zoom controls are left untouched.

## Features

### Normal mode (default)

- Click an image → it pops up over a dark mask
- **Zoom** in/out with the mouse wheel (zooms toward the cursor) or toolbar buttons
- **Move** by dragging, or with the arrow keys (configurable modifier)
- **Rotate** (90° steps, left/right), **flip** horizontal/vertical
- **Invert colors**
- **Copy** the image to the clipboard
- **Full screen** preview
- **Gallery navbar**: collapsible thumbnail strip showing all images *and mermaid diagrams* in the current note — click to switch (` ,` / `.` or PageUp/PageDown), collapse with the chevron or `G`
- Close with **Esc** or by clicking outside the image

### Pin mode (`image-toolkit.pinImage: true`)

- Popped-up images float over the preview **without a mask**, so you can keep reading/scrolling the note
- Up to `image-toolkit.maxPinnedImages` (default 5) images at the same time
- Right-click a pinned image for the **context menu** (zoom, fit, 1:1, rotate, flip, invert, copy, reload, full screen, close)
- Drag to move; mouse wheel to zoom; Esc closes the hovered pin

### Standalone image files

Image files you open directly (double-click in the Explorer) open in the Image Toolkit viewer: the image is shown over a dark backdrop with the full toolbar — zoom (wheel, anchored at cursor), pan (drag / arrows), rotate, flip, invert, copy, reload, 1:1 / fit, and the same keyboard shortcuts.

- `Esc` re-fits the view (there is no popup to close)
- The gallery navbar/pin mode do not apply (single image)

Prefer the built-in image viewer again? Right-click the file tab → **Reopen Editor With…** → pick the built-in preview; VS Code remembers the choice.

### Keyboard (normal mode)

| Key | Action |
| --- | --- |
| `Esc` | close (exits full screen first) |
| arrows | move image (with modifier if configured) |
| `+` / `-` | zoom in / out |
| `0` | fit view |
| `,` / `.` or PageUp/PageDown | previous / next image |
| `F` | toggle full screen |
| `G` | collapse / expand the gallery navbar |
| `R` / `r` | rotate left / right |
| `I` | invert colors |
| `C` | copy image |
| double-click | toggle fit ↔ 100 % |

## Settings

| Setting | Default | Description |
| --- | --- | --- |
| `image-toolkit.pinImage` | `false` | Pin mode (floating images without mask) |
| `image-toolkit.maxPinnedImages` | `5` | Max simultaneously pinned images |
| `image-toolkit.galleryNavbar.enabled` | `true` | Show the thumbnail gallery navbar |
| `image-toolkit.galleryNavbar.backgroundColor` | `rgba(24, 24, 28, 0.78)` | Navbar background (any CSS color) |
| `image-toolkit.galleryNavbar.selectedBorderColor` | `#4da3ff` | Selected thumbnail border color |
| `image-toolkit.moveKeyModifier` | `none` | Modifier for arrow-key movement (`none`, `ctrl`, `alt`, `shift`) |

Commands: **Image Toolkit: Toggle Pin Image Mode**, **Image Toolkit: Open Settings**.

Settings changes are applied to open previews automatically.

## How it works

- `extension.js` contributes a markdown-it plugin (`markdown.markdownItPlugins`) that marks images with a class and injects the current settings into the preview HTML.
- `media/main.js` + `media/main.css` are injected into the preview (`markdown.previewScripts` / `markdown.previewStyles`) and implement the viewer entirely in the webview.
- Standalone image files are handled by a **custom editor** (`image-toolkit.imageViewer`) whose webview page reuses the exact same viewer script — the page sets `data-itk-standalone="1"` on `<body>`, which auto-opens the viewer and turns close-behaviors into view resets.
- When settings change, the extension triggers `markdown.preview.refresh` so the preview re-renders with the new injected config.

## Try it locally

1. Open this folder in VS Code
2. Press `F5` (Extension Development Host)
3. Open `samples/demo.md` and press `Ctrl+Shift+V` to open the preview
4. Click an image — or double-click `samples/img/*.png` in the Explorer

### Package

```bash
npm i -g @vscode/vsce
vsce package
```

See [PUBLISHING.md](PUBLISHING.md) for publishing to the VS Code Marketplace.

## Notes / limitations

- Works only in the **built-in Markdown preview** (and other previews that consume the same contribution points), not in custom webviews such as Markdown Preview Enhanced.
- *Copy image* uses the async clipboard API on a canvas; it may fail for some remote/CSP-restricted images (you'll get a toast). Mermaid diagrams are copied as rasterized PNG.
- Pin mode floats images within the preview pane only (the preview is a separate pane, so you can edit the note side by side — which is even better than Obsidian's pin mode).

## License

MIT
