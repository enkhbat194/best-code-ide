import { createWorkspace, exportWorkspaceFiles, type LocalTextFile } from './fs'
const MAX_BYTES=10*1024*1024
const encoder=new TextEncoder()
async function checksum(value:string){
  return Array.from(new Uint8Array(await crypto.subtle.digest('SHA-256',encoder.encode(value))),n=>n.toString(16).padStart(2,'0')).join('')
}
export async function makeWorkspaceBackup():Promise<string>{
  const {project,files}=await exportWorkspaceFiles()
  const body=JSON.stringify({name:project.name,files})
  const backup=JSON.stringify({schema:'bestcode-text-backup-v1',sha256:await checksum(body),body})
  if(encoder.encode(backup).length>MAX_BYTES)throw Error('Text backup exceeds 10 MiB; existing files remain unchanged')
  return backup
}
export async function restoreWorkspaceBackup(text:string){
  if(encoder.encode(text).length>MAX_BYTES)throw Error('Backup exceeds 10 MiB')
  const data=JSON.parse(text)
  if(data.schema!=='bestcode-text-backup-v1'||typeof data.body!=='string'||typeof data.sha256!=='string'||await checksum(data.body)!==data.sha256)throw Error('Backup checksum mismatch')
  const body=JSON.parse(data.body)
  if(typeof body.name!=='string'||!Array.isArray(body.files))throw Error('Invalid backup structure')
  const files=body.files as LocalTextFile[]
  return createWorkspace((body.name.slice(0,106)+' · Сэргээсэн'),files)
}
