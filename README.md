<div align="center">

<img src="docs/logo.png" alt="KANMI logo" width="160">

# KANMI

### Your commission studio, in a single window.

Projects, clients, payments, time and files, without spreadsheets or loose notes.

[![Download for Windows](https://img.shields.io/badge/Download-Windows_10%2F11-0a84ff?style=for-the-badge&logo=windows)](https://github.com/StevanOrtiz/KANMI/releases/latest)

[![Version](https://img.shields.io/github/v/release/StevanOrtiz/KANMI?label=version)](https://github.com/StevanOrtiz/KANMI/releases/latest)
[![CI](https://github.com/StevanOrtiz/KANMI/actions/workflows/ci.yml/badge.svg)](https://github.com/StevanOrtiz/KANMI/actions/workflows/ci.yml)
[![License: MIT](https://img.shields.io/badge/License-MIT-green.svg)](LICENSE)

![KANMI home screen](docs/screenshots/home.png)

</div>

## Stop chasing your own projects

If you work on commissions you know the problem: overlapping deadlines, deposits nobody wrote down, clients waiting for news. KANMI shows you **what to do today, who owes you and what is due soon**.

- **Your data stays yours.** It lives on your computer. No accounts, no subscriptions.
- **Works offline.**
- **Updates itself** with signed installers.

## All your work at a glance

Kanban, list, calendar, delivered and clients: the same work from whichever angle you need.

![Kanban board](docs/screenshots/projects.png)

## Every project, complete

Price, deposit, balance, steps, references, client notes and history on one page. Export the summary to PDF when the client asks.

![Project page](docs/screenshots/project.png)

## Know what your hour is worth

Invoiced versus collected, your best clients, delivery times and real hourly rate. Exportable to CSV.

![Analytics](docs/screenshots/analytics.png)

## Built for Roblox developers

- **Games hub.** Keep each game's systems, bugs, ideas, releases and asset registry in one place, with a 9-point publish checklist.
- **Read-only Studio scan.** KANMI reads your open place through Roblox Studio's own MCP server and flags deprecated APIs, unvalidated remotes, DataStore calls without `pcall` and more. It never changes your place and never sends your code anywhere.
- **Remote map and asset audit.** See who fires and who handles every remote, and which `rbxassetid` your scripts load that are not in your registry.
- **Release notes in one click** from what changed since the last scan.
- **3D models:** check a whole folder (triangles, materials, textures, missing UVs) and export a clean FBX for Roblox. Needs [Blender](https://www.blender.org).
- **Images for Roblox:** 512 icons, 1920×1080 thumbnails and 1024 textures in batches.
- **Batch rename, Robux ↔ USD calculator and color converter** (hex ↔ `Color3`, palette from an image).
- **Quick create:** type "Volcano map · Nova · 850 · friday" and get the project with its checklist by area.

## Convert files without uploading them anywhere

A built-in converter with a progress bar and a 7-day history.

| Type | From | To |
|---|---|---|
| Images | PNG, JPG, WebP, SVG, GIF | JPG, PNG, WebP, AVIF, MP4 |
| Documents | PDF, DOCX, DOC, XLSX, CSV, JSON, PPTX, TXT, RTF, ODT | PDF, DOCX, TXT, HTML, Markdown, XLSX, CSV, JSON, PNG |
| Audio | MP3, M4A | MP3, WAV, OGG, AAC, FLAC |
| 3D | FBX, OBJ | GLB, GLTF, OBJ, FBX, STL |

![File converter](docs/screenshots/tools.png)

Some conversions use free programs installed separately: [FFmpeg](https://ffmpeg.org) (images, audio and video), [LibreOffice](https://www.libreoffice.org) (office documents) and [Blender](https://www.blender.org) (3D). The app tells you which one is missing. PDF to DOCX or HTML keeps the text, not the layout.

## And more

- **Command palette** (`Ctrl+K`) to jump anywhere.
- **Focus mode** that logs time on each project.
- **Quick capture** from any program with `Ctrl+Shift+Space`.
- **Reminders** for deliveries and overdue client updates.
- **Daily backups** and a 30-day trash.
- **Your wallpaper, your style:** glass interface, light or dark theme and adjustable animations.
- **English and Spanish.**
- **AI assistants:** an [MCP server](mcp-server/README.md) to query and create projects.

## Get started in a minute

1. Download the `.exe` installer from the [latest release](https://github.com/StevanOrtiz/KANMI/releases/latest).
2. Run it. Windows may show a SmartScreen warning because the installer has no Microsoft certificate: **More info → Run anyway**.
3. Create your first project.

---

<details>
<summary><b>For developers</b></summary>

Tauri 2, React 19, TypeScript and SQLite. You need Node 24 and stable Rust.

```bash
npm ci
npm run tauri dev
npm test && npm run test:e2e
```

</details>

## License

Open source under the [MIT license](LICENSE).
