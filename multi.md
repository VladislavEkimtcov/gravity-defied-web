# multi.md: LAN Multiplayer for Gravity Defied Web

**Audience:** the dev agent implementing this. **Branch:** `multiplayer` (already created from `main`; this spec is its first commit).
**Mockup (hand-drawn sketch, not kept in the repo):** bottom-left `2:00` followed by an hourglass; bottom-right a stopwatch followed by the run time; a short flag hanging *below* the track at the furthest point with `Player1` to its right; `Player1 (0:28.125)` written above the finish flag. §8 turns this into exact positions.
**Status of `main`:** branch from commit `10a3271` ("Persist active career pack and last track across reloads") or later. That commit added the career-save code in `src/MenuManager.ts` (`CareerSave`, `saveCareerState`, `restoreCareerFromSave`) and `src/app.ts` (restore on boot), and the line references below assume it is present.

---

## 0. Summary and locked decisions

| Topic | Decision |
|---|---|
| Mode | Group time attack, TrackMania style. Every map has a wall-clock limit (default **2:00**). Players retry freely until it runs out. Fastest finish wins; if nobody finishes, furthest distance (%) wins. Results show for **10 s**, then the next track starts. |
| Riders | No collisions between riders. Each client simulates only its own bike. Opponents are **ghosts**: random-tinted, 50% opacity, **no name labels**. |
| Server home | **Inside the host's Node launcher** (the Vite dev server started by `run.sh` / `run.ps1` / `npm run dev`). It is authoritative for the clock, rotation, standings and bots. It survives the host's tab reloading or closing and is not throttled when that tab is in the background. |
| Discovery | UDP broadcast beacons on the LAN, received by every player's launcher and relayed to its browser. Browsers cannot do this themselves. |
| Transport | WebSocket with JSON messages. The browser connects **directly** to the game server port. |
| Rotation | **Career order**: next track in the level → after the level's last track, the next level's first → after the last Pro track, back to Easy track 1. |
| Persistence | Player name, server name and last host settings are kept in **cookies**. Match state is never written to disk (see §6.9). |
| Bots | 0–7 per server, simulated headless in the launcher. Skill spans the built-in demo AI (0.0) to a physics-model planner (1.0). |
| Not supported | Internet play, multiplayer on the GitHub Pages static build (needs the launcher), anti-cheat (LAN trust), chat, spectating, rider collisions. |

Single-player behaviour must stay **bit-identical**. Engine refactors are gated by a golden-trajectory test (§12.1).

---

## 1. Gameplay rules

1. **Map lifecycle (server clock):** `countdown` (3 s) → `racing` (time limit) → `results` (10 s) → next map.
2. **Runs:** a run starts when the bike spawns. Run time uses exactly the single-player rules from `app.ts outerStep`: `+20 ms` per physics step while the timer runs, a reset to 0 while behind the start line (physics result `4`), and `-10 ms` on result `2`.
3. **Retry:**
   - A crash auto-respawns after the usual 3 s.
   - A finish auto-respawns after the usual 1 s "Finished" goal loop.
   - A manual retry is **Backspace** on the keyboard or **Retry** in the pause menu.
   - Opening the pause menu **voids** the current run. Continue respawns. The server clock never pauses.
4. **Scores per map:**
   - `bestTimeCs` is the minimum finish time.
   - `bestProgressF16` is the maximum progress over all runs, including crashed ones, clamped to 0..65536.
   - Each best keeps its `achievedAt` server time for tie-breaks.
5. **Leader and winner:**
   - If anyone has finished, the leader is the lowest `bestTimeCs`, ties going to the earlier `achievedAt`.
   - Otherwise the leader is the highest `bestProgressF16`, ties going to the earlier time.
   - If nobody has progress above 0, there is no leader.
   - The winner is the leader when time runs out.
6. **Late events:** a `finish` that arrives after `endsAt + 250 ms` is rejected. Runs still in progress when time runs out do not count, except for distance already reported.
7. **Joining mid-map** is allowed; the player rides immediately. Joining during results shows the results screen with its remaining countdown.
8. **League** (100cc–325cc) is server-wide and set by the host. **Level pack:** the host's active pack (Original, 100% Pro or a custom `.mrg`) is sent to every client.

---

## 2. Architecture

```
 Host machine                                             Other LAN machine
┌──────────────────────────────────────────────┐         ┌──────────────────────────────┐
│ Browser tab (game)                           │         │ Browser tab (game)           │
│  MpSession ─ws─┐  AgentClient ─ws /gdmp/agent─┐        │  AgentClient ─ws /gdmp/agent─┐│
│                │                              ││        │  MpSession ──────────────┐  ││
└────────────────┼──────────────────────────────┼┘        └──────────────────────────┼──┼┘
                 │ ws://127.0.0.1:47900          │ (Vite origin, localhost only)      │  │
┌────────────────▼──────────────────────────────▼┐       ┌───────────────────────────┼──▼┐
│ Launcher = Vite dev server + gdmp plugin       │       │ Launcher (Vite + plugin)  │   │
│  Agent ── DiscoveryListener (UDP :47999 recv)  │◄─UDP──┤  Agent ── DiscoveryListener   │
│     └── HostedServer                           │beacon │                           │   │
│          ├─ GameServer (ws, 0.0.0.0:47900)◄────┼───────┼── ws://192.168.x.y:47900 ─┘   │
│          ├─ Match (rules, rotation, standings) │       └───────────────────────────────┘
│          ├─ Bots (RiderSim + policies)         │
│          └─ Beacon (UDP broadcast :47999, 1 Hz)│
└────────────────────────────────────────────────┘
```

- **Vite stays on `localhost:3000`.** Never expose the dev server, because `fs.allow: ['..']` serves the parent directory. Only the game server port binds to `0.0.0.0`.
- **Control channel** `/gdmp/agent`: same origin as the page, used only from the local machine. It carries discovery subscription and host start/stop.
- **Game channel** `ws://<addr>:<port>/`: every player, including the host, is a plain client of the GameServer.
- On Chrome's Local Network Access rules: a page on `localhost` (loopback) opening a socket to a private LAN IP is a request to a *less* private address space, so it is not gated. Always open the game from your own launcher (`localhost`). If a browser blocks it anyway, the fallback is an agent-side proxy (`/gdmp/proxy?to=addr:port`). Implement it only if needed (§14).

### Ports and constants (`src/mp/protocol.ts`)
| Const | Value |
|---|---|
| `PROTOCOL_VERSION` | `1` |
| `DISCOVERY_PORT` | `47999` (UDP) |
| `GAME_PORT_RANGE` | `47900–47909` (first free) |
| `AGENT_WS_PATH` | `'/gdmp/agent'` |
| `BEACON_INTERVAL_MS` / `BEACON_TTL_MS` | `1000` / `4000` |
| `TICK_MS` / `PHYSICS_STEPS_PER_TICK` / `RUN_MS_PER_STEP` | `30` / `2` / `20` (mirrors `app.ts`) |
| `SNAPSHOT_INTERVAL_MS` | `50` (20 Hz up and down) |
| `GHOST_INTERP_DELAY_MS` / `GHOST_STALE_MS` | `100` / `2000` |
| `COUNTDOWN_MS` / `RESULTS_MS` | `3000` / `10000` |
| `TIME_LIMIT_OPTIONS_S` | `[5, 10, 15, 30, 45, 60, 120, 180, 240, 300, 420, 600]`, default index `6` (2:00) |
| `MAX_HUMANS` / `MAX_BOTS` | `8` / `7` |
| `PLAYER_NAME_MAX` / `SERVER_NAME_MAX` | `12` / `20` |
| `FINISH_GRACE_MS` | `250` |
| `IDLE_SHUTDOWN_MS` | `600000` (10 min without humans) |
| `RECONNECT_HOLD_MS` | `60000` |
| `PERSPECTIVE_Y_OFFSET_F16` | `131072` (see §4.5) |
| `MAX_PACK_BYTES` | `1048576` |

---

## 3. Files

**New, browser side (`src/mp/`):** `protocol.ts` (shared with Node), `Cookies.ts`, `AgentClient.ts`, `MpClient.ts`, `MpSession.ts`, `GhostStore.ts`, `MpRenderer.ts`, `HudIcons.ts`, `TextEntryMenu.ts`, `TextFieldItem.ts`, `SpinnerRow.ts`, `MultiplayerMenus.ts`, `format.ts`.
**New, engine:** `src/FlagAnimation.ts`, `src/CollisionCursor.ts`.
**New, Node (`server/`):** `vitePlugin.ts`, `agent.ts`, `discovery.ts`, `beacon.ts`, `GameServer.ts`, `Match.ts`, `RiderSim.ts`, `bots/BotDriver.ts`, `bots/SimplePolicy.ts`, `bots/HeuristicPolicy.ts`, `bots/PlannerPolicy.ts`, `bots/skill.ts`, `bots/terrain.ts`, `dedicated.ts`, `*.test.ts`.
**New scripts:** `scripts/physics_golden.mjs`, `scripts/bot_ladder.mjs`, `scripts/render_mp_icons.mjs`.
**Changed:**
- Engine: `src/GamePhysics.ts`, `src/LevelLoader.ts`, `src/GameLevel.ts`, `src/GameCanvas.ts`, `src/lcdui/Graphics.ts`, `src/utils/FileStream.ts`.
- App and menus: `src/MenuManager.ts`, `src/app.ts`.
- Tooling and docs: `vite.config.ts`, `tsconfig.node.json`, `eslint.config.js`, `package.json`, `README.md`.

`package.json`:
- Add `"ws": "^8"` (dependency) and `"@types/ws"` (devDependency).
- Scripts:
  - `"server": "node server/dedicated.ts"`
  - `"test": "node --test \"server/**/*.test.ts\""`
  - `"bots:ladder": "node scripts/bot_ladder.mjs"`
  - `"golden": "node scripts/physics_golden.mjs"`
- Node 22.18+ strips TypeScript types natively; `.nvmrc` is already 24. Add `"engines": { "node": ">=22.18" }`.

`tsconfig.node.json`: set `include` to `["vite.config.ts", "server"]` and `lib` to `["ES2023", "DOM"]`. DOM is needed because the engine files type-reference canvas types. `tsc -b` then type-checks the server.
`eslint.config.js`: add an override for `server/**` and `scripts/**` with `globals.node`.
TypeScript constraint: `erasableSyntaxOnly` is on, so use **no enums, namespaces or parameter properties**. Use string-literal unions and `as const` objects.

---

## 4. Engine refactors (prerequisites, single-player must not change)

Capture the golden baselines **before** touching the engine (§12.1).

### 4.1 Headless-safe imports
Goal: `server/` can import `GamePhysics`, `LevelLoader`, `GameLevel` and `FileStream` in Node without pulling in `GameCanvas`, whose `?url` asset imports break Node.
- `src/GamePhysics.ts`, `src/LevelLoader.ts`, `src/GameLevel.ts`: change `import { GameCanvas }` to `import type { GameCanvas }`.
- New `src/FlagAnimation.ts`: `export const FlagAnimation = { time: 0, phase: 0, advance(): void }`. Move the body of `GameCanvas.advanceFlagAnimation` (`GameCanvas.ts:393-398`) and the `flagAnimationTime`/`flagAnimationPhase` statics here verbatim.
  - `GameCanvas.renderStartFlag/renderFinishFlag` read `FlagAnimation.time` and reset it the same way.
  - Keep `static advanceFlagAnimation() { FlagAnimation.advance() }` on GameCanvas as a wrapper. `scripts/verify_career.mjs` stubs it.
- `GamePhysics.updatePhysics()` calls `FlagAnimation.advance()` **only when `role === 'primary'`** (§4.3).
- Everything else Node will load is already DOM-free at module level: `ThemeManager`, `Micro`, `lcdui/Graphics`, `Font`, `Image`. Do not add top-level DOM access to them.

### 4.2 `CollisionCursor` (replaces the `LevelLoader` statics)
`LevelLoader.visibleStartPointIndex/visibleEndPointIndex/visibleStartPointX/visibleEndPointX` (`LevelLoader.ts:23-26`) are static and advanced incrementally. Several physics instances (bots, planner rollouts) would share and corrupt them.
- `src/CollisionCursor.ts`:
  ```ts
  export class CollisionCursor {
    startIndex = 0; endIndex = 0; startX = 0; endX = 0
    readonly updatesShadow: boolean
    constructor(updatesShadow: boolean) { this.updatesShadow = updatesShadow } // no parameter properties (§3)
    reset(): void      // all four fields = 0
    copyFrom(o: CollisionCursor): void
  }
  ```
- `LevelLoader`:
  - `readonly defaultCursor = new CollisionCursor(true)`.
  - `prepareLevelGeometry` resets `defaultCursor` at the same two points where it resets the statics today.
  - `updateVisiblePointRange(minX, maxX, y, cursor = this.defaultCursor)` keeps the same algorithm with cursor fields. It calls `gameLevel.setShadowProjectionState(...)` **only if `cursor.updatesShadow`**.
  - `detectCollision(part, shape, cursor = this.defaultCursor)` iterates `cursor.startIndex..endIndex`.
  - Delete the statics.

### 4.3 `GamePhysics`: roles, state copy, snapshots, render split
- `export type PhysicsRole = 'primary' | 'sim' | 'puppet'`.
- `constructor(levelLoader, role: PhysicsRole = 'primary')`:
  - `primary`: uses `levelLoader.defaultCursor`, advances the flag animation and may update level shadows. This is the existing behaviour.
  - `sim`: bots and planner scratch. Owns `new CollisionCursor(false)`, never touches shadows or the flag animation.
  - `puppet`: ghost renderer. Never simulated; same restrictions as `sim`.
- `resetSmth()`: call `gameLevel.setShadowProjectionRange(...)` only for `primary`. Non-primary roles call `cursor.reset()`.
- `renderGame()`: the crash-time `setShadowProjectionRange` only runs for `primary`.
- New methods:
  - `copyStateFrom(src: GamePhysics): void` copies everything the simulation mutates, with no allocation in the hot path:
    - Per `bikeParts[i]`: `collisionRadiusF16`, `collisionShapeIndex`, `inverseMassF16`, `angularForceFactorF16`, and all 9 numeric fields of each `motoComponents[0..5]`.
    - `constraints[0..9]` (`xF16`, `yF16`, `angleF16`).
    - Scalars: `wheelTorqueF16`, `rotationSpeedF16`, `isCrashed`, `isRiderDown`, `riderPoseBlendF16`, `finishTriggerLatched`, `isTrackFinished`, `index01`, `index10`, `collisionBodyIndex`, `collisionNormalX/YF16`.
    - All eight `isInput*` flags and `isGenerateInputAI`.
    - `cursor.copyFrom(src.cursor)`.
  - `getSimPart(i: number): TimerOrMotoPartOrMenuElem` returns `bikeParts[i].motoComponents[this.index01]`. Heuristic bots read this; `verify_career.mjs` reads `index01` directly today.
  - `getRenderSnapshot(): GhostSnap` (shape in §5) reads **render state** `bikeParts[i].motoComponents[5]`, so call it after `syncRenderStateFromSimulation()`:
    - `p`: x/y of parts 0..5, with `y -= perspOffset()`.
    - `w`: `angleF16` of parts 1 and 2.
    - `r = riderPoseBlendF16`, `c = isCrashed ? 1 : 0`.
    - `perspOffset() = LevelLoader.isEnabledPerspective ? PERSPECTIVE_Y_OFFSET_F16 : 0`.
  - `applyRenderSnapshot(s: GhostSnap): void` (puppet only) writes the same fields back, with `y += perspOffset()`, then calls `setMotoComponents()`.
  - `getRunProgressF16(): number`: same rule as `getProgressF16()` (`GamePhysics.ts:883-886`) but computed from render state; returns `clamp(0, 65536)`.
  - `copyDisplaySettingsFrom(src)`: copies `isRenderDriverWithSprites` and `isRenderMotoWithSprites`.
  - `renderBikeOnly(c: GameCanvas): void`: the bike/rider part of `renderGame` (engine sprite, tires, spokes, wheel arc, fork, rider, line bike) with **no** clear, level, nearest line or shadow side effects.
  - `renderGame(c: GameCanvas, hooks?: { beforeLocalBike?(): void; afterForeground?(): void })` becomes:
    1. clear
    2. crash shadow (primary)
    3. `renderLevel3D`
    4. `hooks.beforeLocalBike?.()`
    5. `renderBikeOnly(c)`
    6. `renderTrackNearestLine`
    7. `hooks.afterForeground?.()`

    Without hooks the output is identical to today.
- `setInputFromAI()` stays private. `SimplePolicy` uses it by setting the public `isGenerateInputAI = true` after each reset.

### 4.4 `LevelLoader`, `GameLevel`, `FileStream`, `Graphics` additions
- `FileStream.getBytes(): Uint8Array` returns the backing bytes.
- `LevelLoader.getPackBytes(): Uint8Array` and `static hashPack(bytes): string`. The hash is FNV-1a 32-bit hex, the same algorithm as `MenuManager.hashString` applied to bytes.
- `GameLevel.progressToLevelX(progressF16): number` = `p[start][0] + multiplyF16(progressF16, p[finish][0] - p[start][0])`, in level units. Physics xF16 = level x × 2; screen px = `(levelX << 3) >> 16`.
- `GameLevel.surfaceYAtLevelX(x): number` linearly interpolates `pointPositions` (near or "bottom" line) and clamps to the ends.
- `Graphics.drawCanvas(src: CanvasImageSource, x, y): void` is `drawImage` for canvases and respects the clip.

### 4.5 Why the perspective normalisation exists
With Perspective **on**, `detectCollision` lowers collision by `65536` level units (`LevelLoader.ts:361-363`), so the bike rides `131072` F16 higher, and `applyPerspectiveOffset` shifts by the same amount. Players may have different settings. Snapshots are therefore sent perspective-free and re-offset by the receiver's own setting. The server keeps the default `isEnabledPerspective = true` for bots.

### 4.6 `GameCanvas` additions
- **Ghost layer:**
  - Fields `layerCanvas: HTMLCanvasElement` and `layerGraphics: Graphics`, sized in `resize()` to the main canvas.
  - Make `graphics` non-`readonly`.
  - `beginGhostLayer(bbox: Rect): void`: saves `this.graphics`, swaps in `layerGraphics`, applies the zoom transform and clears `bbox` (logical px).
  - `endGhostLayer(tint: string, alpha: number): void`:
    1. On the layer: `globalCompositeOperation='source-atop'`, `fillStyle = tint` at `0.6` alpha, fill `bbox`, reset the composite op.
    2. On the main ctx: identity transform, `globalAlpha = alpha` (0.5), draw the `bbox` device-pixel rect from `layerCanvas`, restore.
    3. Restore `this.graphics`.

    This gives uniform 50% opacity (no double-alpha where lines overlap) and colourises sprites and lines alike.
- **Flag anchors:** reset `finishFlagScreen = null` in `beginFrame()`. In `renderFinishFlag(x,y)` record `{x: addDx(x), topY: min(prev.topY, addDy(y) - 32)}`, so it covers both the far (3D) and near flags. `MpRenderer` uses it for the finish label.
- **`drawHudIcon(name: IconName, x, y)`** draws the cached theme-correct canvas from `HudIcons`.
- **`getHudTextMetrics(): {ascent, descent}`** measures `'0'` once with the bold medium font and caches it. The HUD uses it to align icons with digits.
- **`setMultiplayerRenderer(r: MpRenderHooks | null)`**. In `drawGame` (`GameCanvas.ts:554-590`), when `r` is set:
  - `renderGame(this, { beforeLocalBike: r.drawGhosts, afterForeground: r.drawWorldOverlays })`.
  - After `drawTime` call `r.drawHud()`. After `drawProgressBar` call `r.drawScreenOverlays()`.
  - When `r` is null, the code path is unchanged.
- `restart(true)` shows the track name via `scheduleGameTimerTask`. In multiplayer, `app.ts` must pass `mpSession.getTrackName()` instead of `levelLoader.getName(menuManager.getCurrentLevel(), …)`, which reads the single-player selection.

### 4.7 Optional performance work, decided by measurement
`multiplyF16` and `divideF16` use BigInt (`cpp.ts`) and dominate bot CPU. Measure first with `scripts/physics_golden.mjs --bench`. If planner bots don't fit the budget (§10.4), add `multiplyF16Fast(a,b) = ((a >> 16) * b + Math.floor((a & 0xffff) * b / 65536)) | 0`. It is exact for int32 inputs: both partial products stay below 2^53 and ToInt32 wraps like `BigInt.asIntN(32)`. **Swap it in only after** a randomized test with 10M int32 pairs plus edge values (±2^31, 0, ±1, 0xffff) shows bit equality **and** the golden test passes. Leave `divideF16` alone unless profiling demands it.

---

## 5. Protocol (`src/mp/protocol.ts`, shared by the browser and Node)

All frames are JSON text `{ t: string, ... }`. Export the types, constants, and **validators** `parseC2S(raw: string): C2S | null` and `parseS2C(raw: string): S2C | null`. Validators check types and ranges, clamp strings, and reject anything unknown. Both sides must use them.

```ts
type GhostSnap = { p: number[] /*12 ints: x0,y0..x5,y5 F16, perspective-free*/; w: [number, number] /*wheel angleF16 front, rear*/; r: number /*riderPoseBlendF16*/; c: 0 | 1 }
type RosterEntry = { id: string; name: string; hue: number /*0..359*/; isBot: boolean; connected: boolean }
type MapInfo = { mapSeq: number; level: number; track: number; trackName: string; league: number; startsAt: number; endsAt: number; resultsUntil: number } // server ms
type StandingRow = { id: string; name: string; isBot: boolean; bestTimeCs: number | null; bestProgressF16: number; achievedAt: number }
type Leader = { kind: 'time'; id: string; name: string; timeCs: number } | { kind: 'distance'; id: string; name: string; progressF16: number }
type Standings = { leader: Leader | null; rows: StandingRow[] } // rows pre-sorted (§1.5)
type ServerInfo = { serverId: string; name: string; timeLimitS: number; maxHumans: number; bots: number }
type HostConfig = { serverName: string; timeLimitS: number; bots: number; level: number; track: number; league: number }
type Beacon = { proto: 'gdmp'; v: 1; serverId: string; name: string; port: number; humans: number; bots: number; maxHumans: number; trackName: string; level: number; league: number; timeLimitS: number }
type DiscoveredServer = Beacon & { address: string; firstSeenAt: number; lastSeenAt: number; isLocal: boolean }
```

**Client → GameServer (`C2S`):**
| t | fields | notes |
|---|---|---|
| `hello` | `v, name, clientId, hostToken?` | must be the first frame, within 5 s |
| `ping` | `id, clientSentAt` | every 2 s; 5 fast pings right after welcome |
| `runStart` | `runId` | each spawn; `runId` increases per client |
| `state` | `runId, runCs, progressF16, s: GhostSnap` | 20 Hz while riding |
| `crash` | `runId, progressF16` | |
| `finish` | `runId, timeCs` | |
| `admin` | `op: 'stop'` | host only (hostToken checked at hello) |
| `bye` | | |

**GameServer → client (`S2C`):**
| t | fields | when |
|---|---|---|
| `welcome` | `v, playerId, isHost, server: ServerInfo, pack: {hash, b64}, roster, map: MapInfo, standings, serverNow` | after hello |
| `pong` | `id, clientSentAt, serverNow` | |
| `roster` | `roster` | on join, leave or reconnect |
| `map` | `map` | a new map starts |
| `ghosts` | `serverNow, g: Array<{id, runId, at, s: GhostSnap}>` | 20 Hz, excludes the recipient, includes bots |
| `standings` | `standings` | on change, at most 4 Hz |
| `results` | `mapSeq, winner: Leader \| null, rows: StandingRow[], nextAt` | time ran out |
| `closed` | `reason: 'stopped' \| 'idle' \| 'error'` | before the server closes |
| `error` | `code: 'version' \| 'full' \| 'badHello' \| 'rejected', message` | |

**Browser ↔ local Agent (`/gdmp/agent`):**
- Browser → agent:
  - `{t:'discover', on: boolean}`
  - `{t:'host', config: HostConfig, pack: {hash, b64}}`
  - `{t:'stopHost'}`
- Agent → browser:
  - `{t:'agent', v, hosting: {serverId, port, hostToken, name} | null}` on connect
  - `{t:'servers', list: DiscoveredServer[]}`, throttled to 4 Hz and ordered by `firstSeenAt` ascending, so new servers are appended in discovery order
  - `{t:'hosted', serverId, port, hostToken}`
  - `{t:'hostError', message}`

**Clock sync:** `offset = serverNow - (clientSentAt + rtt/2)`. Keep the sample with the smallest RTT among the last 8. `serverNow() = Date.now() + offset`.

---

## 6. Node side (`server/`)

### 6.1 `vitePlugin.ts`
- `export function gdmpPlugin(): Plugin`
  - `configureServer(server)` / `configurePreviewServer(server)`:
    1. `const agent = createAgent()`.
    2. `server.httpServer.on('upgrade', (req, socket, head) => { if (pathname === AGENT_WS_PATH) agent.handleUpgrade(req, socket, head) })`. Ignore other paths; Vite's HMR socket uses its own protocol.
    3. `httpServer.on('close', () => agent.dispose())`.
- `vite.config.ts`: `plugins: [gdmpPlugin()]`. Vite bundles config imports, so the `.ts` imports work.
- Dev caveat to document: editing `vite.config.ts` restarts the dev server, which ends a hosted game.

### 6.2 `agent.ts`
- `createAgent(): Agent`, with `handleUpgrade(req, socket, head)` and `dispose()`.
- **Origin check:** accept only when the Origin hostname is `localhost`, `127.0.0.1` or `[::1]`, or equals the `Host` header. Otherwise reply 403. This stops other websites from driving the agent.
- State: `browsers: Set<WebSocket>`, `subscribers: Set<WebSocket>`, `discovery: DiscoveryListener | null`, `hosted: HostedServer | null`.
- `onMessage(ws, msg)`:
  - `discover on` adds the socket to `subscribers` and calls `ensureDiscovery()`. `off` removes it, and `releaseDiscoveryLater()` stops the listener 30 s after the last subscriber leaves.
  - `host`:
    1. If `hosted` is already set, reply with its existing `hosted` info.
    2. Otherwise check `pack.b64` length against `MAX_PACK_BYTES`, then decode it.
    3. `validatePack(bytes)`: a temporary `LevelLoader(new FileStream(buf))` followed by `.loadFromBuffer(buf)`; this throws on a bad pack.
    4. Validate and clamp `config`.
    5. `hosted = await HostedServer.start(config, bytes)`, then reply `hosted`.
    6. On failure reply `hostError`.
  - `stopHost` calls `hosted.stop('stopped')`.
- `pushServers()` merges `discovery.list()` with the local hosted server (`isLocal: true`, `address: '127.0.0.1'`, added directly with no reliance on broadcast loopback). It sends to subscribers, throttled.
- `dispose()` stops the hosted server and discovery and closes all browser sockets.

### 6.3 `discovery.ts`: `DiscoveryListener`
- `start()`: `dgram.createSocket({ type: 'udp4', reuseAddr: true })`, `bind(DISCOVERY_PORT)`.
- On a message: parse JSON and validate it as a `Beacon` (ignore anything else). Upsert by `serverId`:
  - Keep `firstSeenAt` from the first sighting.
  - Update `lastSeenAt` and the other fields.
  - `address` = the sender's address. Prefer a non-link-local address when the same server is seen on several interfaces.
  - `isLocal` when the address is one of `os.networkInterfaces()`.
  - Emit `change`.
- A 1 s sweep drops entries older than `BEACON_TTL_MS` and emits `change`.
- `list(): DiscoveredServer[]` is sorted by `firstSeenAt`. `stop()` closes the socket.

### 6.4 `beacon.ts`: `Beacon`
- `start(getBeacon: () => Beacon)`: a socket bound to port 0 with `setBroadcast(true)`.
- Every `BEACON_INTERVAL_MS`, send JSON to `255.255.255.255:47999` and to every directed broadcast address (`addr | ~netmask` for each non-internal IPv4 interface; recompute every 10 s).
- `stop()`.

### 6.5 `GameServer.ts`: `HostedServer` and `GameServer`
- `HostedServer.start(config, packBytes)`:
  1. Generate `serverId` (random 8-byte hex) and `hostToken` (random 16-byte hex).
  2. Build the server-side `LevelLoader` from the pack.
  3. `match = new Match(config, levelNames, Date.now())`.
  4. `bots = new BotDriver(loader, match, config)`.
  5. `game = await GameServer.listen(firstFreePort(GAME_PORT_RANGE), '0.0.0.0')`.
  6. `beacon.start(...)` and start the tick loop.
- **Tick loop:** a `setInterval(TICK_MS)` driven by a `performance.now()` accumulator, with catch-up capped at 5 ticks. Each tick:
  1. `events = match.update(now)` → broadcast `results` or `map`, and on `map` call `bots.onMap(map)`.
  2. `bots.tick(now)`: bot snapshots, runs and finishes feed into `match`.
  3. Every `SNAPSHOT_INTERVAL_MS`, `broadcastGhosts()`. Each human gets everyone else's latest snapshot that is newer than `GHOST_STALE_MS`, and only during countdown or racing.
  4. If standings changed and 250 ms have passed since the last broadcast, `broadcastStandings()`.
  5. Idle check: no connected humans for `IDLE_SHUTDOWN_MS` → `stop('idle')`.
- **Connection handling:**
  - `ws` with `maxPayload: 65536`. Apply a per-socket rate limit of 60 msgs/s and drop the excess. Send a ws ping every 5 s and terminate after 15 s without a pong.
  - `hello`:
    1. Check the version (send `error version` and close on mismatch).
    2. Check capacity (`full`).
    3. `sanitizeName` strips control characters, trims, cuts to 12 characters and falls back to "Rider".
    4. If a held record exists for this `clientId`, reattach it. Otherwise `match.addHuman({clientId, name: uniqueName(...), hue: assignHue(...)})`.
    5. Set `isHost = hostToken === this.hostToken`.
    6. Send `welcome`, then `roster` to everyone.
  - `state` → `match.reportState(id, runId, progressF16, snap, now)`. `runStart`, `crash` and `finish` go to the matching `match.report*`. `admin stop` (host only) → `stop('stopped')`.
  - `close` → `match.disconnect(id, now)`, which keeps the record for `RECONNECT_HOLD_MS`; then broadcast `roster`.
- `stop(reason)`: broadcast `closed`, close all sockets, stop the beacon, the tick loop and the HTTP server, and notify the agent (`hosted = null`).
- Helpers:
  - `uniqueName(name, taken)` appends " 2", " 3", and so on.
  - `assignHue(existing)` tries 12 candidates `(seed + k·137.508) % 360` and picks the one with the largest minimum circular distance to existing hues.

### 6.6 `Match.ts`: pure rules, no I/O, fully unit-tested
- `constructor(config, trackNames: string[][], now)`: players map, `mapSeq = 0`, `startMap(config.level, config.track, now)`.
- `startMap(level, track, now)`: `startsAt = now + COUNTDOWN_MS`, `endsAt = startsAt + timeLimitS*1000`, `resultsUntil = endsAt + RESULTS_MS`. Clear every player's per-map bests, `++mapSeq`, emit `map`.
- `phase(now): 'countdown' | 'racing' | 'results'`.
- `update(now): MatchEvent[]`:
  - Racing to results: compute `winner = leader()`, emit `results` with sorted rows.
  - When `now ≥ resultsUntil`: `next = nextTrack(level, track)` (career order, §0) → `startMap(next…)`.
- `nextTrack(l, t)`: `t+1 < count(l)` → `(l, t+1)`; otherwise `((l+1) % 3, 0)`.
- `reportRunStart(id, runId)`: set `currentRunId`.
- `reportState(id, runId, progressF16, snap, now)`:
  - Ignore stale `runId` and anything outside `racing`.
  - Store `lastSnap` and `lastSnapAt = now`.
  - If `progress > bestProgressF16`, update it and `bestProgressAt` and mark dirty.
- `reportCrash(...)` follows the same progress rule.
- `reportFinish(id, runId, timeCs, now)`:
  - Reject when `now > endsAt + FINISH_GRACE_MS` or when `runId` is stale.
  - Set `bestProgressF16 = 65536`.
  - When `timeCs < bestTimeCs`, update the time and `bestTimeAt`. Mark dirty.
- `standings(): Standings` sorts by §1.5. `leader(): Leader | null`.
- `addHuman`, `addBot`, `disconnect`, `reattach(clientId)`, `purgeHeld(now)`, `rosterEntries()`.

### 6.7 `RiderSim.ts`: headless run state machine
It mirrors `app.ts` `outerStep` and `goalLoopStep` (`app.ts:170-260`).
- Fields: `physics: GamePhysics('sim')`, `runId`, `runMs`, `timerRunning`, `state: 'waiting' | 'riding' | 'crashPending' | 'goal'`, `respawnAt`, `crashDeadline`.
- `spawn(now)`: `physics.resetSmth(true)`, `runMs = 0`, `timerRunning = false`, `++runId`, `state = 'riding'`, emit `runStart`.
- `tick(now, policy): RiderEvent[]`. While `riding`, do `PHYSICS_STEPS_PER_TICK` steps:
  1. `policy.apply(physics)`.
  2. `if (timerRunning) runMs += 20`.
  3. `res = physics.updatePhysics()`, then:
     - `3` (first time): emit `crash`, `crashDeadline = now + 3000`.
     - `5`: emit `crash`, `respawnAt = now + min(1000, crashDeadline - now or 1000)`, state `crashPending`.
     - `4`: `runMs = 0`.
     - `1 | 2`: if `2`, `runMs -= 10`. Emit `finish(timeCs = runMs/10)`, state `goal`, `respawnAt = now + 1000`. Keep stepping physics without input during the goal loop for visuals.
     - Afterwards: `timerRunning = res !== 4`.
  4. `crashDeadline` passed → respawn.
  5. After stepping: `physics.syncRenderStateFromSimulation()`, then expose `snapshot()` and `progressF16()`.
- `waiting` holds still until `map.startsAt`.

### 6.8 Bots: see §10.

### 6.9 Lifecycle and persistence (the infrastructure caveats)
- **The server lives in the host's launcher process.**
  - It survives the host's tab reloading or closing, the tab being backgrounded, and the host leaving the match.
  - The host machine's browsers get `hostToken` from the agent's `agent` hello, so the host can reload and rejoin with host controls.
- **It ends when:**
  - the host chooses **Stop server**, or
  - nobody human has been connected for 10 min (`idle`), or
  - the launcher exits (Ctrl-C or closing the terminal), or
  - the Vite config reloads, or
  - the server crashes. Wrap the tick loop and handlers in try/catch, log, and keep running when possible.
- **No disk persistence.** Rounds last at most 10 min and nothing is worth restoring; stale servers would be worse. Host preferences live in browser cookies.
- **Reconnect:** clients retry 3 times (1 s, 2 s, 4 s) with the same `clientId` (sessionStorage, one per tab). The server keeps a player's per-map bests for 60 s.
- **Sleep or long stalls:** the map clock is wall time, so after a stall the server goes straight to results and the next map.
- **One hosted server per launcher.**
- **Firewalls (document in the README):**
  - macOS asks "Accept incoming network connections" for `node`: Allow.
  - Windows Defender: allow Node.js on Private networks.
  - Guest or isolated Wi-Fi blocks discovery; see the P2 "Join by address" item.

### 6.10 `dedicated.ts` (headless server, P1)
`npm run server -- --name "LAN Party" --level 0 --track 0 --league 1 --time 120 --bots 3 [--pack path.mrg]`.
- The pack defaults to `src/assets/levels.mrg`.
- It starts `HostedServer` and logs the port, map changes and results.
- It exits cleanly on SIGINT, broadcasting `closed`.

---

## 7. Browser side (`src/mp/`)

### 7.1 `Cookies.ts`
- `getCookie(name): string | null`.
- `setCookie(name, value, days = 365)` writes `encodeURIComponent` values with `path=/; SameSite=Lax; max-age`.
- Keys:
  - `gd_mp_name`: player name, shared by the Join and Host menus. Default `Rider` plus 3 random digits.
  - `gd_mp_server`: server name. Default `${name}'s game`.
  - `gd_mp_host`: JSON `{timeIdx, bots, level, track, league}`.
- The tab-scoped `clientId` goes in **sessionStorage** (`gd_mp_client`), so two tabs count as two players.

### 7.2 `AgentClient.ts`
- `connect(): Promise<boolean>` opens `ws(s)://${location.host}${AGENT_WS_PATH}` with a 1.5 s timeout. `false` means no launcher, for example the static build.
- `subscribe(on: boolean)`, `onServers(cb)`, `host(config, pack): Promise<{serverId, port, hostToken}>`, `stopHost()`.
- `hosting` is cached from the `agent` hello.
- It reconnects lazily on the next call.

### 7.3 `MpClient.ts`
- `connect(address, port, hello): Promise<Welcome>` rejects on `error` or a 4 s timeout.
- `send(msg)`, `on(type, cb)`, `close()`.
- Clock sync (§5): `serverNow()` and `rttMs`.
- Auto-reconnect (§6.9), emitting `reconnecting` and `lost`.
- Validates every inbound frame with `parseS2C`.

### 7.4 `MpSession.ts`: the client controller, owned by `app.ts`
- State: `'idle' | 'connecting' | 'countdown' | 'racing' | 'results'`.
- `constructor(deps: { micro, levelLoader, gamePhysics, gameCanvas, menuManager, restart(showName: boolean): void })`.
- `isActive()`, `isHost()`, `getTrackName()`, `getMap()`, `getStandings()`, `getRoster()`, `getResults()`, `serverNow()`, `getTimeLeftMs()`.
- `async join(target: {address, port}, name)`:
  1. `connect`, then `enter(welcome)`.
  2. Then `menuManager.closeMenusForMultiplayer()` and `micro.menuToGame()`.
- `async hostAndJoin(config)`:
  1. `pack = {hash, b64}` of `levelLoader.getPackBytes()`.
  2. `agent.host(config, pack)`.
  3. `join({address: '127.0.0.1', port}, name)` with `hostToken`.
- `enter(w)`:
  1. `spState = menuManager.captureSpState()`.
  2. If `w.pack.hash !== LevelLoader.hashPack(current)`, call `levelLoader.loadFromBuffer(decode(w.pack.b64))`.
  3. `gamePhysics.disableGenerateInputAI()`, store the roster and standings, `applyMap(w.map)`.
- `applyMap(map)`:
  1. `levelLoader.loadLevel(level, track)`, `gamePhysics.setMotoLeague(league)`, `deps.restart(false)`.
  2. `gameCanvas.scheduleGameTimerTask(trackName, COUNTDOWN_MS)`, state `countdown`.
  3. Reset the `GhostStore`.
- `update(now)` runs every animation frame from `app.ts`, menus included:
  - `countdown` and `serverNow ≥ startsAt` → `startLocalRun()` (`deps.restart(false)` + `onLocalRunStart()`), state `racing`.
  - `racing` and `serverNow ≥ endsAt` → state `results`, local run frozen. The authoritative winner arrives in the `results` message.
  - A `map` message applies the new map.
- `shouldStepPhysics(): boolean` = `state === 'racing' && !Micro.isInGameMenu`.
- `onLocalRunStart()`: `++runId`, send `runStart`.
- `afterPhysics(now)`: every 50 ms, send `state {runId, runCs: micro.gameTimeMs/10 | 0, progressF16: gamePhysics.getRunProgressF16(), s: gamePhysics.getRenderSnapshot()}`.
- `onLocalCrash()` and `onLocalFinish(timeCs)` send `crash` and `finish`.
- `retryNow()` is used by Backspace and the Retry item: `deps.restart(true)` + `onLocalRunStart()`.
- `onPauseOpened()` voids the run. `onPauseResumed()` → `retryNow()`.
- `leave(reason: 'user' | 'stopped' | 'idle' | 'lost' | 'unload')`:
  1. Send `bye` (best effort) and close.
  2. `menuManager.restoreSpState(spState)`: reload the single-player pack if its hash differs, then `loadLevel` for the single-player level/track and `setMotoLeague` for the single-player league.
  3. `deps.restart(false)` and open the Multiplayer menu.
  4. For any reason other than `user`/`unload`, show an alert: "Server closed", "Server stopped (idle)" or "Connection lost".
- `stopServer()` (host only) sends `admin stop`, then `leave('user')`.
- `renderer: MpRenderer` is created in the constructor.

### 7.5 `GhostStore.ts`
- `push(id, runId, at, snap)` keeps a ring buffer of the last 8 samples per player.
- `sample(id, renderAt): GhostSnap | null`:
  - Interpolate linearly (all fields, rounding to int) between the two samples that bracket `renderAt = serverNow() - GHOST_INTERP_DELAY_MS`.
  - If the bracketing samples have different `runId`s, return the newer one without interpolating, so a ghost never slides from the finish back to the start.
  - Hold the newest sample when `renderAt` is past it.
  - Return `null` when the newest sample is older than `GHOST_STALE_MS`.
- `clear()` on map change. `remove(id)` on a roster leave.

### 7.6 `MpRenderer.ts` (implements `MpRenderHooks`; layout in §8)
- `constructor(session, gameCanvas, levelLoader, primary: GamePhysics)` creates `puppet = new GamePhysics(levelLoader, 'puppet')`.
- `drawGhosts()`, for each roster id other than self:
  1. `snap = ghosts.sample(id)`; skip it when null.
  2. `puppet.copyDisplaySettingsFrom(primary)`, `puppet.applyRenderSnapshot(snap)`.
  3. `bbox` = screen bounds of parts 0..5 ± 24 px; skip it when off-screen.
  4. `beginGhostLayer(bbox)`, `puppet.renderBikeOnly(gameCanvas)`, `endGhostLayer(tint(hue), alpha)`. `alpha` is 0.5, but a bot fades to almost nothing near your bike while you are riding (`ghostFade.ts`).
  5. **No names.**
- `tint(hue)` = `hsl(hue 85% 45%)` in light mode and `hsl(hue 85% 62%)` in dark mode.
- `drawWorldOverlays()`: when `standings.leader?.kind === 'time'` call `drawFinishLabel`; when it is `'distance'` call `drawFurthestFlag`.
- `drawHud()`: stopwatch, map timer and hourglass (§8.2).
- `drawScreenOverlays()`: countdown digits, the results screen and a "Reconnecting…" banner.

### 7.7 `HudIcons.ts`
Contains the grids and palettes from §9 verbatim.
- `getHudIcon(name: IconName, dark: boolean): HTMLCanvasElement` builds each icon once per theme, setting pixels with `fillRect(x,y,1,1)`, and caches it.
- `type IconName = 'stopwatch' | 'hourglass' | 'flagDown0' | 'flagDown1' | 'flagDown2'`.

### 7.8 Text entry
- **`TextEntryMenu extends GameMenu`**, constructor `(title, micro, parent, opts: { maxLen, initial, onConfirm(v: string): void })`:
  - State: `chars: string[]`, `cursor`.
  - `CYCLE = ' ABCDEFGHIJKLMNOPQRSTUVWXYZ0123456789-_'`.
  - Overrides:
    - `processGameActionUp/Down()` cycle the character at the cursor, appending a character when the cursor is at the end.
    - `processGameActionUpd(1)` confirms: trim, and keep the previous value if the result is empty. `(2)` moves the cursor right (at most `min(len, maxLen-1)`); `(3)` moves it left.
    - `selectFirstMenuItem()` puts the cursor at the end of the text.
  - `render(g)`:
    - The title in bold large.
    - The value in bold medium with a `^` caret under the cursor, as in the existing 3-letter entry (`GameMenu.ts:325-346`).
    - A hint line in plain small: "Type a name. Enter saves, Esc cancels".
  - `insertText(ch)` inserts at the cursor when there is room and `ch` matches `/^[A-Za-z0-9 _.'\-]$/`. `backspace()`, `del()`.
  - Use `FontStorage` directly, because GameMenu's fonts are private.
- **`TextFieldItem`** (an `IGameMenuElement`): `(label, getValue, open: () => void)`. `render` draws `"${label}: ${value}"`, truncated with `…` to the canvas width. `menuElemMethod(1|2)` calls `open()`. `isNotTextRender() = true`.
- **Keyboard routing:**
  - `MenuManager.isTextEntryActive()` is true when `currentGameMenu instanceof TextEntryMenu`.
  - `MenuManager.processTextKey(key: string): boolean` handles single printable characters (including Space and digits), `Backspace` and `Delete`.
  - In `app.ts` keydown, before `browserKeyCodeToGameKeyCode`: `if (Micro.isInGameMenu && menuManager.isTextEntryActive() && menuManager.processTextKey(event.key)) { event.preventDefault(); render(); return }`.
  - Arrows, Enter and Escape fall through to the existing handling: Escape → back, which cancels.
  - Touch works through the arrows and OK.

### 7.9 `SpinnerRow.ts`
An `IGameMenuElement` that is not selectable (`isNotTextRender() = false`).
- `render` draws helmet frame `Math.floor(performance.now() / 40) % 31` from `gameCanvas.helmetImage`, using the same clip-and-offset math as the menu cursor (`GameMenu.ts:380-394`), then the text 4 px to its right.
- `setText()` switches between "Searching LAN…" and the no-launcher message.

### 7.10 `MultiplayerMenus.ts` (implements `IMenuManager` and isolates the multiplayer menu logic)
- `constructor(micro, menuManager: MenuManager, mainMenu: GameMenu, session: MpSession, agent: AgentClient)`.
- Its own elements get **this object** as their `IMenuManager`. Their selections therefore never reach `MenuManager.handleMenuSelection`. `openMenu` and `getCurrentMenu` delegate to `menuManager`.
- `getMainMenuEntry()` returns `TimerOrMotoPartOrMenuElem('Multiplayer', mpMenu, this)`.
- **Menus** (layout in §8.1): `mpMenu`, `joinMenu`, `hostMenu`, `pauseMenu`, plus one `TextEntryMenu` per field.
- `handleMenuSelection(el)`:
  - `hostStart`: save cookies, then `session.hostAndJoin(readHostConfig())`. While pending, show "Starting server…" via `showAlert`; on error, show "Host failed".
  - A server row: `session.join(row.target, name)`. On error, show "Could not connect".
  - Host level, track and league: mirror `MenuManager.handleMenuSelection`'s Level, Track and League branches (`MenuManager.ts:1123-1161`) on the host's own `SettingsStringRender` instances, whose parent is `hostMenu`. Refresh the track list from `micro.levelLoader.levelNames[level]`.
  - Pause menu: Continue → `menuToGame()` + `session.onPauseResumed()`. Retry → the same. Leave → `session.leave('user')`. Stop server → `session.stopServer()`.
- `onOpen(menu)`:
  - Opening the join menu: `agent.connect()`, then `subscribe(true)` or the no-launcher text, then `rebuildJoinMenu()`.
  - Leaving it: `subscribe(false)`.
  - Opening the host menu: re-read the track names, because the active pack may have changed through Load levels.
  - Opening the host menu while `agent.hosting` is set: show `Rejoin server>` and `Stop server>` instead of `Start server>`.
- `rebuildJoinMenu(list)`: `clearVector()`, re-add the rows, then `scrollToSelection(clamp(prevIndex))`. Row text: `${name} · ${trackName} · ${humans}/${maxHumans}`, plus `+${bots} bots` when bots > 0.
- `getPauseMenu()`, `resumeFromPause()`.

### 7.11 `MenuManager.ts` changes
- `initPart(5)`:
  - `taskPlayMenu` label: `'Play Menu'` → **`'Singleplayer'`**. The game menu title `'Play'` and the in-game "Play Menu" item stay unchanged.
  - Insert `multiplayerMenus.getMainMenuEntry()` right after it.
  - Create `multiplayerMenus` here; `MpSession` is injected through `setMultiplayerSession()` before `initPart(5)`, or the menus are built lazily on first open.
- `showMenuScreen(1)` (`MenuManager.ts:593-601`): when `mpSession?.isActive()`, open `multiplayerMenus.getPauseMenu()` and call `mpSession.onPauseOpened()`. The rest of the method is unchanged.
- `handleBackAction()`: when the current menu is the multiplayer pause menu, call `multiplayerMenus.resumeFromPause()`.
- New methods:
  - `captureSpState()` returns `{ packBytes, packHash, level, track, league }`.
  - `restoreSpState(s)`.
  - `isTextEntryActive()`, `processTextKey(key)`.
  - `setMultiplayerSession(s)`, `getMultiplayerMenus()`.
  - `closeMenusForMultiplayer()`.
- Help text: "viewed from the Play Menu" → "from the Singleplayer menu".
- Add a "Multiplayer" Help page with a short summary of §1 and the launcher requirement.

### 7.12 `app.ts` changes (exact hook points)
1. After `menuManager.initPart(...)`: construct `AgentClient`, `MpSession` (passing `restart`) and `MultiplayerMenus`. Then call `menuManager.setMultiplayerSession`, `gameCanvas.setMultiplayerRenderer(mpSession.isActive() ? renderer : null)`, which `MpSession` toggles on enter and leave.
2. `restart(showName)` (`app.ts:131-145`): the timer message uses `mpSession.isActive() ? mpSession.getTrackName() : levelLoader.getName(...)`.
3. `loop(now)` (`app.ts:297-352`):
   - Call `mpSession.update(now)` first.
   - In the non-menu path, if `mpSession.isActive() && !mpSession.shouldStepPhysics()`: set `state.lastOuterStepMs = now`, `outerAccumulatorMs = 0`, call `gamePhysics.syncRenderStateFromSimulation()`, then render and return.
   - After the outer-step loop: `mpSession.afterPhysics(now)`.
4. `outerStep` (`app.ts:170-234`):
   - On the first `var5 === 3` and on `var5 === 5`: `mpSession.onLocalCrash()`.
   - On `1 | 2`, after the `-10` adjustment: `mpSession.onLocalFinish(micro.gameTimeMs / 10)`.
5. `goalLoopStep` / `openFinishedMenu` (`app.ts:147-150, 236-260`): in multiplayer, **do not** open the Finished or highscore menu and write no highscores. Call `restart(true)` + `mpSession.onLocalRunStart()` instead.
6. keydown:
   - Text-entry routing comes first (§7.8).
   - In multiplayer, when not in a menu, `Backspace` → `mpSession.retryNow()`.
7. `pagehide` → `mpSession.leave('unload')`.

---

## 8. UI specification (from the hand-drawn mockup)

### 8.1 Menus
```
Main                    Multiplayer          Join game                     Host game
 Singleplayer>           Join game>           Name: Rider417                Server: Rider417's game
 Multiplayer>            Host game>           (helmet) Searching LAN…       Name: Rider417
 Options>                Back                 Vlad's game · Hill · 2/8      Time limit: 2:00
 Help>                                        Kitchen PC · Dunes · 1/8 +3   Bots: 0
 About>                                       Back                          Start server>
 Exit Game                                                                  Level: Easy
                                                                            Track: (track)
                                                                            League: 100cc
 MP pause ("Paused")                                                        Load levels>
  Continue / Retry / Leave game / Stop server (host only)                   Back
```
- Join: servers are listed in the order they were discovered and new ones are appended. If none has appeared after 3 s, show the text row "No games found yet". Without a launcher, the spinner row reads "LAN play needs the desktop launcher (run.sh / run.ps1)".
- Host: the top four items are new and the rest mirror the single-player Play menu; Highscore is omitted. Time-limit options are `1:00 2:00 3:00 4:00 5:00 7:00 10:00`, default `2:00`. Bot options are `0`–`7`.

### 8.2 In-game HUD (multiplayer only; single player unchanged)
All HUD text uses the existing bold medium font and the foreground colour (`GameCanvas.setForegroundColor`). `B = height2 - 6` is the existing text-bottom line from `drawTime`, and `baseline = B - descent` (§4.6).
- **Bottom right, personal run timer:** the existing `drawTime(gameTimeMs/10)` stays unchanged (`m:ss.cc`). The **stopwatch** goes to its left: `x = width - 25 - stringWidth(m:ss.) - 4 - 11`, `y = baseline - 13 + 1`. The mockup's "01:02" is a sketch; keep the game's format.
- **Bottom left, map time left:** `m:ss` from `ceil(timeLeftMs/1000)` at `x = 6`, anchored `LEFT|BOTTOM` at `B`. The **hourglass** goes to its right at `x = 6 + textWidth + 4`, `y = baseline - 13 + 1`.
  - The countdown phase shows the full limit; the results phase shows `0:00`.
  - Optional polish: red text under 10 s (`#d00000`, dark mode `#ff6464`).
- The existing bottom progress bar stays.

### 8.3 World overlays (exactly one at a time, per the rules text; the mockup draws both to illustrate)
- **Nobody has finished, leader by distance → upside-down flag.**
  1. `lx = level.progressToLevelX(leader.progressF16)`, `ly = level.surfaceYAtLevelX(lx)`. This is the near or "bottom" line.
  2. Screen anchor: `sx = addDx((lx<<3)>>16)`, `sy = addDy((ly<<3)>>16)`.
  3. Pole in the foreground colour: `(sx, sy) → (sx, sy + 24)`, hanging **down** from the track.
  4. Sprite frame `flagDown[[2,0,1,0][FlagAnimation.time >> 16]]` with its top-left at `(sx, sy + 24 - 5)`, so the pennant hangs at the bottom of the pole and points right.
  5. Name in bold small (12 px) at `LEFT|VCENTER`, position `(sx + 14, sy + 24 - 2)`.
  6. Draw this in `afterForeground` so it sits on top of the track lines.
- **Someone has finished, leader by time → label over the finish line.** The text is `"${name} (${formatRunTime(timeCs)})"`, for example `Player1 (0:28.12)`, in bold small and the foreground colour. It is centred on `gameCanvas.finishFlagScreen.x`, with its bottom 4 px above `finishFlagScreen.topY - 6` (above the flag cloth). Draw it only when the finish flag was drawn this frame.
- **Ghosts:** tinted at 50% opacity and never labelled (§7.6). The local rider is drawn solid and on top.

### 8.4 Screen overlays
- **Countdown:** the track name comes from the existing timer message. Also show a large bold digit `3`/`2`/`1` centred at `(width/2, height2/2)`.
- **Results (10 s):** fill the background colour at 0.75 alpha, then a centred block:
  1. `Time's up!` in bold large.
  2. `Winner: NAME` in bold medium.
  3. `0:42.17`, or `87%` (`floor(progress*100/65536)`), in bold medium. When there is no winner: `No winner`.
  4. Then **up to 8 standings rows** in plain small: `1. NAME  0:42.17` or `NAME  64%`. Rows 1–3 get medal sprites 5, 6 and 7. This list is a small addition beyond the request; drop it if unwanted.
  5. Footer: `Next: <next track name> in N`.
- **Connection banner:** `Reconnecting…` at the top centre while `MpClient` is reconnecting.
- `format.ts` provides `formatRunTime(cs)` (`m:ss.cc`, the same as `drawTime`), `formatClock(ms)` (`m:ss`) and `formatPercent(f16)`.

---

## 9. New icons (pixel-exact)

Style matches `src/assets/sprites.png`:
- near-black `#020202` outlines with grey anti-alias steps (`#2e2e2e` / `#626262` / `#9e9e9e`)
- white faces `#fefefe`
- medal golds (`#ae8616`→`#dece22`)

`.` is transparent. Each grid row is one pixel row. Dark-mode palettes swap the neutrals so the icons stay readable on `#12151a`, and keep the gold. Verify with `scripts/render_mp_icons.mjs`, which writes `docs/multiplayer/icons-preview.png` at 8× in light and dark.

### 9.1 Stopwatch (11×13), left of the personal timer
```
...MKKKM...
.....K....K
..MKKKKKMK.
.MKWWWWWKM.
MKWWWKWWWKM
KWWWWKWDWWK
KWWWWKDWWWK
KWLWWKWWLWK
KWWWWWWWWSK
KWWWWWWWSSK
MKWWWLWSSKM
.MKWWWSSKM.
..MKKKKKM..
```
This is a crown and stem on top, a side button at 1–2 o'clock, a minute hand at 12, a second hand toward 2, tick dots at 9, 3 and 6, and lower-right face shading.

| key | light | dark |
|---|---|---|
| K | `#020202` | `#ebf0f6` |
| D | `#2e2e2e` | `#c8ced6` |
| M | `#626262` | `#8c949e` |
| L | `#9e9e9e` | `#5c646e` |
| S | `#bebebe` | `#2a3038` |
| W | `#fefefe` | `#1c2027` |

### 9.2 Hourglass (9×13), right of the map timer
```
.KKKKKKK.
K1234542K
.KKKKKKK.
.KWWWWWK.
.KyYYYYK.
.LKyYYKL.
..LKYKL..
.LKWYWKL.
.KWyYYWK.
.KyYYYYK.
.KKKKKKK.
K1234542K
.KKKKKKK.
```
Gold end plates, an emptied top band, sand above the neck, a falling stream and a mound below.

| key | light | dark |
|---|---|---|
| K | `#020202` | `#ebf0f6` |
| L | `#9e9e9e` | `#5c646e` |
| W | `#fefefe` | `#1c2027` |
| 1 / 2 / 3 / 4 / 5 | `#ae8616` / `#be9a1e` / `#ceaa1e` / `#d6ba1e` / `#dece22` | same |
| Y / y | `#dece22` / `#ae8616` | same |

### 9.3 Furthest-point flag, upside down (12×6, 3 frames)
These are the existing start-flag frames (sprites 10–12) recoloured green→red with the neutral AA greys desaturated, then **flipped vertically**. Animation order: `[2, 0, 1, 0]` indexed by `FlagAnimation.time >> 16`, the same cadence as the start flag. Column 0 sits on the pole. There is one palette for both themes, as with the existing flags.
```
flagDown0      flagDown1      flagDown2
ade.........   adw.........   adw.........
bfnppmmdje..   bfnppfdwr...   bfhspzzxzzdw
bnggllllliod   bhrrllllbdu.   bhgrllllipAu
bhkhlllbmje.   bhrhllllbpsv   byrhlllzu...
bfghicjk....   bfrhlstu....   bfrhiqu.....
abcde.......   abqde.......   abxdu.......
```
Palette:
`a #62222c, b #822232, c #8a4250, d #929292, e #d2d2d2, f #b64a5a, g #e6bec4, h #c66e80, i #a22a3e, j #aeaeae, k #f2eaee, l #aa2e46, m #9a666c, n #c26272, o #7e3a48, p #8a3e4c, q #864654, r #eaced6, s #8a4e58, t #b68e94, u #c2c2c2, v #6e6e6e, w #bebebe, x #924a58, y #ce8a98, z #965664, A #9a9a9a`

### 9.4 Reused existing art
- The **helmet** animation (`helmet.png`) is the LAN search spinner.
- **Medal sprites 5, 6 and 7** mark the top three on the results screen.

---

## 10. Bots

### 10.1 `BotDriver` (server)
- One server `LevelLoader`, shared by all bots. Each bot has its own `RiderSim` (`GamePhysics('sim')`) and its own policy.
- `setMode(1)` is called once and `setMotoLeague(league)` on every map. League parameters are statics, so the whole server shares one league.
- `onMap(map)`: `loader.loadLevel(level, track)`, then for each bot `physics.setMotoLeague(league)`, `sim.state = 'waiting'` and `policy.reset()`.
- `tick(now)`:
  - At `startsAt`, spawn the bots.
  - Then each `sim.tick(now, policy)` feeds its events and snapshots into `match` (`reportRunStart/State/Crash/Finish`), with the same semantics as a human.
  - Bots retry until the map ends, like humans.
- Names come from `['Rusty', 'Sprocket', 'Throttle', 'Wheelie', 'Nitro', 'Flux', 'Apex']`, rendered as `Bot <name>`. `isBot: true`. The roster does not show skill.

### 10.2 Skill spectrum (`bots/skill.ts`)
- `assignSkills(n): number[]`: `s_i = (i + 0.5)/n + U(-0.3, 0.3)/n`, clamped to `[0.02, 0.98]`, then shuffled. One bot gets about 0.5. Bots sit between the two extremes, as asked.
- `policyFor(s)`:

| skill | policy | reaction delay | mistakes | notes |
|---|---|---|---|---|
| 0.00 – 0.20 | `SimplePolicy` | 0 | n/a | the built-in menu demo AI (`GamePhysics.setInputFromAI`), unmodified |
| 0.20 – 0.65 | `HeuristicPolicy(lerpProfile(s))` | `lerp(150, 40) ms` | `p = lerp(0.08, 0.01)` per 200 ms: random adjacent action held for 3–8 steps | terrain-aware controller ported from `scripts/verify_career.mjs` |
| 0.65 – 1.00 | `PlannerPolicy(budget(s))` | `lerp(60, 0) ms` | softmax temperature `lerp(0.5, 0)` over candidate scores | search over the exact physics; `s = 1` is the "super-smart" bot |

- Reaction delay is an input FIFO of `round(delay / 15ms)` entries.

### 10.3 Policies (`interface BotPolicy { reset(): void; onSpawn(p: GamePhysics): void; apply(p: GamePhysics): void }`)
- **`SimplePolicy`:** `onSpawn` sets `p.isGenerateInputAI = true`, because `resetSmth` clears it. `apply` does nothing; the game's AI drives.
- **`HeuristicPolicy(profile)`:** port `runBotAttempt`'s control law (`scripts/verify_career.mjs:138-268`):
  - `inspectAhead` and `getGroundYAndSlope` go into `bots/terrain.ts`.
  - It does pitch targeting against the ground chord, step wheelies, gap handling, an air throttle, speed caps, anti-backflip and stuck recovery.
  - It reads state through `p.getSimPart(i)` instead of `index01`.
  - `lerpProfile(s)` blends `steady` (low skill) → `flow` → `attack` (high skill) numerically.
  - Output goes through `p.setInputDirection(throttle, lean)`. Lean `-1` = back, `+1` = forward; throttle `+1` = gas, `-1` = brake.
- **`PlannerPolicy(budget)`:** receding-horizon search that uses the game's own physics as a perfect model.
  - Actions: the 9 combinations of throttle {+1, 0, -1} × lean {-1, 0, +1}. A *plan* is `D` macros, each held for `K` steps. Defaults at `s = 1`: `D = 6`, `K = 6`, for a 36-step horizon (about 0.72 s of game time).
  - Replan every `K` steps. Candidates:
    1. the previous best plan shifted by one macro, with the heuristic's action appended
    2. the closed-loop `HeuristicPolicy` rollout, recorded as a plan
    3. `N` mutations of the best plan (1–2 macros randomised)
  - Rollout: `scratch.copyStateFrom(live)`, then step with each macro's input:
    - `res` 3 or 5 → score `-1e6 + progress`, stop.
    - `res` 1 or 2 → score `1e6 - stepIndex*1000`, stop.
    - Otherwise at the horizon: `score = Δprogress_front_x + 0.02·vx − 0.5·|ω| − 2·pitchRisk + terrainValue`, where `pitchRisk` and `terrainValue` come from the heuristic's ground-relative pitch error.
  - Execute the first macro of the best plan.
  - `budget(s)`: `N = round(lerp(4, 16, (s-0.65)/0.35))`, `D = s < 0.8 ? 4 : 6`.
- **CPU budget:** a `BotScheduler` in `BotDriver` caps planning at `BOT_CPU_BUDGET_MS = 8` per 30 ms tick. Replans are spread round-robin. When over budget, a bot reuses its shifted plan, so it degrades gracefully. Measure step cost first (§4.7) and tune `N`/`D` with the ladder (§12.3).

---

## 11. Edge cases and errors
- Version mismatch: alert "Different game version". Server full: "Server full". Bad pack: `hostError` "Invalid level pack".
- **Host leaves:** the server keeps running and others keep playing. If no humans remain, bots keep playing until the idle timeout.
- **Pack swap:** a client receiving a custom pack must restore its own single-player pack on leave (`restoreSpState`). The host's pack already matches by hash, so nothing is swapped.
- **No Options in the multiplayer pause menu.** Perspective, zoom and theme are changed before joining. This avoids mid-match pack and setting changes.
- **Hostile LAN peers:**
  - All inbound frames are validated.
  - Name lengths are clamped and text is only drawn on canvas, so there is no HTML.
  - The pack is size-capped and validated with `loadFromBuffer`.
  - Message size and rate are limited.
- **The agent control channel is locked to a localhost Origin.**
- Duplicate names get `" 2"` appended. Duplicate server names are fine (keyed by `serverId`).
- **Tab hidden on a client:** its rAF stops, so it sends no snapshots. Others see its ghost go stale and disappear after 2 s. The server clock is unaffected.
- **Multiplayer writes no highscores or medals.** `RecordManager` is untouched.

---

## 12. Testing and verification

### 12.1 Single-player regression gate (do this first)
- Before any engine change, capture baselines:
  - `node scripts/verify_career.mjs > /tmp/vc.before`
  - `npm run golden -- --record`. `physics_golden.mjs` compiles the engine like `verify_career.mjs` does. For 4 tracks per pack × 2 leagues it runs 3000 steps under a fixed pseudo-random input script, hashes the full per-step state (all `bikeParts` fields plus return codes), and stores `scripts/golden/*.json`.
- After §4: `npm run golden` must report **identical hashes**, and `verify_career.mjs` output must be identical.
- `--bench` prints steps/sec for §4.7.

### 12.2 Unit tests (`node --test`)
- `Match.test.ts`:
  - phase timing
  - career-order rotation, including Pro-last → Easy-first and packs with uneven track counts
  - standings sort and tie-breaks
  - winner by time vs distance, and no winner
  - stale `runId` rejection
  - the finish grace window
  - reconnect hold and purge
- `protocol.test.ts`: validators accept good frames and reject malformed, out-of-range and oversized ones.
- `CollisionCursor.test.ts`: two `sim` physics instances interleaved step-by-step match two runs done separately.
- `copyState.test.ts`: `copyStateFrom` followed by N steps equals the source after N steps with the same inputs.
- Pure helpers: `uniqueName`, `assignHue`, `nextTrack`, `formatRunTime`.

### 12.3 Bot ladder
`npm run bots:ladder` runs skills `[0, 0.25, 0.5, 0.75, 1.0]` on 6 tracks (Easy, Medium and Pro, both packs), each with 2 simulated minutes of retries. It reports finish rate, best time and best progress. Requirements:
- Median best progress is non-decreasing with skill.
- `s = 1` finishes at least as many tracks as the `verify_career` heuristic.
- Total bot CPU with 7 bots stays at or below 8 ms per tick on the dev machine.

### 12.4 Build, lint, manual E2E
- `npm run build` (now also type-checks `server/`) and `npm run lint`.
- **Single machine:**
  1. `./run.sh`. Tab A on `http://localhost:3000` hosts with 2 bots and a 1:00 limit. Tab B on `http://127.0.0.1:3000` (different origin, so separate cookies and name) joins through the list.
  2. Check:
     - Singleplayer label and flow unchanged.
     - Cookies persist names across reloads.
     - The list shows the server (local).
     - Ghosts are tinted at 50% with no names, and the local rider is solid.
     - Stopwatch at bottom right, map clock and hourglass at bottom left.
     - The hanging flag tracks the furthest leader.
     - After a finish, the finish label shows the name and time.
     - Results show for 10 s, then the next track in career order.
     - Backspace retry, and Continue voiding the run.
     - Host reload → Rejoin restores host controls. Stop server → the other tab sees "Server closed" and its single-player pack, level and league are restored.
     - Dark mode icons.
- **Two machines on a LAN:** discovery within 2 s, firewall prompts documented, play a full rotation.
- `npm run server -- --bots 3` with no browser: discoverable and playable.
- Static build (`npm run build && npx serve dist`): the multiplayer menu shows the launcher-required message and nothing crashes.

---

## 13. Implementation order
1. **M0:** on branch `multiplayer`, record the golden and `verify_career` baselines.
2. **M1, engine (§4):** headless imports, `FlagAnimation`, `CollisionCursor`, physics roles, `copyStateFrom`, snapshots, render split, loader/level helpers, GameCanvas layer and hooks. Gate: golden identical.
3. **M2:** `protocol.ts` + `Match.ts` + unit tests.
4. **M3, Node:** plugin, agent, discovery, beacon, GameServer (no bots), dedicated script.
5. **M4, client:** cookies, text entry, menus (label, Multiplayer, Join, Host, Pause), AgentClient, MpClient, MpSession and `app.ts` hooks, GhostStore and ghost rendering, HUD icons, timers, flag, finish label, results.
6. **M5, bots:** RiderSim, Simple, Heuristic, Planner, skills, scheduler, ladder.
7. **M6:** README "LAN Multiplayer" section (how to host and join, ports 47999/udp and 47900–47909/tcp, firewall notes, launcher requirement), Help page, polish.

## 14. Deferred and optional
- **P2 Join by address:** a `TextFieldItem` for `ip[:port]` in the Join menu for networks that block broadcast.
- **P2 Agent WS proxy:** only if a browser blocks direct LAN WebSockets.
- **P2 Host "Skip track"** admin op.
- **P2 Fast fixed-point path** (§4.7), only behind the bit-exact test.
- **Risk:** heavy BigInt cost may limit planner bots. Mitigate with the scheduler budget, then §4.7.
