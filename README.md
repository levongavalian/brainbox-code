<div align="center">

<img src="build/icons/128x128.png" width="96" alt="Brainbox Code app icon">

# Brainbox Code

**A free, open-source Sublime Text alternative.**
A fast, quiet text and code editor for macOS, Windows and Linux, with quick open, a command palette, multiple cursors and a minimap. No license key, no "please buy" pop-ups.

[**Download**](https://github.com/levongavalian/brainbox-code/releases/latest) ·
[Features](#features) ·
[Compared with other editors](#is-it-a-good-sublime-text-alternative) ·
[Build from source](#build-from-source)

![Brainbox Code, a free Sublime Text alternative, showing the dark theme with tabs, a folder tree and a minimap](docs/screenshots/01-editor-dark.png)

</div>

## Why Brainbox Code

Sublime Text is a great editor, but it is paid software: a personal license is a one-time US$99 with three years of updates, and the free evaluation keeps asking you to buy. Brainbox Code gives you the everyday workflow that makes Sublime fast to use (open any file in two keystrokes, run any command from a palette, edit many lines at once) in a free, MIT-licensed app.

It is deliberately small. It is not an IDE and it does not try to be VS Code. It opens files, lets you edit them quickly, and stays out of the way.

## Download

| Platform | File |
| --- | --- |
| Windows 10/11 (x64) | [Brainbox-Code-Setup-1.0.0-x64.exe](https://github.com/levongavalian/brainbox-code/releases/latest/download/Brainbox-Code-Setup-1.0.0-x64.exe) |
| Windows 11 on ARM | [Brainbox-Code-Setup-1.0.0-arm64.exe](https://github.com/levongavalian/brainbox-code/releases/latest/download/Brainbox-Code-Setup-1.0.0-arm64.exe) |
| Linux, any distro (x64) | [Brainbox-Code-1.0.0-x86_64.AppImage](https://github.com/levongavalian/brainbox-code/releases/latest/download/Brainbox-Code-1.0.0-x86_64.AppImage) |
| Debian, Ubuntu, Mint (x64) | [brainbox-code_1.0.0_amd64.deb](https://github.com/levongavalian/brainbox-code/releases/latest/download/brainbox-code_1.0.0_amd64.deb) |
| macOS, Apple Silicon (M1 and newer) | [Brainbox-Code-1.0.0-arm64.dmg](https://github.com/levongavalian/brainbox-code/releases/latest/download/Brainbox-Code-1.0.0-arm64.dmg) |
| macOS, Intel | [Brainbox-Code-1.0.0-x64.dmg](https://github.com/levongavalian/brainbox-code/releases/latest/download/Brainbox-Code-1.0.0-x64.dmg) |

The installers are not code-signed yet. On macOS, right-click the app and choose **Open** the first time. On Windows, SmartScreen may show "Windows protected your PC": click **More info**, then **Run anyway**. For the AppImage, run `chmod +x Brainbox-Code-*.AppImage` first.

## Features

- **Quick open** (`Ctrl+P`) with fuzzy matching, in the spirit of Sublime's Goto Anything. Type `>` for commands, `@` for symbols in the file, `:` to jump to a line.
- **Command palette** (`Ctrl+Shift+P`) with every command and its shortcut.
- **Multiple cursors**: `Ctrl+D` adds the next occurrence, select all occurrences, split a selection into lines (`Ctrl+Shift+L`), add a cursor above or below, `Alt`+drag for column selection.
- **Find and replace** with match count, case, whole word and regex, plus select all matches.
- **Find in folder** (`Ctrl+Shift+F`) across a whole project, with results grouped by file.
- **Minimap** drawn from the syntax colours. Click or drag to scroll.
- **Syntax highlighting for 140+ languages**, loaded on demand, with code folding and bracket matching.
- **Tabs** with unsaved dots, preview tabs, drag to reorder, middle-click to close, and reopen closed tab.
- **Sidebar** with open files and a folder tree: new file, new folder, rename, move to trash, reveal in file manager.
- **Hot exit and session restore**: unsaved buffers, tabs, the open folder and cursor positions come back after a restart.
- **Focus mode** (distraction-free), font zoom, word wrap, indentation and line-ending controls in the status bar.
- **Two themes**, Brainbox Night and Brainbox Day, or follow the system.
- **Settings as a plain JSON file** (`Ctrl+,`). Saving it applies changes immediately.

On macOS, use `Cmd` in place of `Ctrl`.

| | |
| --- | --- |
| ![Command palette listing every command with its shortcut](docs/screenshots/03-command-palette.png) | ![Quick open with fuzzy file matching](docs/screenshots/04-quick-open.png) |
| **Command palette** | **Quick open** |
| ![Find all matches and edit them with multiple cursors in the light theme](docs/screenshots/05-find-multicursor-light.png) | ![Focus mode showing only the code](docs/screenshots/06-focus-mode.png) |
| **Find and multiple cursors** | **Focus mode** |

## Is it a good Sublime Text alternative?

For everyday editing, yes. Here is an honest comparison with Sublime Text and the editors people usually look at instead.

| | Brainbox Code | Sublime Text | Notepad++ | Pulsar (Atom fork) | VS Code / VSCodium |
| --- | --- | --- | --- | --- | --- |
| Price | Free | US$99 license | Free | Free | Free |
| Open source | Yes (MIT) | No | Yes (GPL) | Yes (MIT) | Yes (MIT) |
| Windows / Linux / macOS | Yes / Yes / Yes | Yes / Yes / Yes | Windows only | Yes / Yes / Yes | Yes / Yes / Yes |
| Fuzzy quick open with `@` symbols and `:` line | Yes | Yes | No | Separate shortcuts | Yes |
| Command palette | Yes | Yes | No | Yes | Yes |
| Multiple cursors and column selection | Yes | Yes | Yes | Yes | Yes |
| Minimap | Yes | Yes | Yes (document map) | Via package | Yes |
| Find in folder | Yes | Yes | Yes | Yes | Yes |
| Hot exit, unsaved files survive a restart | Yes | Yes | Yes | Yes | Yes |
| Settings as JSON | Yes | Yes | No | No (CSON) | Yes |
| Plugins and packages | No | Yes | Yes | Yes | Yes |
| Split editor panes | No | Yes | Yes | Yes | Yes |
| Language servers, Git, terminal | No | Via packages | Via plugins | Via packages | Yes |
| Built with | Electron | Native | Native | Electron | Electron |

**Pick Brainbox Code** if you want Sublime's keyboard-driven workflow for free, with nothing to configure, and you mostly edit files rather than run a full development environment.

**Pick something else** if you rely on packages, split panes, language-server autocomplete or Git inside the editor. VSCodium, Pulsar or Zed cover that better today.

### Also a lightweight alternative to

- **Notepad++**, if you want simple, fast editing on Linux as well as Windows, plus a command palette and fuzzy quick open.
- **Atom**, which GitHub retired in 2022. Brainbox Code keeps the clean, keyboard-first feel with a much smaller scope.
- **gedit, Kate and Geany** on Linux, if you want a modern-looking editor with multiple cursors and a minimap.

## Build from source

You need Node.js 20 or newer.

```bash
git clone https://github.com/levongavalian/brainbox-code.git
cd brainbox-code
npm install
npm start          # bundles the renderer and launches the app
npm run watch      # rebuild the renderer on change (run alongside electron .)
```

### Build installers

```bash
npm run dist:mac     # .dmg (Apple Silicon and Intel) + .zip, must run on a Mac
npm run dist:win     # Setup .exe for x64 and ARM64
npm run dist:linux   # AppImage and .deb
```

Output goes to `release/`. Windows installers can be built on Linux without Wine: `scripts/patch-nsis-for-linux.js` runs after `npm install` and switches electron-builder to its built-in uninstaller reader.

## Project layout

```
src/main/        Electron main process (window, menus, file system, search) and preload bridge
src/renderer/    UI: index.html, styles.css, js/ (app, editor, palette, sidebar, minimap, theme)
build/           App icons, DMG background, Windows installer artwork and copy, license text
build/design/    HTML sources the installer artwork is rendered from
docs/            Screenshots used in this README
```

Built with [Electron](https://www.electronjs.org/) and [CodeMirror 6](https://codemirror.net/). Interface set in Inter, code in JetBrains Mono, wordmark in Space Grotesk.

## Contributing

Bug reports and pull requests are welcome. For larger changes, please open an issue first so we can agree on scope: the goal is to stay small and fast.

## License

[MIT](LICENSE). Bundled fonts are under the SIL Open Font License 1.1.

Sublime Text is a trademark of Sublime HQ Pty Ltd. Brainbox Code is an independent project and is not affiliated with or endorsed by Sublime HQ.
