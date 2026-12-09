# Changelog

## 0.4.4

- README: neutral wording in the limitations section.

## 0.4.3

- README: simplified the acknowledgment section.

## 0.4.2

- README: added acknowledgments (inspired by Obsidian Image Toolkit).

## 0.4.1

- README refresh: removed development-only sections from the marketplace page.

## 0.4.0

Standalone image file viewer + marketplace-ready release.

- **Standalone image files**: `.png`, `.jpg`, `.jpeg`, `.gif`, `.webp`, `.bmp`, `.svg`, `.avif`, `.ico`, `.tiff` (and more) now open in the Image Toolkit viewer (custom editor) — auto-open with the full toolbar, `Esc` re-fits the view.
- Fixed `resolveCustomEditor` argument order (was causing "Assertion Failed: argument is undefined or null").
- Collapsible gallery navbar (chevron toggle or `G`); toolbar never overlaps the navbar.
- Mermaid diagrams in the markdown preview can be popped up too (works together with *Markdown Preview Mermaid Support*).
- Error surfacing in the standalone viewer instead of cryptic assertions.

## 0.3.0

- Standalone image file viewer via custom editor (first iteration, had parameter-order bug).

## 0.2.0

- **Mermaid support**: click rendered mermaid diagrams to pop them up; diagrams appear in the gallery navbar; the diagram's own zoom controls are untouched.

## 0.1.0

Initial release — an Obsidian-style image viewer for VS Code's built-in Markdown preview:

- Click an image in the preview to pop it up
- Zoom (mouse wheel, cursor-anchored), move (drag / arrow keys), rotate, flip, invert, copy, full screen
- Normal mode (dark mask) and pin mode (floating images, up to 5)
- Gallery navbar with thumbnails of all images in the note
- Settings applied live to open previews
