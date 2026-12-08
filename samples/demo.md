# Image Toolkit — Demo

Open this file's preview (`Ctrl+Shift+V`) and **click any image or mermaid diagram** to pop it up.

> Mermaid diagrams (rendered by the *Markdown Preview Mermaid Support* extension) are supported: click the diagram itself. The diagram's own zoom buttons (top-right) keep working normally.

- **Mouse wheel**: zoom (anchored at the cursor)
- **Drag**: move the image
- **Arrow keys**: move (see `image-toolkit.moveKeyModifier`)
- **Double-click**: toggle fit ↔ 100 %
- **Right-click on the popup**: context menu
- **Esc**: close (exits full screen first)
- **, / .**: previous / next image in the gallery navbar

Toolbar / menu: zoom, 1:1, fit, full screen, rotate left/right, flip horizontal/vertical, invert colors, copy, reload, close.

---

## Some images to play with

![red gradient](img/red.png)

![green gradient](img/green.png)

![blue gradient](img/blue.png)

![tall image](img/tall.png)

## Mermaid diagrams

Click the rendered diagram to pop it up:

```mermaid
flowchart LR
    A[Note] --> B{Has images?}
    B -- yes --> C[Click image 🖼️]
    C --> D[Zoom / rotate / flip / pin]
    B -- no --> E[Add some]
```

```mermaid
pie title Images in this note
    "PNG files" : 4
    "Mermaid diagrams" : 2
```

## Image inside a link

[![linked red image](img/red.png)](https://code.visualstudio.com)

> Clicking the linked image still opens the popup instead of navigating.
