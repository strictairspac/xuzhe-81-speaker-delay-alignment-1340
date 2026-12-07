import { meta } from './workspace'
import type { MapLayout, MapMoves, MapSeatMove, MapSnapshot, SheetOrientation } from './types'
import { diagnoseSheet, findSheet, seedMapLayout, seedMoves, validMoves } from '../domain/map'

/**
 * 底图版本与实地挪座分两个键存放：
 *  - 底图按「整套」快照存取（十张图 + 座号 + 剧场换算），读写时整份校验，绝不
 *    字段级合并，所以任何一次中断落到的都是完整旧版或完整新版，底图与座号必然
 *    对应。换图前先写「意向」，成功后才清除；读到时发现意向与当前版本对不上，
 *    就是中断，回退到整套旧版并给出重试入口。
 *  - 实地挪座由另一窗口按剧场坐标独立写入。本模块只读它，换图、重试、回退都
 *    不写这个键，因此挪座永远以剧场坐标为准。
 */

const headKey = meta.slug + ':map:head:v1'
const prevKey = meta.slug + ':map:prev:v1'
const movesKey = meta.slug + ':map:moves:v1'
const intentKey = meta.slug + ':map:intent:v1'

type Intent = { targetSheet: string; at: string }

function isFiniteNumber(value: unknown): value is number {
  return typeof value === 'number' && Number.isFinite(value)
}

function isPoint(value: unknown): value is { x: number; y: number } {
  return !!value && typeof value === 'object' && isFiniteNumber((value as { x: unknown }).x) && isFiniteNumber((value as { y: unknown }).y)
}

function validSheet(sheet: unknown): boolean {
  if (!sheet || typeof sheet !== 'object') return false
  const row = sheet as Record<string, unknown>
  if (typeof row.id !== 'string' || !row.id || typeof row.label !== 'string' || typeof row.note !== 'string') return false
  if (!isPoint(row.stageMid) || !isPoint(row.lastRowMid) || !isPoint(row.leftWall)) return false
  const positions = row.seatPositions
  if (!positions || typeof positions !== 'object' || Array.isArray(positions)) return false
  return Object.values(positions).every(isPoint)
}

export function validLayout(layout: unknown): layout is MapLayout {
  if (!layout || typeof layout !== 'object') return false
  const row = layout as Record<string, unknown>
  if (row.version !== 1 || !isFiniteNumber(row.revision) || typeof row.batch !== 'string') return false
  const theatre = row.theatre as Record<string, unknown> | undefined
  if (!theatre || !isPoint(theatre.stage) || !isPoint(theatre.last)) return false
  if (theatre.leftWallX !== null && !isFiniteNumber(theatre.leftWallX)) return false
  if (theatre.leftWallAt !== null && typeof theatre.leftWallAt !== 'string') return false
  if (!Array.isArray(row.sheets) || !row.sheets.length || !row.sheets.every(validSheet)) return false
  const sheets = row.sheets as MapLayout['sheets']
  if (typeof row.currentSheet !== 'string' || !sheets.some(sheet => sheet.id === row.currentSheet)) return false
  if (!Array.isArray(row.seats) || !row.seats.length) return false
  return row.seats.every(seat => {
    if (!seat || typeof seat !== 'object') return false
    const entry = seat as Record<string, unknown>
    if (typeof entry.id !== 'string' || !entry.id || typeof entry.no !== 'string' || typeof entry.name !== 'string') return false
    return sheets.every(sheet => isPoint(sheet.seatPositions[entry.id as string]))
  })
}

function readJSON(key: string): unknown {
  try {
    const raw = localStorage.getItem(key)
    return raw ? JSON.parse(raw) : undefined
  } catch {
    return undefined
  }
}

function writeJSON(key: string, value: unknown): string {
  try {
    localStorage.setItem(key, JSON.stringify(value))
    return ''
  } catch {
    return '浏览器无法保存底图更改，请释放存储空间后重试；当前整套底图仍完整可用。'
  }
}

function drop(key: string) {
  try {
    localStorage.removeItem(key)
  } catch {
    /* ignore */
  }
}

function readLayout(key: string): MapLayout | undefined {
  const value = readJSON(key)
  return validLayout(value) ? value : undefined
}

function readIntent(): Intent | undefined {
  const value = readJSON(intentKey)
  if (!value || typeof value !== 'object') return undefined
  const row = value as Record<string, unknown>
  return typeof row.targetSheet === 'string' && typeof row.at === 'string' ? { targetSheet: row.targetSheet, at: row.at } : undefined
}

function readMoves(): MapMoves {
  const value = readJSON(movesKey)
  return validMoves(value) ? value : seedMoves()
}

function stamp(layout: MapLayout): MapLayout {
  return { ...layout, revision: layout.revision + 1, updatedAt: new Date().toISOString() }
}

/** 写入一整套新版：先存旧版为回退点，再原子替换当前版本。 */
function writeVersion(next: MapLayout, previous: MapLayout | null): string {
  if (previous) {
    const prevError = writeJSON(prevKey, previous)
    if (prevError) return prevError
  }
  return writeJSON(headKey, next)
}

export function readMap(): MapSnapshot {
  const head = readLayout(headKey)
  const prev = readLayout(prevKey)
  const intent = readIntent()
  let layout: MapLayout
  let recovery: MapSnapshot['recovery'] = 'none'
  let notice = ''
  let tone: MapSnapshot['tone'] = 'good'
  let retry: MapSnapshot['intent'] = null

  if (head) {
    layout = head
  } else if (prev) {
    layout = prev
    recovery = 'old'
    notice = '上次换图未完整写入，已恢复到整套旧版底图；底图与座号仍然对应，可重试换图。'
    tone = 'warn'
    if (intent) retry = { targetSheet: intent.targetSheet, label: findSheet(layout, intent.targetSheet)?.label ?? '目标底图' }
  } else {
    layout = seedMapLayout()
    const fresh = localStorage.getItem(headKey) === null && localStorage.getItem(prevKey) === null
    if (fresh) {
      recovery = 'seed'
      writeVersion(layout, null)
    } else {
      recovery = 'invalid'
      notice = '底图存档无法识别，已装载同批十张初始底图。挪座记录未受影响。'
      tone = 'warn'
      writeVersion(layout, null)
    }
    if (intent) retry = { targetSheet: intent.targetSheet, label: findSheet(layout, intent.targetSheet)?.label ?? '目标底图' }
  }

  if (head && intent) {
    if (layout.currentSheet === intent.targetSheet) {
      // 新版其实完整写入了，只是中断在清理意向那一步。
      drop(intentKey)
    } else {
      // 当前整套版本完整可用，只是上次换图没有收尾；给出重试入口即可，不必回退。
      notice = '上次换图没有收尾，当前整套底图与座号仍对应，可重试换成' + (findSheet(layout, intent.targetSheet)?.label ?? '目标底图') + '。'
      tone = 'warn'
      retry = { targetSheet: intent.targetSheet, label: findSheet(layout, intent.targetSheet)?.label ?? '目标底图' }
    }
  }

  const rawMoves = localStorage.getItem(movesKey)
  const moves = readMoves()
  if (rawMoves !== null && !validMoves(readJSON(movesKey)) && !notice) {
    notice = '实地挪座记录暂时无法读取，本页只显示底图推算；不会覆盖另一窗口的写入。'
    tone = 'warn'
  }

  // 「换图重试不覆盖挪座」也含一次版本失败的情形：想换的这张底图已经写进去了，
  // 只是没能成为当前版本（例如另一窗口刚抢先换过）。此时继续沿用较新的版本，
  // 并清理掉已经完成过的新版记录，避免误报中断。
  if (head && prev && head.currentSheet === prev.currentSheet) {
    notice = notice || '另一窗口刚把底图换到同一张，当前版本完整可用。'
    drop(prevKey)
  }
  return { layout, moves, notice, tone, recovery, intent: retry }
}

export function createMapWorkspace() {
  let current = readMap()
  const observers = new Set<() => void>()
  function publish(next: MapSnapshot) {
    current = next
    for (const notify of observers) notify()
  }
  function reload() {
    publish(readMap())
  }
  function commit(next: MapLayout, message: string, tone: MapSnapshot['tone'] = 'good'): string {
    const error = writeVersion(next, current.layout)
    if (error) return error
    drop(intentKey)
    reload()
    if (message) publish({ ...current, notice: message, tone })
    return ''
  }

  return {
    snapshot: () => current,
    /** 另一窗口写入挪座、或回到本页时的刷新入口。 */
    reload,
    subscribe(notify: () => void) {
      observers.add(notify)
      return () => { observers.delete(notify) }
    },
    /** 换底图：写意向 → 整套写新版 → 清意向；只改底图键，不碰挪座键。 */
    switchSheet(sheetId: string) {
      const sheet = findSheet(current.layout, sheetId)
      if (!sheet) return '找不到这张底图。'
      if (sheetId === current.layout.currentSheet) return ''
      const intentError = writeJSON(intentKey, { targetSheet: sheetId, at: new Date().toISOString() })
      if (intentError) return intentError
      const next = stamp({ ...current.layout, currentSheet: sheetId })
      return commit(next, '已换成' + sheet.label + '。实地挪座仍以另一窗口写入的剧场坐标为准。')
    },
    /** 中断后的重试：从当前完整版本继续换到目标底图，不碰挪座。 */
    retry() {
      const intent = readIntent()
      if (!intent) {
        reload()
        return '没有待完成的换图记录。'
      }
      if (!findSheet(current.layout, intent.targetSheet)) {
        drop(intentKey)
        reload()
        return '目标底图不在当前版本中，已清除换图记录，整套旧版保持可用。'
      }
      return this.switchSheet(intent.targetSheet)
    },
    dismissIntent() {
      drop(intentKey)
      reload()
      publish({ ...current, notice: '已清除换图中断记录，保持整套旧版底图。', tone: 'warn' })
    },
    /** 按座号把整张左右翻转的底图校正为正向，底图与座号重新对应。 */
    normalize(sheetId: string) {
      const sheet = findSheet(current.layout, sheetId)
      if (!sheet) return '找不到这张底图。'
      const diagnosis = diagnoseSheet(current.layout, sheetId)
      if (diagnosis.state === 'mixed') return '这张底图只有部分座号对不上，请人工核对后再校正。'
      if (diagnosis.state !== 'mirrored') return '这张底图的座号与图面方向一致，无需校正。'
      const axes = sheet.stageMid.x
      const sheets = current.layout.sheets.map(row => {
        if (row.id !== sheetId) return row
        const flipped = (point: { x: number; y: number }) => ({ x: axes - (point.x - axes), y: point.y })
        return {
          ...row,
          note: row.note + ' · 已按座号校正为正向',
          leftWall: flipped(row.leftWall),
          seatPositions: Object.fromEntries(Object.entries(row.seatPositions).map(([key, point]) => [key, flipped(point)])),
        }
      })
      return commit(stamp({ ...current.layout, sheets }), '已把' + sheet.label + '按座号校正为正向，底图与座号现在对应。')
    },
    /** 补量左墙：按实测距离换算横向比例，此后各座位按实测落位。 */
    measureWallX(distance: number, guard: (layout: MapLayout, distance: number) => string) {
      const error = guard(current.layout, distance)
      if (error) return error
      const next = stamp({
        ...current.layout,
        theatre: {
          ...current.layout.theatre,
          leftWallX: current.layout.theatre.stage.x - distance,
          leftWallAt: new Date().toISOString(),
        },
      })
      return commit(next, '左墙已量为距中轴 ' + distance.toFixed(2) + ' m，各座位按实测落位。')
    },
    reset() {
      drop(headKey)
      drop(prevKey)
      drop(intentKey)
      reload()
    },
    keys: { headKey, prevKey, movesKey, intentKey },
  }
}

export type MapWorkspace = ReturnType<typeof createMapWorkspace>
export type { MapSeatMove, SheetOrientation }
