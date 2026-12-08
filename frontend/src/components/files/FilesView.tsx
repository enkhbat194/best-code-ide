import { useEffect, useState } from 'react'
import CodeMirror from '@uiw/react-codemirror'
import { oneDark } from '@codemirror/theme-one-dark'
import { ChevronLeft, Save, UploadCloud, Trash2, FilePlus, FolderOpen } from 'lucide-react'
import { useFsStore } from '../../store/fsStore'
import { useSettingsStore } from '../../store/settingsStore'
import { useChatStore } from '../../store/chatStore'
import { createWorkspace, getActiveWorkspace, listWorkspaces, selectWorkspace } from '../../lib/fs'
import { makeWorkspaceBackup, restoreWorkspaceBackup } from '../../lib/workspaceBackup'
import { languageForPath } from '../../lib/languageForPath'
import { commitFile } from '../../lib/backend'
import { importGitHubWorkspace } from '../../lib/workspace'
import styles from './FilesView.module.css'

export function FilesView() {
  const { files, openPath, openContent, dirty, refresh, open, setOpenContent, save, createFile, remove } = useFsStore()
  const settings = useSettingsStore()
  const [newName, setNewName] = useState('')
  const [pushStatus, setPushStatus] = useState<{ kind: 'ok' | 'err'; text: string } | null>(null)
  const [syncStatus, setSyncStatus] = useState<{ kind: 'ok' | 'err'; text: string } | null>(null)
  const [pushing, setPushing] = useState(false)
  const [importing, setImporting] = useState(false)
  const [projects,setProjects]=useState(listWorkspaces)
  const [active,setActive]=useState(getActiveWorkspace)
  const [projectName,setProjectName]=useState('')
  const agentBusy=useChatStore(state=>state.isSending)
  const [projectBusy,setProjectBusy]=useState(false)
  const report=(error:unknown)=>setSyncStatus({kind:'err',text:error instanceof Error?error.message:String(error)})
  async function activate(id:string){
    if(useChatStore.getState().isSending||useFsStore.getState().dirty)throw Error('AI ажлыг зогсоож, зассан кодоо хадгалсны дараа төсөл солино уу.')
    selectWorkspace(id)
    useChatStore.getState().selectChatWorkspace(id)
    useFsStore.setState({files:[],openPath:null,openContent:'',dirty:false})
    setActive(getActiveWorkspace());setProjects(listWorkspaces());await refresh()
  }
  async function projectAction(action:()=>Promise<void>){
    setProjectBusy(true);setSyncStatus(null)
    try{await action()}catch(error){report(error)}finally{setProjectBusy(false);setProjects(listWorkspaces())}
  }

  useEffect(() => {
    void refresh()
  }, [refresh])

  if (openPath) {
    return (
      <div className={styles.editorWrap}>
        <div className={styles.editorHeader}>
          <button onClick={() => {if(dirty){void save().then(()=>useFsStore.setState({openPath:null})).catch(report)}else useFsStore.setState({openPath:null})}} aria-label="Back to files">
            <ChevronLeft size={16} />
          </button>
          <span className={styles.path}>{openPath}</span>
          <button onClick={() => void save()} disabled={!dirty}>
            <Save size={14} /> Save
          </button>
          <button
            className={styles.primary}
            disabled={pushing||active.id!=='legacy'}
            onClick={async () => {
              setPushing(true)
              setPushStatus(null)
              try {
                await save()
                const result = await commitFile({
                  path: openPath,
                  content: openContent,
                  message: `Update ${openPath} from mobile workspace`,
                })
                if (result.approvalRequired) {
                  const riskText = result.risk === 'high' ? ' Өндөр эрсдэлтэй өөрчлөлт гэж тэмдэглэгдсэн.' : ''
                  setPushStatus({
                    kind: 'ok',
                    text: `Өөрчлөлт approval-д орлоо. ID: ${result.operationId}.${riskText} Changes tab-с батлаарай.`,
                  })
                } else {
                  setPushStatus({ kind: 'ok', text: `GitHub рүү commit хийгдлээ ✓ (${result.branch})` })
                }
              } catch (err) {
                setPushStatus({ kind: 'err', text: err instanceof Error ? err.message : String(err) })
              } finally {
                setPushing(false)
              }
            }}
          >
            <UploadCloud size={14} /> Push
          </button>
        </div>
        {syncStatus && <div className={`${styles.status} ${styles[syncStatus.kind]}`}>{syncStatus.text}</div>}
        {pushStatus && <div className={`${styles.status} ${pushStatus.kind === 'ok' ? styles.ok : styles.err}`}>{pushStatus.text}</div>}
        <div className={styles.editorScroll}>
          <CodeMirror
            value={openContent}
            height="100%"
            theme={oneDark}
            extensions={languageForPath(openPath)}
            onChange={setOpenContent}
            basicSetup={{ closeBrackets: true, autocompletion: true }}
          />
        </div>
      </div>
    )
  }

  const openFileTree = async () => {
    if (!settings.backendUrl || !settings.authToken || !settings.owner || !settings.repo || !settings.branch) {
      setSyncStatus({ kind: 'err', text: 'Backend, owner, repo, branch тохиргоо дутуу байна.' })
      return
    }
    if(agentBusy||projectBusy||dirty)return
    if(!window.confirm('GitHub-аас тусдаа текст төсөл үүсгэнэ. Өмнөх төсөл устахгүй. Бүрэн clone биш. Үргэлжлүүлэх үү?'))return
    setImporting(true)
    setSyncStatus(null)
    try {
      const result = await importGitHubWorkspace(120)
      setProjects(listWorkspaces())
      await activate(result.workspace.id)
      const truncatedText = result.truncated ? ` Нийт ${result.eligibleCount} файлаас эхний ${result.importedCount}-г нээлээ.` : ''
      const errorText = result.errorCount > 0 ? ` ${result.errorCount} файл алдаатай.` : ''
      setSyncStatus({ kind: 'ok', text: `Тусдаа төсөл хадгалсан: ${result.workspace.name}. ${result.importedCount} текст файл. Бүрэн clone биш.${truncatedText}${errorText}` })
    } catch (err) {
      setSyncStatus({ kind: 'err', text: err instanceof Error ? err.message : String(err) })
    } finally {
      setImporting(false)
    }
  }

  return (
    <div className={styles.wrap}>
      <section className={styles.projects}>
        <strong>Төсөл · утасны хадгалалт</strong>
        <select aria-label="Local project" value={active.id} disabled={agentBusy||importing||projectBusy||dirty} onChange={event=>{const id=event.target.value;void projectAction(()=>activate(id))}}>{projects.map(project=><option key={project.id} value={project.id}>{project.name}</option>)}</select>
        <div className={styles.projectActions}><input value={projectName} placeholder="Шинэ төслийн нэр" onChange={event=>setProjectName(event.target.value)}/><button disabled={!projectName.trim()||agentBusy||importing||projectBusy||dirty} onClick={()=>void projectAction(async()=>{const project=await createWorkspace(projectName);setProjectName('');await activate(project.id)})}>Үүсгэх</button></div>
        <div className={styles.projectActions}><button disabled={agentBusy||importing||projectBusy||dirty} onClick={()=>void projectAction(async()=>{const text=await makeWorkspaceBackup();const url=URL.createObjectURL(new Blob([text],{type:'application/json'}));const link=document.createElement('a');link.href=url;link.download='bestcode-'+active.id+'-'+Date.now()+'.json';link.click();setTimeout(()=>URL.revokeObjectURL(url),30000);setSyncStatus({kind:'ok',text:'Нөөц файл бэлтгэлээ. Files/Drive-д хадгалсан эсэхээ шалгана уу.'})})}>Нөөц файл</button><label>Нөөцөөс сэргээх<input type="file" accept=".json,application/json" disabled={agentBusy||importing||projectBusy||dirty} onChange={event=>{const file=event.target.files?.[0];event.target.value='';if(file)void projectAction(async()=>{if(file.size>10*1024*1024)throw Error('10 MiB limit');const project=await restoreWorkspaceBackup(await file.text());await activate(project.id);setSyncStatus({kind:'ok',text:'Checksum шалгасан нөөцийг тусдаа төсөл болгож сэргээсэн.'})})}}/></label></div>
        <small>Үүлэн нөөц хараахан холбогдоогүй. Төслийн код зөвхөн утсанд байна. {active.source?'GitHub-ийн хэсэгчилсэн текст хуулбар.':''}</small>
      </section>
      <div className={styles.repoPanel}>
        <div className={styles.repoInputs}>
          <input aria-label="GitHub owner" placeholder="owner" value={settings.owner} onChange={(e) => settings.setOwner(e.target.value)} />
          <input aria-label="GitHub repository" placeholder="repository" value={settings.repo} onChange={(e) => settings.setRepo(e.target.value)} />
          <input aria-label="GitHub branch" placeholder="branch" value={settings.branch} onChange={(e) => settings.setBranch(e.target.value)} />
        </div>
        <button className={styles.openTreeButton} disabled={importing||agentBusy||projectBusy||dirty} onClick={() => void openFileTree()}>
          <FolderOpen size={17} /> {importing ? 'Татаж байна…' : 'Тусдаа төсөл импортлох'}
        </button>
      </div>

      <div className={styles.toolbar}>
        <input
          placeholder="шинэ файл: src/App.tsx"
          value={newName}
          onChange={(event) => setNewName(event.target.value)}
        />
        <button
          disabled={agentBusy||importing||projectBusy}
          onClick={() => {
            if (!newName.trim()) return
            const path = newName.startsWith('/') ? newName : `/${newName}`
            void createFile(path, '').catch(report)
            setNewName('')
          }}
          aria-label="Create file"
        >
          <FilePlus size={16} />
        </button>
      </div>
      {syncStatus && <div className={`${styles.status} ${syncStatus.kind === 'ok' ? styles.ok : styles.err}`}>{syncStatus.text}</div>}
      <div className={`${styles.list} scroll-y`}>
        {files.length === 0 && (
          <div className={styles.empty}>
            Local файл алга. AI Chat-д программ бичүүл, шинэ файл үүсгэ, эсвэл GitHub-аас файл нээ.
          </div>
        )}
        {files
          .filter((file) => !file.isDir)
          .sort((a, b) => a.path.localeCompare(b.path))
          .map((file) => (
            <div key={file.path} className={styles.row}>
              <button className={styles.rowPath} disabled={agentBusy||importing||projectBusy} onClick={() => void open(file.path).catch(report)}>
                {file.path}
              </button>
              <button className={styles.rowDelete} disabled={agentBusy||importing||projectBusy} onClick={() => { if (window.confirm(`${file.path} local файлыг устгах уу?`)) void remove(file.path).catch(report) }} aria-label={`Delete ${file.path}`}>
                <Trash2 size={15} />
              </button>
            </div>
          ))}
      </div>
    </div>
  )
}
