/**
 * 本机存储 —— 没有服务端：草稿、历史、笔记、反馈只保存在这台设备的浏览器里。
 * localStorage 存小体积 JSON（身份、设置、清单），IndexedDB 存图片 Blob 与大对象。
 */
import { useCallback, useEffect, useRef, useState } from 'react'

const NS = 'food-verified:'
const SYNC_EVENT = 'fv-kv-sync'

/* ============ localStorage ============ */

export function readKV<T>(key: string, fallback: T): T {
  try {
    const raw = localStorage.getItem(NS + key)
    if (raw === null) return fallback
    return JSON.parse(raw) as T
  } catch {
    return fallback
  }
}

export function writeKV<T>(key: string, value: T): void {
  try {
    localStorage.setItem(NS + key, JSON.stringify(value))
    window.dispatchEvent(new CustomEvent(SYNC_EVENT, { detail: key }))
  } catch {
    /* 存储不可用：仅本次会话有效 */
  }
}

export function removeKV(key: string): void {
  try {
    localStorage.removeItem(NS + key)
    window.dispatchEvent(new CustomEvent(SYNC_EVENT, { detail: key }))
  } catch {
    /* ignore */
  }
}

export function listKVKeys(): string[] {
  const keys: string[] = []
  try {
    for (let i = 0; i < localStorage.length; i += 1) {
      const k = localStorage.key(i)
      if (k && k.startsWith(NS)) keys.push(k.slice(NS.length))
    }
  } catch {
    /* ignore */
  }
  return keys
}

export function useKV<T>(key: string, initial: T): [T, (value: T | ((prev: T) => T)) => void] {
  const [value, setValue] = useState<T>(() => readKV(key, initial))
  const valueRef = useRef(value)
  valueRef.current = value

  useEffect(() => {
    const handler = (e: Event) => {
      const detail = (e as CustomEvent<string>).detail
      if (detail === key || detail === '*') setValue(readKV(key, initial))
    }
    window.addEventListener(SYNC_EVENT, handler)
    return () => window.removeEventListener(SYNC_EVENT, handler)
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [key])

  const update = useCallback(
    (next: T | ((prev: T) => T)) => {
      // 在状态更新函数之外完成写盘与广播，避免在 React 更新阶段触发副作用
      const resolved = typeof next === 'function' ? (next as (p: T) => T)(valueRef.current) : next
      valueRef.current = resolved
      writeKV(key, resolved)
      setValue(resolved)
    },
    [key],
  )

  return [value, update]
}

export function storageAvailable(): boolean {
  try {
    const k = `${NS}probe`
    localStorage.setItem(k, '1')
    localStorage.removeItem(k)
    return true
  } catch {
    return false
  }
}

/* ============ 身份 ============ */

export function uid(): string {
  const c = globalThis.crypto
  if (c && 'randomUUID' in c) return c.randomUUID()
  return `id-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 10)}`
}

export interface Identity {
  visitorId: string
  nickname: string
  createdAt: string
}

export function getIdentity(kind: 'user' | 'merchant'): Identity {
  const key = `identity:${kind}`
  const existing = readKV<Identity | null>(key, null)
  if (existing) return existing
  const suffix = uid().slice(0, 4).toUpperCase()
  const created: Identity = {
    visitorId: uid(),
    nickname: kind === 'user' ? `访客-${suffix}` : `小店-${suffix}`,
    createdAt: new Date().toISOString(),
  }
  writeKV(key, created)
  return created
}

export function setNickname(kind: 'user' | 'merchant', nickname: string): Identity {
  const id = getIdentity(kind)
  const next = { ...id, nickname: nickname.trim() || id.nickname }
  writeKV(`identity:${kind}`, next)
  return next
}

/* ============ IndexedDB（图片与大对象） ============ */

const DB_NAME = 'food-verified'
const DB_VERSION = 1
const STORES = ['kv', 'images'] as const
type StoreName = (typeof STORES)[number]

const memory = new Map<string, unknown>()

function openDb(): Promise<IDBDatabase> {
  return new Promise((resolve, reject) => {
    if (typeof indexedDB === 'undefined') {
      reject(new Error('IndexedDB unavailable'))
      return
    }
    const req = indexedDB.open(DB_NAME, DB_VERSION)
    req.onupgradeneeded = () => {
      const db = req.result
      for (const s of STORES) {
        if (!db.objectStoreNames.contains(s)) db.createObjectStore(s)
      }
    }
    req.onsuccess = () => resolve(req.result)
    req.onerror = () => reject(req.error ?? new Error('IndexedDB open failed'))
  })
}

async function withStore<T>(store: StoreName, mode: IDBTransactionMode, fn: (s: IDBObjectStore) => IDBRequest<T>): Promise<T> {
  const db = await openDb()
  return new Promise<T>((resolve, reject) => {
    let result!: T
    let settled = false
    const finish = (err?: unknown) => {
      if (settled) return
      settled = true
      try {
        db.close()
      } catch {
        /* ignore */
      }
      if (err) reject(err)
      else resolve(result)
    }
    let tx: IDBTransaction
    try {
      tx = db.transaction(store, mode)
    } catch (e) {
      finish(e)
      return
    }
    tx.oncomplete = () => finish()
    tx.onerror = () => finish(tx.error ?? new Error('IndexedDB transaction failed'))
    tx.onabort = () => finish(tx.error ?? new Error('IndexedDB transaction aborted'))
    try {
      const req = fn(tx.objectStore(store))
      req.onsuccess = () => {
        result = req.result
      }
      req.onerror = () => finish(req.error ?? new Error('IndexedDB request failed'))
    } catch (e) {
      try {
        tx.abort()
      } catch {
        /* ignore */
      }
      finish(e)
    }
  })
}

export async function idbPut<T>(store: StoreName, key: string, value: T): Promise<void> {
  memory.set(`${store}:${key}`, value)
  try {
    await withStore(store, 'readwrite', (s) => s.put(value as unknown as IDBValidKey, key))
  } catch {
    /* 降级为仅本次会话 */
  }
}

export async function idbGet<T>(store: StoreName, key: string): Promise<T | undefined> {
  try {
    const v = await withStore<T | undefined>(store, 'readonly', (s) => s.get(key) as IDBRequest<T | undefined>)
    if (v !== undefined) return v
  } catch {
    /* fall through */
  }
  return memory.get(`${store}:${key}`) as T | undefined
}

export async function idbDel(store: StoreName, key: string): Promise<void> {
  memory.delete(`${store}:${key}`)
  try {
    await withStore(store, 'readwrite', (s) => s.delete(key))
  } catch {
    /* ignore */
  }
}

export async function idbKeys(store: StoreName): Promise<string[]> {
  try {
    return await withStore<string[]>(store, 'readonly', (s) => s.getAllKeys() as IDBRequest<string[]>)
  } catch {
    return [...memory.keys()].filter((k) => k.startsWith(`${store}:`)).map((k) => k.slice(store.length + 1))
  }
}

/* ============ 备份导出 / 导入 ============ */

export interface BackupFile {
  app: 'food-verified'
  version: 1
  exportedAt: string
  kv: Record<string, unknown>
}

export function exportBackup(): BackupFile {
  const kv: Record<string, unknown> = {}
  for (const k of listKVKeys()) kv[k] = readKV(k, null)
  return { app: 'food-verified', version: 1, exportedAt: new Date().toISOString(), kv }
}

export function importBackup(file: BackupFile, mode: 'merge' | 'overwrite' = 'merge'): { imported: number } {
  if (!file || file.app !== 'food-verified' || file.version !== 1 || typeof file.kv !== 'object' || Array.isArray(file.kv)) {
    throw new Error('备份文件格式不正确')
  }
  const snapshot = new Map<string, string | null>()
  const touched: string[] = []
  let imported = 0
  try {
    for (const [k, v] of Object.entries(file.kv)) {
      if (!k || typeof k !== 'string') continue
      const fullKey = NS + k
      if (mode === 'merge' && localStorage.getItem(fullKey) !== null) continue
      snapshot.set(fullKey, localStorage.getItem(fullKey))
      localStorage.setItem(fullKey, JSON.stringify(v))
      touched.push(k)
      imported += 1
    }
  } catch {
    // 中途失败时恢复已改动的键，避免留下半份导入数据
    for (const [fullKey, prev] of snapshot.entries()) {
      try {
        if (prev === null) localStorage.removeItem(fullKey)
        else localStorage.setItem(fullKey, prev)
      } catch {
        /* ignore rollback failure */
      }
    }
    throw new Error('导入未完成：浏览器存储空间不足或被禁用，原有数据已保留。')
  }
  for (const k of touched) window.dispatchEvent(new CustomEvent(SYNC_EVENT, { detail: k }))
  window.dispatchEvent(new CustomEvent(SYNC_EVENT, { detail: '*' }))
  return { imported }
}

export function downloadJson(filename: string, data: unknown): void {
  const blob = new Blob([JSON.stringify(data, null, 2)], { type: 'application/json;charset=utf-8' })
  const url = URL.createObjectURL(blob)
  const a = document.createElement('a')
  a.href = url
  a.download = filename
  document.body.appendChild(a)
  a.click()
  a.remove()
  URL.revokeObjectURL(url)
}
