// Uses the CI runner's installed Chromium/Chrome, no paid service or new dependency.
import { spawn, spawnSync } from 'node:child_process'
import { mkdtemp, readFile, rm } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import assert from 'node:assert/strict'
const delay=ms=>new Promise(r=>setTimeout(r,ms))
const chrome=['google-chrome','google-chrome-stable','chromium','chromium-browser'].find(name=>spawnSync('which',[name]).status===0)
assert.ok(chrome,'Chrome/Chromium required for preview smoke')
const profile=await mkdtemp(join(tmpdir(),'bestcode-preview-'))
const vite=spawn('npm',['exec','--','vite','--host','127.0.0.1','--port','4173','--strictPort'],{cwd:'frontend',stdio:'inherit'})
let browser, socket
let browserDiagnostics=''
try {
  for(let i=0;i<60;i++){
    if(await fetch('http://127.0.0.1:4173/tests/preview-smoke.html').then(r=>r.ok).catch(()=>false))break
    if(i===59)throw Error('Vite not ready')
    await delay(500)
  }
  browser=spawn(chrome,['--headless=new','--no-sandbox','--disable-dev-shm-usage','--disable-background-networking','--no-first-run','--remote-debugging-port=0','--user-data-dir='+profile,'about:blank'],{stdio:['ignore','ignore','pipe']})
  browser.stderr?.on('data',chunk=>{browserDiagnostics=(browserDiagnostics+String(chunk)).slice(-4000)})
  let port
  for(let i=0;i<120;i++){
    if(browser.exitCode!==null)throw Error('Browser exited: '+browserDiagnostics)
    try{port=Number((await readFile(join(profile,'DevToolsActivePort'),'utf8')).split('\n')[0]);if(port)break}catch{}
    await delay(250)
  }
  assert.ok(port,'Browser debugging port missing: '+browserDiagnostics)
  const target=await fetch('http://127.0.0.1:'+port+'/json/new?'+encodeURIComponent('http://127.0.0.1:4173/tests/preview-smoke.html'),{method:'PUT'}).then(r=>r.json())
  socket=new WebSocket(target.webSocketDebuggerUrl)
  await new Promise((resolve,reject)=>{socket.addEventListener('open',resolve,{once:true});socket.addEventListener('error',reject,{once:true})})
  let nextId=0
  const call=(method,params={})=>new Promise((resolve,reject)=>{
    const id=++nextId
    const timeout=setTimeout(()=>{socket.removeEventListener('message',handler);reject(Error('CDP timeout '+method))},8000)
    function handler(event){
      const data=JSON.parse(event.data)
      if(data.id!==id)return
      clearTimeout(timeout);socket.removeEventListener('message',handler)
      if(data.error)reject(Error(data.error.message));else resolve(data.result)
    }
    socket.addEventListener('message',handler)
    socket.send(JSON.stringify({id,method,params}))
  })
  await call('Page.bringToFront')
  let result
  for(let i=0;i<100;i++){
    const out=await call('Runtime.evaluate',{expression:'window.previewSmokeResult',returnByValue:true})
    result=out.result?.value
    if(result)break
    await delay(500)
  }
  console.log(JSON.stringify(result??{passed:false,error:'Browser smoke timed out'}))
  assert.equal(result?.passed,true,'Preview browser smoke failed')
}finally{
  socket?.close();browser?.kill();vite.kill();await delay(500);await rm(profile,{recursive:true,force:true}).catch(()=>{})
}
