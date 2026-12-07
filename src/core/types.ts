export type InputValue = string | number
export type Field = { key: string; label: string; type: 'number' | 'text' | 'select'; unit?: string; min?: number; max?: number; step?: number; options?: string[] }
export type Item = { id: string; name: string; group: string; values: Record<string, InputValue>; note: string }
export type Scenario = { name: string; description: string; values: Record<string, InputValue> }
export type Tone = 'good' | 'warn' | 'neutral'
export type Finding = { id: string; title: string; detail: string; value: string; tone: Tone }
export type Metric = { label: string; value: string; detail: string }
export type Mark = { label: string; value: number; limit?: number; group?: string }
export type PlotBlock = { x: number; y: number; width: number; height: number; label?: string; tone?: Tone }
export type PlotPath = { points: [number, number][]; tone?: Tone; color?: string; filled?: boolean }
export type PlotLayout = { width: number; height: number; blocks?: PlotBlock[]; paths?: PlotPath[] }
export type Plot = { title: string; unit: string; marks: Mark[]; variant: 'bars' | 'line' | 'range' | 'matrix' | 'stack'; layout?: PlotLayout }
export type Result = { headline: string; summary: string; metrics: Metric[]; findings: Finding[]; plot: Plot }
export type Parameters = Record<string, InputValue>

export type Role = 'operator' | 'reviewer' | 'reader'
export type Snapshot = { id: string; at: string; scenario: string; parameters: Parameters; inputs: string[]; result: Result }
export type Handoff = { runId: string; at: string; note: string }

export type SheetOrientation = 'upright' | 'mirrored'
export type SeatSide = 'left' | 'right' | 'center'
export type SeatStatus = 'settled' | 'pending'
export type MapPoint = { x: number; y: number }
export type MapSheet = {
  id: string
  label: string
  note: string
  stageMid: MapPoint
  lastRowMid: MapPoint
  leftWall: MapPoint
  seatPositions: Record<string, MapPoint>
}
export type MapSeat = { id: string; no: string; name: string }
export type MapTheatre = { stage: MapPoint; last: MapPoint; leftWallX: number | null; leftWallAt: string | null }
export type MapLayout = {
  version: 1
  revision: number
  updatedAt: string
  batch: string
  currentSheet: string
  theatre: MapTheatre
  sheets: MapSheet[]
  seats: MapSeat[]
}
export type MapSeatMove = { x: number; y: number; at: string; by: string }
export type MapMoves = { version: 1; updatedAt: string; moves: Record<string, MapSeatMove> }
export type PlacedSeat = {
  seat: MapSeat
  sheetX: number
  sheetY: number
  x: number | null
  y: number | null
  lateral: number | null
  status: SeatStatus
  source: 'sheet' | 'field'
  side: SeatSide | null
  presumedSide: SeatSide | null
  move?: MapSeatMove
  conflict: boolean
}
export type MapSnapshot = {
  layout: MapLayout
  moves: MapMoves
  notice: string
  tone: Tone
  recovery: 'none' | 'seed' | 'old' | 'invalid'
  /** 上次换图中断时的目标底图；有值才能「重试」。 */
  intent: { targetSheet: string; label: string } | null
}

export type State = { items: Item[]; runs: Snapshot[]; handoffs: Handoff[]; role: Role }
