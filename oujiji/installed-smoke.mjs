import assert from 'node:assert/strict'
import {spawn,spawnSync} from 'node:child_process'
import {createHash,randomUUID} from 'node:crypto'
import {readFileSync,existsSync,mkdtempSync,writeFileSync} from 'node:fs'
import {join,resolve} from 'node:path'
import {tmpdir} from 'node:os'
import {once} from 'node:events'
import {setTimeout as pause} from 'node:timers/promises'

const prefix = resolve(process.argv[2])
const win = process.platform === 'win32'
const root = join(prefix,win?'':'lib','node_modules','@agnamo','craw')
const entry = join(root,'bin/craw.js')
const cwd = mkdtempSync(join(tmpdir(),'Craw clean room '))
const env = {...process.env, CRAW_MEMORY_DIR:cwd, CRAW_KIRBY_TARGETS:JSON.stringify({fixture:cwd}), NO_COLOR:'1'}
const options = {cwd,env,encoding:'utf8',timeout:60000,maxBuffer:8*1024*1024}
function run(args,input) {
  const p=spawnSync(process.execPath,[entry,...args],{...options,input})
  assert.equal(p.status,0,String(p.error||p.stderr||p.stdout))
  return p.stdout
}
const json=(...args)=>JSON.parse(run(args))
const expected=process.argv[3]
assert.equal(run(['--version']).trim(),expected)
const exe=join(root,'native',process.platform+'-'+process.arch,'craw-companion'+(win?'.exe':''))
assert(existsSync(exe),'Missing native executable at '+exe)
assert.equal(run(['companion','--version']).trim(),'craw-companion 0.2.1')
console.log('PASS native',process.platform,process.arch,expected,createHash('sha256').update(readFileSync(exe)).digest('hex'))
const page=json('direct','https://example.com/')
assert.equal(page.records[0].title,'Example Domain')
assert.equal(page.errors.length,0)
console.log('PASS public HTTP',page.records[0])
const note='crawproof'+Date.now()
assert.equal(json('remember',note).records[0].text,note)
assert.equal(json('memory',note).records[0].text,note)
console.log('PASS Cognitium across separate CLI processes',note)
writeFileSync(join(cwd,'probe.js'),'console.log(42)')
const scanned=json('kirby','fixture')
assert(scanned.records[0].scripts.length>0)
console.log('PASS Kirby',scanned.records[0].scripts.slice(0,2))
assert(json('vms').some(x=>x.id==='local'&&x.available))
JSON.parse(run(['plugins','--json']))
assert.match(run(['noa','--help']),/noa/i)
console.log('PASS plugin and executor listings, NOA agent help')
const terminal=run(['companion'],'/memory\n'+note+'\n/save proof.json\n/scrape\nhttps://example.com/\n/save page.json\n/split 1\n/lens\n/quit\n')
assert.match(terminal,/Pinned #1/)
assert.equal(JSON.parse(readFileSync(join(cwd,'proof.json'))).records[0].text,note)
assert.equal(JSON.parse(readFileSync(join(cwd,'page.json'))).records[0].title,'Example Domain')
console.log('PASS companion memory, scrape, split and both JSON exports')
const rpc=(method,params)=>({id:1,jsonrpc:'2.0',method,params})
const msg=rpc('tools/call',{name:'craw_run',arguments:{workflow:'memory.search',input:{query:note}}})
const value=JSON.parse(run(['mcp'],JSON.stringify(msg)+'\n'))
assert.equal(JSON.parse(value.result.content[0].text).records[0].text,note)
console.log('PASS stdio MCP memory recall')
const token=randomUUID()
const server=spawn(process.execPath,[entry,'serve'],{cwd,env:{...env,CRAW_PORT:'0',CRAW_TOKEN:token},stdio:['ignore','ignore','pipe']})
try{
  const address=await Promise.race([once(server.stderr,'data').then(([data])=>String(data).match(/http:\/\/127\.0\.0\.1:\d+/)?.[0]),pause(8000,null,{ref:false})])
  assert(address,'No local service address')
  const headers={Authorization:'Bearer '+token,'Content-Type':'application/json'}
  assert.match(await (await fetch(address)).text(),/Craw/i)
  assert.equal((await fetch(address+'/api/v1/capabilities')).status,401)
  const post=async(path,body)=>(await fetch(address+path,{method:'POST',headers,body:JSON.stringify(body)})).json()
  const answer=await post('/mcp',msg)
  assert.equal(JSON.parse(answer.result.content[0].text).records[0].text,note)
  let job=await post('/api/v1/runs',msg.params.arguments)
  for(let i=0;job.status==='running'&&i<100;i++){
    await pause(100)
    job=await (await fetch(address+'/api/v1/runs/'+job.id,{headers})).json()
  }
  assert.equal(job.status,'succeeded')
  assert.equal(job.records[0].text,note)
  console.log('PASS local dashboard response, unauthorized rejection, HTTP MCP and REST job',job.id)
} finally { server.kill() }
