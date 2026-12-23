// Multiplayer menu tree (multi.md §7.10, §8.1). Its elements report to this object, so their
// selections never reach MenuManager.handleMenuSelection.
import { GameCanvas } from '../GameCanvas.ts'
import type { GameMenu } from '../GameMenu.ts'
import { GameMenu as GameMenuClass } from '../GameMenu.ts'
import type { IGameMenuElement } from '../IGameMenuElement.ts'
import type { IMenuManager } from '../IMenuManager.ts'
import type { MenuManager } from '../MenuManager.ts'
import type { Micro } from '../Micro.ts'
import { SettingsStringRender } from '../SettingsStringRender.ts'
import { loadSharingView } from '../Sharing.ts'
import { TextRender } from '../TextRender.ts'
import { TimerOrMotoPartOrMenuElem } from '../TimerOrMotoPartOrMenuElem.ts'
import type { AgentClient } from './AgentClient.ts'
import { getHostPrefs, getPlayerName, getServerName, setHostPrefs, setPlayerName, setServerName } from './Cookies.ts'
import { formatClock, formatPercent, formatRunTime } from './format.ts'
import { MpSession } from './MpSession.ts'
import { DEFAULT_TIME_LIMIT_INDEX, LEAGUE_NAMES, LEVEL_NAMES, MAX_BOTS, PLAYER_NAME_MAX, REMOTE_HOST_ERROR, SERVER_NAME_MAX, TIME_LIMIT_OPTIONS_S, eliminationOrder, splitStandings, type BotTalk, type DiscoveredServer, type HostConfig } from './protocol.ts'
import { DividerRow } from './DividerRow.ts'
import { GOALS, ROADS_FOR, modeFields, modeOf, roadOrFallback, type Goal, type RoadKind } from './modes.ts'
import { SpinnerRow } from './SpinnerRow.ts'
import { TextEntryMenu } from './TextEntryMenu.ts'
import { TextFieldItem } from './TextFieldItem.ts'

const NO_GAMES_AFTER_MS = 3000
/** 'Bots talk' menu options, in order. */
const BOT_TALK_OPTIONS: readonly BotTalk[] = ['off', 'en', 'ru']
const GOAL_LABELS: Record<Goal, string> = { 'time-attack': 'Time attack', furthest: 'Furthest', 'battle-royale': 'Battle Royale' }
const ROAD_LABELS: Record<RoadKind, string> = {
  track: 'This track only',
  'next-tracks': 'Next tracks',
  markov: 'Markov-style builder',
  ai: 'AI builder',
}
const NO_LAUNCHER_TEXT = 'LAN play needs the desktop launcher (run.sh / run.ps1)'

export class MultiplayerMenus implements IMenuManager {
  private readonly micro: Micro
  private readonly menuManager: MenuManager
  private readonly mainMenu: GameMenu
  private readonly session: MpSession
  private readonly agent: AgentClient
  private readonly getLevelLoaderMenu: () => GameMenu | null

  private playerName: string
  private serverName: string

  private readonly mainEntry: TimerOrMotoPartOrMenuElem
  readonly mpMenu: GameMenu
  readonly joinMenu: GameMenu
  readonly hostMenu: GameMenu
  private hostItemsBuilt = false
  readonly pauseMenu: GameMenu
  private readonly nameEntry: TextEntryMenu
  private readonly serverEntry: TextEntryMenu

  private readonly back: SettingsStringRender
  private readonly joinItem: TimerOrMotoPartOrMenuElem
  private readonly hostItem: TimerOrMotoPartOrMenuElem
  private readonly joinNameField: TextFieldItem
  private readonly spinner: SpinnerRow
  private readonly noGamesRow: TextRender
  private serverRows = new Map<IGameMenuElement, DiscoveredServer>()
  private servers: DiscoveredServer[] = []
  private joinOpenedAt = 0
  private agentAvailable = true
  private busy = false
  private lanAddrs: string[] = []

  // host menu items (built lazily on first open)
  private hostServerField: TextFieldItem | null = null
  private hostNameField: TextFieldItem | null = null
  private timeSetting: SettingsStringRender | null = null
  private botsSetting: SettingsStringRender | null = null
  private botAiSetting: SettingsStringRender | null = null
  private goalSetting: SettingsStringRender | null = null
  private roadSetting: SettingsStringRender | null = null
  /** The road last picked, kept while a goal is selected that can't use it. */
  private pickedRoad: RoadKind = 'track'
  private botTalkSetting: SettingsStringRender | null = null
  private botSwearSetting: SettingsStringRender | null = null
  private startItem: SettingsStringRender | null = null
  private rejoinItem: SettingsStringRender | null = null
  private stopItem: SettingsStringRender | null = null
  private hostDivider: DividerRow | null = null
  private levelSetting: SettingsStringRender | null = null
  private trackSetting: SettingsStringRender | null = null
  private leagueSetting: SettingsStringRender | null = null
  private loadLevelsItem: TimerOrMotoPartOrMenuElem | null = null
  private museumItem: SettingsStringRender | null = null

  private readonly continueItem: SettingsStringRender
  private readonly retryItem: SettingsStringRender
  private readonly spectateItem: SettingsStringRender
  private readonly leaveItem: SettingsStringRender
  private readonly pauseStopItem: SettingsStringRender

  constructor(micro: Micro, menuManager: MenuManager, mainMenu: GameMenu, session: MpSession, agent: AgentClient, getLevelLoaderMenu: () => GameMenu | null) {
    this.micro = micro
    this.menuManager = menuManager
    this.mainMenu = mainMenu
    this.session = session
    this.agent = agent
    this.getLevelLoaderMenu = getLevelLoaderMenu
    this.playerName = getPlayerName()
    this.serverName = getServerName(this.playerName)

    this.mpMenu = new GameMenuClass('Multiplayer', micro, mainMenu)
    this.joinMenu = new GameMenuClass('Join game', micro, this.mpMenu)
    this.hostMenu = new GameMenuClass('Host game', micro, this.mpMenu)
    this.pauseMenu = new GameMenuClass('Paused', micro, null)
    this.mainEntry = new TimerOrMotoPartOrMenuElem('Multiplayer', this.mpMenu, this)
    this.back = new SettingsStringRender('Back', 0, this, [], false, micro, mainMenu, true)
    this.joinItem = new TimerOrMotoPartOrMenuElem('Join game', this.joinMenu, this)
    this.hostItem = new TimerOrMotoPartOrMenuElem('Host game', this.hostMenu, this)
    this.mpMenu.addMenuElement(this.joinItem)
    this.mpMenu.addMenuElement(this.hostItem)
    this.mpMenu.addMenuElement(this.back)

    this.nameEntry = new TextEntryMenu('Player name', micro, this.joinMenu, {
      maxLen: PLAYER_NAME_MAX,
      initial: this.playerName,
      onConfirm: (v) => {
        this.playerName = v
        setPlayerName(v)
      },
    })
    this.serverEntry = new TextEntryMenu('Server name', micro, null, {
      maxLen: SERVER_NAME_MAX,
      initial: this.serverName,
      onConfirm: (v) => {
        this.serverName = v
        setServerName(v)
      },
    })
    this.joinNameField = new TextFieldItem('Name', () => this.playerName, () => this.openEntry(this.nameEntry, this.playerName), micro)
    this.spinner = new SpinnerRow('Searching LAN…', micro)
    this.noGamesRow = new TextRender('No games found yet', micro)

    this.continueItem = new SettingsStringRender('Continue', 0, this, [], false, micro, this.pauseMenu, true)
    this.retryItem = new SettingsStringRender('Retry', 0, this, [], false, micro, this.pauseMenu, true)
    this.spectateItem = new SettingsStringRender('Spectate', 0, this, [], false, micro, this.pauseMenu, true)
    this.leaveItem = new SettingsStringRender('Leave game', 0, this, [], false, micro, this.pauseMenu, true)
    this.pauseStopItem = new SettingsStringRender('Stop server', 0, this, [], false, micro, this.pauseMenu, true)

    agent.onServers((list) => {
      this.servers = list
      if (this.menuManager.getCurrentMenu() === this.joinMenu) this.rebuildJoinMenu(true)
    })
    agent.onHostingChange(() => {
      if (this.menuManager.getCurrentMenu() === this.hostMenu) this.rebuildHostMenu(true)
    })
    session.onStandings(() => {
      if (this.menuManager.getCurrentMenu() === this.pauseMenu) this.rebuildPauseMenu(true)
    })
    this.rebuildJoinMenu(false)
  }

  getMainMenuEntry(): TimerOrMotoPartOrMenuElem {
    return this.mainEntry
  }

  // --- IMenuManager ------------------------------------------------------------

  getCurrentMenu(): GameMenu | null {
    return this.menuManager.getCurrentMenu()
  }

  openMenu(menu: GameMenu | null, preserveSelection: boolean): void {
    this.menuManager.openMenu(menu, preserveSelection)
  }

  saveAndClose(): void {
    this.menuManager.saveAndClose()
  }

  handleMenuSelection(el: IGameMenuElement): void {
    if (el === this.hostItem || el === this.joinItem || el === this.mainEntry) {
      return
    }
    if (el === this.back) {
      this.openMenu(this.getCurrentMenu()?.getParentMenu() ?? this.mainMenu, true)
      return
    }
    const row = this.serverRows.get(el)
    if (row !== undefined) {
      this.joinServer(row)
      return
    }
    if (el === this.museumItem) {
      void this.menuManager.openMuseum('host')
      return
    }
    if (el === this.startItem) {
      this.startHosting()
      return
    }
    if (el === this.rejoinItem) {
      this.runBusy('Joining…', () => this.session.rejoinHosted(this.playerName), (err) => MpSession.describeError(err))
      return
    }
    if (el === this.stopItem) {
      void this.agent.stopHost()
      this.menuManager.showAlert('Server stopped', 'Server stopped', null)
      return
    }
    if (el === this.continueItem) {
      this.resumeFromPause()
      return
    }
    if (el === this.retryItem) {
      this.micro.menuToGame()
      this.session.retryNow()
      return
    }
    if (el === this.spectateItem) {
      this.micro.menuToGame()
      this.session.enterSpectate()
      return
    }
    if (el === this.leaveItem) {
      this.session.leave('user')
      return
    }
    if (el === this.pauseStopItem) {
      this.session.stopServer()
      return
    }
    if (el instanceof SettingsStringRender) this.onSettingChanged(el)
  }

  /** Called by MenuManager.openMenu before it switches to `menu`. */
  onMenuOpened(menu: GameMenu | null, preserveSelection: boolean): void {
    const prev = this.menuManager.getCurrentMenu()
    if (prev === this.joinMenu && menu !== this.joinMenu && menu !== this.nameEntry) {
      this.agent.subscribe(false)
    }
    if (menu === this.joinMenu) {
      if (prev !== this.nameEntry) {
        this.joinOpenedAt = performance.now()
        void this.agent.connect().then((ok) => {
          this.agentAvailable = ok
          if (ok) {
            this.agent.subscribe(true)
            this.servers = this.agent.lastServers
          }
          if (this.menuManager.getCurrentMenu() === this.joinMenu) this.rebuildJoinMenu(true)
        })
        setTimeout(() => {
          if (this.menuManager.getCurrentMenu() === this.joinMenu) this.rebuildJoinMenu(true)
        }, NO_GAMES_AFTER_MS + 50)
      }
      this.rebuildJoinMenu(preserveSelection)
    } else if (menu !== null && menu === this.hostMenu) {
      this.ensureHostItems()
      this.refreshTrackOptions()
      this.rebuildHostMenu(preserveSelection)
      void this.agent.connect().then((ok) => {
        this.agentAvailable = ok
        if (this.menuManager.getCurrentMenu() === this.hostMenu) this.rebuildHostMenu(true)
      })
      void loadSharingView().then((view) => {
        const addrs = view.lan.map(formatHostPort)
        if (addrs.length !== this.lanAddrs.length || addrs.some((a, i) => a !== this.lanAddrs[i])) {
          this.lanAddrs = addrs
          if (this.menuManager.getCurrentMenu() === this.hostMenu) this.rebuildHostMenu(true)
        }
      })
    }
  }

  // --- join ----------------------------------------------------------------------

  private openEntry(entry: TextEntryMenu, value: string): void {
    entry.setValue(value)
    entry.setParentMenu(this.getCurrentMenu())
    this.openMenu(entry, false)
  }

  private selectNear(menu: GameMenu, prevIndex: number, preserve: boolean): void {
    if (!preserve || prevIndex < 0) {
      menu.selectFirstMenuItem()
      return
    }
    menu.scrollToSelection(Math.max(0, prevIndex))
  }

  private rebuildJoinMenu(preserve: boolean): void {
    const menu = this.joinMenu
    const prev = menu.getSelectedIndex()
    menu.clearVector()
    this.serverRows = new Map()
    menu.addMenuElement(this.joinNameField)
    if (!this.agentAvailable) {
      for (const r of TextRender.makeMultilineTextRenders(NO_LAUNCHER_TEXT, this.micro)) menu.addMenuElement(r)
    } else {
      this.spinner.setText('Searching LAN…')
      menu.addMenuElement(this.spinner)
      for (const s of this.servers) {
        const bots = s.bots > 0 ? ` +${s.bots}${s.botMode === 'neural' ? ' ANE' : ''} bots` : ''
        const row = new SettingsStringRender(`${s.name} · ${s.trackName} · ${s.humans}/${s.maxHumans}${bots}`, 0, this, [], false, this.micro, this.joinMenu, true)
        this.serverRows.set(row, s)
        menu.addMenuElement(row)
      }
      if (this.servers.length === 0 && performance.now() - this.joinOpenedAt >= NO_GAMES_AFTER_MS) {
        menu.addMenuElement(this.noGamesRow)
      }
    }
    menu.addMenuElement(this.back)
    this.selectNear(menu, prev, preserve)
  }

  private joinServer(s: DiscoveredServer): void {
    const hostToken = this.agent.hosting !== null && this.agent.hosting.serverId === s.serverId ? this.agent.hosting.hostToken : undefined
    this.runBusy('Joining…', () => this.session.join({ address: s.address, port: s.port }, this.playerName, hostToken), (err) => MpSession.describeError(err))
  }

  private runBusy(label: string, fn: () => Promise<void>, describe: (err: unknown) => string): void {
    if (this.busy) return
    this.busy = true
    this.menuManager.showAlert(label, label, null)
    fn()
      .catch((err: unknown) => {
        const msg = describe(err)
        this.menuManager.showAlert(msg, err instanceof Error ? err.message : msg, null)
      })
      .finally(() => {
        this.busy = false
      })
  }

  // --- host ----------------------------------------------------------------------

  /** Host items are built on first open: the level loader menu only exists after MenuManager.initPart(5). */
  private ensureHostItems(): void {
    if (this.hostItemsBuilt) return
    this.hostItemsBuilt = true
    const micro = this.micro
    const host = this.hostMenu
    const prefs = getHostPrefs()
    const levelNames = micro.levelLoader?.levelNames ?? [[], [], []]
    const track = prefs.track < (levelNames[prefs.level]?.length ?? 0) ? prefs.track : 0
    this.hostServerField = new TextFieldItem('Server', () => this.serverName, () => this.openEntry(this.serverEntry, this.serverName), micro)
    this.hostNameField = new TextFieldItem('Name', () => this.playerName, () => this.openEntry(this.nameEntry, this.playerName), micro)
    this.timeSetting = new SettingsStringRender('Time limit', prefs.timeIdx, this, TIME_LIMIT_OPTIONS_S.map((s) => formatClock(s * 1000)), false, micro, host, false)
    this.botsSetting = new SettingsStringRender('Bots', prefs.bots, this, Array.from({ length: MAX_BOTS + 1 }, (_, i) => String(i)), false, micro, host, false)
    this.botAiSetting = new SettingsStringRender('Bot AI', prefs.botMode === 'neural' ? 1 : 0, this, ['Classic', 'Neural (ANE)'], false, micro, host, false)
    this.botAiSetting.setAvailableOptions(this.agent.aneAvailable ? 1 : 0)
    this.goalSetting = new SettingsStringRender('Goal', GOALS.indexOf(prefs.goal), this, GOALS.map((g) => GOAL_LABELS[g]), false, micro, host, false)
    this.pickedRoad = prefs.road
    this.roadSetting = new SettingsStringRender('Road', 0, this, [], false, micro, host, false)
    this.showRoads()
    this.botTalkSetting = new SettingsStringRender('Bots talk', BOT_TALK_OPTIONS.indexOf(prefs.botTalk ?? 'ru'), this, ['Off', 'English', 'Russian'], false, micro, host, false)
    this.botSwearSetting = new SettingsStringRender('Bot swearing', prefs.botSwear === true ? 1 : 0, this, ['Off', 'On'], false, micro, host, false)
    this.startItem = new SettingsStringRender('Start server>', 0, this, [], false, micro, host, true)
    this.rejoinItem = new SettingsStringRender('Rejoin server>', 0, this, [], false, micro, host, true)
    this.stopItem = new SettingsStringRender('Stop server>', 0, this, [], false, micro, host, true)
    this.hostDivider = new DividerRow(micro, host)
    this.levelSetting = new SettingsStringRender('Level', prefs.level, this, [...LEVEL_NAMES], false, micro, host, false)
    this.trackSetting = new SettingsStringRender('Track', track, this, levelNames[prefs.level] ?? [], false, micro, host, false)
    this.leagueSetting = new SettingsStringRender('League', prefs.league, this, [...LEAGUE_NAMES], false, micro, host, false)
    this.loadLevelsItem = new TimerOrMotoPartOrMenuElem('Load levels', this.getLevelLoaderMenu(), this)
    this.museumItem = new SettingsStringRender('Cartridge Museum>', 0, this, [], false, micro, host, true)
  }

  /** After the museum put a cartridge on the server: show its tracks, starting at `start` when given. */
  pickHostTrack(start: { level: number; track: number } | null): void {
    if (this.levelSetting === null || this.trackSetting === null) return
    if (start !== null) {
      this.levelSetting.setCurrentOptionPos(start.level)
      const names = this.micro.levelLoader?.levelNames[start.level] ?? []
      this.trackSetting.setOptionsList(names)
      this.trackSetting.setCurrentOptionPos(start.track < names.length ? start.track : 0)
    } else {
      this.refreshTrackOptions()
    }
    this.saveHostPrefs()
  }

  private refreshTrackOptions(): void {
    if (this.levelSetting === null || this.trackSetting === null) return
    const names = this.micro.levelLoader?.levelNames[this.levelSetting.getCurrentOptionPos()] ?? []
    const pos = this.trackSetting.getCurrentOptionPos()
    this.trackSetting.setOptionsList(names)
    this.trackSetting.setCurrentOptionPos(pos < names.length ? pos : 0)
  }

  private rebuildHostMenu(preserve: boolean): void {
    const host = this.hostMenu
    if (!this.hostItemsBuilt) return
    const prev = host.getSelectedIndex()
    host.clearVector()
    this.botAiSetting?.setAvailableOptions(this.agent.aneAvailable ? 1 : 0)
    this.roadSetting?.setAvailableOptions(this.lastRoadOption())
    const items: Array<IGameMenuElement | null> = [
      this.hostServerField,
      this.hostNameField,
      this.timeSetting,
      this.botsSetting,
      this.botAiSetting,
      this.goalSetting,
      this.roadSetting,
      this.botTalkSetting,
      this.botSwearSetting,
    ]
    if (this.agent.hosting !== null) items.push(this.rejoinItem, this.stopItem)
    else items.push(this.startItem)
    const pack = new TextRender(`Cartridge: ${this.menuManager.getActivePackLabel() || 'loaded file'}`, this.micro)
    items.push(this.hostDivider, pack, this.levelSetting, this.trackSetting, this.leagueSetting, this.museumItem, this.loadLevelsItem, this.back)
    for (const addr of this.lanAddrs) items.push(new TextRender(`Join at ${addr}`, this.micro))
    for (const it of items) if (it !== null) host.addMenuElement(it)
    this.selectNear(host, prev, preserve)
  }

  private onSettingChanged(s: SettingsStringRender): void {
    if (s.consumeSelectionMenuRequested()) {
      const sub = s.getCurrentMenu()
      this.openMenu(sub, false)
      sub?.scrollToSelection(s.getCurrentOptionPos())
    }
    if (s === this.levelSetting && this.trackSetting !== null) {
      const names = this.micro.levelLoader?.levelNames[s.getCurrentOptionPos()] ?? []
      this.trackSetting.setOptionsList(names)
      this.trackSetting.setCurrentOptionPos(0)
    }
    if (s === this.goalSetting) this.showRoads()
    if (s === this.roadSetting) this.pickedRoad = this.roads()[s.getCurrentOptionPos()] ?? this.pickedRoad
    this.saveHostPrefs()
  }

  private saveHostPrefs(): void {
    setHostPrefs({
      timeIdx: this.timeSetting?.getCurrentOptionPos() ?? DEFAULT_TIME_LIMIT_INDEX,
      bots: this.botsSetting?.getCurrentOptionPos() ?? 0,
      level: this.levelSetting?.getCurrentOptionPos() ?? 0,
      track: this.trackSetting?.getCurrentOptionPos() ?? 0,
      league: this.leagueSetting?.getCurrentOptionPos() ?? 0,
      botMode: this.agent.aneAvailable && this.botAiSetting?.getCurrentOptionPos() === 1 ? 'neural' : 'classic',
      goal: this.goal(),
      road: this.pickedRoad,
      botTalk: this.botTalk(),
      botSwear: this.botSwearSetting?.getCurrentOptionPos() === 1,
    })
  }

  private goal(): Goal {
    return GOALS[this.goalSetting?.getCurrentOptionPos() ?? 0] ?? 'time-attack'
  }

  /** The roads the selected goal can be played on. */
  private roads(): readonly RoadKind[] {
    return ROADS_FOR[this.goal()]
  }

  /** Lists the selected goal's roads, with the picked one selected if it is among them. */
  private showRoads(): void {
    const roads = this.roads()
    this.roadSetting?.setOptionsList(roads.map((r) => ROAD_LABELS[r]))
    this.roadSetting?.setAvailableOptions(this.lastRoadOption())
    this.roadSetting?.setCurrentOptionPos(roads.indexOf(modeOf({ goal: this.goal(), road: this.pickedRoad }).road))
  }

  /** The AI builder, last in the list, needs the track builder model on this Mac's Neural Engine. */
  private lastRoadOption(): number {
    const roads = this.roads()
    return roads.length - (roads.includes('ai') && !this.agent.trackAiAvailable ? 2 : 1)
  }

  private botTalk(): BotTalk {
    return BOT_TALK_OPTIONS[this.botTalkSetting?.getCurrentOptionPos() ?? 2] ?? 'ru'
  }

  readHostConfig(): HostConfig {
    return {
      serverName: this.serverName,
      timeLimitS: TIME_LIMIT_OPTIONS_S[this.timeSetting?.getCurrentOptionPos() ?? DEFAULT_TIME_LIMIT_INDEX] ?? TIME_LIMIT_OPTIONS_S[DEFAULT_TIME_LIMIT_INDEX],
      bots: this.botsSetting?.getCurrentOptionPos() ?? 0,
      level: this.levelSetting?.getCurrentOptionPos() ?? 0,
      track: this.trackSetting?.getCurrentOptionPos() ?? 0,
      league: this.leagueSetting?.getCurrentOptionPos() ?? 0,
      ...(this.agent.aneAvailable && this.botAiSetting?.getCurrentOptionPos() === 1 ? { botMode: 'neural' as const } : {}),
      ...modeFields({ goal: this.goal(), road: roadOrFallback(this.pickedRoad, (r) => r !== 'ai' || this.agent.trackAiAvailable) }),
      ...(this.botTalk() !== 'off' ? { botTalk: this.botTalk() } : {}),
      ...(this.botSwearSetting?.getCurrentOptionPos() === 1 ? { botSwear: true } : {}),
    }
  }

  private startHosting(): void {
    setPlayerName(this.playerName)
    setServerName(this.serverName)
    this.saveHostPrefs()
    if (!this.agentAvailable) {
      this.menuManager.showAlert('Needs the launcher', NO_LAUNCHER_TEXT, null)
      return
    }
    this.runBusy('Starting server…', () => this.session.hostAndJoin(this.readHostConfig(), this.playerName), (err) =>
      err instanceof Error && err.message === REMOTE_HOST_ERROR ? REMOTE_HOST_ERROR : 'Host failed',
    )
  }

  // --- pause ---------------------------------------------------------------------

  getPauseMenu(): GameMenu {
    this.rebuildPauseMenu(false)
    return this.pauseMenu
  }

  private rebuildPauseMenu(preserve: boolean): void {
    const m = this.pauseMenu
    const prev = m.getSelectedIndex()
    m.clearVector()
    m.addMenuElement(this.continueItem)
    m.addMenuElement(this.retryItem)
    if (!this.session.isSpectating()) m.addMenuElement(this.spectateItem)
    m.addMenuElement(this.leaveItem)
    if (this.session.isHost()) m.addMenuElement(this.pauseStopItem)

    const server = this.session.getServer()
    const endpoint = this.session.getServerEndpoint()
    if (server !== null || endpoint !== null) {
      m.addMenuElement(new TextRender('', this.micro))
      if (server !== null) m.addMenuElement(new TextRender(`Server: ${server.name}`, this.micro))
      if (endpoint !== null) m.addMenuElement(new TextRender(`Address: ${endpoint}`, this.micro))
    }

    m.addMenuElement(new TextRender('', this.micro))
    const checkpoints = this.session.ridesCheckpoints()
    const { completers, speed } = splitStandings(this.session.getStandings().rows)
    const stuntRows = this.session.getStuntRows()
    const dx = GameCanvas.spriteSizeX[5] + 1
    m.addMenuElement(new TextRender(checkpoints ? 'Riders:' : 'Top completers:', this.micro))
    if (completers.length === 0) {
      m.addMenuElement(new TextRender('No rides yet', this.micro))
    } else {
      for (let i = 0; i < completers.length; i++) {
        const r = completers[i]
        const row = new TextRender(`${i + 1}. ${r.name}  ${checkpoints ? this.session.getPlaceText(r.bestProgressF16) : formatPercent(r.bestProgressF16)}${r.out ? ' (out)' : ''}`, this.micro)
        row.setDx(dx)
        if (i < 3) row.setDrawSprite(true, 5 + i)
        m.addMenuElement(row)
      }
    }
    const eliminated = eliminationOrder(this.session.getStandings().rows)
    if (eliminated.length > 0) {
      m.addMenuElement(new TextRender('Elimination order:', this.micro))
      eliminated.forEach((name, i) => m.addMenuElement(new TextRender(`${i + 1}. ${name}`, this.micro)))
    }
    m.addMenuElement(new TextRender(checkpoints ? 'Fastest riders:' : 'Top speed:', this.micro))
    if (checkpoints) {
      const bests = this.session.getSegmentBests()
      if (bests.length === 0) m.addMenuElement(new TextRender('No checkpoints reached', this.micro))
      for (const s of bests) {
        m.addMenuElement(new TextRender(`${this.session.getSegmentName(s.seg)}: ${s.name}  ${formatRunTime(s.timeCs)}`, this.micro))
      }
    } else if (speed.length === 0) {
      m.addMenuElement(new TextRender('No finishes yet', this.micro))
    } else {
      for (let i = 0; i < speed.length; i++) {
        const r = speed[i]
        const row = new TextRender(`${i + 1}. ${r.name}  ${formatRunTime(r.bestTimeCs!)}`, this.micro)
        row.setDx(dx)
        if (i < 3) row.setDrawSprite(true, 5 + i)
        m.addMenuElement(row)
      }
    }
    if (stuntRows.length > 0) {
      m.addMenuElement(new TextRender('Stunt points:', this.micro))
      for (const s of stuntRows.slice(0, 4)) {
        m.addMenuElement(new TextRender(`${s.name}  ${s.points}`, this.micro))
      }
    }

    this.selectNear(m, prev, preserve)
  }

  isPauseMenu(menu: GameMenu | null): boolean {
    return menu !== null && menu === this.pauseMenu
  }

  resumeFromPause(): void {
    this.micro.menuToGame()
    this.session.onPauseResumed()
  }

  /** The Multiplayer menu, used when a game ends. */
  getMpMenu(): GameMenu {
    this.mpMenu.setParentMenu(this.mainMenu)
    return this.mpMenu
  }
}

function formatHostPort(url: string): string {
  try {
    return new URL(url).host
  } catch {
    return url.replace(/^https?:\/\//, '').replace(/\/+$/, '')
  }
}
