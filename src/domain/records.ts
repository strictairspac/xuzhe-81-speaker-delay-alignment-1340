import type { Field, Item } from '../core/types'

export const fields: Field[] = [
  {key:'x',label:'听点横位（向右为正）',type:'number',min:-25,max:25,unit:'m',step:0.1},
  {key:'y',label:'距舞台口纵深',type:'number',min:0,max:80,unit:'m',step:0.1},
  {key:'z',label:'耳位高度',type:'number',min:0.4,max:5,unit:'m',step:0.05},
  {key:'weight',label:'对位权重',type:'number',min:1,max:10,step:1},
]

const seat=(x:number,y:number,z:number,weight:number):Item['values']=>({x,y,z,weight})

export const seedRecords:Item[] = [
  {id:'D-01',name:'第五排中轴',group:'交界听区',values:seat(0,12.4,1.2,5),note:'前后两路声压接近，权重最高。'},
  {id:'D-02',name:'第五排左靠道',group:'交界听区',values:seat(-1.8,12.4,1.2,4),note:'楼侧若有走动，优先做短脉冲。'},
  {id:'D-03',name:'第六排右靠道',group:'中段听区',values:seat(2.1,14.3,1.18,3),note:'设备再调时可从右侧到达。'},
  {id:'D-04',name:'第八排中轴',group:'末段听区',values:seat(0.1,17.2,1.26,3),note:'竖向抬高了两级踏步。'},
  {id:'D-05',name:'最末排右端',group:'末段听区',values:seat(3,20.5,1.3,2),note:'靠后墙，只比较直达声。'},
  {id:'D-06',name:'第七排左侧',group:'中段听区',values:seat(-2.6,15.8,1.24,2),note:'常用临时记录位。'},
]
