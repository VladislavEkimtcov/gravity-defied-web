# Gravity Defied Web

**Gravity Defied** is a legendary mototrial racing mobile game. It was originally developed by Codebrew Software in 2004 for J2ME platform.

This fork extends the TypeScript/Canvas browser port with **Dark Mode**, a **Native Level Loader** (supporting disk `.mrg` files), an **Alternative 100%-Inspired Pro Career**, and an **Incomplete (`?`) & Top Medal Track System** (all tracks, levels, and bikes playable from the start).

## Showcase

| Dark Mode (`Options`) | Native Level Loader |
|---|---|
| ![Dark Mode in native Options menu](docs/screenshots/01-dark-mode-options.png) | ![Native Level Loader menu](docs/screenshots/02-level-loader.png) |

| Incomplete (`?`) & Top Medals | 100% Pro Career (`Pro` Tracks) |
|---|---|
| ![Track list with ? incomplete and top medal icons](docs/screenshots/05-track-medals.png) | ![100% Pro Career tracks](docs/screenshots/03-pro-tracks-incomplete.png) |

| `100% Redux` Gameplay (Dark Mode) |
|---|
| ![100% Redux gameplay in Dark Mode](docs/screenshots/04-gameplay-dark-100-redux.png) |

## What's New in This Fork

- **Dark Mode (`Options > Dark mode`)**: `Auto` (follows system `prefers-color-scheme`), `On`, or `Off`, theming the canvas renderer, dimmed menu backdrop, HUD, page shell, and touch controls without FOUC.
- **Native Level Loader (`Singleplayer / Options > Load levels`)**: Switch between **Original Career**, **100% Pro Career**, or load/reload custom `.mrg` track archives directly from disk.
- **Cartridge Museum (`Singleplayer > Load levels > Cartridge Museum`)**: every distinct track pack in the [archive](archive/) (over 1,600) as a cartridge on a shelf. Each exhibit has a phone that runs the mod: its splash screen and logo, then its own bike and rider on the pack's first track, drawn by the game itself. Next to it are the mod's other bikes, its music, its readme and art, every track's shape, and forum posts from the time. Tracks repaired for the museum are marked. Browse halls such as the Garage, Title Screens and the Jukebox; search by title, author, track or contents; filter by custom bikes, splash art, sounds, source, year and size. **Insert cartridge** loads a pack, or pick one track to ride it straight away. How it is built: [archive/museum/](archive/museum/README.md).
- **Pack sounds (`Options > Pack sounds`)**: a museum pack that came with music plays it as it did on the phone: a tune in the menus, and jingles for a crash, a finish and a wheelie finish. The files are MIDI, played by a small synthesizer in [src/audio/](src/audio/).
- **Fix track (pause menu)**: Many fan-made tracks put the finish flag past the end of the track, so the rider rides off the end and never finishes, as on the original phones. The game keeps that, but when the loaded track has the fault, the pause menu shows **Fix track**: it moves the finish to the last point (and a start past the end to the first point) and restarts. Only the track in memory changes, not the `.mrg` file. Repaired copies of the archived packs are in [archive/levels/repaired/](archive/levels/repaired/).
- **100% Pro Career (`src/assets/alt-career.mrg`)**: 30 new `100%`-inspired technical trials tracks across Easy, Medium, and Pro tiers (`100% Redux`, `Skyline 100`, `200% Finale`, etc.), physics-verified across `GamePhysics`.
- **No Track Locks (`?` & Top Medals)**: All levels, tracks, and leagues (`100cc`–`325cc`) are unlocked from the start. Incomplete tracks display `?`; completed tracks display your top earned medal (Gold, Silver, or Bronze).

---

🎮 **Original online version:**  
https://yurkagon.github.io/gravity-defied-web/

![Preview](preview.gif)

## Controls

On a phone or tablet the game shows on-screen buttons: the arrows ride the bike and move through the menus, `OK` selects, and `Menu` / `Back` pauses or goes back.

With a keyboard:

| Key | Action |
|----|----|
| ↑ / ↓ | Accelerate / Brake |
| ← / → | Lean rider backward / forward |
| Enter | Select menu item |
| Escape | Pause game |

## Progress

Unlocked tracks and leagues, options and best times are stored in your browser (`localStorage`). The game saves them every time a track is finished and when the page is closed. Clearing the site data resets the game.

## About

This project is a browser-based port of the classic Gravity Defied game. It's built using:
- **TypeScript** - for type-safe code
- **JavaScript** - for runtime execution
- **Vite** - for fast development and building
- **HTML5 Canvas** - for rendering the game graphics

The project is based on the C++ & SDL2 port: [gravity_defied_cpp](https://github.com/rgimad/gravity_defied_cpp)

## Display

On a large screen the bike and the track can look small. `Options > Zoom` enlarges the game graphics from 1x to 4x. The choice is saved with the other options.

## Disclaimer

**This Project is not associated with Codebrew Software in any fashion. All rights to the original Gravity Defied, it's name, logotype, brand and all that stuff belong to Codebrew Software.**

## Getting Started

### Prerequisites

- Node.js (v18 or higher recommended)
- npm or yarn

### Installation

```bash
npm install
```

### Development

Start the development server:

```bash
npm run dev
```

The game will be available at `http://localhost:3000`

### Build

Build the project for production:

```bash
npm run build
```

The built files will be in the `dist` directory.

### Preview

Preview the production build:

```bash
npm preview
```

## LAN Multiplayer

Group time attack on your local network: every track has a time limit (2:00 by default, 1–10 minutes when hosting). Riders retry as often as they like until time runs out. The fastest finish wins; if nobody finishes, the rider who got furthest wins. Results show for 10 seconds, then the next track starts in career order (next track, then the next level, wrapping from the last Pro track back to Easy).

- Other riders appear as tinted, 50% transparent ghosts. There are no collisions. Bots all but disappear when they get close to the bike you are riding.
- Bottom left shows the time left on the track, bottom right your run time.
- The current leader is marked on the track: a small flag under the furthest point reached, or, once someone has finished, their name and time above the finish flag.
- `Backspace` (or **Retry** in the pause menu) restarts your run. Pausing voids the run; the track clock keeps going.
- Multiplayer never writes highscores or medals.

### Requirements

LAN play needs the **desktop launcher** (`./run.sh` on macOS/Linux, `run.ps1` on Windows, or `npm run dev`) on at least one machine. Anyone else on the network can either run their own launcher or just open the address shown in **Main > Sharing** (for example `http://192.168.1.5:3000/`) in a browser, no install needed. Browsers that open someone else's launcher can join games but not host them. The static web build (GitHub Pages) can't discover or host games.

### Sharing

**Main > Sharing** lists the addresses other devices can use to open the game from your launcher: your LAN addresses, plus an internet address when the machine has a public IP (or the page itself is served from a public host). Reaching it from outside your network otherwise needs port forwarding or a VPN such as Tailscale.

**Download source** saves a zip of this copy of the game (the same files `git` tracks, without `node_modules`, `dist`, `.env*` or `*.local` files), so people can unzip it and run their own launcher. On the static web build it links to the GitHub archive instead.

### Hosting and joining

1. **Host:** `Multiplayer > Host game`. Set the server name, your name, time limit, bots (0–7), goal and road, and the starting level, track and league, then **Start server**. Your active level pack (Original, 100% Pro or a custom `.mrg`) is sent to everyone who joins.
2. **Join:** `Multiplayer > Join game` lists the games found on the network. Pick one to join; you can join mid-track.

A game is two choices: the **goal** (who wins) and the **road** (what you ride).

| Goal | Who wins | Roads |
| :--- | :--- | :--- |
| **Time attack** | The fastest finish; if nobody finishes, whoever got furthest. | All |
| **Furthest** | Whoever gets furthest along the road before time runs out. | Next tracks |
| **Battle Royale** | The last one standing: each new track the lead reaches knocks out the rider furthest behind. | Next tracks |

**Roads:**

- **This track only:** the finish ends the run.
- **Next tracks:** the pack's tracks from the starting one on, joined into one road.
- **Markov-style builder:** past the track, an endless random road pieced together from chunks of thousands of archived tracks, each picked to fit the road before it and test-ridden by bots. It runs on any computer's CPU ([how it works](docs/markov-track-builder.md)).
- **AI builder:** past the track, road invented by a neural network. Needs an Apple Silicon Mac as the host.

In **Time attack**, the road past the finish flag flies in, in rainbow colors, once somebody has finished. Road made by a builder shows how hard it is for the bots instead, from green (easy) to red (hard).

In **Furthest** and **Battle Royale**, every start and finish flag along the road is a checkpoint:

- Each track is timed from its start flag to its finish flag, and so is each stretch between two tracks (shown as `Intro -> Shorty`). The clock restarts at every flag while you ride on, so carrying speed through pays off.
- `R` (or a crash) puts you right before the last checkpoint you reached, from a standstill. You can't go back any further; rolling back does the same.
- Each track has its own random color, blending into the next one between tracks. The ground between tracks is flattened where the original has walls that can't be ridden over.
- The results name the fastest rider of every segment, the winner and one stunt king. The next round starts everyone on the furthest track the winner got to.
- Bots ride along, but don't study your runs.

**Battle Royale** adds the knockouts:

- Whoever is knocked out rides on in the afterlife, where they see the riders still in, but nobody sees them: only they see their own faint bike.
- There are two ways back: pass the leader, or beat the leader's own time on a track or on a stretch between two. The time to beat shows at the bottom right, next to what you are riding, and `R` lets you try again from the last checkpoint. When one rider is left standing, they win and the round ends. If the time runs out first, the furthest of those left wins.
- Joining once the knockouts have begun starts you in the afterlife. Spectating, or being gone for more than 5 seconds, puts you there too.
- The results also list the order in which riders were knocked out. Somebody who came back counts from their last knockout.

The server runs inside the host's launcher, not the browser tab, so the host can reload or close the tab and use **Rejoin server** to get back with host controls. It stops when the host chooses **Stop server**, when no human has been connected for 10 minutes, or when the launcher exits (Ctrl-C). Restarting the dev server (for example after editing `vite.config.ts`) also ends a hosted game.

Headless server without a browser:

```bash
npm run server -- --name "LAN Party" --level 0 --track 0 --league 1 --time 120 --bots 3 [--goal time-attack|furthest|battle-royale] [--road track|next-tracks|markov|ai] [--pack path/to/file.mrg]
```

### Bots learn from you

Bots watch the humans. The server records each human run from the position updates it already receives, and keeps the best one on the current track (a finish beats a crash, a faster finish beats a slower one). Whenever a bot crashes or stalls somewhere that run got past, it trusts it a bit more, and most of all on the stretch just before where it failed. Trusted stretches pull the bot's plan toward the pitch and speed you held there. A bot that keeps failing ends up copying you outright, even the demo-AI bot, which otherwise rides its own way. Two things make a bot ease off again. One is beating your time. The other is crashing while copying at a spot it once rode past on its own: that spot gets less trust. Everything resets on each new track, and the host log names the run the bots are studying.

The browser also sends the keys you held at each physics step. The physics is deterministic, so when you finish, the server replays your keys and checks they produce exactly your time. It then works out variants that lift off the throttle or brake briefly near the end. A bot that trusts you completely replays one of these variants and crosses the line about 1% behind you, never ahead: a photo finish every time, until you get faster.

### Network and firewall

| Port | Protocol | Purpose |
|---|---|---|
| 47999 | UDP | discovery beacons (broadcast, once a second) |
| 47900–47909 | TCP | game server (WebSocket, first free port) |
| 3000 | TCP | the game page, for devices that open it from your launcher (Vite picks the next free port if 3000 is busy) |

The launcher serves the page on all network interfaces so other devices can open it; files outside the project folder are not served.

- **macOS:** allow incoming connections for `node` when asked.
- **Windows:** allow Node.js on **Private** networks in the Windows Defender Firewall prompt.
- Guest or "client isolation" Wi-Fi blocks discovery and connections between machines.

### Development checks

```bash
npm test                 # unit + end-to-end server tests (node --test)
npm run golden           # single-player physics must stay bit-identical
npm run bots:ladder      # bot skill ladder and CPU budget
npm run bots:mimic       # weak bots with vs without copying a recorded run
node scripts/render_mp_icons.mjs   # docs/multiplayer/icons-preview.png
```

The design is described in [multi.md](multi.md).

## Project Structure

```
gravity-defied-web/
├── src/              # Source code
│   ├── app.ts       # Main application entry point
│   ├── main.ts      # Application initialization
│   ├── mp/          # LAN multiplayer client (menus, session, ghosts, HUD, protocol)
│   └── ...          # Game logic, canvas rendering, physics, etc.
├── server/          # LAN multiplayer launcher side (agent, game server, bots)
├── index.html       # HTML entry point
├── vite.config.ts   # Vite configuration
└── package.json     # Dependencies and scripts
```

## Technologies

- **TypeScript** - Type-safe JavaScript
- **Vite** - Next generation frontend tooling
- **HTML5 Canvas** - 2D graphics rendering
- **ESLint** - Code linting

## Topics

`gravity-defied` `game` `mototrial` `racing` `browser-game` `typescript` `vite` `canvas` `web-game` `retro-game` `j2me-port`

## Cheats and modding

The built-in cheat name, save editing and modding notes are in [HACKING.md](HACKING.md).

## License

This project is licensed under the GNU General Public License v2.0 (GPL-2.0). See [LICENSE.md](LICENSE.md) for the full license text.

## Contributing

Contributions are welcome! Feel free to open issues or submit pull requests.

## Contributors

<a href="https://github.com/yurkagon/gravity-defied-web/graphs/contributors">
  <img src="https://contrib.rocks/image?repo=yurkagon/gravity-defied-web" alt="Contributors to Gravity Defied Web" />
</a>
