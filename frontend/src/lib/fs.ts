import FS from '@isomorphic-git/lightning-fs'
import type { FileEntry } from '../types'

export interface LocalWorkspace {
  id: string
  name: string
  createdAt: number
  source?: {owner:string;repo:string;branch:string;partial:true}
}
export interface LocalTextFile {path:string;content:string}
const legacy:LocalWorkspace={id:'legacy',name:'Өмнөх файлууд',createdAt:0}
const PREFIX='bestcode-local-project-v1:'
const ACTIVE='bestcode-active-project-v1'
const instances=new Map<string,FS>()
function fsFor(id:string){
  let fs=instances.get(id)
  if(!fs){fs=new FS(id==='legacy'?'codeide-fs':'codeide-fs-project-'+id);instances.set(id,fs)}
  return fs.promises
}
function storedWorkspace(id:string):LocalWorkspace|null {
  if(id==='legacy')return legacy
  if(!/^[a-f0-9-]{36}$/.test(id))return null
  const raw=localStorage.getItem(PREFIX+id)
  if(!raw)return null
  const project=JSON.parse(raw) as LocalWorkspace
  if(project.id!==id||typeof project.name!=='string')throw Error('Invalid project catalog')
  return project
}
let activeId=localStorage.getItem(ACTIVE)||'legacy'
if(!storedWorkspace(activeId))activeId='legacy'
export function getActiveWorkspace():LocalWorkspace {
  const project=storedWorkspace(activeId)
  if(!project)throw Error('Active workspace catalog missing; files have not been erased')
  return project
}
export function listWorkspaces():LocalWorkspace[]{
  const result=[legacy]
  for(let i=0;i<localStorage.length;i++){
    const key=localStorage.key(i)
    if(key?.startsWith(PREFIX)){const item=storedWorkspace(key.slice(PREFIX.length));if(item)result.push(item)}
  }
  return result.sort((a,b)=>a.createdAt-b.createdAt)
}
export function selectWorkspace(id:string):void {
  if(!storedWorkspace(id))throw Error('Workspace not found')
  localStorage.setItem(ACTIVE,id)
  if(localStorage.getItem(ACTIVE)!==id)throw Error('Workspace selection not saved')
  activeId=id
}
export function validPath(path:string):string {
  const normalized=path.startsWith('/')?path:'/'+path
  if(normalized==='/'||normalized.length>1024||normalized.includes('\\')||normalized.includes('\0')||normalized.slice(1).split('/').some(part=>!part||part==='.'||part==='..'))throw Error('Invalid workspace path: '+path)
  return normalized
}
type FileSystem=ReturnType<typeof fsFor>
async function ensureDir(pfs:FileSystem,dirPath:string):Promise<void>{
  if(!dirPath||dirPath==='/')return
  let current=''
  for(const part of dirPath.slice(1).split('/')){
    current+='/'+part
    try{await pfs.mkdir(current)}catch(error){if((error as {code?:string}).code!=='EEXIST')throw error}
  }
}
async function writeTo(pfs:FileSystem,path:string,content:string):Promise<void>{
  path=validPath(path)
  await ensureDir(pfs,path.slice(0,path.lastIndexOf('/')))
  await pfs.writeFile(path,content,'utf8')
}
async function treeOf(pfs:FileSystem,root='/'):Promise<FileEntry[]>{
  const results:FileEntry[]=[]
  async function walk(dir:string){
    const names=await pfs.readdir(dir)
    for(const name of names){
      const full=dir==='/'?'/'+name:dir+'/'+name
      const stat=await pfs.stat(full)
      results.push({path:full,isDir:stat.isDirectory()})
      if(stat.isDirectory())await walk(full)
    }
  }
  await walk(root)
  return results.sort((a,b)=>a.path.localeCompare(b.path))
}
export async function listTree(root='/'):Promise<FileEntry[]>{return treeOf(fsFor(activeId),root)}
export async function readFile(path:string):Promise<string>{return await fsFor(activeId).readFile(validPath(path),{encoding:'utf8'}) as string}
export async function writeFile(path:string,content:string):Promise<void>{await writeTo(fsFor(activeId),path,content)}
async function deleteFrom(pfs:FileSystem,path:string):Promise<void>{
  const stat=await pfs.stat(path)
  if(stat.isDirectory()){for(const name of await pfs.readdir(path))await deleteFrom(pfs,path+'/'+name);await pfs.rmdir(path)}
  else await pfs.unlink(path)
}
export async function deletePath(path:string):Promise<void>{await deleteFrom(fsFor(activeId),validPath(path))}
export async function fileExists(path:string):Promise<boolean>{
  try{await fsFor(activeId).stat(validPath(path));return true}
  catch(error){if((error as {code?:string}).code==='ENOENT')return false;throw error}
}
// Stage into a fresh database. Never clear or overwrite an existing workspace.
// The catalog is published only after every file has been read back.
export async function createWorkspace(name:string,files:LocalTextFile[]=[],source?:LocalWorkspace['source']):Promise<LocalWorkspace>{
  const clean=name.trim()
  if(!clean||clean.length>120)throw Error('Project name must be 1–120 characters')
  if(files.length>10000)throw Error('Too many files for local text import')
  const seen=new Set<string>()
  const normalized=files.map(file=>{
    if(typeof file.path!=='string'||typeof file.content!=='string')throw Error('Invalid text file')
    const path=validPath(file.path)
    if(seen.has(path))throw Error('Duplicate file: '+path)
    seen.add(path);return{path,content:file.content}
  })
  const project:LocalWorkspace={id:crypto.randomUUID(),name:clean,createdAt:Date.now(),...(source?{source}:{})}
  const pfs=fsFor(project.id)
  await pfs.readdir('/')
  for(const file of normalized)await writeTo(pfs,file.path,file.content)
  const actual=(await treeOf(pfs)).filter(file=>!file.isDir)
  if(actual.length!==normalized.length)throw Error('Import file count verification failed')
  for(const file of normalized)if(await pfs.readFile(file.path,{encoding:'utf8'})!==file.content)throw Error('Import readback failed: '+file.path)
  const key=PREFIX+project.id
  const record=JSON.stringify(project)
  localStorage.setItem(key,record)
  if(localStorage.getItem(key)!==record)throw Error('Workspace catalog write failed')
  return project
}
export async function exportWorkspaceFiles():Promise<{project:LocalWorkspace;files:LocalTextFile[]}>{
  const project=getActiveWorkspace(),pfs=fsFor(project.id)
  const entries=(await treeOf(pfs)).filter(file=>!file.isDir)
  const files:LocalTextFile[]=[]
  for(const file of entries)files.push({path:file.path,content:await pfs.readFile(file.path,{encoding:'utf8'}) as string})
  return {project,files}
}
