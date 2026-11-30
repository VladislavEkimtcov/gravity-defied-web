// Data for Main > Sharing: where other devices can open this game, and where to get the source.
import { SHARE_INFO_PATH, SOURCE_ZIP_PATH, isLoopbackHost, parseShareInfo } from './mp/protocol.ts'

const REPO_ZIP_URL = 'https://github.com/VladislavEkimtcov/gravity-defied-web/archive/refs/heads/main.zip'

export type SharingView = {
  /** True when served by a launcher (run.sh / run.ps1 / npm run dev). */
  launcher: boolean
  lan: string[]
  internet: string[]
  downloadUrl: string
}

function isPrivateIPv4(host: string): boolean {
  const m = /^(\d+)\.(\d+)\.\d+\.\d+$/.exec(host)
  if (m === null) return false
  const a = Number(m[1])
  const b = Number(m[2])
  return a === 10 || (a === 172 && b >= 16 && b <= 31) || (a === 192 && b === 168) || (a === 100 && b >= 64 && b <= 127) || (a === 169 && b === 254)
}

/** This page's own address, when it is one other people could reach over the internet. */
function publicPageUrl(): string | null {
  const host = location.hostname
  if (!/^https?:$/.test(location.protocol) || isLoopbackHost(host) || isPrivateIPv4(host) || host.endsWith('.local')) return null
  return `${location.origin}${location.pathname.replace(/[^/]*$/, '')}`
}

export async function loadSharingView(): Promise<SharingView> {
  const pageUrl = publicPageUrl()
  try {
    const res = await fetch(SHARE_INFO_PATH, { cache: 'no-store' })
    const info = res.ok ? parseShareInfo(await res.json()) : null
    if (info !== null) {
      const internet = [...info.internet]
      if (pageUrl !== null && !internet.includes(pageUrl) && !info.lan.includes(pageUrl)) internet.unshift(pageUrl)
      return { launcher: true, lan: info.lan, internet, downloadUrl: SOURCE_ZIP_PATH }
    }
  } catch {
    // static build (GitHub Pages) or launcher gone
  }
  return { launcher: false, lan: [], internet: pageUrl !== null ? [pageUrl] : [], downloadUrl: REPO_ZIP_URL }
}

export function downloadSource(url: string): void {
  const a = document.createElement('a')
  a.href = url
  a.download = 'gravity-defied-web.zip'
  a.rel = 'noopener'
  document.body.appendChild(a)
  a.click()
  a.remove()
}
