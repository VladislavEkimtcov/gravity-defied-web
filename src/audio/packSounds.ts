/**
 * The sounds of the pack in the game. The mods that had any played them at four moments, read from their code:
 * a tune for as long as a menu is open, and a jingle for a crash, a finish on both wheels and a wheelie finish.
 */
import { parseMidi, type MidiSong } from './midi.ts'
import { synth, type Playback } from './synth.ts'

export type SoundEvent = 'crash' | 'wheelie' | 'finish'
/** URLs of MIDI files by moment. */
export type PackSoundUrls = Partial<Record<SoundEvent | 'menu', string>>

const STORAGE_KEY = 'gd_pack_sounds'

const songs = new Map<string, Promise<MidiSong>>()
export function loadSong(url: string): Promise<MidiSong> {
  let song = songs.get(url)
  if (song === undefined) {
    song = fetch(url).then(async (r) => {
      if (!r.ok) throw new Error(`HTTP ${r.status}`)
      return parseMidi(new Uint8Array(await r.arrayBuffer()))
    })
    song.catch(() => songs.delete(url))
    songs.set(url, song)
  }
  return song
}

class PackSounds {
  private urls: PackSoundUrls = {}
  private packHash: string | null = null
  private inGame = true
  private menuOpen = false
  private menu: Playback | null = null
  private jingle: Playback | null = null
  /** Counts pack and menu changes, so a tune that loads late does not start. */
  private turn = 0
  private on = true
  persistenceDisabled = false

  constructor() {
    try {
      this.on = localStorage.getItem(STORAGE_KEY) !== 'off'
    } catch {
      // storage unavailable
    }
    // Browsers keep a page silent until it is touched: after a reload the menu tune waits for that.
    if (typeof window !== 'undefined') for (const type of ['pointerdown', 'keydown', 'touchend']) window.addEventListener(type, () => synth.unlock(), { capture: true, passive: true })
  }

  get enabled(): boolean {
    return this.on
  }

  setEnabled(on: boolean): void {
    if (on === this.on) return
    this.on = on
    if (!this.persistenceDisabled) {
      try {
        localStorage.setItem(STORAGE_KEY, on ? 'on' : 'off')
      } catch {
        // storage unavailable
      }
    }
    this.stopJingle()
    this.sync()
  }

  /** The sounds of the pack now in the game (LevelLoader.hashPack() names it); null for a pack without any. */
  setPack(urls: PackSoundUrls | null, packHash: string | null = null): void {
    this.packHash = packHash
    this.stopJingle()
    this.menu?.stop()
    this.menu = null
    this.urls = urls ?? {}
    for (const url of Object.values(this.urls)) void loadSong(url).catch(() => undefined)
    this.sync()
  }

  /** Call as often as you like: the pack being ridden. A server's pack in place of the player's own is ridden without its sounds. */
  setRiddenPack(packHash: string): void {
    const inGame = this.packHash === packHash
    if (inGame === this.inGame) return
    this.inGame = inGame
    if (!inGame) this.stopJingle()
    this.sync()
  }

  private stopJingle(): void {
    ++this.turn
    this.jingle?.stop()
    this.jingle = null
  }

  /** Call as often as you like: whether a menu is on the screen. */
  setMenuOpen(open: boolean): void {
    if (open === this.menuOpen) return
    this.menuOpen = open
    // Some finish tunes run for minutes: they end when the next ride starts.
    if (!open) this.stopJingle()
    this.sync()
  }

  play(event: SoundEvent): void {
    const url = this.urls[event]
    if (url === undefined || !this.on || !this.inGame) return
    const turn = ++this.turn
    void loadSong(url).then((song) => {
      if (turn !== this.turn) return
      this.jingle?.stop()
      this.jingle = synth.play(song, {
        onEnd: () => {
          this.jingle = null
          this.sync()
        },
      })
    }, () => undefined)
  }

  /** Starts or stops the menu tune to match the screen. A finish jingle plays out before the tune starts. */
  private sync(): void {
    const url = this.menuOpen && this.on && this.inGame ? this.urls.menu : undefined
    if (url === undefined) {
      this.menu?.stop()
      this.menu = null
      return
    }
    if (this.menu !== null || this.jingle !== null) return
    const turn = ++this.turn
    void loadSong(url).then((song) => {
      if (turn !== this.turn || !this.menuOpen || !this.on || this.menu !== null) return
      this.menu = synth.play(song, { loop: true })
    }, () => undefined)
  }
}

export const packSounds = new PackSounds()
