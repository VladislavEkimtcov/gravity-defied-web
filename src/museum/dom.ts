/** Small DOM builders the museum's rooms share. */
import { fileUrl } from './catalog.ts'

export type Child = Node | string | null | undefined | false
export function h<K extends keyof HTMLElementTagNameMap>(tag: K, attrs: Record<string, string | number | boolean | null | undefined> = {}, ...children: Child[]): HTMLElementTagNameMap[K] {
  const el = document.createElement(tag)
  for (const [k, v] of Object.entries(attrs)) {
    if (v === null || v === undefined || v === false) continue
    if (k === 'class') el.className = String(v)
    else if (k === 'text') el.textContent = String(v)
    else el.setAttribute(k, v === true ? '' : String(v))
  }
  for (const c of children) if (c !== null && c !== undefined && c !== false) el.append(c)
  return el
}

export function button(cls: string, text: string, onClick: () => void, attrs: Record<string, string | number | boolean | null | undefined> = {}): HTMLButtonElement {
  const b = h('button', { type: 'button', class: cls, text, ...attrs })
  b.addEventListener('click', onClick)
  return b
}

/** A picture from the archive. */
export function img(src: string, alt: string, cls: string, onFail: () => void): HTMLImageElement {
  const el = h('img', { src: fileUrl(src), alt, class: cls, loading: 'lazy', decoding: 'async' })
  el.addEventListener('error', onFail, { once: true })
  return el
}
