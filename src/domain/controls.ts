import type { Field, Scenario } from '../core/types'

export const controls: Field[] = [
  {key:'fillY',label:'补声箱距舞台口',type:'number',min:0,max:40,unit:'m',step:0.1},
  {key:'mainHeight',label:'主声音箱高度',type:'number',min:0.3,max:12,unit:'m',step:0.1},
  {key:'fillHeight',label:'补声音箱高度',type:'number',min:0.3,max:12,unit:'m',step:0.1},
  {key:'mainDevice',label:'主声处理器延迟',type:'number',min:0,max:150,unit:'ms',step:0.1},
  {key:'fillDevice',label:'补声固定处理延迟',type:'number',min:0,max:150,unit:'ms',step:0.1},
  {key:'current',label:'补声当前可调延时',type:'number',min:0,max:150,unit:'ms',step:0.1},
  {key:'temperature',label:'场内温度',type:'number',min:0,max:45,unit:'°C',step:0.5},
  {key:'target',label:'期望补声晚到量',type:'number',min:-5,max:15,unit:'ms',step:0.1},
  {key:'tolerance',label:'对齐误差上限',type:'number',min:0.1,max:15,unit:'ms',step:0.1},
]

export const scenarios:Scenario[] = [
  {name:'常用纵排档',description:'补声箱挂在 10 m 处，沿纵向座位复核。',values:{fillY:10,mainHeight:2.6,fillHeight:2.1,mainDevice:1.4,fillDevice:2.1,current:27.8,temperature:20,target:0,tolerance:2.2}},
  {name:'补声临时前移',description:'补声提前挂到 8.4 m 处，沿用原延时便于看到差异。',values:{fillY:8.4,mainHeight:2.6,fillHeight:2.1,mainDevice:1.4,fillDevice:2.1,current:27.8,temperature:20,target:0,tolerance:2.2}},
  {name:'保留舞台先到',description:'目标改为补声比主声晚 3 ms，并收紧对齐窗口。',values:{fillY:10,mainHeight:2.6,fillHeight:2.1,mainDevice:1.4,fillDevice:2.1,current:30.5,temperature:23,target:3,tolerance:1}},
]
