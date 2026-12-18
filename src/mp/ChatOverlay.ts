import type { ChatEntry } from './MpSession.ts'

const MESSAGE_TTL_MS = 15000
const MAX_CLOSED_MESSAGES = 5

export type ChatOverlayHandlers = {
  getMessages: () => readonly ChatEntry[]
  onSend: (text: string) => boolean
  onBeforeOpen: () => void
}

/** Top-left multiplayer chat overlay with Unicode and IME-safe input. */
export class ChatOverlay {
  private readonly container: HTMLDivElement
  private readonly toggleBtn: HTMLButtonElement
  private readonly form: HTMLFormElement
  private readonly input: HTMLInputElement
  private readonly list: HTMLUListElement
  private readonly handlers: ChatOverlayHandlers
  private visible = false
  private opened = false
  private expiryTimer: ReturnType<typeof setTimeout> | null = null
  private lastCompositionEndAt: number | null = null

  constructor(root: HTMLElement, handlers: ChatOverlayHandlers) {
    this.handlers = handlers

    this.container = document.createElement('div')
    this.container.className = 'mp-chat'
    this.container.hidden = true

    this.toggleBtn = document.createElement('button')
    this.toggleBtn.type = 'button'
    this.toggleBtn.className = 'mp-chat-toggle'
    this.toggleBtn.setAttribute('aria-label', 'Open chat')
    this.toggleBtn.textContent = 'Chat '
    const keyHint = document.createElement('span')
    keyHint.className = 'mp-chat-key'
    keyHint.setAttribute('aria-hidden', 'true')
    keyHint.textContent = 'T'
    this.toggleBtn.append(keyHint)
    this.toggleBtn.addEventListener('pointerdown', (event) => {
      event.stopPropagation()
    })
    this.toggleBtn.addEventListener('click', () => {
      this.handlers.onBeforeOpen()
      this.open()
    })

    this.form = document.createElement('form')
    this.form.className = 'mp-chat-form'
    this.form.hidden = true

    const label = document.createElement('label')
    label.htmlFor = 'mp-chat-input'
    label.className = 'visually-hidden'
    label.textContent = 'Chat message'

    this.input = document.createElement('input')
    this.input.id = 'mp-chat-input'
    this.input.className = 'mp-chat-input'
    this.input.type = 'text'
    this.input.dir = 'auto'
    this.input.maxLength = 512
    this.input.autocomplete = 'off'
    this.input.enterKeyHint = 'send'
    this.input.placeholder = 'Say something…'

    const sendBtn = document.createElement('button')
    sendBtn.type = 'submit'
    sendBtn.className = 'mp-chat-send'
    sendBtn.textContent = 'Send'

    this.form.append(label, this.input, sendBtn)

    this.list = document.createElement('ul')
    this.list.className = 'mp-chat-messages'
    this.list.setAttribute('role', 'log')
    this.list.setAttribute('aria-live', 'polite')
    this.list.setAttribute('aria-label', 'Multiplayer chat')
    this.list.hidden = true

    this.container.append(this.toggleBtn, this.form, this.list)
    root.append(this.container)

    this.input.addEventListener('compositionend', (event) => {
      this.lastCompositionEndAt = event.timeStamp
    })

    this.input.addEventListener('keydown', (event) => {
      event.stopPropagation()
      if (event.key === 'Escape') {
        event.preventDefault()
        this.close()
        return
      }
      if (event.key === 'Enter') {
        event.preventDefault()
        if (
          event.isComposing ||
          event.keyCode === 229 ||
          (this.lastCompositionEndAt !== null && Math.abs(event.timeStamp - this.lastCompositionEndAt) < 50)
        ) {
          return
        }
        this.form.requestSubmit()
      }
    })

    this.input.addEventListener('keyup', (event) => {
      event.stopPropagation()
    })

    this.form.addEventListener('pointerdown', (event) => {
      event.stopPropagation()
    })

    this.form.addEventListener('submit', (event) => {
      event.preventDefault()
      const text = this.input.value
      this.input.value = ''
      if (text.trim().length > 0) {
        this.handlers.onSend(text)
      }
      this.close()
    })

    this.form.addEventListener('focusout', (event) => {
      if (!this.opened) return
      const next = event.relatedTarget as Node | null
      if (next === null || !this.form.contains(next)) {
        this.close()
      }
    })
  }

  isOpen(): boolean {
    return this.opened
  }

  containsTarget(target: EventTarget | null): boolean {
    return target instanceof Node && this.container.contains(target)
  }

  setVisible(visible: boolean): void {
    if (this.visible === visible) return
    this.visible = visible
    this.container.hidden = !visible
    if (!visible) {
      this.close()
      this.clearTimer()
    } else {
      this.renderMessages()
    }
  }

  open(): void {
    if (!this.visible || this.opened) return
    this.opened = true
    this.container.classList.add('open')
    this.toggleBtn.hidden = true
    this.form.hidden = false
    this.renderMessages()
    this.input.focus()
  }

  close(): void {
    if (!this.opened) return
    this.opened = false
    this.container.classList.remove('open')
    this.form.hidden = true
    this.toggleBtn.hidden = false
    if (document.activeElement === this.input) {
      this.input.blur()
    }
    this.renderMessages()
  }

  renderMessages(): void {
    this.clearTimer()
    if (!this.visible) return

    const all = this.handlers.getMessages()
    const now = performance.now()
    const shown = this.opened
      ? all
      : all.filter((m) => now - m.receivedAt < MESSAGE_TTL_MS).slice(-MAX_CLOSED_MESSAGES)

    this.list.replaceChildren(
      ...shown.map((m) => {
        const li = document.createElement('li')
        li.className = 'mp-chat-item'

        const author = document.createElement('span')
        author.className = 'mp-chat-author'
        author.style.setProperty('--chat-hue', String(m.hue))
        author.textContent = `${m.name}:`

        const text = document.createElement('span')
        text.className = 'mp-chat-text'
        text.dir = 'auto'
        text.textContent = m.text

        li.append(author, ' ', text)
        return li
      }),
    )

    this.list.hidden = shown.length === 0
    if (this.opened && shown.length > 0) {
      this.list.scrollTop = this.list.scrollHeight
    }

    if (!this.opened && shown.length > 0) {
      const oldest = shown[0]
      const waitMs = Math.max(50, MESSAGE_TTL_MS - (now - oldest.receivedAt) + 20)
      this.expiryTimer = setTimeout(() => {
        this.renderMessages()
      }, waitMs)
    }
  }

  private clearTimer(): void {
    if (this.expiryTimer !== null) {
      clearTimeout(this.expiryTimer)
      this.expiryTimer = null
    }
  }
}
