# Scratchpad · Bug's home

A scratchpad that runs in your browser: floating sticky notes, checklists, pictures, text, a whiteboard you draw on with the mouse, as many boards as you like, and a launcher for the apps and websites you use most.

It's looked after by **Bug**, the orange cat from [eitanmakes.com](https://eitanmakes.com). This is his home. He wanders around, pushes your notes off the desk, chases your pen while you draw and naps on a note when you're away.

![Scratchpad screenshot](docs/screenshot.jpg)

**Open it:** https://eitanb4u.github.io/scratchpad/

## What's inside

- **Endless cutting mat.** Pan with the hand tool (`H`) by dragging the empty mat, or hold Space with any tool. Zoom with the mouse wheel. Four mat colours: green, graphite, blue, clay.
- **Boards.** Keep separate boards for separate things (Hardware, Work, Ideas…) as tabs at the top. Click a tab to switch, double-click to rename, right-click to delete, ＋ to add one. `Ctrl+←` / `Ctrl+→` flips through them. Each board remembers where you were looking. The launcher is the same on every board.
- **Sticky notes.** Five paper colours, drag them anywhere, resize from the corner. Paste text on the mat and it becomes a note.
- **Text on the mat.** Pick the text tool (`T`) and click anywhere to write titles and labels right on the mat, in the pen's colours and sizes. Change the colour or size while you type, drag the corner to make it bigger or smaller later, and click into it to keep writing.
- **Pictures.** Add photos and screenshots as polaroids with a caption: use the picture button, drag files onto the mat, or paste with `Ctrl+V`. Big pictures are scaled down to 2000px on the long side to save space; small ones are kept as they are.
- **Checklists.** Enter adds an item, Backspace on an empty item removes it, and one click clears everything you've ticked off.
- **Select many things at once.** Pick the select tool (`V`) and drag a box over the mat: everything it touches gets picked, cards and drawings alike. Shift+click adds or removes one thing, `Ctrl+A` picks the whole board. Drag any picked thing to move the whole group, or press `Delete` (or the bin on the group's bar) to remove them all in one step. One undo brings them back.
- **Whiteboard.** Pen, highlighter, eraser, boxes, circles and arrows, in eight colours and four sizes. Hold Shift for straight lines, squares and circles. Grab any drawing by its line with the hand or select tool to move it, or press `Delete` to remove it. Undo and redo cover everything.
- **Launcher dock.** Your sites and desktop apps, one click away. Right-click a tile to open it in the browser instead, edit it or remove it. Press ✎ to reorder tiles by dragging.
- **Bug.** Lively, calm, sits still, or out exploring (hidden). Click him to say hi, or drag him to carry him.
- **English and Hebrew,** with a full right-to-left layout.
- **Private and offline.** Everything is saved in your browser on this device. Nothing is sent anywhere. After the first visit it also works with no connection.

## Make it yours

1. **Fork this repo** (top right on GitHub).
2. In your fork go to **Settings → Pages** and set **Source** to **GitHub Actions**.
3. Edit [`src/defaults.ts`](src/defaults.ts) to set the launcher everyone starts with, then push. Your copy goes live at `https://<your-name>.github.io/scratchpad/`.

You can also skip step 3 and change the launcher in the app itself with the ＋ and ✎ buttons on the dock.

### Desktop apps in the launcher

A web page can't start programs directly. Instead, many desktop apps register an **app link**, like `claude://`, `vscode://`, `notion://`, `discord://`, `obsidian://`, `figma://`, `steam://` or `zoommtg://`. Add one in a launcher item's *Desktop app link* field:

- Clicking the tile tries the app first. Tiles with an app link have a small orange dot.
- The first time, the browser asks whether to open the app. Tick "always allow" so it won't ask again.
- If nothing opens, Bug offers the web version instead.
- Ctrl-click or middle-click always opens the web address.

**Which app links does my PC have?** On Windows, run:

```powershell
powershell -ExecutionPolicy Bypass -File scripts\find-app-links.ps1
```

Add `-Filter claude` to search for one app. The script only reads the registry and changes nothing.

Some apps, like the ChatGPT and Gemini desktop apps, don't register an app link. Those open on the web.

## Backups

Your boards live in this browser on this device. To move them to another computer or browser, or just to be safe, open **Menu → Save backup file**, then **Load backup file** on the other side. A backup is one `.json` file with all your boards, pictures and launcher tiles. Loading one replaces everything that's there. Backups from older versions (before boards) still load.

Clearing your browser's site data deletes your boards, so keep a backup.

## Keyboard shortcuts

| Key | Does |
| --- | --- |
| `H` `V` | Hand (move cards and the board), select (drag a box) |
| `P` `M` `E` | Pen, highlighter, eraser |
| `Shift`+click | Add to the selection, or take out |
| `Ctrl+A` | Select everything on the board |
| `R` `O` `A` | Box, circle, arrow |
| `T` | Text |
| `N` / `L` / `I` | New note / list / picture |
| `Ctrl+V` | Paste a picture or text |
| `Ctrl+←` / `Ctrl+→` | Previous / next board |
| Space + drag | Pan |
| Wheel, Ctrl + wheel | Zoom |
| `0` / `1` | Reset zoom / show everything |
| `Ctrl+Z` / `Ctrl+Y` | Undo / redo |
| `Delete` | Delete what's selected |
| `Esc` | Stop editing / let go of the selection / back to the hand |

## Run it locally

You need [Node.js](https://nodejs.org) 22 or newer.

```bash
npm install
npm run dev      # http://localhost:5173
npm run build    # production build in dist/
```

It's plain TypeScript, with no framework, built with [Vite](https://vite.dev):

| File | What it does |
| --- | --- |
| `src/defaults.ts` | Starting launcher and welcome board |
| `src/i18n.ts` | All text, in English and Hebrew |
| `src/cat.ts` | Bug |
| `src/items.ts` | Notes, lists and pictures |
| `src/boards.ts` | Board tabs |
| `src/images.ts` | Storing and shrinking pictures |
| `src/ink.ts` | Drawing |
| `src/selection.ts`, `src/picker.ts` | Selecting many things: the box, the group frame, moving and deleting |
| `src/dock.ts` | The launcher |
| `src/store.ts` | Saving, undo/redo |
| `src/backup.ts` | Backup files and data checks |

## Privacy

- Your notes, lists, pictures, drawings and launcher never leave your browser.
- To show site icons on the dock, the page loads each launcher site's icon from Google's icon service (`gstatic.com`), which tells Google which sites are in your launcher. To stop that, turn off **Menu → Show site icons** and tiles show a coloured letter or an emoji instead.

## Credits

Bug and the cutting-mat design come from [eitanmakes.com](https://eitanmakes.com) by Eitan. Built with help from Claude.

[MIT License](LICENSE)
