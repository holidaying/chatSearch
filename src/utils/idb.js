/**
 * 轻量 IndexedDB 封装 —— 用于「一人一档」模块缓存名单与提取结果
 * 不依赖任何第三方库，纯 Promise 风格 API。
 */

const DB_NAME = 'fusion-archive-cache'
const DB_VERSION = 1
const STORE = 'kv'

let dbPromise = null

function openDB() {
  if (dbPromise) return dbPromise
  dbPromise = new Promise((resolve, reject) => {
    if (!('indexedDB' in window)) {
      reject(new Error('当前环境不支持 IndexedDB'))
      return
    }
    const req = indexedDB.open(DB_NAME, DB_VERSION)
    req.onupgradeneeded = () => {
      const db = req.result
      if (!db.objectStoreNames.contains(STORE)) {
        db.createObjectStore(STORE)
      }
    }
    req.onsuccess = () => resolve(req.result)
    req.onerror = () => reject(req.error || new Error('IndexedDB 打开失败'))
  })
  return dbPromise
}

async function withStore(mode, fn) {
  const db = await openDB()
  return new Promise((resolve, reject) => {
    const tx = db.transaction(STORE, mode)
    const store = tx.objectStore(STORE)
    let request = null
    try {
      request = fn(store)
    } catch (e) {
      reject(e)
      return
    }
    // request.result 在 tx.oncomplete 时已就绪
    tx.oncomplete = () => resolve(request ? request.result : undefined)
    tx.onerror = () => reject(tx.error || new Error('IndexedDB 操作失败'))
    tx.onabort = () => reject(tx.error || new Error('IndexedDB 操作中断'))
  })
}

/**
 * IndexedDB 使用 structured clone，无法克隆 Vue 的 reactive Proxy
 * （会抛 DataCloneError）。这里统一做一次 JSON 序列化隔离，
 * 避免调用方误传 ref / reactive 对象导致写入静默失败。
 */
function toPlain(value) {
  if (value === null || value === undefined) return value
  try {
    return JSON.parse(JSON.stringify(value))
  } catch (e) {
    console.warn('[idb] 数据无法序列化，已跳过写入:', e)
    return undefined
  }
}

export async function idbSet(key, value) {
  const plain = toPlain(value)
  if (plain === undefined) return false
  await withStore('readwrite', (store) => store.put(plain, key))
  return true
}

export async function idbGet(key) {
  try {
    return await withStore('readonly', (store) => store.get(key))
  } catch (e) {
    console.warn('[idb] 读取失败:', e)
    return null
  }
}

export async function idbDel(key) {
  try {
    await withStore('readwrite', (store) => store.delete(key))
    return true
  } catch (e) {
    console.warn('[idb] 删除失败:', e)
    return false
  }
}

export async function idbClear() {
  try {
    await withStore('readwrite', (store) => store.clear())
    return true
  } catch (e) {
    console.warn('[idb] 清空失败:', e)
    return false
  }
}

export async function idbKeys() {
  try {
    return (await withStore('readonly', (store) => store.getAllKeys())) || []
  } catch (e) {
    console.warn('[idb] 读取键列表失败:', e)
    return []
  }
}
