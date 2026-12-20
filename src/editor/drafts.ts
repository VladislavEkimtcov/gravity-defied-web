/**
 * Unsaved work, kept in IndexedDB: one draft per browser tab (a session id in sessionStorage), so two
 * tabs never overwrite each other's drafts. A reload restores the tab's own draft; other tabs' drafts
 * are offered in the Recover dialog.
 */
import type { NameEncoding, Pack } from './mrg.ts'

export interface DraftSource {
  root: string
  path: string
  writable: boolean
}

export interface Draft {
  id: string
  label: string
  source: DraftSource | null
  encoding: NameEncoding
  level: number
  track: number
  pack: Pack
  at: number
}

const DB = 'gd-track-builder'
const STORE = 'drafts'
const SESSION_KEY = 'gd-track-builder-session'

export function sessionId(): string {
  let id = sessionStorage.getItem(SESSION_KEY)
  if (id === null) {
    id = `${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 8)}`
    sessionStorage.setItem(SESSION_KEY, id)
  }
  return id
}

function open(): Promise<IDBDatabase> {
  return new Promise((resolve, reject) => {
    const req = indexedDB.open(DB, 1)
    req.onupgradeneeded = () => req.result.createObjectStore(STORE, { keyPath: 'id' })
    req.onsuccess = () => resolve(req.result)
    req.onerror = () => reject(req.error ?? new Error('IndexedDB is unavailable'))
  })
}

async function run<T>(mode: IDBTransactionMode, fn: (store: IDBObjectStore) => IDBRequest<T>): Promise<T> {
  const db = await open()
  try {
    return await new Promise<T>((resolve, reject) => {
      const req = fn(db.transaction(STORE, mode).objectStore(STORE))
      req.onsuccess = () => resolve(req.result)
      req.onerror = () => reject(req.error ?? new Error('IndexedDB request failed'))
    })
  } finally {
    db.close()
  }
}

export function putDraft(d: Draft): Promise<IDBValidKey> {
  return run('readwrite', (s) => s.put(d))
}

export function deleteDraft(id: string): Promise<undefined> {
  return run('readwrite', (s) => s.delete(id))
}

export function getDraft(id: string): Promise<Draft | undefined> {
  return run('readonly', (s) => s.get(id) as IDBRequest<Draft | undefined>)
}

export async function listDrafts(): Promise<Draft[]> {
  const all = await run('readonly', (s) => s.getAll() as IDBRequest<Draft[]>)
  return all.sort((a, b) => b.at - a.at)
}
