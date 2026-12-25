import test from 'node:test'
import assert from 'node:assert/strict'
import {spawnSync} from 'node:child_process'
import {publicIPv4,direct} from '../src/direct.mjs'
import {allowed,extract} from '../src/extract.mjs'
import {serve} from '../src/http.mjs'
import worker from '../workers/craw-site.js'
test('robots overrides and visible page text',()=>{
 assert.equal(allowed('User-agent: *\nDisallow: /a\nAllow: /abc','/abc'),true)
 assert.equal(allowed('User-agent: *\nDisallow: /a','/ab'),false)
 assert.deepEqual(extract('<head><title>A &amp; B</title></head><script>hidden</script><p>Body</p>'),{title:'A & B',text:'Body'})
})
test('refuse local networks, metadata, credentials and IPv6 literals',async()=>{
 for(const ip of ['10.1.0.1','169.254.169.254','192.168.1.1','127.0.0.1','172.16.0.1'])assert.equal(publicIPv4(ip),false)
 const result=await direct({startUrls:['http://127.0.0.1/','https://a:b@example.com/','http://[::1]/']})
 assert.equal(result.errors.length,3)
})
test('MCP stdio handshake, tools and failure',()=>{
 const calls=['initialize','tools/list','tools/call'].map((method,id)=>JSON.stringify({jsonrpc:'2.0',id,method,params:{name:'craw_scrape',arguments:{startUrls:['file:///tmp/example']}}}))
 const p=spawnSync(process.execPath,['bin/craw.js','mcp'],{input:calls.join('\n')+'\n',encoding:'utf8',timeout:15000})
 assert.equal(p.status,0,p.stderr)
 const rows=p.stdout.trim().split('\n').map(x=>JSON.parse(x))
 assert.equal(rows[0].result.serverInfo.name,'craw')
 assert.equal(rows[1].result.tools.length,3)
 assert.equal(rows[2].result.isError,true)
})
test('REST and HTTP MCP share authenticated local host',async t=>{
 process.env.CRAW_TOKEN='ephemeral-test-only'
 const server=serve(0)
 await new Promise(resolve=>server.once('listening',resolve))
 t.after(()=>{server.close();delete process.env.CRAW_TOKEN})
 const base='http://127.0.0.1:'+server.address().port
 const headers={'content-type':'application/json',authorization:'Bearer '+process.env.CRAW_TOKEN}
 const post=(path,body)=>fetch(base+path,{method:'POST',headers,body:JSON.stringify(body)})
 assert.equal((await fetch(base+'/')).status,200)
 assert.equal((await fetch(base+'/api/v1/capabilities')).status,401)
 assert.equal((await fetch(base+'/api/v1/capabilities',{headers})).status,200)
 const m=await (await post('/mcp',{jsonrpc:'2.0',id:3,method:'tools/list'})).json()
 assert.equal(m.result.tools[0].name,'craw_capabilities')
 const run=await (await post('/api/v1/runs',{workflow:'craw.scrape',input:{startUrls:['file:///x']}})).json()
 assert.ok(run.id)
 const path=base+'/api/v1/runs/'+run.id
 assert.equal((await fetch(path,{headers})).status,200)
 assert.equal((await fetch(path,{method:'DELETE',headers})).status,200)
})
test('unconfigured gateway fails closed',async()=>{
 assert.equal((await worker.fetch(new Request('https://craw.agnamo.com/api/v1/capabilities'),{})).status,503)
})
