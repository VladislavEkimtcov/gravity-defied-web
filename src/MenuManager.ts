import { GameCanvas } from './GameCanvas.ts'
import { GameMenu } from './GameMenu.ts'
import type { IGameMenuElement } from './IGameMenuElement.ts'
import type { IMenuManager } from './IMenuManager.ts'
import { LevelLoader } from './LevelLoader.ts'
import { Micro } from './Micro.ts'
import { RecordManager } from './RecordManager.ts'
import { downloadSource, loadSharingView, type SharingView } from './Sharing.ts'
import { SettingsStringRender, type TrackBadge } from './SettingsStringRender.ts'
import { TextRender } from './TextRender.ts'
import { ThemeManager, themeManager } from './ThemeManager.ts'
import { TimerOrMotoPartOrMenuElem } from './TimerOrMotoPartOrMenuElem.ts'
import { Font } from './lcdui/Font.ts'
import { FontStorage } from './lcdui/FontStorage.ts'
import { Graphics } from './lcdui/Graphics.ts'
import { Image } from './lcdui/Image.ts'
import { RecordStore } from './rms/RecordStore.ts'
import { Time } from './utils/Time.ts'
import type { MpSession } from './mp/MpSession.ts'
import { MultiplayerMenus } from './mp/MultiplayerMenus.ts'
import { TextEntryMenu } from './mp/TextEntryMenu.ts'
import ALT_CAREER_MRG_URL from './assets/alt-career.mrg?url'
import LEVELS_MRG_URL from './assets/levels.mrg?url'
import { packSounds } from './audio/packSounds.ts'
import { fetchExhibitPack, fileUrl, loadCatalog } from './museum/catalog.ts'
import type { CartridgeMuseum, MuseumMode } from './museum/Museum.ts'
import type { Exhibit } from './museum/catalog.ts'
import RASTER_URL from './assets/raster.png?url'

/** Persisted career session (separate from the 19-byte RecordStore state buffer). */
export type CareerSave = {
  /** 'original' | 'alt100' | 'custom:<fnv32hex>' */
  packId: string
  /** Last level (difficulty) index played, 0–2. */
  resumeLevel: number
  /** Last track index played within that level. */
  resumeTrack: number
}

/** Single-player selection captured when entering multiplayer and restored on leave. */
export type SpState = {
  packBytes: Uint8Array
  packHash: string
  level: number
  track: number
  league: number
}

type OpenFilePickerFn = (options?: {
  multiple?: boolean
  types?: Array<{ description?: string; accept: Record<string, string[]> }>
}) => Promise<FileSystemFileHandle[]>

export class MenuManager implements IMenuManager {
  private static readonly CAREER_SAVE_KEY = 'gravity_defied_career'
  /** Set for a track editor test ride (editor.html): the test pack must not replace the player's saved career or settings. */
  static persistenceDisabled = false
  private readonly persistedStateBuffer = new Int8Array(19)
  private readonly micro: Micro
  private recordManager: RecordManager | null = null
  private gameMenuMain: GameMenu | null = null
  private gameMenuPlay: GameMenu | null = null
  private gameMenuOptions: GameMenu | null = null
  private gameMenuAbout: GameMenu | null = null
  private gameMenuSharing: GameMenu | null = null
  private downloadSourceAction: SettingsStringRender | null = null
  private sharingView: SharingView | null = null
  private gameMenuHelp: GameMenu | null = null
  private gameMenuConfirmClear: GameMenu | null = null
  private gameMenuConfirmReset: GameMenu | null = null
  private gameMenuFinished: GameMenu | null = null
  private gameMenuIngame: GameMenu | null = null
  private taskPlayMenu: TimerOrMotoPartOrMenuElem | null = null
  private taskOptions: TimerOrMotoPartOrMenuElem | null = null
  private taskHelp: TimerOrMotoPartOrMenuElem | null = null
  private settingStringLevel: SettingsStringRender | null = null
  private gameMenuStringLevel: GameMenu | null = null
  private settingsStringTrack: SettingsStringRender | null = null
  private trackSelectionMenu: GameMenu | null = null
  private settingsStringLeague: SettingsStringRender | null = null
  private gameMenuLeague: GameMenu | null = null
  private gameMenuHighscore: GameMenu | null = null
  private gameTimerTaskHighscore: TimerOrMotoPartOrMenuElem | null = null
  private taskStart: SettingsStringRender | null = null
  private perspectiveSetting: SettingsStringRender | null = null
  private shadowsSetting: SettingsStringRender | null = null
  private driverSpriteSetting: SettingsStringRender | null = null
  private bikeSpriteSetting: SettingsStringRender | null = null
  private inputSetting: SettingsStringRender | null = null
  private lookAheadSetting: SettingsStringRender | null = null
  private zoomSetting: SettingsStringRender | null = null
  private darkModeSetting: SettingsStringRender | null = null
  private packSoundsSetting: SettingsStringRender | null = null
  private loadLevelsPlayItem: TimerOrMotoPartOrMenuElem | null = null
  private loadLevelsOptionsItem: TimerOrMotoPartOrMenuElem | null = null
  private gameMenuLevelLoader: GameMenu | null = null
  private loadDiskFileAction: SettingsStringRender | null = null
  private reloadDiskFileAction: SettingsStringRender | null = null
  private loadOriginalCareerAction: SettingsStringRender | null = null
  private loadAltCareerAction: SettingsStringRender | null = null
  private museumAction: SettingsStringRender | null = null
  private museum: CartridgeMuseum | null = null
  private museumMode: MuseumMode = 'ride'
  /** The museum exhibit in the game (`<id>` or `<id>:restored`), or null for any other pack. */
  private activeMuseumId: string | null = null
  private activePackLabel = 'Original'
  private loadedFileHandle: FileSystemFileHandle | null = null
  private fileInputElement: HTMLInputElement | null = null
  private onLevelPackChanged: (() => void) | null = null
  private clearHighscoreSetting: TimerOrMotoPartOrMenuElem | null = null
  private fullResetItem: TimerOrMotoPartOrMenuElem | null = null
  private confirmYes: SettingsStringRender | null = null
  private confirmNo: SettingsStringRender | null = null
  private taskAbout: TimerOrMotoPartOrMenuElem | null = null
  private taskSharing: TimerOrMotoPartOrMenuElem | null = null
  private objectiveMenu: GameMenu | null = null
  private objectiveItem: TimerOrMotoPartOrMenuElem | null = null
  private keysMenu: GameMenu | null = null
  private keysItem: TimerOrMotoPartOrMenuElem | null = null
  private unlockingMenu: GameMenu | null = null
  private unlockingItem: TimerOrMotoPartOrMenuElem | null = null
  private gameMenuOptionsHighscoreDescription: GameMenu | null = null
  private taskHighscore: TimerOrMotoPartOrMenuElem | null = null
  private gameMenuOptions2: GameMenu | null = null
  private optionsHelpItem: TimerOrMotoPartOrMenuElem | null = null
  private gameMenuEnterName: GameMenu | null = null
  private settingStringBack: SettingsStringRender | null = null
  private settingStringPlayMenu: SettingsStringRender | null = null
  private settingStringContinue: SettingsStringRender | null = null
  private settingStringGoToMain: SettingsStringRender | null = null
  private settingStringExitGame: SettingsStringRender | null = null
  private restartTrackAction: SettingsStringRender | null = null
  private fixTrackAction: SettingsStringRender | null = null
  private nextTrackAction: SettingsStringRender | null = null
  private finishOkAction: SettingsStringRender | null = null
  private finishNameAction: SettingsStringRender | null = null
  private lastFinishTime = -1
  private lastFinishSeconds = -1
  private lastFinishCentiseconds = -1
  private lastFinishTimeString = ''
  private playerNameBytes: Uint8Array<ArrayBufferLike> = new Uint8Array([65, 65, 65])
  private readonly unlockedTracksByLevel = new Int8Array(4)
  private readonly defaultInputString: Uint8Array<ArrayBufferLike> = new Uint8Array([65, 65, 65])
  private availableLeagues = 0
  private maxAvailableLevel = 0
  private readonly selectedTrackByLevel = [0, 0, 0]
  private levelNames: string[][] = []
  private leagueNames = new Array<string>(3)
  private leagueNamesAll4: string[] = []
  private recordStore: RecordStore | null = null
  private recordStoreRecordId = -1
  private isRecordStoreOpened = false
  private rasterImage: Image | null = null
  private textRenderCodeBrewLink: TextRender | null = null
  private resumeLevelIndex = 0
  private resumeTrackIndex = 0
  private completedLastTrack = false
  private restartRequested = false
  private readonly levelDifficultyNames = ['Easy', 'Medium', 'Pro']
  private finishMenuOpenedAt = 0
  private isDisablePerspective = 0
  private isDisabledShadows = 0
  private isDisabledDriverSprite = 0
  private isDisabledBikeSprite = 0
  private inputMode = 0
  private isDisableLookAhead = 0
  private zoomIndex = 0
  private selectedTrackIndex = 0
  private selectedLevelIndex = 0
  private selectedLeagueIndex = 0
  private uiOverlayMode = 0
  private reservedSetting15 = 0
  private toggleOptionNames: string[] = []
  private inputModeNames: string[] = []
  private readonly zoomNames = ['1x', '2x', '3x', '4x']
  private readonly spacerTextRender: TextRender
  private mpSession: MpSession | null = null
  private multiplayerMenus: MultiplayerMenus | null = null

  currentGameMenu: GameMenu | null = null
  highscoreLeagueIndex = 0
  isOpeningPauseMenu = false

  constructor(var1: Micro) {
    this.micro = var1
    this.spacerTextRender = new TextRender('', var1)
  }

  initPart(var1: number): void {
    let var4 = 0
    switch (var1) {
      case 1:
        this.playerNameBytes = this.defaultInputString
        this.toggleOptionNames = ['On', 'Off']
        this.inputModeNames = ['Keyset 1', 'Keyset 2', 'Keyset 3']
        this.recordManager = new RecordManager()
        this.lastFinishTime = -1
        this.lastFinishSeconds = -1
        this.lastFinishCentiseconds = -1
        this.lastFinishTimeString = ''
        this.isRecordStoreOpened = false
        for (let var11 = 0; var11 < 19; ++var11) {
          this.persistedStateBuffer[var11] = -127
        }
        try {
          this.recordStore = RecordStore.openRecordStore('GWTRStates', true)
          this.isRecordStoreOpened = true
        } catch {
          this.isRecordStoreOpened = false
        }
        return
      case 2: {
        this.recordStoreRecordId = -1

        if (this.recordStore === null) {
          return
        }

        let records
        try {
          records = this.recordStore.enumerateRecords(null, null, false)
        } catch {
          return
        }

        if (records.numRecords() > 0) {
          try {
            const var3 = records.nextRecord()
            records.reset()
            this.recordStoreRecordId = records.nextRecordId()
            if (var3.length <= 19) {
              for (let i = 0; i < var3.length; ++i) {
                this.persistedStateBuffer[i] = var3[i]
              }
            }
          } catch {
            return
          }

          records.destroy()
        }

        const var3 = this.readStoredNameBytes(16, -1)
        if (var3.length !== 0 && var3[0] !== -1) {
          for (var4 = 0; var4 < 3; ++var4) {
            this.playerNameBytes[var4] = var3[var4]
          }
        }

        this.availableLeagues = 3
        this.maxAvailableLevel = 2
        if (this.micro.levelLoader !== null) {
          this.unlockedTracksByLevel[0] = Math.max(0, this.micro.levelLoader.levelNames[0].length - 1)
          this.unlockedTracksByLevel[1] = Math.max(0, this.micro.levelLoader.levelNames[1].length - 1)
          this.unlockedTracksByLevel[2] = Math.max(0, this.micro.levelLoader.levelNames[2].length - 1)
        } else {
          this.unlockedTracksByLevel[0] = 0
          this.unlockedTracksByLevel[1] = 0
          this.unlockedTracksByLevel[2] = 0
        }
        return
      }
      case 3: {
        this.isDisablePerspective = this.readStoredValue(0, this.isDisablePerspective)
        this.isDisabledShadows = this.readStoredValue(1, this.isDisabledShadows)
        this.isDisabledDriverSprite = this.readStoredValue(2, this.isDisabledDriverSprite)
        this.isDisabledBikeSprite = this.readStoredValue(3, this.isDisabledBikeSprite)
        this.inputMode = this.readStoredValue(14, this.inputMode)
        this.isDisableLookAhead = this.readStoredValue(4, this.isDisableLookAhead)
        this.zoomIndex = this.readStoredValue(13, this.zoomIndex)
        this.selectedTrackIndex = this.readStoredValue(11, this.selectedTrackIndex)
        this.selectedLevelIndex = this.readStoredValue(10, this.selectedLevelIndex)
        this.selectedLeagueIndex = this.readStoredValue(12, this.selectedLeagueIndex)
        this.reservedSetting15 = this.readStoredValue(15, this.reservedSetting15)

        if (this.selectedLevelIndex < 0 || this.selectedLevelIndex > 2) {
          this.selectedLevelIndex = 0
        }
        const levelTrackCount = this.micro.levelLoader?.getTrackCount(this.selectedLevelIndex) ?? 0
        if (this.selectedTrackIndex < 0 || (levelTrackCount > 0 && this.selectedTrackIndex >= levelTrackCount)) {
          this.selectedTrackIndex = 0
        }
        if (this.selectedLeagueIndex < 0 || this.selectedLeagueIndex > 3) {
          this.selectedLeagueIndex = 0
        }
        this.resumeLevelIndex = this.selectedLevelIndex
        this.resumeTrackIndex = this.selectedTrackIndex

        this.availableLeagues = 3
        this.maxAvailableLevel = 2
        if (this.micro.levelLoader !== null) {
          for (var4 = 0; var4 < 3; ++var4) {
            this.unlockedTracksByLevel[var4] = Math.max(0, this.micro.levelLoader.levelNames[var4].length - 1)
          }
        }

        try {
          this.selectedTrackByLevel[this.selectedLevelIndex] = this.selectedTrackIndex
        } catch {
          this.selectedLevelIndex = 0
          this.selectedTrackIndex = 0
          this.selectedTrackByLevel[this.selectedLevelIndex] = this.selectedTrackIndex
        }

        LevelLoader.isEnabledPerspective = this.isDisablePerspective === 0
        LevelLoader.isEnabledShadows = this.isDisabledShadows === 0
        if (this.micro.gamePhysics !== null) {
          this.micro.gamePhysics.setEnableLookAhead(this.isDisableLookAhead === 0)
        }
        if (this.micro.gameCanvas !== null) {
          this.micro.gameCanvas.setInputMode(this.inputMode)
          this.micro.gameCanvas.setUiOverlayEnabled(this.uiOverlayMode === 0)
        }
        this.leagueNamesAll4 = ['100cc', '175cc', '220cc', '325cc']
        this.levelNames = this.micro.levelLoader?.levelNames ?? []
        this.leagueNames = this.leagueNamesAll4

        this.highscoreLeagueIndex = this.selectedLeagueIndex
        return
      }
      case 4: {
        this.gameMenuMain = new GameMenu('Main', this.micro, null)
        this.gameMenuPlay = new GameMenu('Play', this.micro, this.gameMenuMain)
        this.gameMenuOptions = new GameMenu('Options', this.micro, this.gameMenuMain)
        this.gameMenuAbout = new GameMenu('About', this.micro, this.gameMenuMain)
        this.gameMenuSharing = new GameMenu('Sharing', this.micro, this.gameMenuMain)
        this.gameMenuHelp = new GameMenu('Help', this.micro, this.gameMenuMain)
        this.settingStringBack = new SettingsStringRender('Back', 0, this, [], false, this.micro, this.gameMenuMain, true)
        this.settingStringGoToMain = new SettingsStringRender('Go to Main', 0, this, [], false, this.micro, this.gameMenuMain, true)
        this.settingStringContinue = new SettingsStringRender('Continue', 0, this, [], false, this.micro, this.gameMenuMain, true)
        this.settingStringPlayMenu = new SettingsStringRender('Play Menu', 0, this, [], false, this.micro, this.gameMenuMain, true)

        const boldSmallFont = FontStorage.getFont(Font.STYLE_BOLD, Font.SIZE_SMALL)
        if ((this.gameMenuAbout?.xPos ?? 0) + boldSmallFont.stringWidth('http://www.codebrew.se/') >= this.getCanvasWidth()) {
          this.textRenderCodeBrewLink = new TextRender('www.codebrew.se', this.micro)
        } else {
          this.textRenderCodeBrewLink = new TextRender('http://www.codebrew.se/', this.micro)
        }

        this.textRenderCodeBrewLink.setFont(boldSmallFont)
        this.gameMenuHighscore = new GameMenu('Highscore', this.micro, this.gameMenuPlay)
        this.gameMenuFinished = new GameMenu('Finished!', this.micro, this.gameMenuPlay)
        return
      }
      case 5:
        this.gameMenuIngame = new GameMenu('Ingame', this.micro, this.gameMenuPlay)
        this.gameMenuEnterName = new GameMenu('Enter Name', this.micro, this.gameMenuFinished, this.playerNameBytes)
        this.gameMenuConfirmClear = new GameMenu('Confirm Clear', this.micro, this.gameMenuOptions)
        this.gameMenuConfirmReset = new GameMenu('Confirm Reset', this.micro, this.gameMenuConfirmClear)
        this.taskPlayMenu = new TimerOrMotoPartOrMenuElem('Singleplayer', this.gameMenuPlay, this)
        this.taskOptions = new TimerOrMotoPartOrMenuElem('Options', this.gameMenuOptions, this)
        this.taskHelp = new TimerOrMotoPartOrMenuElem('Help', this.gameMenuHelp, this)
        this.taskAbout = new TimerOrMotoPartOrMenuElem('About', this.gameMenuAbout, this)
        this.taskSharing = new TimerOrMotoPartOrMenuElem('Sharing', this.gameMenuSharing, this)
        this.downloadSourceAction = new SettingsStringRender('Download source>', 0, this, [], false, this.micro, this.gameMenuSharing, true)
        this.settingStringExitGame = new SettingsStringRender('Exit Game', 0, this, [], false, this.micro, this.gameMenuMain, true)
        this.gameMenuMain?.addMenuElement(this.taskPlayMenu)
        if (this.mpSession !== null && this.gameMenuMain !== null) {
          this.multiplayerMenus = new MultiplayerMenus(this.micro, this, this.gameMenuMain, this.mpSession, this.mpSession.agent, () => this.gameMenuLevelLoader)
          this.gameMenuMain.addMenuElement(this.multiplayerMenus.getMainMenuEntry())
        }
        this.gameMenuMain?.addMenuElement(this.taskOptions)
        this.gameMenuMain?.addMenuElement(this.taskHelp)
        this.gameMenuMain?.addMenuElement(this.taskAbout)
        this.gameMenuMain?.addMenuElement(this.taskSharing)
        this.gameMenuMain?.addMenuElement(this.settingStringExitGame)
        this.settingStringLevel = new SettingsStringRender('Level', this.selectedLevelIndex, this, this.levelDifficultyNames, false, this.micro, this.gameMenuPlay, false)
        this.settingsStringTrack = new SettingsStringRender('Track', this.selectedTrackByLevel[this.selectedLevelIndex], this, this.levelNames[this.selectedLevelIndex], false, this.micro, this.gameMenuPlay, false)
        this.settingsStringLeague = new SettingsStringRender('League', this.selectedLeagueIndex, this, this.leagueNames, false, this.micro, this.gameMenuPlay, false)

        try {
          this.settingsStringTrack.setAvailableOptions(this.unlockedTracksByLevel[this.selectedLevelIndex])
        } catch {
          this.settingsStringTrack.setAvailableOptions(0)
        }

        this.settingStringLevel.setAvailableOptions(this.maxAvailableLevel)
        this.settingsStringLeague.setAvailableOptions(this.availableLeagues)
        this.refreshTrackBadges()
        this.gameTimerTaskHighscore = new TimerOrMotoPartOrMenuElem('Highscore', this.gameMenuHighscore, this)
        this.gameMenuHighscore?.addMenuElement(this.settingStringBack!)
        this.gameMenuLevelLoader = new GameMenu('Load levels', this.micro, this.gameMenuPlay)
        this.loadLevelsPlayItem = new TimerOrMotoPartOrMenuElem('Load levels', this.gameMenuLevelLoader, this)
        this.loadLevelsOptionsItem = new TimerOrMotoPartOrMenuElem('Load levels', this.gameMenuLevelLoader, this)
        this.loadDiskFileAction = new SettingsStringRender('Load .mrg file>', 0, this, [], false, this.micro, this.gameMenuLevelLoader, true)
        this.reloadDiskFileAction = new SettingsStringRender('Reload file>', 0, this, [], false, this.micro, this.gameMenuLevelLoader, true)
        this.loadOriginalCareerAction = new SettingsStringRender('Original Career>', 0, this, [], false, this.micro, this.gameMenuLevelLoader, true)
        this.loadAltCareerAction = new SettingsStringRender('100% Pro Career>', 0, this, [], false, this.micro, this.gameMenuLevelLoader, true)
        this.museumAction = new SettingsStringRender('Cartridge Museum>', 0, this, [], false, this.micro, this.gameMenuLevelLoader, true)
        this.rebuildLevelLoaderMenu()
        this.taskStart = new SettingsStringRender('Start>', 0, this, [], false, this.micro, this.gameMenuMain, true)
        this.gameMenuPlay?.addMenuElement(this.taskStart)
        this.gameMenuPlay?.addMenuElement(this.settingStringLevel)
        this.gameMenuPlay?.addMenuElement(this.settingsStringTrack)
        this.gameMenuPlay?.addMenuElement(this.settingsStringLeague)
        this.gameMenuPlay?.addMenuElement(this.gameTimerTaskHighscore)
        this.gameMenuPlay?.addMenuElement(this.loadLevelsPlayItem)
        this.gameMenuPlay?.addMenuElement(this.settingStringGoToMain!)

        this.perspectiveSetting = new SettingsStringRender('Perspective', this.isDisablePerspective, this, this.toggleOptionNames, true, this.micro, this.gameMenuOptions, false)
        this.shadowsSetting = new SettingsStringRender('Shadows', this.isDisabledShadows, this, this.toggleOptionNames, true, this.micro, this.gameMenuOptions, false)
        this.driverSpriteSetting = new SettingsStringRender('Driver sprite', this.isDisabledDriverSprite, this, this.toggleOptionNames, true, this.micro, this.gameMenuOptions, false)
        this.bikeSpriteSetting = new SettingsStringRender('Bike sprite', this.isDisabledBikeSprite, this, this.toggleOptionNames, true, this.micro, this.gameMenuOptions, false)
        this.inputSetting = new SettingsStringRender('Input', this.inputMode, this, this.inputModeNames, false, this.micro, this.gameMenuOptions, false)
        this.lookAheadSetting = new SettingsStringRender('Look ahead', this.isDisableLookAhead, this, this.toggleOptionNames, true, this.micro, this.gameMenuOptions, false)
        this.zoomSetting = new SettingsStringRender('Zoom', this.zoomIndex, this, this.zoomNames, false, this.micro, this.gameMenuOptions, false)
        this.darkModeSetting = new SettingsStringRender('Dark mode', themeManager.getModeIndex(), this, ThemeManager.LABELS, false, this.micro, this.gameMenuOptions, false)
        this.packSoundsSetting = new SettingsStringRender('Pack sounds', packSounds.enabled ? 0 : 1, this, this.toggleOptionNames, true, this.micro, this.gameMenuOptions, false)
        this.clearHighscoreSetting = new TimerOrMotoPartOrMenuElem('Clear highscore', this.gameMenuConfirmClear, this)
        return
      case 6:
        this.gameMenuOptions?.addMenuElement(this.perspectiveSetting!)
        this.gameMenuOptions?.addMenuElement(this.shadowsSetting!)
        this.gameMenuOptions?.addMenuElement(this.driverSpriteSetting!)
        this.gameMenuOptions?.addMenuElement(this.bikeSpriteSetting!)
        this.gameMenuOptions?.addMenuElement(this.inputSetting!)
        this.gameMenuOptions?.addMenuElement(this.lookAheadSetting!)
        this.gameMenuOptions?.addMenuElement(this.zoomSetting!)
        this.gameMenuOptions?.addMenuElement(this.darkModeSetting!)
        this.gameMenuOptions?.addMenuElement(this.packSoundsSetting!)
        this.gameMenuOptions?.addMenuElement(this.loadLevelsOptionsItem!)
        this.gameMenuOptions?.addMenuElement(this.clearHighscoreSetting!)
        this.gameMenuOptions?.addMenuElement(this.settingStringBack!)
        this.confirmNo = new SettingsStringRender('No', 0, this, [], false, this.micro, this.gameMenuMain, true)
        this.confirmYes = new SettingsStringRender('Yes', 0, this, [], false, this.micro, this.gameMenuMain, true)
        this.fullResetItem = new TimerOrMotoPartOrMenuElem('Full Reset', this.gameMenuConfirmReset, this)
        this.addTextRender(this.gameMenuConfirmClear!, 'Clearing the highscores can not be undone. It will remove all the registered times and medals in the active career.')
        this.addTextRender(this.gameMenuConfirmClear!, 'Would you like to clear the highscores?')
        this.gameMenuConfirmClear?.addMenuElement(this.confirmNo)
        this.gameMenuConfirmClear?.addMenuElement(this.confirmYes)
        this.gameMenuConfirmClear?.addMenuElement(this.fullResetItem)
        this.addTextRender(this.gameMenuConfirmReset!, 'A full reset can not be undone. It will clear all highscores, medals and settings back to default.')
        this.addTextRender(this.gameMenuConfirmReset!, 'Would you like to do a full reset?')
        this.gameMenuConfirmReset?.addMenuElement(this.confirmNo)
        this.gameMenuConfirmReset?.addMenuElement(this.confirmYes)
        this.objectiveMenu = new GameMenu('Objective', this.micro, this.gameMenuHelp)
        this.objectiveItem = new TimerOrMotoPartOrMenuElem('Objective', this.objectiveMenu, this)
        this.addTextRender(this.objectiveMenu, "Race to the finish line as fast as you can without crashing. By leaning forward and backward you can adjust the rotation of your bike. By landing on both wheels after jumping, your bike won't crash as easily. Beware, the levels tend to get harder and harder...")
        this.objectiveMenu.addMenuElement(this.settingStringBack!)
        this.gameMenuHelp?.addMenuElement(this.objectiveItem)
        this.keysMenu = new GameMenu('Keys', this.micro, this.gameMenuHelp)
        this.keysItem = new TimerOrMotoPartOrMenuElem('Keys', this.keysMenu, this)
        this.addTextRender(this.keysMenu, `- ${this.inputModeNames[0]} -`)
        this.addTextRender(this.keysMenu, 'UP accelerates, DOWN brakes, RIGHT leans forward and LEFT leans backward. 1 accelerates and leans backward. 3 accelerates and leans forward. 7 brakes and leans backward. 9 brakes and leans forward.')
        this.keysMenu.addMenuElement(this.spacerTextRender)
        this.addTextRender(this.keysMenu, `- ${this.inputModeNames[1]} -`)
        this.addTextRender(this.keysMenu, '1 accelerates, 4 brakes, 6 leans forward and 5 leans backward.')
        this.keysMenu.addMenuElement(this.spacerTextRender)
        this.addTextRender(this.keysMenu, `- ${this.inputModeNames[2]} -`)
        this.addTextRender(this.keysMenu, '3 accelerates, 6 brakes, 5 leans forward and 4 leans backward.')
        this.keysMenu.addMenuElement(this.settingStringBack!)
        this.gameMenuHelp?.addMenuElement(this.keysItem)
        this.unlockingMenu = new GameMenu('Tracks & Medals', this.micro, this.gameMenuHelp)
        this.unlockingItem = new TimerOrMotoPartOrMenuElem('Tracks & Medals', this.unlockingMenu, this)
        this.addTextRender(this.unlockingMenu, 'All levels, tracks and bikes are open to ride from the start. Incomplete tracks show a ? mark. Finish a track to earn and display your top medal (Gold, Silver or Bronze).')
        this.unlockingMenu.addMenuElement(this.settingStringBack!)
        this.gameMenuHelp?.addMenuElement(this.unlockingItem)
        this.gameMenuOptionsHighscoreDescription = new GameMenu('Highscore', this.micro, this.gameMenuHelp)
        this.taskHighscore = new TimerOrMotoPartOrMenuElem('Highscore', this.gameMenuOptionsHighscoreDescription, this)
        this.addTextRender(this.gameMenuOptionsHighscoreDescription, 'The three best times on every track are saved for each league. When beating a time on a track you will be asked to enter your name. The highscores can be viewed from the Singleplayer menu. By pressing left and right in the highscore view you can view the highscore for a specific league. The highscore can be cleared from the options menu.')
        this.gameMenuOptionsHighscoreDescription.addMenuElement(this.settingStringBack!)
        this.gameMenuHelp?.addMenuElement(this.taskHighscore)
        {
          const mpHelp = new GameMenu('Multiplayer', this.micro, this.gameMenuHelp)
          this.addTextRender(mpHelp, 'Group time attack on your local network. Every track has a time limit (2:00 by default). Retry as often as you like until it runs out: the fastest finish wins, and if nobody finishes, the rider who got furthest wins. Results show for 10 seconds, then the next track starts in career order.')
          mpHelp.addMenuElement(this.spacerTextRender)
          this.addTextRender(mpHelp, 'Other riders are tinted ghosts; there are no collisions. R, Backspace or Retry restarts your run, and pausing voids it. Hosting can add bots.')
          mpHelp.addMenuElement(this.spacerTextRender)
          this.addTextRender(mpHelp, 'LAN play needs the desktop launcher (run.sh / run.ps1) on one machine. Others can open the address in Main > Sharing to play in their browser, or run their own launcher to host. It does not work on the static web build.')
          mpHelp.addMenuElement(this.settingStringBack!)
          this.gameMenuHelp?.addMenuElement(new TimerOrMotoPartOrMenuElem('Multiplayer', mpHelp, this))
        }
        return
      case 7:
        this.gameMenuOptions2 = new GameMenu('Options', this.micro, this.gameMenuHelp)
        this.optionsHelpItem = new TimerOrMotoPartOrMenuElem('Options', this.gameMenuOptions2, this)
        this.addTextRender(this.gameMenuOptions2, 'Perspective: On/Off')
        this.addTextRender(this.gameMenuOptions2, 'Default: <On>. Turns on and off the perspective view of the tracks.')
        this.gameMenuOptions2.addMenuElement(this.spacerTextRender)
        this.addTextRender(this.gameMenuOptions2, 'Shadows: On/Off')
        this.addTextRender(this.gameMenuOptions2, 'Default: <On>. Turns on and off the shadows.')
        this.gameMenuOptions2.addMenuElement(this.spacerTextRender)
        this.addTextRender(this.gameMenuOptions2, 'Driver Sprite: On / Off')
        this.addTextRender(this.gameMenuOptions2, 'Default: <On>. <On> uses a texture for the driver. <Off> uses line graphics.')
        this.gameMenuOptions2.addMenuElement(this.spacerTextRender)
        this.addTextRender(this.gameMenuOptions2, 'Bike Sprite: On / Off')
        this.addTextRender(this.gameMenuOptions2, 'Default: <On>. <On> uses a texture for the bike. <Off> uses line graphics.')
        this.gameMenuOptions2.addMenuElement(this.spacerTextRender)
        this.addTextRender(this.gameMenuOptions2, 'Input: Keyset 1,2,3 ')
        this.addTextRender(this.gameMenuOptions2, 'Default: <1>. Determines which type of input should be used when playing. See "Keys" in the help menu for more info.')
        this.gameMenuOptions2.addMenuElement(this.spacerTextRender)
        this.addTextRender(this.gameMenuOptions2, 'Look ahead: On/Off')
        this.addTextRender(this.gameMenuOptions2, 'Default: <On>. Turns on and off smart camera movement.')
        this.gameMenuOptions2.addMenuElement(this.spacerTextRender)
        this.addTextRender(this.gameMenuOptions2, 'Zoom: 1x,2x,3x,4x')
        this.addTextRender(this.gameMenuOptions2, 'Default: <1x>. Enlarges the game graphics.')
        this.gameMenuOptions2.addMenuElement(this.spacerTextRender)
        this.addTextRender(this.gameMenuOptions2, 'Dark mode: Auto/On/Off')
        this.addTextRender(this.gameMenuOptions2, 'Default: <Auto>. Follows system theme or forces dark/light mode.')
        this.gameMenuOptions2.addMenuElement(this.spacerTextRender)
        this.addTextRender(this.gameMenuOptions2, 'Load levels')
        this.addTextRender(this.gameMenuOptions2, 'Switch between Original, 100% Pro Career, or load/reload custom .mrg track files from disk.')
        this.gameMenuOptions2.addMenuElement(this.spacerTextRender)
        this.addTextRender(this.gameMenuOptions2, 'Clear highscore')
        this.addTextRender(this.gameMenuOptions2, 'Lets you clear the highscores. Here you can also do a "Full Reset" which will reset the game to original state (clear settings, highscores, unlocked levels and leagues).')
        this.gameMenuOptions2.addMenuElement(this.spacerTextRender)
        this.gameMenuOptions2.addMenuElement(this.settingStringBack!)
        this.gameMenuHelp?.addMenuElement(this.optionsHelpItem)
        this.gameMenuHelp?.addMenuElement(this.settingStringBack!)
        this.addTextRender(this.gameMenuAbout!, '"Gravity Defied"')
        this.addTextRender(this.gameMenuAbout!, 'brought 2 you by pascha.                For information visit:')
        if (this.textRenderCodeBrewLink !== null) {
          this.gameMenuAbout?.addMenuElement(this.textRenderCodeBrewLink)
        }
        this.gameMenuAbout?.addMenuElement(this.settingStringBack!)
        if (this.micro.levelLoader !== null) {
          this.nextTrackAction = new SettingsStringRender(`Track: ${this.micro.levelLoader.getName(0, 1)}`, 0, this, [], false, this.micro, this.gameMenuMain, true)
          this.restartTrackAction = new SettingsStringRender(`Restart: ${this.micro.levelLoader.getName(0, 0)}`, 0, this, [], false, this.micro, this.gameMenuMain, true)
        } else {
          this.nextTrackAction = new SettingsStringRender('Track', 0, this, [], false, this.micro, this.gameMenuMain, true)
          this.restartTrackAction = new SettingsStringRender('Restart', 0, this, [], false, this.micro, this.gameMenuMain, true)
        }
        this.fixTrackAction = new SettingsStringRender('Fix track', 0, this, [], false, this.micro, this.gameMenuMain, true)
        this.rebuildIngameMenu()
        this.finishOkAction = new SettingsStringRender('Ok', 0, this, [], false, this.micro, this.gameMenuMain, true)
        this.finishNameAction = new SettingsStringRender(`Name - ${this.makeString(this.playerNameBytes)}`, 0, this, [], false, this.micro, this.gameMenuMain, true)
        this.openMenu(this.gameMenuMain, false)
        this.rasterImage = Image.fromSrc(RASTER_URL)
        return
      default:
        return
    }
  }

  /** The pause menu; it offers 'Fix track' only while the loaded track can't be finished or its start is in the ground. */
  private rebuildIngameMenu(): void {
    const menu = this.gameMenuIngame
    if (menu === null || this.restartTrackAction === null) {
      return
    }
    menu.clearVector()
    menu.addMenuElement(this.settingStringContinue!)
    menu.addMenuElement(this.restartTrackAction)
    if (this.fixTrackAction !== null && this.micro.levelLoader?.canFixCurrentTrack()) {
      menu.addMenuElement(this.fixTrackAction)
    }
    menu.addMenuElement(this.taskOptions!)
    menu.addMenuElement(this.taskHelp!)
    menu.addMenuElement(this.settingStringPlayMenu!)
  }

  private addTextRender(gameMenu: GameMenu, text: string): void {
    const var3 = TextRender.makeMultilineTextRenders(text, this.micro)
    for (let var4 = 0; var4 < var3.length; ++var4) {
      gameMenu.addMenuElement(var3[var4])
    }
  }

  getCurrentLevel(): number {
    return this.settingStringLevel?.getCurrentOptionPos() ?? 0
  }

  getCurrentTrack(): number {
    return this.settingsStringTrack?.getCurrentOptionPos() ?? 0
  }

  consumeRestartRequested(): boolean {
    if (this.restartRequested) {
      this.restartRequested = false
      return true
    }

    return false
  }

  private finalizeFinishedMenu(): void {
    if (this.recordManager === null || this.gameMenuFinished === null || this.settingsStringLeague === null || this.settingsStringTrack === null || this.settingStringLevel === null || this.restartTrackAction === null || this.settingStringPlayMenu === null || this.micro.levelLoader === null) {
      return
    }

    this.recordManager.addRecordIfNeeded(this.settingsStringLeague.getCurrentOptionPos(), this.playerNameBytes, this.lastFinishTime)
    this.recordManager.writeRecordInfo()
    this.completedLastTrack = false
    this.gameMenuFinished.clearVector()
    this.gameMenuFinished.addMenuElement(new TextRender(`Time: ${this.lastFinishTimeString}`, this.micro))
    const var1 = this.recordManager.getRecordDescription(this.settingsStringLeague.getCurrentOptionPos())

    for (let var2 = 0; var2 < var1.length; ++var2) {
      if (var1[var2] !== '') {
        this.gameMenuFinished.addMenuElement(new TextRender(`${var2 + 1}.${var1[var2]}`, this.micro))
      }
    }

    this.recordManager.closeRecordStore()
    this.refreshTrackBadges()

    const currentLevel = this.settingStringLevel.getCurrentOptionPos()
    const currentTrack = this.settingsStringTrack.getCurrentOptionPos()
    const trackCount = this.levelNames[currentLevel]?.length ?? 0
    if (currentTrack >= trackCount - 1) {
      this.completedLastTrack = true
    }

    const completedCount = this.recordManager.countCompletedTracks(currentLevel, trackCount)
    this.addTextRender(
      this.gameMenuFinished,
      `${completedCount} of ${trackCount} tracks in ${this.levelDifficultyNames[currentLevel]} completed.`,
    )
    if (!this.completedLastTrack) {
      this.restartTrackAction.setText(`Restart: ${this.micro.levelLoader.getName(currentLevel, currentTrack)}`)
      this.nextTrackAction?.setText(`Next: ${this.micro.levelLoader.getName(this.resumeLevelIndex, this.resumeTrackIndex + 1)}`)
    } else {
      let allCompleted = true
      for (let lvl = 0; lvl < 3; ++lvl) {
        const lvlCount = this.levelNames[lvl]?.length ?? 0
        if (this.recordManager.countCompletedTracks(lvl, lvlCount) < lvlCount) {
          allCompleted = false
          break
        }
      }

      if (allCompleted) {
        this.addTextRender(this.gameMenuFinished, 'All tracks in this career completed!')
      } else {
        this.addTextRender(this.gameMenuFinished, 'You have completed all tracks at this level.')
      }
    }

    if (!this.completedLastTrack && this.nextTrackAction !== null) {
      this.gameMenuFinished.addMenuElement(this.nextTrackAction)
    }

    this.restartTrackAction.setText(`Restart: ${this.micro.levelLoader.getName(this.resumeLevelIndex, this.resumeTrackIndex)}`)
    this.gameMenuFinished.addMenuElement(this.restartTrackAction)
    this.gameMenuFinished.addMenuElement(this.settingStringPlayMenu)
    this.openMenu(this.gameMenuFinished, false)
    this.persistState()
  }

  repaint(): void {
    this.micro.gameCanvas?.repaint()
  }

  getCanvasHeight(): number {
    return this.micro.gameCanvas?.getHeight() ?? 0
  }

  getCanvasWidth(): number {
    return this.micro.gameCanvas?.getWidth() ?? 0
  }

  showMenuScreen(var1: number): void {
    void this.finishMenuOpenedAt
    this.isOpeningPauseMenu = false
    switch (var1) {
      case 0:
        this.openMenu(this.gameMenuMain, false)
        this.micro.gamePhysics?.enableGenerateInputAI()
        break
      case 1:
        if (this.mpSession?.isActive() && this.multiplayerMenus !== null) {
          this.restartRequested = false
          this.openMenu(this.multiplayerMenus.getPauseMenu(), false)
          this.mpSession.onPauseOpened()
          break
        }
        if (this.settingStringLevel !== null && this.settingsStringTrack !== null && this.restartTrackAction !== null && this.micro.levelLoader !== null) {
          this.resumeLevelIndex = this.settingStringLevel.getCurrentOptionPos()
          this.resumeTrackIndex = this.settingsStringTrack.getCurrentOptionPos()
          this.restartTrackAction.setText(`Restart: ${this.micro.levelLoader.getName(this.resumeLevelIndex, this.resumeTrackIndex)}`)
        }
        this.restartRequested = false
        this.rebuildIngameMenu()
        this.openMenu(this.gameMenuIngame, false)
        break
      case 2: {
        this.finishMenuOpenedAt = Time.currentTimeMillis()
        this.gameMenuFinished?.clearVector()
        if (this.settingStringLevel === null || this.settingsStringTrack === null || this.recordManager === null || this.settingsStringLeague === null || this.gameMenuFinished === null || this.finishOkAction === null || this.finishNameAction === null) {
          break
        }
        this.resumeLevelIndex = this.settingStringLevel.getCurrentOptionPos()
        this.resumeTrackIndex = this.settingsStringTrack.getCurrentOptionPos()
        this.recordManager.openRecordStoreForTrack(this.settingStringLevel.getCurrentOptionPos(), this.settingsStringTrack.getCurrentOptionPos())
        const var2 = this.recordManager.getPosOfNewRecord(this.settingsStringLeague.getCurrentOptionPos(), this.lastFinishTime)
        this.lastFinishTimeString = this.timeToString(this.lastFinishTime)
        if (var2 >= 0 && var2 <= 2) {
          const var3 = new TextRender('', this.micro)
          var3.setDx(GameCanvas.spriteSizeX[5] + 1)
          switch (var2) {
            case 0:
              var3.setText('First place!')
              var3.setDrawSprite(true, 5)
              break
            case 1:
              var3.setText('Second place!')
              var3.setDrawSprite(true, 6)
              break
            case 2:
              var3.setText('Third place!')
              var3.setDrawSprite(true, 7)
          }

          this.gameMenuFinished.addMenuElement(var3)
          const var4 = new TextRender(`${this.lastFinishTimeString}`, this.micro)
          var4.setDx(GameCanvas.spriteSizeX[5] + 1)
          this.gameMenuFinished.addMenuElement(var4)
          this.gameMenuFinished.addMenuElement(this.finishOkAction)
          this.gameMenuFinished.addMenuElement(this.finishNameAction)
          this.openMenu(this.gameMenuFinished, false)
          this.isOpeningPauseMenu = false
        } else {
          this.finalizeFinishedMenu()
        }
        break
      }
      default:
        this.openMenu(this.gameMenuMain, false)
    }

    this.micro.gameCanvas!.isDrawingTime = false
    this.micro.gamePhysics?.syncRenderStateFromSimulation()
    this.micro.gameToMenu()
  }

  renderCurrentMenu(var1: Graphics): void {
    if (this.currentGameMenu !== null && !this.isOpeningPauseMenu) {
      this.micro.gameCanvas?.drawGame(var1)
      this.fillCanvasWithImage(var1)
      this.currentGameMenu.render(var1)
    }
  }

  private fillCanvasWithImage(graphics: Graphics): void {
    if (themeManager.isDark()) {
      return
    }
    if (this.rasterImage === null || this.rasterImage.getWidth() === 0 || this.rasterImage.getHeight() === 0) {
      return
    }

    for (let y = 0; y < this.getCanvasHeight(); y += this.rasterImage.getHeight()) {
      for (let x = 0; x < this.getCanvasWidth(); x += this.rasterImage.getWidth()) {
        graphics.drawImage(this.rasterImage, x, y, Graphics.LEFT | Graphics.TOP)
      }
    }
  }

  processKeyCode(keyCode: number): void {
    if (this.currentGameMenu !== null && this.micro.gameCanvas !== null) {
      switch (this.micro.gameCanvas.getGameAction(keyCode)) {
        case 1:
          this.currentGameMenu.processGameActionUp()
          return
        case 2:
          this.currentGameMenu.processGameActionUpd(3)
          if (this.currentGameMenu === this.gameMenuHighscore && this.settingsStringLeague !== null) {
            --this.highscoreLeagueIndex
            if (this.highscoreLeagueIndex < 0) {
              this.highscoreLeagueIndex = 0
            }

            this.rebuildHighscoreMenu(this.highscoreLeagueIndex)
          }
          return
        case 5:
          this.currentGameMenu.processGameActionUpd(2)
          if (this.currentGameMenu === this.gameMenuHighscore && this.settingsStringLeague !== null) {
            ++this.highscoreLeagueIndex
            if (this.highscoreLeagueIndex > this.settingsStringLeague.getMaxAvailableOptionPos()) {
              this.highscoreLeagueIndex = this.settingsStringLeague.getMaxAvailableOptionPos()
            }

            this.rebuildHighscoreMenu(this.highscoreLeagueIndex)
          }
          return
        case 6:
          this.currentGameMenu.processGameActionDown()
          return
        case 8:
          this.currentGameMenu.processGameActionUpd(1)
          return
        default:
          return
      }
    }
  }

  handleBackAction(): void {
    if (this.currentGameMenu === null) {
      return
    }

    if (this.currentGameMenu === this.gameMenuIngame) {
      this.micro.menuToGame()
      return
    }

    if (this.multiplayerMenus?.isPauseMenu(this.currentGameMenu)) {
      this.multiplayerMenus.resumeFromPause()
      return
    }

    this.openMenu(this.currentGameMenu.getParentMenu(), true)
  }

  // ---------------------------------------------------------------------------
  // Multiplayer integration (multi.md §7.11)
  // ---------------------------------------------------------------------------

  setMultiplayerSession(session: MpSession | null): void {
    this.mpSession = session
  }

  getMultiplayerMenus(): MultiplayerMenus | null {
    return this.multiplayerMenus
  }

  captureSpState(): SpState {
    const bytes = this.micro.levelLoader?.getPackBytes() ?? new Uint8Array(0)
    return {
      packBytes: bytes.slice(),
      packHash: LevelLoader.hashPack(bytes),
      level: this.getCurrentLevel(),
      track: this.getCurrentTrack(),
      league: this.getSelectedLeague(),
    }
  }

  restoreSpState(s: SpState): void {
    const loader = this.micro.levelLoader
    if (loader === null) {
      return
    }
    if (LevelLoader.hashPack(loader.getPackBytes()) !== s.packHash && s.packBytes.length > 0) {
      try {
        loader.loadFromBuffer(s.packBytes.slice().buffer as ArrayBuffer)
      } catch (error) {
        console.warn('Could not restore the single-player level pack', error)
      }
    }
    loader.loadLevel(s.level, s.track)
    this.micro.gamePhysics?.setMotoLeague(s.league)
  }

  isTextEntryActive(): boolean {
    return this.currentGameMenu instanceof TextEntryMenu
  }

  /** Routes printable characters, Backspace and Delete to the active text entry. */
  processTextKey(key: string): boolean {
    const menu = this.currentGameMenu
    if (!(menu instanceof TextEntryMenu)) {
      return false
    }
    if (key === 'Backspace') {
      menu.backspace()
      return true
    }
    if (key === 'Delete') {
      menu.del()
      return true
    }
    if (key.length === 1) {
      menu.insertText(key)
      return true
    }
    return false
  }

  closeMenusForMultiplayer(): void {
    this.isOpeningPauseMenu = false
    this.restartRequested = false
    this.micro.gamePhysics?.disableGenerateInputAI()
  }

  /** After leaving a game: back to the Multiplayer menu with the demo rider behind it. */
  openMultiplayerMenuAfterLeave(): void {
    const target = this.multiplayerMenus?.getMpMenu() ?? this.gameMenuMain
    this.openMenu(target, false)
    this.micro.gamePhysics?.enableGenerateInputAI()
    if (this.micro.gameCanvas !== null) {
      this.micro.gameCanvas.isDrawingTime = false
    }
    this.micro.gamePhysics?.syncRenderStateFromSimulation()
    this.micro.gameToMenu()
  }

  getCurrentMenu(): GameMenu | null {
    return this.currentGameMenu
  }

  openMenu(gm: GameMenu | null, preserveSelection: boolean): void {
    this.multiplayerMenus?.onMenuOpened(gm, preserveSelection)
    this.micro.gameCanvas?.hideBackButton()
    if (gm !== this.gameMenuMain && gm !== this.gameMenuFinished && gm !== null) {
      this.micro.gameCanvas?.showBackButton()
    }

    if (gm === this.gameMenuHighscore) {
      if (this.settingsStringLeague !== null) {
        this.highscoreLeagueIndex = this.settingsStringLeague.getCurrentOptionPos()
        this.rebuildHighscoreMenu(this.highscoreLeagueIndex)
      }
    } else if (gm === this.gameMenuSharing) {
      this.refreshSharingMenu()
    } else if (gm === this.gameMenuFinished) {
      this.playerNameBytes = this.gameMenuEnterName?.getStrArr() ?? this.playerNameBytes
      this.finishNameAction?.setText(`Name - ${this.makeString(this.playerNameBytes)}`)
    } else if (gm === this.gameMenuPlay) {
      if (this.settingStringLevel !== null && this.settingsStringTrack !== null && this.micro.levelLoader !== null) {
        const levelIndex = this.settingStringLevel.getCurrentOptionPos()
        this.settingsStringTrack.setOptionsList(this.micro.levelLoader.levelNames[levelIndex])
        if (this.currentGameMenu === this.trackSelectionMenu) {
          this.selectedTrackByLevel[levelIndex] = this.settingsStringTrack.getCurrentOptionPos()
        }

        this.settingsStringTrack.setCurrentOptionPos(this.selectedTrackByLevel[levelIndex])
        this.refreshTrackBadges()
      }
    } else if (gm === this.gameMenuLevelLoader) {
      this.rebuildLevelLoaderMenu()
    }

    if (gm === this.gameMenuMain || gm === this.gameMenuPlay) {
      this.micro.gamePhysics?.enableGenerateInputAI()
    }

    this.currentGameMenu = gm
    if (this.currentGameMenu !== null && !preserveSelection) {
      this.currentGameMenu.selectFirstMenuItem()
    }

    this.isOpeningPauseMenu = false
  }

  rebuildHighscoreMenu(var1: number): void {
    if (this.gameMenuHighscore === null || this.recordManager === null || this.settingStringLevel === null || this.settingsStringTrack === null || this.settingsStringLeague === null || this.micro.levelLoader === null || this.settingStringBack === null) {
      return
    }

    this.gameMenuHighscore.clearVector()
    this.recordManager.openRecordStoreForTrack(this.settingStringLevel.getCurrentOptionPos(), this.settingsStringTrack.getCurrentOptionPos())
    this.gameMenuHighscore.addMenuElement(new TextRender(this.micro.levelLoader.getName(this.settingStringLevel.getCurrentOptionPos(), this.settingsStringTrack.getCurrentOptionPos()), this.micro))
    this.gameMenuHighscore.addMenuElement(new TextRender(`LEAGUE: ${this.settingsStringLeague.getOptionsList()[var1]}`, this.micro))
    const var2 = this.recordManager.getRecordDescription(var1)

    for (let var3 = 0; var3 < var2.length; ++var3) {
      if (var2[var3] !== '') {
        const var4 = new TextRender(`${var3 + 1}.${var2[var3]}`, this.micro)
        var4.setDx(GameCanvas.spriteSizeX[5] + 1)
        if (var3 === 0) {
          var4.setDrawSprite(true, 5)
        } else if (var3 === 1) {
          var4.setDrawSprite(true, 6)
        } else if (var3 === 2) {
          var4.setDrawSprite(true, 7)
        }

        this.gameMenuHighscore.addMenuElement(var4)
      }
    }

    this.recordManager.closeRecordStore()
    if (var2[0] === '') {
      this.gameMenuHighscore.addMenuElement(new TextRender('No Highscores', this.micro))
    }

    this.gameMenuHighscore.addMenuElement(this.settingStringBack)
  }

  saveAndClose(): void {
    if (this.isRecordStoreOpened) {
      this.persistState()

      try {
        this.recordStore?.closeRecordStore()
        this.isRecordStoreOpened = false
      } catch {
        /* ignore */
      }
    }

    this.currentGameMenu = null
  }

  persistState(): void {
    if (MenuManager.persistenceDisabled) {
      return
    }
    this.copyThreeBytesFromArr(16, this.playerNameBytes)

    this.setValue(0, this.perspectiveSetting?.getCurrentOptionPos() ?? 0)
    this.setValue(1, this.shadowsSetting?.getCurrentOptionPos() ?? 0)
    this.setValue(2, this.driverSpriteSetting?.getCurrentOptionPos() ?? 0)
    this.setValue(3, this.bikeSpriteSetting?.getCurrentOptionPos() ?? 0)
    this.setValue(14, this.inputSetting?.getCurrentOptionPos() ?? 0)
    this.setValue(4, this.lookAheadSetting?.getCurrentOptionPos() ?? 0)
    this.setValue(13, this.zoomSetting?.getCurrentOptionPos() ?? 0)
    this.setValue(5, this.settingsStringLeague?.getMaxAvailableOptionPos() ?? 0)
    this.setValue(6, this.settingStringLevel?.getMaxAvailableOptionPos() ?? 0)
    this.setValue(10, this.settingStringLevel?.getCurrentOptionPos() ?? 0)
    this.setValue(11, this.settingsStringTrack?.getCurrentOptionPos() ?? 0)
    this.setValue(12, this.settingsStringLeague?.getCurrentOptionPos() ?? 0)

    for (let i = 0; i < 3; ++i) {
      this.setValue(7 + i, this.unlockedTracksByLevel[i])
    }

    if (this.recordStore === null) {
      this.saveCareerState()
      return
    }

    if (this.recordStoreRecordId === -1) {
      try {
        this.recordStoreRecordId = this.recordStore.addRecord(this.persistedStateBuffer, 0, 19)
      } catch {
        /* ignore */
      }
    } else {
      try {
        this.recordStore.setRecord(this.recordStoreRecordId, this.persistedStateBuffer, 0, 19)
      } catch {
        /* ignore */
      }
    }

    this.saveCareerState()
  }

  // ---------------------------------------------------------------------------
  // Career save helpers
  // ---------------------------------------------------------------------------

  /**
   * Derives the stable pack identifier from the currently active pack.
   * - 'original' for the built-in original career
   * - 'alt100'   for the built-in 100% Pro Career
   * - 'custom:<fnv32hex>' for any user-loaded .mrg file
   */
  private getActivePackId(): string {
    if (this.activeMuseumId !== null) return `museum:${this.activeMuseumId}`
    if (this.activePackLabel === 'Original') return 'original'
    if (this.activePackLabel === '100% Pro Career') return 'alt100'
    // For custom files the packPrefix already contains the fnv32 hash
    return `custom:${this.recordManager?.getPackPrefix() ?? ''}`
  }

  /** Writes the career session JSON to localStorage. */
  saveCareerState(): void {
    if (MenuManager.persistenceDisabled) {
      return
    }
    const save: CareerSave = {
      packId: this.getActivePackId(),
      resumeLevel: this.resumeLevelIndex,
      resumeTrack: this.resumeTrackIndex,
    }
    try {
      window.localStorage.setItem(MenuManager.CAREER_SAVE_KEY, JSON.stringify(save))
    } catch {
      // localStorage may be unavailable (private mode quota, etc.) – ignore
    }
  }

  /** Reads and validates the stored career session. Returns null if absent or malformed. */
  static loadCareerSave(): CareerSave | null {
    try {
      const raw = window.localStorage.getItem(MenuManager.CAREER_SAVE_KEY)
      if (raw === null) return null
      const parsed = JSON.parse(raw) as Partial<CareerSave>
      if (typeof parsed.packId !== 'string') return null
      return {
        packId: parsed.packId,
        resumeLevel: typeof parsed.resumeLevel === 'number' ? parsed.resumeLevel : 0,
        resumeTrack: typeof parsed.resumeTrack === 'number' ? parsed.resumeTrack : 0,
      }
    } catch {
      return null
    }
  }

  /**
   * Applies a previously saved career pack on startup.
   * - 'original' → no-op (already the default)
   * - 'alt100'   → fetches and loads the alt career asynchronously
   * - 'custom:…' → cannot restore the file handle; leaves the original pack loaded
   *                but preserves the per-career highscores under their prefixed keys.
   *
   * Returns a Promise that resolves when the pack (if applicable) has been loaded.
   */
  async restoreCareerFromSave(save: CareerSave): Promise<void> {
    if (save.packId === 'alt100') {
      await this.loadBuiltInLevelPack(ALT_CAREER_MRG_URL, '100% Pro Career', 'alt100_')
    } else if (save.packId.startsWith('museum:')) {
      const [id, variant] = save.packId.slice('museum:'.length).split(':')
      try {
        const exhibit = (await loadCatalog()).exhibits.find((e) => e.id === id)
        if (exhibit !== undefined) {
          this.insertMuseumCartridge(exhibit, await fetchExhibitPack(exhibit, variant === 'restored'), variant === 'restored', null)
        }
      } catch (error) {
        console.warn('Could not restore the museum cartridge', error)
      }
    }
    // After the pack is applied (or immediately for 'original'), set selection indices.
    // The level/track indices from the 19-byte buffer (bytes 10/11) have already been
    // applied by initPart(3), but we sync resume indices from the career save so the
    // in-game resume menu shows the right track name.
    const level = Math.max(0, Math.min(2, save.resumeLevel))
    const trackCount = this.micro.levelLoader?.getTrackCount(level) ?? 0
    const track = trackCount > 0 ? Math.max(0, Math.min(trackCount - 1, save.resumeTrack)) : 0
    this.resumeLevelIndex = level
    this.resumeTrackIndex = track
    this.settingStringLevel?.setCurrentOptionPos(level)
    this.settingsStringTrack?.setCurrentOptionPos(track)
    this.selectedTrackByLevel[level] = track
  }

  run(): void {}

  showAlert(title: string, alertText: string, image: Image | null): void {
    void image
    if (title !== '') {
      this.micro.gameCanvas?.scheduleGameTimerTask(title, 2000)
    }
    console.info(alertText)
  }

  handleMenuSelection(menuElement: IGameMenuElement): void {
    if (menuElement === this.taskStart) {
      if (this.settingStringLevel !== null && this.settingsStringTrack !== null && this.settingsStringLeague !== null) {
        this.micro.gamePhysics?.disableGenerateInputAI()
        this.micro.levelLoader?.loadLevel(this.settingStringLevel.getCurrentOptionPos(), this.settingsStringTrack.getCurrentOptionPos())
        this.micro.gamePhysics?.setMotoLeague(this.settingsStringLeague.getCurrentOptionPos())
        this.resumeLevelIndex = this.settingStringLevel.getCurrentOptionPos()
        this.resumeTrackIndex = this.settingsStringTrack.getCurrentOptionPos()
        this.saveCareerState()
        this.restartRequested = true
        this.micro.menuToGame()
      }
      return
    }

    if (menuElement === this.perspectiveSetting) {
      this.micro.gamePhysics?.applyPerspectiveOffset(this.perspectiveSetting.getCurrentOptionPos() === 0)
      LevelLoader.isEnabledPerspective = this.perspectiveSetting.getCurrentOptionPos() === 0
      return
    }

    if (menuElement === this.shadowsSetting) {
      LevelLoader.isEnabledShadows = this.shadowsSetting.getCurrentOptionPos() === 0
      return
    }

    if (menuElement === this.driverSpriteSetting) {
      if (this.driverSpriteSetting.consumeSelectionMenuRequested()) {
        this.driverSpriteSetting.setCurrentOptionPos(this.driverSpriteSetting.getCurrentOptionPos() + 1)
      }
      return
    }

    if (menuElement === this.bikeSpriteSetting) {
      if (this.bikeSpriteSetting.consumeSelectionMenuRequested()) {
        this.bikeSpriteSetting.setCurrentOptionPos(this.bikeSpriteSetting.getCurrentOptionPos() + 1)
      }
      return
    }

    if (menuElement === this.inputSetting) {
      if (this.inputSetting.consumeSelectionMenuRequested()) {
        this.inputSetting.setCurrentOptionPos(this.inputSetting.getCurrentOptionPos() + 1)
      }

      this.micro.gameCanvas?.setInputMode(this.inputSetting.getCurrentOptionPos())
      return
    }

    if (menuElement === this.lookAheadSetting) {
      this.micro.gamePhysics?.setEnableLookAhead(this.lookAheadSetting.getCurrentOptionPos() === 0)
      return
    }

    if (menuElement === this.zoomSetting) {
      if (this.zoomSetting.consumeSelectionMenuRequested()) {
        this.zoomSetting.setCurrentOptionPos(this.zoomSetting.getCurrentOptionPos() + 1)
      }
      return
    }

    if (menuElement === this.darkModeSetting) {
      if (this.darkModeSetting.consumeSelectionMenuRequested()) {
        this.darkModeSetting.setCurrentOptionPos(this.darkModeSetting.getCurrentOptionPos() + 1)
      }
      themeManager.setModeIndex(this.darkModeSetting.getCurrentOptionPos())
      this.repaint()
      return
    }

    if (menuElement === this.packSoundsSetting) {
      packSounds.setEnabled(this.packSoundsSetting.getCurrentOptionPos() === 0)
      return
    }

    if (menuElement === this.downloadSourceAction) {
      if (this.sharingView !== null) downloadSource(this.sharingView.downloadUrl)
      return
    }

    if (menuElement === this.museumAction) {
      void this.openMuseum()
      return
    }

    if (menuElement === this.loadDiskFileAction) {
      this.triggerDiskLevelPicker()
      return
    }

    if (menuElement === this.reloadDiskFileAction) {
      void this.reloadDiskLevelFile()
      return
    }

    if (menuElement === this.loadOriginalCareerAction) {
      void this.loadBuiltInLevelPack(LEVELS_MRG_URL, 'Original', '')
      return
    }

    if (menuElement === this.loadAltCareerAction) {
      void this.loadBuiltInLevelPack(ALT_CAREER_MRG_URL, '100% Pro Career', 'alt100_')
      return
    }

    if (menuElement === this.confirmYes) {
      if (this.currentGameMenu === this.gameMenuConfirmClear) {
        this.recordManager?.deleteRecordStores(false)
        this.refreshTrackBadges()
        this.showAlert('Cleared', 'Highscores have been cleared', null)
      } else if (this.currentGameMenu === this.gameMenuConfirmReset) {
        this.exit()
        this.showAlert('Reset', 'All settings and highscores reset.', null)
      }

      this.openMenu(this.currentGameMenu?.getParentMenu() ?? null, false)
      return
    }

    if (menuElement === this.confirmNo) {
      this.openMenu(this.currentGameMenu?.getParentMenu() ?? null, false)
      return
    }

    if (menuElement === this.settingStringBack) {
      this.openMenu(this.currentGameMenu?.getParentMenu() ?? null, true)
      return
    }

    if (menuElement === this.settingStringPlayMenu) {
      if (this.settingStringLevel !== null && this.settingsStringTrack !== null) {
        this.settingStringLevel.setCurrentOptionPos(this.resumeLevelIndex)
        this.settingsStringTrack.setAvailableOptions(this.unlockedTracksByLevel[this.resumeLevelIndex])
        this.settingsStringTrack.setCurrentOptionPos(this.resumeTrackIndex)
      }
      this.openMenu(this.currentGameMenu?.getParentMenu() ?? null, false)
      return
    }

    if (menuElement === this.settingStringGoToMain) {
      this.openMenu(this.gameMenuMain, false)
      return
    }

    if (menuElement === this.settingStringExitGame) {
      this.openMenu(this.currentGameMenu?.getParentMenu() ?? null, false)
      return
    }

    if (menuElement === this.restartTrackAction) {
      if (this.settingsStringLeague !== null && this.settingStringLevel !== null && this.settingsStringTrack !== null) {
        this.settingStringLevel.setCurrentOptionPos(this.resumeLevelIndex)
        this.settingsStringTrack.setCurrentOptionPos(this.resumeTrackIndex)
        this.refreshTrackBadges()
        this.micro.gamePhysics?.setMotoLeague(this.settingsStringLeague.getCurrentOptionPos())
        this.restartRequested = true
        this.micro.menuToGame()
      }
      return
    }

    if (menuElement === this.fixTrackAction) {
      // Repairs the track in memory and restarts it; the restart below re-reads the start position.
      this.micro.levelLoader?.fixCurrentTrack()
      this.rebuildIngameMenu()
      if (this.settingsStringLeague !== null) {
        this.micro.gamePhysics?.setMotoLeague(this.settingsStringLeague.getCurrentOptionPos())
      }
      this.restartRequested = true
      this.micro.menuToGame()
      return
    }

    if (menuElement === this.nextTrackAction) {
      if (!this.completedLastTrack) {
        this.settingsStringTrack?.menuElemMethod(2)
      }

      if (this.settingStringLevel !== null && this.settingsStringTrack !== null && this.settingsStringLeague !== null) {
        this.micro.levelLoader?.loadLevel(this.settingStringLevel.getCurrentOptionPos(), this.settingsStringTrack.getCurrentOptionPos())
        this.micro.gamePhysics?.setMotoLeague(this.settingsStringLeague.getCurrentOptionPos())
        this.persistState()
        this.restartRequested = true
        this.micro.menuToGame()
      }
      return
    }

    if (menuElement === this.settingStringContinue) {
      this.micro.gamePhysics?.disableGenerateInputAI()
      this.repaint()
      this.micro.menuToGame()
      return
    }

    if (menuElement === this.finishNameAction) {
      this.gameMenuEnterName?.selectFirstMenuItem()
      this.openMenu(this.gameMenuEnterName, false)
      return
    }

    if (menuElement === this.finishOkAction) {
      this.finalizeFinishedMenu()
      return
    }

    if (menuElement === this.settingsStringTrack) {
      const levelIndex = this.settingStringLevel?.getCurrentOptionPos() ?? 0
      if (this.settingsStringTrack.consumeSelectionMenuRequested()) {
        this.refreshTrackBadges()
        this.settingsStringTrack.init()
        this.trackSelectionMenu = this.settingsStringTrack.getCurrentMenu()
        this.openMenu(this.trackSelectionMenu, false)
        this.trackSelectionMenu?.scrollToSelection(this.settingsStringTrack.getCurrentOptionPos())
      }

      if (this.settingStringLevel !== null) {
        this.selectedTrackByLevel[levelIndex] = this.settingsStringTrack.getCurrentOptionPos()
      }
      return
    }

    if (menuElement === this.settingStringLevel) {
      if (this.settingStringLevel.consumeSelectionMenuRequested()) {
        this.gameMenuStringLevel = this.settingStringLevel.getCurrentMenu()
        this.openMenu(this.gameMenuStringLevel, false)
        this.gameMenuStringLevel?.scrollToSelection(this.settingStringLevel.getCurrentOptionPos())
      }

      if (this.micro.levelLoader !== null && this.settingsStringTrack !== null) {
        const levelIndex = this.settingStringLevel.getCurrentOptionPos()
        this.settingsStringTrack.setOptionsList(this.micro.levelLoader.levelNames[levelIndex])
        this.settingsStringTrack.setCurrentOptionPos(this.selectedTrackByLevel[levelIndex])
        this.refreshTrackBadges()
        this.settingsStringTrack.init()
      }
      return
    }

    if (menuElement === this.settingsStringLeague && this.settingsStringLeague.consumeSelectionMenuRequested()) {
      this.gameMenuLeague = this.settingsStringLeague.getCurrentMenu()
      this.settingsStringLeague.setParentGameMenu(this.currentGameMenu)
      this.openMenu(this.gameMenuLeague, false)
      this.gameMenuLeague?.scrollToSelection(this.settingsStringLeague.getCurrentOptionPos())
    }
  }

  getLoadedSpriteFlags(): number {
    let var1 = 0
    if ((this.driverSpriteSetting?.getCurrentOptionPos() ?? 1) === 0) {
      var1 |= 2
    }

    if ((this.bikeSpriteSetting?.getCurrentOptionPos() ?? 1) === 0) {
      var1 |= 1
    }

    return var1
  }

  applyLoadedSpriteFlags(var1: number): void {
    this.bikeSpriteSetting?.setCurrentOptionPos(1)
    this.driverSpriteSetting?.setCurrentOptionPos(1)
    if ((var1 & 1) > 0) {
      this.bikeSpriteSetting?.setCurrentOptionPos(0)
    }

    if ((var1 & 2) > 0) {
      this.driverSpriteSetting?.setCurrentOptionPos(0)
    }
  }

  getSelectedLevel(): number {
    return this.settingStringLevel?.getCurrentOptionPos() ?? 0
  }

  getSelectedTrack(): number {
    return this.settingsStringTrack?.getCurrentOptionPos() ?? 0
  }

  getSelectedLeague(): number {
    return this.settingsStringLeague?.getCurrentOptionPos() ?? 0
  }

  getZoom(): number {
    const idx = this.zoomSetting !== null ? this.zoomSetting.getCurrentOptionPos() : this.zoomIndex
    return Math.max(1, idx + 1)
  }

  setFinishTime(var1: number): void {
    this.lastFinishTime = var1
  }

  private readStoredNameBytes(var1: number, var2: number): Int8Array {
    switch (var1) {
      case 16: {
        const var3 = new Int8Array(3)
        for (let var4 = 0; var4 < 3; ++var4) {
          var3[var4] = this.persistedStateBuffer[16 + var4]
        }

        if (var3[0] === -127) {
          var3[0] = var2
        }
        return var3
      }
      default:
        return new Int8Array(0)
    }
  }

  private readStoredValue(var1: number, var2: number): number {
    return this.persistedStateBuffer[var1] === -127 ? var2 : this.persistedStateBuffer[var1]
  }

  private copyThreeBytesFromArr(var1: number, var2: Uint8Array): void {
    if (this.isRecordStoreOpened && var1 === 16) {
      for (let i = 0; i < 3; ++i) {
        this.persistedStateBuffer[16 + i] = var2[i]
      }
    }
  }

  private timeToString(time: number): string {
    this.lastFinishSeconds = Math.trunc(time / 100)
    this.lastFinishCentiseconds = Math.trunc(time % 100)
    let timeStr = this.lastFinishSeconds / 60 < 10 ? ` 0${Math.trunc(this.lastFinishSeconds / 60)}` : ` ${Math.trunc(this.lastFinishSeconds / 60)}`
    if (this.lastFinishSeconds % 60 < 10) {
      timeStr += `:0${this.lastFinishSeconds % 60}`
    } else {
      timeStr += `:${this.lastFinishSeconds % 60}`
    }

    if (this.lastFinishCentiseconds < 10) {
      timeStr += `.0${this.lastFinishCentiseconds}`
    } else {
      timeStr += `.${this.lastFinishCentiseconds}`
    }

    return timeStr
  }

  private setValue(pos: number, value: number): void {
    if (this.isRecordStoreOpened) {
      this.persistedStateBuffer[pos] = value
    }
  }

  private exit(): void {
    this.perspectiveSetting?.setCurrentOptionPos(0)
    this.shadowsSetting?.setCurrentOptionPos(0)
    this.driverSpriteSetting?.setCurrentOptionPos(0)
    this.bikeSpriteSetting?.setCurrentOptionPos(0)
    this.lookAheadSetting?.setCurrentOptionPos(0)
    this.zoomSetting?.setCurrentOptionPos(0)
    themeManager.setModeIndex(0)
    this.darkModeSetting?.setCurrentOptionPos(0)
    packSounds.setEnabled(true)
    this.packSoundsSetting?.setCurrentOptionPos(0)
    this.settingsStringLeague?.setCurrentOptionPos(0)
    this.settingsStringLeague?.setAvailableOptions(3)
    this.settingStringLevel?.setCurrentOptionPos(0)
    this.settingStringLevel?.setAvailableOptions(2)
    this.settingsStringTrack?.setCurrentOptionPos(0)
    this.playerNameBytes[0] = 65
    this.playerNameBytes[1] = 65
    this.playerNameBytes[2] = 65
    this.inputSetting?.setCurrentOptionPos(0)
    this.availableLeagues = 3
    this.maxAvailableLevel = 2
    if (this.micro.levelLoader !== null) {
      for (let i = 0; i < 3; ++i) {
        this.unlockedTracksByLevel[i] = Math.max(0, this.micro.levelLoader.levelNames[i].length - 1)
      }
    }
    this.persistState()
    this.recordManager?.deleteRecordStores(true)
    this.refreshTrackBadges()
  }

  syncThemeSettingFromManager(): void {
    this.darkModeSetting?.setCurrentOptionPos(themeManager.getModeIndex())
  }

  setLevelPackChangedHandler(handler: (() => void) | null): void {
    this.onLevelPackChanged = handler
  }

  private getTrackBadgesForLevel(levelIndex: number): TrackBadge[] {
    const trackCount = this.micro.levelLoader?.getTrackCount(levelIndex) ?? this.levelNames[levelIndex]?.length ?? 0
    const badges: TrackBadge[] = new Array<TrackBadge>(trackCount)
    for (let track = 0; track < trackCount; ++track) {
      const medal = this.recordManager?.getTrackTopMedal(levelIndex, track) ?? null
      badges[track] = medal === 0 ? 'gold' : medal === 1 ? 'silver' : medal === 2 ? 'bronze' : 'incomplete'
    }
    return badges
  }

  private refreshTrackBadges(): void {
    if (this.settingsStringTrack === null || this.settingStringLevel === null) {
      return
    }
    const levelIndex = this.settingStringLevel.getCurrentOptionPos()
    const trackCount = this.micro.levelLoader?.getTrackCount(levelIndex) ?? this.levelNames[levelIndex]?.length ?? 0
    this.settingsStringTrack.setAvailableOptions(Math.max(0, trackCount - 1))
    this.settingsStringTrack.setTrackBadges(this.getTrackBadgesForLevel(levelIndex))
  }

  /** Looks up the share addresses each time the menu opens: networks change (Wi-Fi, VPN). */
  private refreshSharingMenu(): void {
    this.rebuildSharingMenu()
    void loadSharingView().then((view) => {
      this.sharingView = view
      this.rebuildSharingMenu()
      this.repaint()
    })
  }

  private rebuildSharingMenu(): void {
    const menu = this.gameMenuSharing
    if (menu === null || this.settingStringBack === null || this.downloadSourceAction === null) {
      return
    }
    const bold = FontStorage.getFont(Font.STYLE_BOLD, Font.SIZE_SMALL)
    const addUrls = (urls: string[]) => {
      for (const url of urls) {
        const row = new TextRender(url, this.micro)
        row.setFont(bold)
        menu.addMenuElement(row)
      }
    }
    const view = this.sharingView
    menu.clearVector()
    if (view === null) {
      menu.addMenuElement(new TextRender('Looking up addresses...', this.micro))
    } else if (view.launcher) {
      this.addTextRender(menu, view.lan.length > 0 ? 'Others on your network can play in their browser at:' : 'No local network found. Connect to Wi-Fi or Ethernet to share on your network.')
      addUrls(view.lan)
      menu.addMenuElement(this.spacerTextRender)
      if (view.internet.length > 0) {
        this.addTextRender(menu, 'Over the internet:')
        addUrls(view.internet)
      } else {
        this.addTextRender(menu, 'Internet: not reachable from outside your network (needs port forwarding or a VPN).')
      }
    } else {
      if (view.internet.length > 0) {
        this.addTextRender(menu, 'Share this page:')
        addUrls(view.internet)
      }
      this.addTextRender(menu, 'LAN sharing needs the desktop launcher (run.sh / run.ps1).')
    }
    menu.addMenuElement(this.spacerTextRender)
    if (view !== null) {
      menu.addMenuElement(this.downloadSourceAction)
      this.addTextRender(menu, 'To run it yourself: unzip, then start run.sh (macOS/Linux) or run.ps1 (Windows). Needs Node.js 22.18+.')
    }
    menu.addMenuElement(this.settingStringBack)
    if (view !== null && this.currentGameMenu === menu) {
      menu.selectFirstMenuItem()
    }
  }

  private rebuildLevelLoaderMenu(): void {
    if (this.gameMenuLevelLoader === null || this.settingStringBack === null) {
      return
    }
    this.gameMenuLevelLoader.clearVector()
    this.gameMenuLevelLoader.addMenuElement(new TextRender(`Active: ${this.activePackLabel}`, this.micro))
    if (this.museumAction !== null) {
      this.gameMenuLevelLoader.addMenuElement(this.museumAction)
    }
    if (this.loadDiskFileAction !== null) {
      this.gameMenuLevelLoader.addMenuElement(this.loadDiskFileAction)
    }
    if (this.loadedFileHandle !== null && this.reloadDiskFileAction !== null) {
      this.reloadDiskFileAction.setText(`Reload: ${this.loadedFileHandle.name}>`)
      this.gameMenuLevelLoader.addMenuElement(this.reloadDiskFileAction)
    }
    if (this.loadOriginalCareerAction !== null) {
      this.gameMenuLevelLoader.addMenuElement(this.loadOriginalCareerAction)
    }
    if (this.loadAltCareerAction !== null) {
      this.gameMenuLevelLoader.addMenuElement(this.loadAltCareerAction)
    }
    this.gameMenuLevelLoader.addMenuElement(this.settingStringBack)
  }

  private triggerDiskLevelPicker(): void {
    const pickerWindow = window as Window & { showOpenFilePicker?: OpenFilePickerFn }
    if (typeof pickerWindow.showOpenFilePicker === 'function') {
      void this.pickFileWithFsApi(pickerWindow.showOpenFilePicker)
      return
    }
    this.openFallbackFileInput()
  }

  private async pickFileWithFsApi(showOpenFilePicker: OpenFilePickerFn): Promise<void> {
    try {
      const [handle] = await showOpenFilePicker({
        multiple: false,
        types: [
          {
            description: 'Gravity Defied Level Pack (.mrg)',
            accept: { 'application/octet-stream': ['.mrg'] },
          },
        ],
      })
      if (handle === undefined) {
        return
      }
      const file = await handle.getFile()
      const buffer = await file.arrayBuffer()
      this.applyLoadedLevelPack(buffer, file.name, `custom_${this.hashString(file.name)}_`, handle)
    } catch (error) {
      if (error instanceof DOMException && error.name === 'AbortError') {
        return
      }
      const message = error instanceof Error ? error.message : String(error)
      this.showAlert('Load failed', message, null)
      this.repaint()
    }
  }

  private openFallbackFileInput(): void {
    if (this.fileInputElement === null) {
      const input = document.createElement('input')
      input.type = 'file'
      input.accept = '.mrg,application/octet-stream'
      input.style.display = 'none'
      input.addEventListener('change', () => {
        const file = input.files?.[0]
        if (file === undefined) {
          return
        }
        void file.arrayBuffer().then((buffer) => {
          this.applyLoadedLevelPack(buffer, file.name, `custom_${this.hashString(file.name)}_`, null)
        })
      })
      document.body.append(input)
      this.fileInputElement = input
    }
    this.fileInputElement.value = ''
    this.fileInputElement.click()
  }

  private async reloadDiskLevelFile(): Promise<void> {
    if (this.loadedFileHandle === null) {
      this.openFallbackFileInput()
      return
    }
    try {
      const file = await this.loadedFileHandle.getFile()
      const buffer = await file.arrayBuffer()
      this.applyLoadedLevelPack(buffer, file.name, `custom_${this.hashString(file.name)}_`, this.loadedFileHandle)
    } catch (error) {
      const message = error instanceof Error ? error.message : String(error)
      this.showAlert('Reload failed', message, null)
      this.repaint()
    }
  }

  /**
   * Track editor test ride: loads `buffer` (a pack whose Easy level holds the tracks under test) and
   * starts riding Easy track `track` at once on the given bike (league 0-3). The bike goes into the
   * League setting too, so Restart keeps it. `perspective`, when given, sets the 3D view. Returns an
   * error message, or null.
   */
  startEditorTest(buffer: ArrayBuffer, league: number, track = 0, perspective?: boolean): string | null {
    const loader = this.micro.levelLoader
    if (loader === null) {
      return 'The game is not ready'
    }
    try {
      loader.loadFromBuffer(buffer.slice(0))
    } catch (error) {
      return error instanceof Error ? error.message : String(error)
    }
    this.activePackLabel = ''
    this.applyLoadedLevelPack(buffer, 'Editor test', 'editortest_', null)
    if (this.activePackLabel !== 'Editor test') {
      return 'The game refused the test pack'
    }
    const bike = Math.max(0, Math.min(3, league))
    const trackNo = Math.max(0, Math.min(loader.getTrackCount(0) - 1, track))
    this.settingStringLevel?.setCurrentOptionPos(0)
    this.settingsStringTrack?.setCurrentOptionPos(trackNo)
    if (this.settingsStringLeague !== null) {
      this.settingsStringLeague.setAvailableOptions(Math.max(this.settingsStringLeague.getMaxAvailableOptionPos(), bike))
      this.settingsStringLeague.setCurrentOptionPos(bike)
    }
    if (perspective !== undefined && this.perspectiveSetting !== null) {
      this.perspectiveSetting.setCurrentOptionPos(perspective ? 0 : 1)
      this.micro.gamePhysics?.applyPerspectiveOffset(perspective)
      LevelLoader.isEnabledPerspective = perspective
    }
    this.micro.gamePhysics?.disableGenerateInputAI()
    loader.loadLevel(0, trackNo)
    this.micro.gamePhysics?.setMotoLeague(bike)
    this.restartRequested = true
    this.micro.menuToGame()
    return null
  }

  private async loadBuiltInLevelPack(url: string, label: string, packPrefix: string): Promise<void> {
    try {
      const response = await fetch(url)
      if (!response.ok) {
        throw new Error(`HTTP ${response.status}`)
      }
      const buffer = await response.arrayBuffer()
      this.applyLoadedLevelPack(buffer, label, packPrefix, null)
    } catch (error) {
      const message = error instanceof Error ? error.message : String(error)
      this.showAlert('Load failed', message, null)
      this.repaint()
    }
  }

  private applyLoadedLevelPack(
    buffer: ArrayBuffer,
    label: string,
    packPrefix: string,
    fileHandle: FileSystemFileHandle | null,
  ): void {
    if (this.micro.levelLoader === null) {
      return
    }

    try {
      this.micro.levelLoader.loadFromBuffer(buffer)
    } catch (error) {
      const message = error instanceof Error ? error.message : String(error)
      this.showAlert('Invalid .mrg', message, null)
      this.repaint()
      return
    }

    this.recordManager?.setPackPrefix(packPrefix)
    this.activePackLabel = label
    this.activeMuseumId = null
    packSounds.setPack(null)
    this.loadedFileHandle = fileHandle
    this.levelNames = this.micro.levelLoader.levelNames
    for (let i = 0; i < 3; ++i) {
      this.selectedTrackByLevel[i] = 0
      this.unlockedTracksByLevel[i] = Math.max(0, this.levelNames[i].length - 1)
    }
    this.selectedLevelIndex = 0
    this.selectedTrackIndex = 0
    this.resumeLevelIndex = 0
    this.resumeTrackIndex = 0

    this.settingStringLevel?.setCurrentOptionPos(0)
    this.settingStringLevel?.setAvailableOptions(2)
    if (this.settingsStringTrack !== null && this.levelNames[0] !== undefined) {
      this.settingsStringTrack.setOptionsList(this.levelNames[0])
      this.settingsStringTrack.setCurrentOptionPos(0)
      this.refreshTrackBadges()
    }
    this.restartTrackAction?.setText(`Restart: ${this.micro.levelLoader.getName(0, 0)}`)
    this.nextTrackAction?.setText(`Next: ${this.micro.levelLoader.getName(0, 1)}`)

    this.onLevelPackChanged?.()
    if (this.micro.gamePhysics !== null) {
      this.micro.gamePhysics.resetSmth(true)
      this.micro.gamePhysics.enableGenerateInputAI()
      this.micro.gamePhysics.syncRenderStateFromSimulation()
    }

    this.rebuildLevelLoaderMenu()
    this.persistState()
    this.showAlert(`Loaded: ${label}`, `Loaded level pack: ${label}`, null)
    this.repaint()
  }

  /** The name of the level pack in the game, as the Load levels menu shows it. */
  getActivePackLabel(): string {
    return this.activePackLabel
  }

  /**
   * Opens the Cartridge Museum (loaded on first use). Opened from the Host game menu, or from Load levels
   * reached through it, the museum picks the server's pack instead of starting a ride.
   */
  async openMuseum(mode?: MuseumMode): Promise<void> {
    const hostMenu = this.multiplayerMenus?.hostMenu ?? null
    this.museumMode = mode ?? (hostMenu !== null && this.gameMenuLevelLoader?.getParentMenu() === hostMenu ? 'host' : 'ride')
    if (this.museum === null) {
      const { CartridgeMuseum } = await import('./museum/Museum.ts')
      const parent = document.querySelector<HTMLElement>('.app-root') ?? document.body
      this.museum = new CartridgeMuseum(parent, {
        insert: (exhibit, bytes, restored, start) => {
          if (this.museumMode === 'ride') {
            this.insertMuseumCartridge(exhibit, bytes, restored, start)
            return
          }
          this.insertMuseumCartridge(exhibit, bytes, restored, null)
          const mp = this.multiplayerMenus
          if (mp === null) return
          mp.pickHostTrack(start)
          this.openMenu(mp.hostMenu, true)
        },
        activeId: () => this.activeMuseumId ?? (this.activePackLabel === 'Original' ? 'original' : this.activePackLabel === '100% Pro Career' ? 'alt100' : null),
      })
    }
    this.micro.gameCanvas?.resetInputState()
    await this.museum.open(this.museumMode)
  }

  /** Puts a museum exhibit in the game; with `start`, rides that track at once. Highscores are kept per exhibit. */
  insertMuseumCartridge(exhibit: Exhibit, bytes: ArrayBuffer, restored: boolean, start: { level: number; track: number } | null): void {
    if (exhibit.id === 'original' || exhibit.id === 'alt100') {
      const [label, prefix] = exhibit.id === 'original' ? ['Original', ''] : ['100% Pro Career', 'alt100_']
      this.applyLoadedLevelPack(bytes, label, prefix, null)
    } else {
      const label = restored || exhibit.original !== null ? `${exhibit.title} (restored)` : exhibit.title
      this.applyLoadedLevelPack(bytes, label, `museum_${exhibit.id}${restored ? 'r' : ''}_`, null)
      if (this.activePackLabel !== label) return
      this.activeMuseumId = restored ? `${exhibit.id}:restored` : exhibit.id
      const sounds = exhibit.assets?.play
      if (sounds !== undefined) {
        packSounds.setPack(Object.fromEntries(Object.entries(sounds).map(([event, file]) => [event, fileUrl(file)])), LevelLoader.hashPack(new Uint8Array(bytes)))
      }
      this.saveCareerState()
    }
    const loader = this.micro.levelLoader
    if (start === null || loader === null || start.track >= loader.getTrackCount(start.level)) return
    this.settingStringLevel?.setCurrentOptionPos(start.level)
    if (this.settingsStringTrack !== null) {
      this.settingsStringTrack.setOptionsList(this.levelNames[start.level])
      this.settingsStringTrack.setCurrentOptionPos(start.track)
    }
    this.selectedTrackByLevel[start.level] = start.track
    this.resumeLevelIndex = start.level
    this.resumeTrackIndex = start.track
    this.micro.gamePhysics?.disableGenerateInputAI()
    loader.loadLevel(start.level, start.track)
    this.micro.gamePhysics?.setMotoLeague(this.settingsStringLeague?.getCurrentOptionPos() ?? 0)
    this.saveCareerState()
    this.restartRequested = true
    this.micro.menuToGame()
  }

  private hashString(value: string): string {
    let hash = 0x811c9dc5
    for (let i = 0; i < value.length; ++i) {
      hash ^= value.charCodeAt(i)
      hash = Math.imul(hash, 0x01000193)
    }
    return (hash >>> 0).toString(16)
  }

  private makeString(value: Uint8Array): string {
    return String.fromCharCode(value[0], value[1], value[2])
  }
}
