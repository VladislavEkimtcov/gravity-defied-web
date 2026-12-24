# Gravity Defied Web

**Gravity Defied Web** is an open-source browser port of **Gravity Defied: Trial Racing** — the classic 2004 J2ME mototrial racing game by Codebrew Software — built with TypeScript, HTML5 Canvas, and Vite.

Play the original career in your browser with keyboard or touch controls, explore the **Cartridge Museum** of 1,605 fan-made `.mrg` track packs (114,667 tracks) with custom bikes and MIDI soundtracks, design levels in the built-in **Track Builder**, or race friends and adaptive bots in **LAN Multiplayer** with Time Attack, Furthest, and Battle Royale modes.

[Play upstream web version](https://yurkagon.github.io/gravity-defied-web/) · [Features](#key-features) · [Cartridge Museum](#cartridge-museum--track-archive) · [Screenshots](#screenshots) · [Controls](#controls--display-settings) · [Track Builder](#track-builder-mrg-level-editor) · [LAN Multiplayer](#lan-multiplayer) · [Getting Started](#getting-started) · [FAQ](#frequently-asked-questions)

![Gravity Defied Web gameplay preview — classic 2004 J2ME mototrial bike racing in HTML5 Canvas](preview.gif)

---

## Key Features

- **Dark Mode (`Options > Dark mode`)**: Choose `Auto` (follows system `prefers-color-scheme`), `On`, or `Off`. Themes the canvas renderer, dimmed menu backdrop, HUD, page shell, and touch controls with no flash of unstyled content.
- **Native `.mrg` Level Loader (`Singleplayer / Options > Load levels`)**: Switch between the **Original Career**, the **100% Pro Career**, or custom `.mrg` track packs loaded directly from disk.
- **Cartridge Museum (`Singleplayer > Load levels > Cartridge Museum`)**: Browse **1,621 exhibits** across **16 halls** — including Codebrew's original cartridge, the 100% Pro Career, 15 look-and-sound mods, and fan-made packs from 1,605 playable `.mrg` archives. Every exhibit includes a phone preview running the mod's splash screen, logo, custom bike, and first track, plus curator's notes.
- **Mod Music & Pack Sounds (`Options > Pack sounds`)**: Plays MIDI music from museum mods just as they did on J2ME phones — menu tunes plus crash, finish, and wheelie-finish jingles — synthesized in-browser via a Web Audio API polyphonic MIDI synth ([src/audio/](src/audio/)).
- **In-Game Track Repair (`Fix track` in pause menu)**: Many fan-made `.mrg` tracks place the finish flag past the end of the geometry or the start inside the ground. The loader keeps original behavior by default, and surfaces **Fix track** in the pause menu when affected so you can move the finish/start flag in memory and restart without altering the `.mrg` file.
- **100% Pro Career (`src/assets/alt-career.mrg`)**: 30 technical trials tracks across Easy, Medium, and Pro tiers (`100% Redux`, `Skyline 100`, `200% Finale`, and more), verified against `GamePhysics`.
- **All Tracks & Bikes Unlocked (`?` & Top Medals)**: Every level, track, and bike league (`100cc`–`325cc`) is playable from the start. Incomplete tracks display `?`; completed tracks show your top earned medal (Gold, Silver, or Bronze).
- **Track Builder (`./builder.sh`)**: Built-in `.mrg` level editor with geometry validation, automated repair, draft recovery, Western/Cyrillic track names, and instant test-riding in the game engine.
- **LAN Multiplayer & Adaptive Bots**: Local-network Time Attack, Furthest, and Battle Royale with ghost riders, endless Markov-style and Apple Neural Engine AI roads, bots that learn from human runs, optional neural riding bots, and optional talking lobby bots.
- **Scaled Display (`Options > Zoom`)**: Enlarge game graphics from `1x` to `4x` for crisp playback on high-resolution screens.

## Screenshots

| Dark Mode (`Options`) | Native Level Loader |
|---|---|
| ![Gravity Defied Web Dark Mode setting in the Options menu](docs/screenshots/01-dark-mode-options.png) | ![Gravity Defied Web native .mrg Level Loader menu](docs/screenshots/02-level-loader.png) |

| Incomplete (`?`) & Top Medals | 100% Pro Career (`Pro` Tracks) |
|---|---|
| ![Gravity Defied Web track list with ? incomplete and Gold, Silver, Bronze medal icons](docs/screenshots/05-track-medals.png) | ![Gravity Defied Web 100% Pro Career tracks list](docs/screenshots/03-pro-tracks-incomplete.png) |

| `100% Redux` Gameplay (Dark Mode) |
|---|
| ![Gravity Defied Web 100% Redux mototrial gameplay rendered in Dark Mode](docs/screenshots/04-gameplay-dark-100-redux.png) |

## Cartridge Museum & Track Archive

The **Cartridge Museum** (`Singleplayer > Load levels > Cartridge Museum`) turns the historical Gravity Defied modding archive (2004–2010s) into a browsable shelf of cartridges. Each exhibit runs an interactive phone preview (splash screen, logo, and the mod's own bike riding its first track in the game engine) alongside its extra bikes, MIDI music, readmes, cover art, track shapes, repair markers, curator's notes, and contemporary forum posts.

Browse themed halls such as **The Garage** (custom bikes), **Title Screens** (splash art), **The Jukebox** (music & sounds), **Box Art Gallery**, **Restoration Wing**, and **Voices of the Forums**. Search by title, author, track name, curator note, readme, or description; filter by custom bikes, splash art, sounds, source, year, and size. Click **Insert cartridge** to load a whole pack, or pick any track to ride it immediately.

| Archive Collection | Contents | Details |
|---|---|---|
| Playable track packs (`.mrg`) | **1,605 distinct packs** (**114,667 tracks**) | [archive/levels/](archive/levels/) |
| Repaired packs | **757 packs** with fixed finish/start flags and headers | [archive/levels/repaired/README.md](archive/levels/repaired/README.md) |
| Museum exhibits | **1,621 exhibits** across **16 halls** (all with curator notes) | [archive/museum/README.md](archive/museum/README.md) |
| Mod art & sound assets | **3,440 files** from 847 mods (**551 unique bikes**, **32 MIDI files**, **104 readmes**) | [archive/INVENTORY.md](archive/INVENTORY.md) |
| Box-art covers | **221 mod covers** linked to their packs | [archive/INVENTORY.md](archive/INVENTORY.md) |
| Forum posts & guides | Companion historical text archive | [gravity-defied-forums](https://github.com/VladislavEkimtcov/gravity-defied-forums) |

See [archive/README.md](archive/README.md) for verification details and how the archive is built (`npm run museum`).

## Controls & Display Settings

On phones and tablets, on-screen touch buttons handle riding and menu navigation (arrow buttons ride the bike and navigate menus, `OK` selects, and `Menu` / `Back` pauses or goes back).

On desktop with a keyboard:

| Key | Action |
|---|---|
| `↑` / `↓` | Accelerate / Brake |
| `←` / `→` | Lean rider backward / forward |
| `Enter` | Select menu item |
| `Escape` | Pause game |
| `Backspace` | Restart run (LAN multiplayer) |
| `R` | Respawn at last checkpoint (Furthest / Battle Royale) |

- **Zoom (`Options > Zoom`)**: Scales the canvas from `1x` to `4x` for larger monitors.
- **Dark Mode (`Options > Dark mode`)**: `Auto`, `On`, or `Off`.
- **Pack Sounds (`Options > Pack sounds`)**: Enables or disables MIDI tunes and jingles for museum mods.
- **Saved Progress**: Unlocked tracks and leagues, options, and best times save automatically in browser `localStorage` when finishing a track or closing the page. Clearing site data resets progress.

## Track Builder (`.mrg` Level Editor)

Create, inspect, repair, and test-ride custom Gravity Defied `.mrg` level packs locally with the built-in **Track Builder**:

```bash
./builder.sh
```

This launches the editor on `http://127.0.0.1:3000/editor.html` (bound to localhost only for file API safety).

- Saves packs to `./tracks` by default (override with `GD_EDITOR_DIR`).
- Opens built-in and archived packs read-only; use **Save as** to edit a copy in your tracks folder.
- Supports pack/track creation, importing and exporting `.mrg` files (including single-track packs), copy/paste nodes, undo/redo, draft recovery, and Western (`cp1252`) or Cyrillic (`cp1251`) track names.
- Validates track geometry, offers one-click repair, and lets you test-ride the current track or level immediately.

For clean-room notes on legacy single-track `.lev` files, see [docs/lev-format.md](docs/lev-format.md).

## LAN Multiplayer

Race on a local network in group time attack, endurance, or knockout modes. Every track has a time limit (`2:00` by default; `1`–`10` minutes when hosting), and riders can retry as often as they like until time runs out. Results display for 10 seconds before moving to the next track in career order (wrapping from the last Pro track back to Easy).

- Other riders render as tinted, 50% transparent ghosts with no collisions; bots fade away when close to your bike so they never block your view.
- Bottom left shows time remaining on the track; bottom right shows your current run time.
- The current leader is marked on the track with a flag under their furthest point, or their name and time above the finish flag once someone finishes.
- Press `Backspace` (or choose **Retry** in the pause menu) to restart your run. Pausing voids the run while the track clock keeps ticking.
- Multiplayer never overwrites single-player highscores or medals.

### Requirements & Sharing

LAN play requires the **desktop launcher** (`./run.sh` on macOS/Linux, `run.ps1` on Windows, or `npm run dev`) on at least one machine. Other players on the network can run their own launcher or open the URL listed under **Main > Sharing** (for example `http://192.168.1.5:3000/`) in any browser with no installation required. Clients connecting to another machine's launcher can join games but cannot host them. The static GitHub Pages build cannot discover or host LAN games.

**Main > Sharing** lists your LAN addresses (plus an internet address when the host has a public IP or runs on a public host). Reaching your launcher outside your LAN otherwise requires port forwarding or a VPN such as Tailscale. **Download source** saves a zip of the tracked repository files (excluding `node_modules`, `dist`, `.env*`, and `*.local`), or links to the GitHub archive on static builds.

### Hosting, Joining & Game Modes

1. **Host**: Go to `Multiplayer > Host game`, set the server name, your name, time limit, bots (`0`–`7`), goal, road, starting level/track/league, and select **Start server**. Your active level pack (Original, 100% Pro, or a custom `.mrg`) is sent automatically to everyone who joins.
2. **Join**: Go to `Multiplayer > Join game` to browse games discovered on the network and join at any time, including mid-track.

A match combines a **goal** (who wins) and a **road** (what you ride):

| Goal | Who wins | Available roads |
|---|---|---|
| **Time attack** | Fastest finish; if nobody finishes, whoever got furthest. | All |
| **Furthest** | Whoever gets furthest along the road before time runs out. | Next tracks |
| **Battle Royale** | Last rider standing — each new track the leader reaches knocks out the rider furthest behind. | Next tracks |

**Roads:**

- **This track only**: Crossing the finish ends the run.
- **Next tracks**: Joins the pack's tracks from the starting one onward into a single continuous road.
- **Markov-style builder**: Extends the track with an endless random road assembled from chunks of archived tracks, matched to the preceding road shape and test-ridden by bots. Runs on any computer's CPU ([how it works](docs/markov-track-builder.md)).
- **AI builder**: Extends the track with road generated by a neural network. Requires an Apple Silicon Mac as host ([how it works](docs/neural-track-builder.md)).

In **Time attack**, once someone finishes, the road beyond the finish flag flies in using rainbow colors. Builder-generated road is colored by bot-measured difficulty instead, from green (easy) to red (hard).

In **Furthest** and **Battle Royale**, every start and finish flag acts as a checkpoint:

- Each track and each connector stretch between tracks (for example `Intro -> Shorty`) is timed separately, restarting the clock at every flag while keeping your speed.
- Pressing `R` (or crashing) resets you just before the last checkpoint from a standstill. Rolling back does the same.
- Each track uses a distinct color that blends into the next across flattened transitions where original tracks had impassable walls.
- Results name the fastest rider on every segment, the winner, and one stunt king. The next round begins on the furthest track the winner reached. Bots ride along without studying human runs.

**Battle Royale** adds knockouts:

- Knocked-out riders continue in the **afterlife**, where they can see remaining riders while only they see their own faint bike.
- Return to the race either by passing the leader or by beating the leader's own time on any track or connector stretch. The target time displays next to the current segment name at the bottom right, and `R` retries from the last checkpoint.
- The round ends when one rider remains (or when time runs out, awarding the furthest surviving rider).
- Joining after knockouts begin, spectating, or disconnecting for over 5 seconds places you in the afterlife. Results record elimination order (counting a revived rider's latest knockout).

The server runs inside the host's launcher rather than the browser tab, so reloading or closing the tab lets the host return via **Rejoin server** with full controls. It shuts down on **Stop server**, after 10 minutes with no human connected, or when the launcher stops (`Ctrl-C` / restarting the dev server).

### Headless Dedicated Server

Run a standalone LAN server without opening a browser:

```bash
npm run server -- --name "LAN Party" --level 0 --track 0 --league 1 --time 120 --bots 3 \
  [--neural] [--talk ru|en|off] [--swear] \
  [--goal time-attack|furthest|battle-royale] \
  [--road track|next-tracks|markov|ai] \
  [--pack path/to/file.mrg]
```

### Adaptive, Neural & Talking Bots

**Bots learn from human runs:** The server records each human run from incoming position updates and keeps the best one per track (finishes beat crashes; faster finishes beat slower ones). When a bot crashes or stalls where the best run succeeded, it increases trust in the stretch leading up to that spot and biases its plan toward your pitch and speed. Repeated failures lead even the demo-AI bot to copy the run directly. Trust relaxes when a bot beats your time or crashes while copying at a spot it previously cleared on its own. Everything resets on each new track.

The browser also transmits per-physics-step key inputs. Because physics is deterministic, the server replays finishing runs to verify the exact time and builds slightly lifted/braked finish variants so fully trusting bots finish ~1% behind you for a close photo finish until you improve your time.

- **Neural bots (optional, Apple Silicon)**: Vision-based policy running on the Apple Neural Engine ([docs/neural-bots-handoff.md](docs/neural-bots-handoff.md)).
- **Talking bots (optional)**: Lobby chatter modeled after mid-2000s J2ME players in Russian or English, with canned fallbacks or a local MLX model ([docs/talking-bots.md](docs/talking-bots.md)).

### Network & Firewall Ports

| Port | Protocol | Purpose |
|---|---|---|
| `47999` | UDP | LAN discovery beacons (broadcast once per second) |
| `47900–47909` | TCP | WebSocket game server (first available port) |
| `3000` | TCP | Game web server for LAN devices (Vite picks the next free port if busy) |

The launcher binds to all network interfaces so LAN devices can connect; files outside the project folder are not served.

- **macOS**: Allow incoming connections for `node` when prompted.
- **Windows**: Allow Node.js on **Private** networks in Windows Defender Firewall.
- Guest Wi-Fi or networks with "client isolation" block discovery and peer connections.

## Getting Started

### Prerequisites

- **Node.js >= 22.18** (required for running TypeScript server/tests directly via Node)
- **npm**

### Quick Launchers

```bash
# macOS / Linux (installs dependencies, builds ANE worker on Apple Silicon if available, opens browser)
./run.sh

# Track Builder (.mrg level editor on localhost)
./builder.sh
```

On Windows, run `run.ps1` in PowerShell.

### Manual Setup & Build Commands

```bash
# Install dependencies
npm install

# Start the development server at http://localhost:3000
npm run dev

# Type-check and build for production (output in dist/)
npm run build

# Build for GitHub Pages (base path /gravity-defied-web/)
npm run build:gh-pages

# Preview the production build locally
npm run preview
```

### Verification & Tooling Scripts

```bash
npx tsc -b                          # TypeScript type check
npm run lint                        # ESLint check
npm test                            # Unit + end-to-end server tests (node --test)
npm run golden                      # Verify single-player physics stay bit-identical
npm run museum                      # Rebuild public/museum/ data from archive/
npm run bots:ladder                 # Bot skill ladder and CPU budget
npm run bots:mimic                  # Weak bots with vs without copying a recorded run
node scripts/render_mp_icons.mjs    # Regenerate docs/multiplayer/icons-preview.png
```

## Project Structure

```text
gravity-defied-web/
├── src/
│   ├── app.ts            # Main application loop and integration
│   ├── main.ts           # Entry point
│   ├── audio/            # Web Audio API polyphonic MIDI synthesizer & pack sounds
│   ├── editor/           # Built-in .mrg Track Builder UI, validation, and shapes
│   ├── mp/               # LAN multiplayer client (menus, ghosts, HUD, protocol)
│   ├── museum/           # Cartridge Museum UI, phone preview, bike stage, search
│   └── assets/           # Original levels.mrg, alt-career.mrg, sprites, splash
├── server/               # LAN launcher agent, WebSocket server, bots, plugins
├── archive/              # 1,605 playable .mrg packs, repaired copies, mod assets, museum data
├── docs/                 # Track builders, neural/talking bots, .lev notes, screenshots
├── ml/                   # Python/MLX training scripts for track builder critic and chat bots
├── native/               # Optional Apple Neural Engine (C++/ANE) workers and trainers
├── scripts/              # Golden physics, bot evals, career generation, chunk builder
├── index.html            # Game entry page
├── editor.html           # Track Builder entry page
├── vite.config.ts        # Vite config with LAN, editor, and museum plugins
└── package.json          # Scripts, dependencies, and Node engine requirement
```

## Tech Stack

| Technology | Role |
|---|---|
| **TypeScript** | Type-safe game engine, multiplayer protocol, editor, and server |
| **HTML5 Canvas** | 2D rendering for gameplay, dark mode, ghosts, and museum phone preview |
| **Web Audio API** | Polyphonic MIDI synthesizer for J2ME mod music and jingles |
| **Vite** | Development server, plugin host, and production bundler |
| **Node.js & `ws`** | Headless server, LAN discovery beacons, and WebSocket multiplayer |
| **ESLint** | Code quality and linting |
| **C++ / ANE / MLX** *(optional)* | Apple Silicon neural riding bots, AI track builder, and talking bots |

## Frequently Asked Questions

**Can I play Gravity Defied in my browser without installing anything?**  
Yes. The [upstream web build](https://yurkagon.github.io/gravity-defied-web/) runs directly in desktop and mobile browsers with zero install, or you can run this fork locally with `npm run dev` (or `./run.sh` / `run.ps1`) to access the Cartridge Museum, Track Builder, and LAN multiplayer.

**How do I load custom `.mrg` track packs?**  
Open `Singleplayer > Load levels` (or `Options > Load levels`) to load any `.mrg` file from disk, switch to the 100% Pro Career, or open the **Cartridge Museum** to insert any of the 1,605 archived packs.

**How do I unlock all tracks, levels, and bikes (`100cc`–`325cc`)?**  
In this fork, all tracks, levels, and bike leagues are unlocked from the start. For the classic **RKE** cheat name, save editing, and modding notes, see [HACKING.md](HACKING.md).

**Why do some fan-made tracks have an unreachable finish flag?**  
Many early track editors left the finish flag past the last geometry point after shortening a track, creating an unfinishable dead end on original J2ME phones as well. Open the pause menu and choose **Fix track** to move the flag in memory and restart, or use the pre-repaired copies in [archive/levels/repaired/](archive/levels/repaired/README.md).

**Can I play Gravity Defied multiplayer over LAN?**  
Yes. Start the desktop launcher (`./run.sh`, `run.ps1`, or `npm run dev`) on one machine, host via `Multiplayer > Host game`, and have friends on the same network open the URL shown in **Main > Sharing**. The static GitHub Pages build does not support hosting or discovery.

**Where are saves and highscores stored?**  
All progress, best times, and display options are stored locally in your browser's `localStorage`. Multiplayer games never overwrite single-player records.

## Documentation & Modding

- [HACKING.md](HACKING.md) — Built-in `RKE` cheat name, `localStorage` save editing, and modding notes
- [multi.md](multi.md) — LAN multiplayer architecture and protocol design
- [archive/README.md](archive/README.md) & [archive/INVENTORY.md](archive/INVENTORY.md) — Track archive sources, verification, and inventory
- [archive/museum/README.md](archive/museum/README.md) — How the Cartridge Museum is assembled
- [archive/levels/repaired/README.md](archive/levels/repaired/README.md) — Breakdown of track repairs
- [docs/markov-track-builder.md](docs/markov-track-builder.md) — Endless Markov-style road builder
- [docs/neural-track-builder.md](docs/neural-track-builder.md) — Apple Neural Engine AI track builder
- [docs/neural-bots-handoff.md](docs/neural-bots-handoff.md) — Vision-based neural riding bots on ANE
- [docs/talking-bots.md](docs/talking-bots.md) — Talking multiplayer lobby bots
- [docs/lev-format.md](docs/lev-format.md) — Clean-room notes on legacy `.lev` track slices

## License, Disclaimer & Credits

### Disclaimer

**This project is not affiliated with or endorsed by Codebrew Software.** All rights to the original *Gravity Defied*, including its name, logo, brand, and original assets, belong to Codebrew Software.

### License

Licensed under the **GNU General Public License v2.0 (GPL-2.0)**. See [LICENSE.md](LICENSE.md) for the full license text.

### Credits

- Original J2ME game: **Codebrew Software** (2004)
- Upstream web port: [yurkagon/gravity-defied-web](https://github.com/yurkagon/gravity-defied-web)
- C++ & SDL2 port basis: [rgimad/gravity_defied_cpp](https://github.com/rgimad/gravity_defied_cpp)
- Historical forum archive: [VladislavEkimtcov/gravity-defied-forums](https://github.com/VladislavEkimtcov/gravity-defied-forums)

### Contributing

Contributions, bug reports, and archived track/mod discoveries are welcome — feel free to open an issue or pull request.

### Upstream Contributors

<a href="https://github.com/yurkagon/gravity-defied-web/graphs/contributors">
  <img src="https://contrib.rocks/image?repo=yurkagon/gravity-defied-web" alt="Contributors to the upstream Gravity Defied Web repository" />
</a>
