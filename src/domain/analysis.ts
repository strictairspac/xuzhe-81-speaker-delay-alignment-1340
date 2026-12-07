import type { Item, Parameters, PlotBlock, PlotPath, Result } from '../core/types'

type Seat = {item:Item;x:number;y:number;z:number;weight:number;main:number;fill:number}

const shown=(value:number)=>Number(value.toFixed(2))
const signed=(value:number)=>`${value>=0?'+':'−'}${shown(Math.abs(value))}`

export function evaluate(items:Item[],parameters:Parameters):Result {
  const [fillY,mainHeight,fillHeight,mainDevice,fillDevice,current,t,target,tolerance]=
    ['fillY','mainHeight','fillHeight','mainDevice','fillDevice','current','temperature','target','tolerance'].map(key=>Number(parameters[key]))
  const valid=[fillY,mainHeight,fillHeight,mainDevice,fillDevice,current,t,tolerance].every(value=>Number.isFinite(value) && value>=0) &&
    Number.isFinite(target) && t<=45 && fillY<=40 && current<=150
  const sound=331.3+0.606*t
  const findings:Result['findings']=[]
  const seats:Seat[]=[]
  for (const item of valid?items:[]) {
    const [x,y,z,weight]=['x','y','z','weight'].map(key=>Number(item.values[key]))
    if (![x,y,z,weight].every(Number.isFinite) || Math.abs(x)>25 || y<0 || y>80 || z<0 || z>5 || weight<=0 || weight>10) {
      findings.push({id:item.id,title:item.name,detail:'听点须有有效的横纵坐标、耳位高度和正权重。',value:'听点待核',tone:'warn'})
      continue
    }
    const main=1000*Math.hypot(x,y,z-mainHeight)/sound+mainDevice
    const fill=1000*Math.hypot(x,y-fillY,z-fillHeight)/sound+fillDevice
    seats.push({item,x,y,z,weight,main,fill})
  }
  const totalWeight=seats.reduce((sum,seat)=>sum+seat.weight,0)
  const ideal=totalWeight?seats.reduce((sum,seat)=>sum+(seat.main-seat.fill+target)*seat.weight,0)/totalWeight:0
  // Project the weighted least-squares optimum onto the available 0–150 ms, 0.1 ms grid.
  const suggestion=Math.round(Math.min(150,Math.max(0,ideal))*10)/10
  const marks:Result['plot']['marks']=[]
  let affected=0
  let currentPeak=0
  let suggestionPeak=0
  for (const seat of seats) {
    const observed=seat.fill+current-seat.main-target
    const residual=seat.fill+suggestion-seat.main-target
    const misaligned=Math.abs(observed)>tolerance+1e-9
    if (misaligned) affected++
    currentPeak=Math.max(currentPeak,Math.abs(observed))
    suggestionPeak=Math.max(suggestionPeak,Math.abs(residual))
    findings.push({id:seat.item.id,title:seat.item.name,
      detail:`主声 ${shown(seat.main)} ms · 补声 ${shown(seat.fill+current)} ms · 改档后误差 ${signed(residual)} ms`,
      value:`${signed(observed)} ms`,tone:misaligned?'warn':'good'})
    marks.push({label:seat.item.name,value:shown(Math.abs(observed)),limit:tolerance,group:seat.item.group})
  }
  let layout:Result['plot']['layout']
  if (seats.length) {
    const halfWidth=Math.max(4,...seats.map(seat=>Math.abs(seat.x)+1))
    const length=Math.max(fillY+2,...seats.map(seat=>seat.y+1))
    const blocks:PlotBlock[]=[
      {x:halfWidth-0.35,y:0.55,width:0.7,height:0.65,label:'主声',tone:'neutral'},
      {x:halfWidth-0.35,y:fillY+0.55,width:0.7,height:0.65,label:'补声',tone:'neutral'},
      ...seats.map(seat=>({x:halfWidth+seat.x-0.13,y:seat.y+0.87,width:0.26,height:0.26,tone:'good' as const})),
    ]
    const reference=[...seats].sort((a,b)=>b.weight-a.weight)[0]
    const paths:PlotPath[]=[
      {points:[[halfWidth,1],[halfWidth+reference.x,reference.y+1]],tone:'neutral'},
      {points:[[halfWidth,fillY+1],[halfWidth+reference.x,reference.y+1]],tone:'good'},
    ]
    layout={width:halfWidth*2,height:length+2,blocks,paths}
  }
  return {
    headline:!items.length?'待登记听区座位':!valid?'待核对箱位与延时':seats.length!==items.length?'有听点位置待核':affected?`${affected} 个听点待对齐`:'当前听区已对齐',
    summary:valid?`估算声速 ${shown(sound)} m/s · 目标补声到达差 ${signed(target)} ms · 当前误差上限 ${tolerance} ms。`:'检查当前补声延时、箱位高度、温度和目标到达差。',
    metrics:[
      {label:'建议补声延时档',value:seats.length===items.length && totalWeight?`${suggestion.toFixed(1)} ms`:'—',detail:ideal<0 || ideal>150?'按 0–150 ms 档位限幅':'按听位权重拟合并以 0.1 ms 步进取整'},
      {label:'当前最大误差',value:marks.length?`${shown(currentPeak)} ms`:'—',detail:'当前最偏离目标的听点'},
      {label:'改档后最大误差',value:marks.length?`${shown(suggestionPeak)} ms`:'—',detail:suggestionPeak>tolerance?'还需复核听区分切或箱位':'建议值在所选听点中的最坏偏差'},
    ],
    findings,
    plot:{title:'听区平面与现档到达误差',unit:'ms',variant:'bars',marks,layout},
  }
}
