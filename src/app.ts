import { GameCanvas } from './GameCanvas.ts'
import { GamePhysics } from './GamePhysics.ts'
import { LevelLoader } from './LevelLoader.ts'
import { MenuManager } from './MenuManager.ts'
import { Micro } from './Micro.ts'
import { themeManager } from './ThemeManager.ts'
import { RecordStore } from './rms/RecordStore.ts'
import { TouchControls } from './TouchControls.ts'
import { ChatOverlay } from './mp/ChatOverlay.ts'
import { MpSession } from './mp/MpSession.ts'
import { museumState } from './museum/state.ts'
import { packSounds } from './audio/packSounds.ts'
import LEVELS_MRG_URL from './assets/levels.mrg?url'

type AppState = {
  loadedSpriteFlags: number
  lastOuterStepMs: number
  outerAccumulatorMs: number
  lastMenuStepMs: number
  isGoalLoopActive: boolean
  goalLoopEndMs: number
  lastGoalLoopStepMs: number
  forcedRestartMs: number
  wasInGameMenu: boolean
}

export async function startGravityDefiedApp(root: HTMLDivElement): Promise<void> {
  root.className = 'app-root'

  // Track editor test ride (editor.html embeds the game with ?editor-test): nothing it does may reach the
  // player's saved career, records or theme, so storage is switched off before any of it is opened.
  const editorTest = new URLSearchParams(window.location.search).has('editor-test') && window.parent !== window
  if (editorTest) {
    MenuManager.persistenceDisabled = true
    RecordStore.memoryOnly = true
    themeManager.persistenceDisabled = true
    packSounds.persistenceDisabled = true
  }
  /** Rider positions (file units, x then y) along the current test ride, for the editor's ghost. */
  const editorTrace: number[] = []
  let editorTraceStep = 0

  const canvasElement = document.createElement('canvas')
  canvasElement.className = 'game-canvas'
  root.replaceChildren(canvasElement)

  const micro = new Micro()
  Micro.isGameVisible = true
  const levelLoader = await LevelLoader.create(LEVELS_MRG_URL)
  const gamePhysics = new GamePhysics(levelLoader)
  const gameCanvas = await GameCanvas.create(canvasElement, micro)
  const menuManager = new MenuManager(micro)
  micro.levelLoader = levelLoader
  micro.gamePhysics = gamePhysics
  micro.gameCanvas = gameCanvas
  micro.menuManager = menuManager
  let coveredByTouch = (): number => 0
  function resize(): void {
    const rect = root.getBoundingClientRect()
    let width = Math.floor(rect.width)
    let height = Math.floor(rect.height)

    if (width <= 0 || height <= 0) {
      width = window.innerWidth
      height = window.innerHeight
    }

    if (window.visualViewport !== null) {
      width = Math.max(width, Math.floor(window.visualViewport.width))
      height = Math.max(height, Math.floor(window.visualViewport.height))
    }

    gameCanvas.resize(width, height, menuManager.getZoom())
    gameCanvas.setCoveredHeight(coveredByTouch())
    gamePhysics.setMinimalScreenWH(Math.min(gameCanvas.getWidth(), gameCanvas.getHeight()))
  }

  gameCanvas.init(gamePhysics)
  for (let i = 1; i <= 3; ++i) {
    menuManager.initPart(i)
  }
  resize()
  // LAN multiplayer (multi.md §7.12): the session must exist before initPart(5) builds the main menu.
  const mpSession = new MpSession({ micro, levelLoader, gamePhysics, gameCanvas, menuManager, restart: (showName) => restart(showName) })
  menuManager.setMultiplayerSession(mpSession)
  for (let i = 4; i <= 7; ++i) {
    menuManager.initPart(i)
  }
  gameCanvas.setMenuManager(menuManager)
  const state: AppState = {
    loadedSpriteFlags: await gameCanvas.loadSprites(menuManager.getLoadedSpriteFlags()),
    lastOuterStepMs: performance.now(),
    outerAccumulatorMs: 0,
    lastMenuStepMs: performance.now(),
    isGoalLoopActive: false,
    goalLoopEndMs: 0,
    lastGoalLoopStepMs: 0,
    forcedRestartMs: 0,
    wasInGameMenu: false,
  }
  gamePhysics.applyLoadedSpriteFlags(state.loadedSpriteFlags)
  menuManager.applyLoadedSpriteFlags(state.loadedSpriteFlags)
  gamePhysics.setMode(1)

  const touchControls = new TouchControls(root, {
    keyPressed: (keyCode) => {
      if (mpSession.isActive() && mpSession.isSpectating() && !Micro.isInGameMenu) {
        if (keyCode === 1) {
          mpSession.cycleSpectateMode(-1)
          render()
          return
        }
        if (keyCode === 6) {
          mpSession.cycleSpectateMode(1)
          render()
          return
        }
        if (keyCode === 2) {
          mpSession.cycleSpectate(-1)
          render()
          return
        }
        if (keyCode === 5) {
          mpSession.cycleSpectate(1)
          render()
          return
        }
      }
      gameCanvas.keyPressed(keyCode)
      render()
    },
    keyReleased: (keyCode) => gameCanvas.keyReleased(keyCode),
    back: () => {
      handleBack()
      render()
    },
  })
  coveredByTouch = () => touchControls.coveredHeight()

  const chatOverlay = new ChatOverlay(root, {
    getMessages: () => mpSession.getChatMessages(),
    onSend: (text) => mpSession.sendChat(text),
    onBeforeOpen: () => gameCanvas.resetInputState(),
  })
  mpSession.onChat(() => chatOverlay.renderMessages())
  canvasElement.addEventListener('pointerdown', () => chatOverlay.close())

  function render(): void {
    gameCanvas.paint(gameCanvas.getGraphics())
    touchControls.update(Micro.isInGameMenu, isBackAvailable())
    chatOverlay.setVisible(mpSession.isActive() && !Micro.isInGameMenu)
  }

  function isBackAvailable(): boolean {
    if (Micro.isInGameMenu) {
      const menu = menuManager.getCurrentMenu()
      return menu !== null && menu.getParentMenu() !== null
    }

    return gameCanvas.hasMenuButton()
  }

  function handleBack(): boolean {
    if (Micro.isInGameMenu) {
      gameCanvas.handleBackAction()
      return true
    }

    if (gameCanvas.hasMenuButton()) {
      gameCanvas.openPauseMenu()
      return true
    }

    return false
  }

  gameCanvas.setRepaintHandler(render)
  menuManager.setLevelPackChangedHandler(() => {
    restart(false)
  })
  themeManager.subscribe(() => {
    menuManager.syncThemeSettingFromManager()
    render()
  })

  function restart(var1: boolean): void {
    editorTrace.length = 0
    editorTraceStep = 0
    gamePhysics.resetSmth(true)
    micro.timeMs = 0
    micro.gameTimeMs = 0
    micro.crashRestartDeadlineMs = 0
    micro.isTimerRunning = false
    state.goalLoopEndMs = 0
    state.isGoalLoopActive = false
    state.lastGoalLoopStepMs = 0
    state.forcedRestartMs = 0
    if (var1) {
      const trackName = mpSession.isActive() ? mpSession.getRunName() : levelLoader.getName(menuManager.getCurrentLevel(), menuManager.getCurrentTrack())
      gameCanvas.scheduleGameTimerTask(trackName, 3000)
    }
    gameCanvas.resetInputState()
  }

  function sampleEditorTrace(force = false): void {
    if (!editorTest || (!force && ++editorTraceStep % 5 !== 0)) {
      return
    }
    const frame = gamePhysics.bikeParts[0].motoComponents[5]
    editorTrace.push(Math.round(frame.xF16 / 16384), Math.round(frame.yF16 / 16384))
  }

  /** Sends the editor the ride so far and how it ended; the next ride starts a new trace. */
  function postEditorTrace(outcome: 'crash' | 'finish'): void {
    if (!editorTest || editorTrace.length === 0) {
      return
    }
    sampleEditorTrace(true)
    window.parent.postMessage({ type: 'gd-editor-trace', outcome, points: editorTrace.slice(), timeMs: micro.gameTimeMs }, window.location.origin)
    editorTrace.length = 0
  }

  function openFinishedMenu(): void {
    if (mpSession.isActive()) {
      // Multiplayer writes no highscores: respawn for the next attempt instead.
      mpSession.onGoalLoopEnded()
      return
    }
    menuManager.setFinishTime(micro.gameTimeMs / 10)
    menuManager.showMenuScreen(2)
  }

  function startGoalLoop(nowMs: number): void {
    state.goalLoopEndMs = nowMs + 1000
    state.isGoalLoopActive = true
    state.lastGoalLoopStepMs = nowMs
    gameCanvas.scheduleGameTimerTask(gamePhysics.isTrackFinished ? 'Finished' : 'Wheelie!', 1000)
    packSounds.play(gamePhysics.isTrackFinished ? 'finish' : 'wheelie')
  }

  function updateSpriteMode(): void {
    const nextSpriteFlags = menuManager.getLoadedSpriteFlags()
    if (gamePhysics.getLoadedSpriteFlags() !== nextSpriteFlags) {
      void gameCanvas.loadSprites(nextSpriteFlags).then((var5) => {
        gamePhysics.applyLoadedSpriteFlags(var5)
        menuManager.applyLoadedSpriteFlags(var5)
        state.loadedSpriteFlags = var5
      })
    }
  }

  function outerStep(nowMs: number): void {
    updateSpriteMode()

    if (state.forcedRestartMs !== 0) {
      if (nowMs >= state.forcedRestartMs) {
        respawnAfterCrash()
      }
      return
    }

    for (let i = micro.numPhysicsLoops; i > 0; --i) {
      if (micro.isTimerRunning) {
        micro.gameTimeMs += 20
      }

      if (micro.timeMs === 0) {
        micro.timeMs = Date.now()
      }

      mpSession.recordInput(gamePhysics.getInputBits())
      const var5 = gamePhysics.updatePhysics()
      mpSession.afterPhysicsStep()
      sampleEditorTrace()
      if (var5 === 3 && micro.crashRestartDeadlineMs === 0) {
        postEditorTrace('crash')
        mpSession.onLocalCrash()
        packSounds.play('crash')
        micro.crashRestartDeadlineMs = Date.now() + 3000
        gameCanvas.scheduleGameTimerTask('Crashed', 3000)
        gameCanvas.repaint()
        gameCanvas.serviceRepaints()
      }

      if (micro.crashRestartDeadlineMs !== 0 && micro.crashRestartDeadlineMs < Date.now()) {
        respawnAfterCrash()
        return
      }

      if (var5 === 5) {
        postEditorTrace('crash')
        mpSession.onLocalCrash()
        if (micro.crashRestartDeadlineMs === 0) packSounds.play('crash')
        gameCanvas.scheduleGameTimerTask('Crashed', 3000)
        gameCanvas.repaint()
        gameCanvas.serviceRepaints()
        let waitMs = 1000
        if (micro.crashRestartDeadlineMs > 0) {
          waitMs = Math.min(micro.crashRestartDeadlineMs - Date.now(), 1000)
        }
        if (waitMs < 0) {
          waitMs = 0
        }
        state.forcedRestartMs = nowMs + waitMs
        return
      }

      if (var5 === 4) {
        micro.timeMs = 0
        micro.gameTimeMs = 0
      } else if (var5 === 1 || var5 === 2) {
        if (var5 === 2) {
          micro.gameTimeMs -= 10
        }

        if (mpSession.isActive() && mpSession.ridesCheckpoints()) {
          // A checkpoint: the clock restarts for the next stretch and the ride goes on.
          mpSession.onCheckpoint(micro.gameTimeMs / 10)
          micro.gameTimeMs = 0
          micro.isTimerRunning = true
          continue
        }

        mpSession.onLocalFinish(micro.gameTimeMs / 10)
        postEditorTrace('finish')
        if (mpSession.isActive() && mpSession.goesPastFinish()) {
          gameCanvas.scheduleGameTimerTask('R to restart or keep going', 4000, true)
        } else {
          startGoalLoop(nowMs)
          micro.isTimerRunning = true
          return
        }
      }

      micro.isTimerRunning = var5 !== 4
    }

    gamePhysics.syncRenderStateFromSimulation()
  }

  function respawnAfterCrash(): void {
    if (mpSession.isActive()) {
      mpSession.respawn()
    } else {
      restart(true)
    }
  }

  function goalLoopStep(nowMs: number): void {
    if (!state.isGoalLoopActive) {
      return
    }

    if (nowMs >= state.goalLoopEndMs) {
      state.isGoalLoopActive = false
      openFinishedMenu()
      return
    }

    while (nowMs - state.lastGoalLoopStepMs >= 30) {
      for (let i = micro.numPhysicsLoops; i > 0; --i) {
        if (gamePhysics.updatePhysics() === 5) {
          state.isGoalLoopActive = false
          state.goalLoopEndMs = nowMs
          openFinishedMenu()
          return
        }
      }

      gamePhysics.syncRenderStateFromSimulation()
      state.lastGoalLoopStepMs += 30
    }
  }

  function menuStep(nowMs: number): void {
    if (!Micro.isInGameMenu) {
      return
    }

    while (nowMs - state.lastMenuStepMs >= 50) {
      if (gamePhysics.isGenerateInputAI) {
        const var9 = gamePhysics.updatePhysics()
        if (var9 !== 0 && var9 !== 4) {
          gamePhysics.resetSmth(true)
        }

        gamePhysics.syncRenderStateFromSimulation()
      }

      state.lastMenuStepMs += 50
      if (!gamePhysics.isGenerateInputAI) {
        break
      }
    }
  }

  resize()
  gameCanvas.requestRepaint(0)
  restart(false)

  // Track editor test ride: the editor posts the pack to ride, and asks for a pause when its dialog closes.
  if (editorTest) {
    window.addEventListener('message', (event: MessageEvent) => {
      if (event.origin !== window.location.origin || event.source !== window.parent) {
        return
      }
      const data = event.data as { type?: unknown; pack?: unknown; league?: unknown; track?: unknown; perspective?: unknown }
      if (data.type === 'gd-editor-pause') {
        if (!Micro.isInGameMenu && gameCanvas.hasMenuButton()) {
          gameCanvas.openPauseMenu()
          render()
        }
        return
      }
      if (data.type !== 'gd-editor-test' || !(data.pack instanceof ArrayBuffer)) {
        return
      }
      const error = menuManager.startEditorTest(
        data.pack,
        typeof data.league === 'number' ? data.league : 0,
        typeof data.track === 'number' ? data.track : 0,
        typeof data.perspective === 'boolean' ? data.perspective : undefined,
      )
      window.parent.postMessage({ type: 'gd-editor-test-result', error }, window.location.origin)
      canvasElement.focus()
      render()
    })
  } else {
    // Restore the previously active career pack (and last level/track) from localStorage.
    const careerSave = MenuManager.loadCareerSave()
    if (careerSave !== null) {
      await menuManager.restoreCareerFromSave(careerSave)
      restart(false)
    }
  }

  menuManager.showMenuScreen(0)
  if (editorTest) {
    window.parent.postMessage({ type: 'gd-editor-ready' }, window.location.origin)
  }

  let riddenBytes: Uint8Array | null = null
  function updateSounds(): void {
    // A multiplayer server swaps its pack in and out behind the menus.
    const bytes = levelLoader.getPackBytes()
    if (bytes !== riddenBytes) {
      riddenBytes = bytes
      packSounds.setRiddenPack(LevelLoader.hashPack(bytes))
    }
    // The museum has its own jukebox.
    packSounds.setMenuOpen(Micro.isInGameMenu && !museumState.open)
  }

  function loop(now: number): void {
    mpSession.update(now)
    updateSounds()
    if (menuManager.getZoom() !== gameCanvas.getZoom()) {
      resize()
    }

    if (Micro.isInGameMenu && !state.wasInGameMenu) {
      state.lastMenuStepMs = now
    }

    if (Micro.isInGameMenu && !state.wasInGameMenu && menuManager.isOpeningPauseMenu) {
      menuManager.showMenuScreen(1)
    }

    if (Micro.isInGameMenu) {
      menuStep(now)
      render()
      state.wasInGameMenu = true
      requestAnimationFrame(loop)
      return
    }

    if (state.wasInGameMenu) {
      state.lastOuterStepMs = now
      state.outerAccumulatorMs = 0
    }

    state.wasInGameMenu = false
    if (menuManager.consumeRestartRequested()) {
      restart(true)
    }

    if (mpSession.isActive() && !mpSession.shouldStepPhysics()) {
      // Countdown or results: the server clock runs, the local bike waits.
      state.lastOuterStepMs = now
      state.outerAccumulatorMs = 0
      gamePhysics.syncRenderStateFromSimulation()
      render()
      requestAnimationFrame(loop)
      return
    }

    if (state.isGoalLoopActive) {
      goalLoopStep(now)
      mpSession.afterPhysics(now)
      render()
      requestAnimationFrame(loop)
      return
    }

    state.outerAccumulatorMs += now - state.lastOuterStepMs
    state.lastOuterStepMs = now

    while (state.outerAccumulatorMs >= 30) {
      outerStep(now)
      state.outerAccumulatorMs -= 30
      if (Micro.isInGameMenu || state.isGoalLoopActive) {
        break
      }
    }

    mpSession.afterPhysics(now)

    if (menuManager.consumeRestartRequested()) {
      restart(true)
    }

    render()
    requestAnimationFrame(loop)
  }

  const handleResize = (): void => {
    resize()
    render()
  }

  const resizeObserver = new ResizeObserver(() => {
    handleResize()
  })
  resizeObserver.observe(root)

  window.addEventListener('resize', handleResize)
  window.visualViewport?.addEventListener('resize', handleResize)

  window.addEventListener('keydown', (event) => {
    if (museumState.open || chatOverlay.isOpen() || chatOverlay.containsTarget(event.target)) {
      return
    }

    if (Micro.isInGameMenu && menuManager.isTextEntryActive() && !event.ctrlKey && !event.metaKey && !event.altKey && menuManager.processTextKey(event.key)) {
      event.preventDefault()
      render()
      return
    }

    if (!Micro.isInGameMenu && !event.ctrlKey && !event.metaKey && !event.altKey && !event.repeat && (event.code === 'KeyR' || event.key.toLowerCase() === 'r')) {
      event.preventDefault()
      if (mpSession.isActive()) {
        mpSession.retryNow()
      } else {
        restart(true)
      }
      render()
      return
    }

    if (mpSession.isActive() && !Micro.isInGameMenu) {
      if (!event.ctrlKey && !event.metaKey && !event.altKey && !event.repeat && (event.code === 'KeyT' || event.key.toLowerCase() === 't' || event.code === 'Enter' || event.code === 'NumpadEnter')) {
        event.preventDefault()
        gameCanvas.resetInputState()
        chatOverlay.open()
        return
      }
      if (event.code === 'Backspace') {
        event.preventDefault()
        mpSession.retryNow()
        render()
        return
      }
      if (mpSession.isSpectating() && !event.repeat && (event.code === 'ArrowLeft' || event.code === 'ArrowRight')) {
        event.preventDefault()
        mpSession.cycleSpectate(event.code === 'ArrowLeft' ? -1 : 1)
        render()
        return
      }
      if (mpSession.isSpectating() && !event.repeat && (event.code === 'ArrowUp' || event.code === 'ArrowDown')) {
        event.preventDefault()
        mpSession.cycleSpectateMode(event.code === 'ArrowUp' ? -1 : 1)
        render()
        return
      }
    }

    let handled = false
    const keyCode = browserKeyCodeToGameKeyCode(event.code)

    if (event.code === 'Escape') {
      handled = handleBack()
    }

    if (keyCode !== null) {
      gameCanvas.keyPressed(keyCode)
      handled = true
    }

    if (handled) {
      event.preventDefault()
      render()
    }
  })

  window.addEventListener('keyup', (event) => {
    if (museumState.open || chatOverlay.isOpen() || chatOverlay.containsTarget(event.target)) {
      return
    }
    const keyCode = browserKeyCodeToGameKeyCode(event.code)
    if (keyCode !== null) {
      gameCanvas.keyReleased(keyCode)
      event.preventDefault()
    }
  })

  window.addEventListener('pagehide', () => {
    mpSession.leave('unload')
    menuManager.persistState()
  })

  requestAnimationFrame(loop)
}

function browserKeyCodeToGameKeyCode(code: string): number | null {
  switch (code) {
    case 'ArrowUp':
      return 1
    case 'ArrowLeft':
      return 2
    case 'ArrowRight':
      return 5
    case 'ArrowDown':
      return 6
    case 'Space':
    case 'Enter':
    case 'NumpadEnter':
      return 8
    case 'Digit0':
      return 48
    case 'Digit1':
      return 49
    case 'Digit2':
      return 50
    case 'Digit3':
      return 51
    case 'Digit4':
      return 52
    case 'Digit5':
      return 53
    case 'Digit6':
      return 54
    case 'Digit7':
      return 55
    case 'Digit8':
      return 56
    case 'Digit9':
      return 57
    default:
      return null
  }
}
