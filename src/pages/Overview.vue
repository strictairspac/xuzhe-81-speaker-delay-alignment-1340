<script setup lang="ts">
import { computed, onBeforeUnmount, onMounted, ref } from 'vue'
import { meta } from '../core/workspace'
import { createMapWorkspace } from '../core/map-state'
import type { MapSnapshot, PlacedSeat } from '../core/types'
import {
  SIDE_RULE,
  WALL_RULE,
  batchDiagnosis,
  diagnoseSheet,
  findSheet,
  placeSeats,
  placementSummary,
  sideLabel,
  wallCheck,
} from '../domain/map'
import SectionHead from '../components/SectionHead.vue'
import MapDiagram from '../components/MapDiagram.vue'
import MetricsStrip from '../components/MetricsStrip.vue'

const map = createMapWorkspace()
const snapshot = ref<MapSnapshot>(map.snapshot())
let timer: number | undefined
const error = ref('')
const wallInput = ref('')
const unsubscribe = map.subscribe(() => { snapshot.value = map.snapshot() })

function refresh() {
  map.reload()
}
function onStorage(event: StorageEvent) {
  if (event.key === null || event.key.startsWith(meta.slug + ':map:')) refresh()
}
onMounted(() => {
  window.addEventListener('storage', onStorage)
  timer = window.setInterval(refresh, 4000)
})
onBeforeUnmount(() => {
  window.removeEventListener('storage', onStorage)
  unsubscribe()
  if (timer !== undefined) window.clearInterval(timer)
})

const layout = computed(() => snapshot.value.layout)
const currentSheet = computed(() => findSheet(layout.value, layout.value.currentSheet))
const diagnosis = computed(() => (currentSheet.value ? diagnoseSheet(layout.value, currentSheet.value.id) : undefined))
const placed = computed(() => placeSeats(layout.value, snapshot.value.moves))
const summary = computed(() => placementSummary(placed.value))
const batch = computed(() => batchDiagnosis(layout.value))
const sheetStates = computed(() => Object.fromEntries(layout.value.sheets.map(sheet => [sheet.id, diagnoseSheet(layout.value, sheet.id).state])))
const leftSeats = computed(() => placed.value.filter(row => row.presumedSide === 'left'))
const rightSeats = computed(() => placed.value.filter(row => row.presumedSide === 'right'))
const conflicts = computed(() => placed.value.filter(row => row.conflict))
const measurable = computed(() => layout.value.theatre.leftWallX !== null)

const metrics = computed(() => [
  { label: '已定位置', value: summary.value.settled + ' / ' + summary.value.total + ' 座', detail: '已定位置可直接按座号分左右' },
  { label: '待核位置', value: summary.value.pending + ' 座', detail: '左墙未量前不作为分派依据' },
  { label: '方向已核对', value: batch.value.upright + ' / ' + batch.value.total + ' 张', detail: '按座号逐张比对，翻转的底图需先校正' },
])

function switchSheet(id: string) {
  error.value = map.switchSheet(id) || ''
}
function retry() {
  error.value = map.retry() || ''
}
function dismiss() {
  map.dismissIntent()
}
function normalize(id: string) {
  error.value = map.normalize(id) || ''
}
function measureWall() {
  const distance = Number(wallInput.value)
  error.value = map.measureWallX(distance, wallCheck) || ''
  if (!error.value) wallInput.value = ''
}

function sheetDirection(sheetId: string) {
  const state = diagnoseSheet(layout.value, sheetId).state
  return state === 'upright' ? '正向' : state === 'mirrored' ? '左右翻转' : state === 'mixed' ? '座号不一致' : '座号不足'
}
function seatStatus(row: PlacedSeat) {
  if (row.status === 'settled') return row.source === 'field' ? '已定·实地挪座' : '已定·实测落位'
  return '待核'
}
function seatSideText(row: PlacedSeat) {
  if (row.status === 'pending') return row.presumedSide ? '按座号预设 ' + sideLabel(row.presumedSide) : '待核'
  return sideLabel(row.side)
}
function seatPosition(row: PlacedSeat) {
  if (row.x === null || row.y === null) return '左墙未量，横向坐标待定'
  return '横 ' + row.x.toFixed(2) + ' m · 纵 ' + row.y.toFixed(2) + ' m'
}
</script>

<template>
  <main>
    <SectionHead :title="meta.modules[0]" hint="同一批底图里挑一张，按实测锚点换算实际座位，再按座号分左右派人。">
      <div class="actions">
        <AppButton v-if="snapshot.intent" primary @click="retry">重试换图</AppButton>
        <AppButton v-if="snapshot.intent" @click="dismiss">留在旧版</AppButton>
        <AppButton v-if="diagnosis && diagnosis.state === 'mirrored'" @click="normalize(layout.currentSheet)">按座号校正这张底图</AppButton>
      </div>
    </SectionHead>

    <p v-if="snapshot.notice" class="map-notice" :data-tone="snapshot.tone" role="status">{{ snapshot.notice }}</p>

    <div class="map-grid">
      <section class="panel map-main">
        <h2>平面与落位</h2>
        <MapDiagram :snapshot="snapshot" :placed="placed" />
        <MetricsStrip :metrics="metrics" />
        <p class="map-rule">{{ SIDE_RULE }}。<template v-if="!conflicts.length && !measurable">左墙未量，偏离中轴的座位只按座号预设左右，图上标为「待核」。</template>
          <template v-else-if="conflicts.length">{{ conflicts.map(row => row.seat.name).join('、') }} 的实际左右与座号相反，先校正底图再分派人。</template>
          <template v-else>左墙已量，各座位按实测落位。</template></p>
      </section>

      <aside class="map-side">
        <section class="panel">
          <h2>左墙实测</h2>
          <p class="map-hint">{{ WALL_RULE }}。台口与末排中点只能定纵向，横向要靠这面左墙。</p>
          <label class="field"><span>左墙距中轴距离<small>m</small></span>
            <input v-model="wallInput" type="number" min="0.5" max="25" step="0.01" placeholder="例如 7.4" /></label>
          <div class="actions action-row"><AppButton primary :disabled="!wallInput" @click="measureWall">按实测落位</AppButton></div>
          <p v-if="measurable" class="map-hint">已量：左墙横向坐标 {{ layout.theatre.leftWallX!.toFixed(2) }} m · 底图换算已生效。</p>
        </section>

        <section class="panel">
          <h2>分批方向</h2>
          <p class="map-hint">逐张把座号与图面左右比对：{{ batch.upright }} 张正向、{{ batch.mirrored }} 张左右翻转。翻转的整张按座号镜像后即可对齐。</p>
          <div class="sheet-list">
            <div v-for="sheet in layout.sheets" :key="sheet.id" class="sheet-row" :class="{ current: sheet.id === layout.currentSheet }">
              <button class="sheet-choice" :aria-pressed="sheet.id === layout.currentSheet" @click="switchSheet(sheet.id)">
                <strong>{{ sheet.label }}</strong><small>{{ sheetDirection(sheet.id) }}</small>
              </button>
              <span v-if="sheetStates[sheet.id] === 'mirrored'" class="pill warn">翻转</span>
            </div>
          </div>
        </section>

        <section class="panel">
          <h2>按座号分派</h2>
          <p class="map-hint">已定位置可直接派；待核位置先不派，等左墙实测。</p>
          <div class="side-columns">
            <div><h3>左侧（单号 {{ leftSeats.length }}）</h3>
              <ul class="seat-list"><li v-for="row in leftSeats" :key="row.seat.id" :class="row.status">
                <span>{{ row.seat.no }} · {{ row.seat.name }}</span><small>{{ seatStatus(row) }} · {{ seatSideText(row) }}</small>
                <small class="pos">{{ seatPosition(row) }}</small></li></ul></div>
            <div><h3>右侧（双号 {{ rightSeats.length }}）</h3>
              <ul class="seat-list"><li v-for="row in rightSeats" :key="row.seat.id" :class="row.status">
                <span>{{ row.seat.no }} · {{ row.seat.name }}</span><small>{{ seatStatus(row) }} · {{ seatSideText(row) }}</small>
                <small class="pos">{{ seatPosition(row) }}</small></li></ul></div>
          </div>
          <p class="map-hint">另一窗口写入的实地挪座位：{{ Object.keys(snapshot.moves.moves).length }} 座，按剧场坐标优先于底图推算。</p>
        </section>
      </aside>
    </div>

    <p v-if="error" class="feedback" role="alert">{{ error }}</p>
  </main>
</template>

<style scoped>
.map-grid { display: grid; grid-template-columns: minmax(0,1.5fr) minmax(280px,.85fr); gap: 20px; align-items: start; }
.map-main .map-figure { margin: 0 0 16px; }
.map-side { display: grid; gap: 20px; }
.map-notice { padding: 13px 16px; border: 1px solid var(--line); background: var(--panel-strong); margin-bottom: 18px; font-size: 14px; }
.map-notice[data-tone=warn] { border-color: var(--warn); color: var(--warn); }
.map-hint, .map-rule { font-size: 13px; margin: 0 0 10px; }
.sheet-list { display: grid; gap: 7px; max-height: 290px; overflow: auto; }
.sheet-row { display: grid; grid-template-columns: 1fr auto; gap: 9px; align-items: center; }
.sheet-choice { display: flex; justify-content: space-between; align-items: center; gap: 9px; padding: 8px 11px; border: 1px solid var(--line); background: var(--panel); color: var(--fg); text-align: left; }
.sheet-choice[aria-pressed=true] { border-left: 4px solid var(--accent); padding-left: 8px; background: var(--panel-strong); }
.sheet-choice small { color: var(--muted); font-size: 12px; }
.pill.warn { color: var(--warn); }
.side-columns { display: grid; grid-template-columns: 1fr 1fr; gap: 14px; }
.side-columns h3 { font-size: 13px; color: var(--muted); }
.seat-list { list-style: none; padding: 0; margin: 0; display: grid; gap: 7px; }
.seat-list li { display: grid; gap: 1px; padding: 7px 9px; border-left: 3px solid var(--accent); background: var(--bg); font-size: 13px; }
.seat-list li.pending { border-left-color: var(--warn); }
.seat-list li small { font-size: 11px; }
.seat-list li .pos { color: var(--muted); }
@media (max-width: 980px) { .map-grid, .side-columns { grid-template-columns: minmax(0,1fr); } }
</style>
