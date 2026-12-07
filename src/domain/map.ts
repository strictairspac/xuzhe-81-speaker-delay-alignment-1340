import type {
  MapLayout,
  MapMoves,
  MapPoint,
  MapSeat,
  MapSheet,
  PlacedSeat,
  SeatSide,
  SeatStatus,
  SheetOrientation,
} from '../core/types'

/**
 * 底图是剧场的示意图扫描。台口中点与末排中点都在中轴线上，所以这两点只能
 * 校准纵向比例和 0 点，不能校准横向比例，也不能判断左右是否翻转；横向只能
 * 靠左墙标记的实测距离来确定，因此左墙未量时偏离中轴的座位都记为「待核」。
 *
 * 座号遵循剧场惯例：面向舞台，单号在左、双号在右。把每个座号与它在图面上
 * 画在哪一侧做比对，就能发现整张左右翻转的底图。
 */

export const SHEET_WIDTH = 1000
export const SHEET_HEIGHT = 1400
export const SHEET_CENTRE = 500
export const STAGE_V = 120
export const LAST_ROW_V = 1240
export const LEFT_WALL_V = 660
export const LEFT_WALL_U = 40

export const SIDE_RULE = '面向舞台，单号在左、双号在右'
export const WALL_RULE = '左墙标记距中轴，向左量取正值'

export const seedSeats: MapSeat[] = [
  { id: 'seat-jia', no: '1', name: '甲座' },
  { id: 'seat-yi', no: '2', name: '乙座' },
  { id: 'seat-bing', no: '3', name: '丙座' },
  { id: 'seat-ding', no: '4', name: '丁座' },
  { id: 'seat-wu', no: '5', name: '戊座' },
  { id: 'seat-ji', no: '6', name: '己座' },
  { id: 'seat-geng', no: '7', name: '庚座' },
  { id: 'seat-xin', no: '8', name: '辛座' },
]

const uprightPositions: Record<string, MapPoint> = {
  'seat-jia': { x: 400, y: 430 },
  'seat-yi': { x: 600, y: 430 },
  'seat-bing': { x: 300, y: 660 },
  'seat-ding': { x: 700, y: 660 },
  'seat-wu': { x: 200, y: 890 },
  'seat-ji': { x: 800, y: 890 },
  'seat-geng': { x: 100, y: 1120 },
  'seat-xin': { x: 900, y: 1120 },
}

function mirrorX(point: MapPoint): MapPoint {
  return { x: SHEET_WIDTH - point.x, y: point.y }
}

function sheetPositions(mirrored: boolean): Record<string, MapPoint> {
  const positions: Record<string, MapPoint> = {}
  for (const seat of seedSeats) {
    const point = uprightPositions[seat.id]
    positions[seat.id] = mirrored ? mirrorX(point) : { ...point }
  }
  return positions
}

function makeSheet(index: number, mirrored: boolean): MapSheet {
  return {
    id: 'sheet-' + String(index).padStart(2, '0'),
    label: '第' + index + '张',
    note: '同批巡检底图 · 台口与末排中点已对齐',
    stageMid: { x: SHEET_CENTRE, y: STAGE_V },
    lastRowMid: { x: SHEET_CENTRE, y: LAST_ROW_V },
    leftWall: mirrored ? mirrorX({ x: LEFT_WALL_U, y: LEFT_WALL_V }) : { x: LEFT_WALL_U, y: LEFT_WALL_V },
    seatPositions: sheetPositions(mirrored),
  }
}

/** 同批十张：九张正向，第六张左右翻转。 */
export function seedMapLayout(): MapLayout {
  const sheets = Array.from({ length: 10 }, (_, offset) => makeSheet(offset + 1, offset === 5))
  return {
    version: 1,
    revision: 1,
    updatedAt: new Date().toISOString(),
    batch: '同批十张底图',
    currentSheet: sheets[0].id,
    theatre: { stage: { x: 0, y: 0 }, last: { x: 0, y: 20 }, leftWallX: null, leftWallAt: null },
    sheets,
    seats: seedSeats.map(seat => ({ ...seat })),
  }
}

export function seedMoves(): MapMoves {
  return { version: 1, updatedAt: new Date().toISOString(), moves: {} }
}

export function numberSide(no: string): SeatSide | null {
  const value = Number(no)
  if (!Number.isFinite(value) || value <= 0) return null
  return Math.floor(value) % 2 === 1 ? 'left' : 'right'
}

export function sideOfLateral(lateral: number, tolerance = 0.05): SeatSide {
  if (lateral < -tolerance) return 'left'
  if (lateral > tolerance) return 'right'
  return 'center'
}

export function sideLabel(side: SeatSide | null): string {
  return side === 'left' ? '左' : side === 'right' ? '右' : side === 'center' ? '中轴' : '待核'
}

export function findSheet(layout: MapLayout, sheetId: string): MapSheet | undefined {
  return layout.sheets.find(sheet => sheet.id === sheetId)
}

export type SheetDiagnosis = {
  state: SheetOrientation | 'mixed' | 'unknown'
  conflicts: number
  checked: number
  conflictedSeats: string[]
}

/**
 * 逐座比对「座号应有的左右」与「图面画出的左右」。整张都与座号相反，就是整张
 * 左右翻转；台口与末排两个中轴锚点看不出这件事，只有座号能看出来。
 */
export function diagnoseSheet(layout: MapLayout, sheetId: string): SheetDiagnosis {
  const sheet = findSheet(layout, sheetId)
  const empty: SheetDiagnosis = { state: 'unknown', conflicts: 0, checked: 0, conflictedSeats: [] }
  if (!sheet) return empty
  const centre = sheet.stageMid.x
  let conflicts = 0
  let checked = 0
  const conflictedSeats: string[] = []
  for (const seat of layout.seats) {
    const presumed = numberSide(seat.no)
    const point = sheet.seatPositions[seat.id]
    if (!presumed || !point) continue
    checked++
    const drawn = sideOfLateral(point.x - centre, 1)
    if (drawn !== presumed && drawn !== 'center') {
      conflicts++
      conflictedSeats.push(seat.name)
    }
  }
  const state: SheetDiagnosis['state'] =
    checked === 0 ? 'unknown' : conflicts === 0 ? 'upright' : conflicts === checked ? 'mirrored' : 'mixed'
  return { state, conflicts, checked, conflictedSeats }
}

export function batchDiagnosis(layout: MapLayout) {
  const tally = { upright: 0, mirrored: 0, mixed: 0, unknown: 0, total: layout.sheets.length }
  for (const sheet of layout.sheets) {
    const state = diagnoseSheet(layout, sheet.id).state
    if (state === 'upright') tally.upright++
    else if (state === 'mirrored') tally.mirrored++
    else if (state === 'mixed') tally.mixed++
    else tally.unknown++
  }
  return tally
}

export type SheetScale = {
  centreX: number
  stageV: number
  sx: number | null
  sy: number | null
  measured: boolean
}

export function sheetScale(layout: MapLayout, sheetId: string): SheetScale {
  const sheet = findSheet(layout, sheetId)
  if (!sheet) return { centreX: SHEET_CENTRE, stageV: STAGE_V, sx: null, sy: null, measured: false }
  const spanY = sheet.lastRowMid.y - sheet.stageMid.y
  const spanTheatre = layout.theatre.last.y - layout.theatre.stage.y
  const sy = Math.abs(spanY) > 1e-9 ? spanTheatre / spanY : null
  const wallSpan = sheet.leftWall.x - sheet.stageMid.x
  const canMeasure = layout.theatre.leftWallX !== null && Math.abs(wallSpan) > 1e-6
  const sx = canMeasure ? (layout.theatre.leftWallX! - layout.theatre.stage.x) / wallSpan : null
  return {
    centreX: sheet.stageMid.x,
    stageV: sheet.stageMid.y,
    sx: Number.isFinite(sx) ? sx : null,
    sy: Number.isFinite(sy) ? sy : null,
    measured: canMeasure,
  }
}

export function toTheatre(layout: MapLayout, sheetId: string, point: MapPoint): { x: number; y: number } | null {
  const scale = sheetScale(layout, sheetId)
  if (scale.sx === null || scale.sy === null) return null
  return {
    x: layout.theatre.stage.x + scale.sx * (point.x - scale.centreX),
    y: layout.theatre.stage.y + scale.sy * (point.y - scale.stageV),
  }
}

export function toSheet(layout: MapLayout, sheetId: string, x: number, y: number): MapPoint | null {
  const scale = sheetScale(layout, sheetId)
  if (scale.sx === null || scale.sy === null) return null
  return {
    x: scale.centreX + (x - layout.theatre.stage.x) / scale.sx,
    y: scale.stageV + (y - layout.theatre.stage.y) / scale.sy,
  }
}

/**
 * 实地挪座由另一窗口按剧场坐标写入，天然已定位置且优先于底图推算；其余座位
 * 只在左墙实测之后才由底图换算成实际横向位置（「按实测落位」），此前一律待核。
 */
export function placeSeats(layout: MapLayout, moves: MapMoves): PlacedSeat[] {
  const sheet = findSheet(layout, layout.currentSheet)
  const scale = sheetScale(layout, layout.currentSheet)
  const centre = layout.theatre.stage.x
  return layout.seats.map(seat => {
    const point = sheet?.seatPositions[seat.id] ?? { x: SHEET_CENTRE, y: STAGE_V }
    const move = moves.moves[seat.id]
    const presumedSide = numberSide(seat.no)
    let sheetX = point.x
    let sheetY = point.y
    let x: number | null = null
    let y: number | null = scale.sy === null ? null : layout.theatre.stage.y + scale.sy * (point.y - scale.stageV)
    let side: SeatSide | null = null
    let status: SeatStatus = 'pending'
    let source: PlacedSeat['source'] = 'sheet'
    if (move && Number.isFinite(move.x) && Number.isFinite(move.y)) {
      x = move.x
      y = move.y
      side = sideOfLateral(move.x - centre)
      status = 'settled'
      source = 'field'
      const onSheet = toSheet(layout, layout.currentSheet, move.x, move.y)
      if (onSheet) {
        sheetX = onSheet.x
        sheetY = onSheet.y
      } else if (scale.sy !== null) {
        sheetY = scale.stageV + (move.y - layout.theatre.stage.y) / scale.sy
      }
    } else if (scale.sx !== null && scale.sy !== null) {
      x = layout.theatre.stage.x + scale.sx * (point.x - scale.centreX)
      y = layout.theatre.stage.y + scale.sy * (point.y - scale.stageV)
      side = sideOfLateral(x - centre)
      status = 'settled'
    }
    const conflict = side !== null && side !== 'center' && presumedSide !== null && side !== presumedSide
    return { seat, sheetX, sheetY, x, y, lateral: x === null ? null : x - centre, status, source, side, presumedSide, move, conflict }
  })
}

export function placementSummary(placed: PlacedSeat[]) {
  const settled = placed.filter(row => row.status === 'settled').length
  const pending = placed.length - settled
  const conflict = placed.filter(row => row.conflict).length
  const left = placed.filter(row => row.presumedSide === 'left').length
  const right = placed.filter(row => row.presumedSide === 'right').length
  const unknown = placed.length - left - right
  return { settled, pending, conflict, left, right, unknown, total: placed.length }
}

/** 左墙实测能否让每个带号座位都落在座号要求的一侧。 */
export function wallCheck(layout: MapLayout, distance: number) {
  if (!Number.isFinite(distance) || distance <= 0 || distance > 25) {
    return '左墙距离应为 0.5–25 m 的正数。'
  }
  const sheet = findSheet(layout, layout.currentSheet)
  if (!sheet) return '找不到当前底图。'
  const wallSpan = sheet.leftWall.x - sheet.stageMid.x
  if (Math.abs(wallSpan) < 1e-6) return '这张底图的左墙标记与中轴重合，无法换算横向比例。'
  const sx = (layout.theatre.stage.x - distance - layout.theatre.stage.x) / wallSpan
  const mismatched = layout.seats.filter(seat => {
    const presumed = numberSide(seat.no)
    if (!presumed) return false
    const point = sheet.seatPositions[seat.id]
    if (!point) return false
    const drawn = sideOfLateral(point.x - sheet.stageMid.x, 1)
    return drawn !== 'center' && drawn !== presumed
  })
  if (mismatched.length) {
    return '按这面左墙换算后，' + mismatched.map(seat => seat.name).join('、') + '的左右与座号不符，请核对底图方向或量点。'
  }
  return Number.isFinite(sx) ? '' : '横向比例无法换算。'
}

export function validMoves(value: unknown): value is MapMoves {
  if (!value || typeof value !== 'object') return false
  const row = value as Record<string, unknown>
  if (row.version !== 1 || typeof row.updatedAt !== 'string') return false
  if (!row.moves || typeof row.moves !== 'object' || Array.isArray(row.moves)) return false
  return Object.values(row.moves).every(entry => {
    if (!entry || typeof entry !== 'object') return false
    const move = entry as Record<string, unknown>
    return typeof move.x === 'number' && Number.isFinite(move.x) && typeof move.y === 'number' && Number.isFinite(move.y) &&
      typeof move.at === 'string' && typeof move.by === 'string'
  })
}
