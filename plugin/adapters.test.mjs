import test from 'node:test'
import assert from 'node:assert/strict'
import { mkdtemp, mkdir, writeFile, rm } from 'node:fs/promises'
import { join } from 'node:path'
import { tmpdir } from 'node:os'
import { discover, invoke } from './adapters.mjs'

function patch(t, env) {
  const original = Object.fromEntries(Object.keys(env).map(k => [k, process.env[k]]))
  Object.assign(process.env, env)
  t.after(() => {
    for (const [k,v] of Object.entries(original)) {
      if (v === undefined) delete process.env[k]
      else process.env[k] = v
    }
  })
}

async function fixture(t, name, file, code) {
  const root = await mkdtemp(join(tmpdir(), 'craw-plugin-test-'))
  t.after(() => rm(root, { recursive:true, force:true }))
  await mkdir(join(root,'bin'))
  await writeFile(join(root,'package.json'),JSON.stringify({ name, type:'module' }))
  await writeFile(join(root,'bin',file),code)
  return root
}

test('existing VM tracks use distinct request contracts and never accept commands', async t => {
  patch(t,{
    BOAT_API_KEY:'boat-fixture', BOAT_SANDBOX_ID:'bx_23456789',
    AGENT37_API_KEY:'agent-fixture', AGENT37_INSTANCE_ID:'ab12cd34ef'
  })
  const d = await discover()
  assert.equal(d.executors.length,2)
  assert.ok(d.executors.every(e=>e.available))
  assert.ok(!JSON.stringify(d).includes('fixture'))
  const requests = []
  t.mock.method(globalThis, 'fetch', async (url, opts) => {
    requests.push([url,opts])
    return Response.json({
      ...(url.includes('boat.dev') ? {exitCode:0} : {exit_code:0}),
      stdout: JSON.stringify({records:[{title:'one'}, {title:'two'}], errors:[]})
    })
  })
  const input = { startUrls:["https://example.com/O'Brien"], maxRecords:1, command:'whoami' }
  for (const id of ['boat','agent37']) {
    const res = await invoke('craw.scrape', input, id)
    assert.deepEqual(res.records,[{title:'one'}])
  }
  assert.equal(requests[0][0], 'https://boat.dev/api/v1/sandboxes/bx_23456789/commands')
  assert.equal(requests[0][1].headers.Authorization,'Bearer boat-fixture')
  assert.equal(requests[1][0], 'https://sandbox.agent37.app/v1/instances/ab12cd34ef/exec')
  assert.equal(requests[1][1].headers['X-Agent37-Key'],'agent-fixture')
  for (const [,opts] of requests) {
    assert.equal(JSON.parse(opts.body).command,"craw direct 'https://example.com/O'\\''Brien'")
    assert.equal(opts.redirect,'error')
  }
  for (const url of ['http://127.0.0.1','file:///a','https://me:pw@example.com','http://host.internal']) {
    await assert.rejects(invoke('craw.scrape', {startUrls:[url]},'boat'))
  }
  await assert.rejects(invoke('noa.ask', {prompt:'hello'},'agent37'))
  assert.equal(requests.length,2)
})

test('VM failures cannot become empty successful runs', async t => {
  patch(t,{ AGENT37_API_KEY:'agent-fixture', AGENT37_INSTANCE_ID:'ab12cd34ef' })
  t.mock.method(globalThis, 'fetch', async () => Response.json({exit_code:1, stderr:'private text'}))
  await assert.rejects(invoke('craw.scrape',{startUrls:['https://example.org']},'agent37'), /Remote Craw failed/)
})

test('Kirby only scans trusted paths or empty GitHub metadata files', async t => {
  const root = await fixture(t,'@agnamo/kirby','kirby.js', [
    'import { readFileSync } from "node:fs";',
    'import { join } from "node:path";',
    'if(process.argv[2]!=="scan" || readFileSync(join(process.argv[3],"src/test.js")).length) process.exit(2);',
    'console.log(JSON.stringify({scripts:[{path:"src/test.js"}],packageManagers:[],source:"secret"}))'
  ].join('\n'))
  patch(t,{ CRAW_KIRBY_ROOT:root, CRAW_KIRBY_TARGETS:'{}' })
  await assert.rejects(invoke('kirby.run',{ url:'../unsafe' }))
  const req = t.mock.method(globalThis, 'fetch', async () => Response.json({
    tree:[{path:'src/test.js',type:'blob',mode:'100644'}]
  }))
  const report = await invoke('kirby.run',{url:'https://github.com/example/test'})
  assert.equal(report.records[0].scripts[0].path, 'src/test.js')
  assert.equal(req.mock.callCount(),1)
  assert.equal(report.records[0].source,undefined)
  req.mock.mockImplementation(async () => Response.json({tree:[{path:'../test.js',type:'blob'}]}))
  await assert.rejects(invoke('kirby.run',{url:'https://github.com/example/test'}),/Unsupported target filename/)
})

test('NOA launches only with explicit model and isolated arguments', async t => {
  const root = await fixture(t,'noa-agent','noa.js',[
    'const args = process.argv.slice(2);',
    'if (!args.includes("--read-only") || !args.includes("--no-mcp") || !args.includes("--no-plugins") || process.env.BOAT_API_KEY) process.exit(2);',
    'console.log(JSON.stringify({ok:true,content:args.at(-1)}))'
  ].join('\n'))
  patch(t,{ CRAW_NOA_ROOT:root, CRAW_NOA_MODEL:'mock/mock-fast', BOAT_API_KEY:'private' })
  await assert.rejects(invoke('noa.ask',{prompt:'test'}))
  process.env.CRAW_NOA_MODEL='ollama/fixture'
  const [major,minor]=process.versions.node.split('.').map(Number)
  if(major < 22 || (major === 22 && minor < 18)) return
  const reply = await invoke('noa.ask',{prompt:'--yolo'})
  assert.equal(reply.records[0].content,'--yolo')
  assert.equal(reply.records[0].agent,'noa')
})
