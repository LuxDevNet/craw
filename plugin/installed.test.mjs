import test from 'node:test'
import assert from 'node:assert/strict'
import { tmpdir } from 'node:os'
import { mkdtemp,writeFile,rm } from 'node:fs/promises'
import { join } from 'node:path'
import { spawnSync } from 'node:child_process'
import { fileURLToPath } from 'node:url'
import { discover,invoke } from './adapters.mjs'

test('npm-installed engines resolve through Craw and isolate durable memory', async t=>{
  const dir=await mkdtemp(join(tmpdir(),'craw-installed-'))
  t.after(()=>rm(dir,{recursive:true,force:true}))
  process.env.CRAW_MEMORY_DIR=dir
  process.env.CRAW_MEMORY_SCOPE='first'
  process.env.CRAW_NOA_MODEL='ollama/fixture'
  process.env.CRAW_KIRBY_TARGETS=JSON.stringify({fixture:dir})
  delete process.env.CRAW_NOA_ROOT
  delete process.env.CRAW_KIRBY_ROOT
  const d=await discover()
  for (const wf of ['noa.ask','kirby.run','memory.add','memory.search'])assert.ok(d.workflows.includes(wf),wf)
  const text='Agnamo smoke test uses a local fixture'
  const created=await invoke('memory.add',{text})
  assert.equal(created.records[0].text,text)
  const search=()=>invoke('memory.search',{query:'smoke test'})
  assert.equal((await search()).records[0].text,text)
  process.env.CRAW_MEMORY_SCOPE='second'
  assert.deepEqual((await search()).records,[])
  await assert.rejects(invoke('memory.add',{text:''}))
  await assert.rejects(invoke('memory.search',{query:'smoke'},'boat'))
  await writeFile(join(dir,'check.js'),'console.log(1)')
  const report=await invoke('kirby.run',{url:'fixture'})
  assert.ok(report.records[0].scripts.length>0)
  const entry=fileURLToPath(new URL('./bin/noa.js',import.meta.resolve('noa-agent/package.json')))
  const help=spawnSync(process.execPath,[entry,'--help'],{cwd:dir,env:{PATH:process.env.PATH,HOME:dir,USERPROFILE:dir,NOA_HOME:join(dir,'.noa')},timeout:15000,encoding:'utf8'})
  assert.equal(help.status,0,help.stderr)
  assert.match(help.stdout+help.stderr,/noa/i)
})
