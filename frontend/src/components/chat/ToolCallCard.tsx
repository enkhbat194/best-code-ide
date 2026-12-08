import type { ToolCall } from '../../types'
import styles from './ChatView.module.css'
const labels:Record<string,string> = {repository_tree:'Төслийн бүтэц унших',repository_read_file:'GitHub файл унших',repository_search_code:'Код хайх',repository_stage_changes:'Өөрчлөлт бэлтгэх',repository_apply_patch:'Кодын засвар бэлтгэх',write_file:'Файл бичих',read_file:'Файл унших',list_files:'Файл жагсаах',preview_run:'Программ ажиллуулж шалгах',delete_file:'Файл устгах',repository_create_branch:'Ажлын branch үүсгэх',push_to_github:'GitHub хадгалалтад бэлтгэх'}
export function ToolCallCard({call}:{call:ToolCall}) {
  const statusLabel=call.status==='running'?'Ажиллаж байна':call.status==='error'?'Алдаа':'Хариу ирсэн'
  const path=typeof call.args.path==='string'?call.args.path:typeof call.args.entry==='string'?call.args.entry:''
  return <div className={styles.toolCall}><div className={styles.toolCallHead}><span className={styles[call.status]}>{statusLabel}</span><strong>{labels[call.name]??call.name}</strong></div>{path&&<div className={styles.toolPath}>{path}</div>}{call.result&&<details><summary>Дэлгэрэнгүй</summary><div className={styles.toolResult}>{call.result}</div></details>}</div>
}
