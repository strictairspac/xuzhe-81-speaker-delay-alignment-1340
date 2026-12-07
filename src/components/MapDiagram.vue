<script setup lang="ts">
import { computed } from 'vue'
import type { MapSnapshot, PlacedSeat } from '../core/types'
import { findSheet, sideLabel, sheetScale } from '../domain/map'

const props = defineProps<{ snapshot: MapSnapshot; placed: PlacedSeat[] }>()

const sheet = computed(() => findSheet(props.snapshot.layout, props.snapshot.layout.currentSheet))
const scale = computed(() => sheetScale(props.snapshot.layout, props.snapshot.layout.currentSheet))
const layout = computed(() => props.snapshot.layout)

const geometry = computed(() => {
  const current = sheet.value
  if (!current) return null
  const centre = current.stageMid.x
  const wall = current.leftWall.x
  const other = centre * 2 - wall
  const left = Math.min(wall, other) - 34
  const right = Math.max(wall, other) + 34
  const top = current.stageMid.y - 78
  const bottom = current.lastRowMid.y + 56
  return { centre, wall, left, right, top, bottom, width: right - left, height: bottom - top }
})

const seats = computed(() =>
  props.placed.map(row => {
    const pending = row.status === 'pending'
    const side = pending ? row.presumedSide : row.side
    return {
      ...row,
      pending,
      sideText: pending ? sideLabel(side) + ' · 待核' : sideLabel(side),
      tone: row.conflict ? 'conflict' : row.status === 'settled' ? (row.source === 'field' ? 'field' : 'measured') : 'pending',
    }
  }),
)

const wallText = computed(() => {
  const wall = layout.value.theatre.leftWallX
  if (wall === null) return '左墙 · 未量'
  return '左墙 · 距中轴 ' + Math.abs(wall).toFixed(2) + ' m'
})
const anchorText = computed(() => (scale.value.measured ? '中轴与左墙已对齐' : '两中轴锚点已对齐 · 横向待核'))
</script>

<template>
  <figure v-if="geometry && sheet" class="plot map-figure">
    <figcaption>{{ sheet.label }}<span class="chart-unit">{{ anchorText }}</span></figcaption>
    <svg class="map-diagram" :viewBox="[geometry.left, geometry.top, geometry.width, geometry.height].join(' ')" role="img" aria-label="听区定位示意">
      <rect class="room" :x="geometry.left + 18" :y="geometry.top + 8" :width="geometry.width - 36" :height="geometry.height - 16" rx="6" />
      <rect class="stage" :x="geometry.left + 18" :y="geometry.top + 8" :width="geometry.width - 36" height="34" />
      <text :x="geometry.centre" :y="geometry.top + 31" class="stage-label" text-anchor="middle">舞台</text>
      <line :x1="geometry.centre" :x2="geometry.centre" :y1="geometry.top + 42" :y2="geometry.bottom - 8" class="axis" />
      <text :x="geometry.centre + 10" :y="geometry.top + 66" class="axis-label">中轴</text>

      <g class="anchor">
        <circle :cx="sheet.stageMid.x" :cy="sheet.stageMid.y" r="7" />
        <text :x="sheet.stageMid.x + 14" :y="sheet.stageMid.y + 6">台口中点</text>
      </g>
      <g class="anchor">
        <circle :cx="sheet.lastRowMid.x" :cy="sheet.lastRowMid.y" r="7" />
        <text :x="sheet.lastRowMid.x + 14" :y="sheet.lastRowMid.y + 6">末排中点</text>
      </g>

      <g class="wall" :class="{ measured: scale.measured }">
        <line :x1="geometry.wall" :x2="geometry.wall" :y1="sheet.stageMid.y" :y2="sheet.lastRowMid.y" />
        <text :x="geometry.wall + (geometry.wall < geometry.centre ? 12 : -12)" :y="(sheet.stageMid.y + sheet.lastRowMid.y) / 2" :text-anchor="geometry.wall < geometry.centre ? 'start' : 'end'">{{ wallText }}</text>
      </g>

      <g v-for="row in seats" :key="row.seat.id" class="seat-mark" :class="row.tone">
        <circle :cx="row.sheetX" :cy="row.sheetY" r="19" />
        <text :x="row.sheetX" :y="row.sheetY + 7" text-anchor="middle" class="seat-no">{{ row.seat.no }}</text>
        <text :x="row.sheetX + 26" :y="row.sheetY - 4" class="seat-name">{{ row.seat.name }}</text>
        <text :x="row.sheetX + 26" :y="row.sheetY + 18" class="seat-side">{{ row.sideText }}</text>
      </g>
    </svg>
    <p class="map-legend"><span class="key field" />已定·实地挪座 <span class="key measured" />已定·实测落位 <span class="key pending" />待核位置 <span class="key conflict" />与座号相反</p>
  </figure>
</template>
