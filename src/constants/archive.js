/**
 * 「一人一档 / 人员轨迹」页共享常量
 */

/** 提交给大模型提取接口的字段清单（API 连通性测试与提取流程共用） */
export const EXTRACT_FIELDS = ['时间', '地点', '照片', '区域']

/** 轨迹导出列定义（XLSX / CSV 共用） */
export const EXPORT_COLUMNS = [
  { key: 'time', title: '时间', width: 20 },
  { key: 'location', title: '地点', width: 28 },
  { key: 'photo', title: '照片', width: 30 },
  { key: 'region', title: '区域', width: 14 },
  { key: 'person', title: '人员', width: 16 }
]
