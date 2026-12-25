import {spawnSync} from 'node:child_process'
import {fileURLToPath} from 'node:url'
import {execute,capabilities} from '../src/runtime.mjs'
export async function main(cmd,args){
 const print=v=>console.log(JSON.stringify(v,null,2))
 if(cmd==='serve')return (await import('../src/http.mjs')).serve()
 if(cmd==='mcp')return (await import('../mcp/server.mjs')).stdio()
 if(cmd==='vms')return print((await capabilities()).executors)
 if(cmd==='companion'){
  const root=fileURLToPath(new URL('./companion/',import.meta.url))
  const r=spawnSync('cargo',['run','--release','--locked','--manifest-path',root+'Cargo.toml'],{stdio:'inherit',env:{...process.env,CRAW_CLI_JS:fileURLToPath(new URL('../bin/craw.js',import.meta.url)),CRAW_NODE:process.execPath}})
  if(r.error)throw r.error
  process.exitCode=r.status??1;return
 }
 if(cmd==='api'){
  const endpoint=new URL('/api/v1/runs',process.env.CRAW_API||'http://127.0.0.1:8787')
  if(endpoint.protocol!=='https:'&&!['localhost','127.0.0.1'].includes(endpoint.hostname))throw Error('Use HTTPS')
  const headers={'Content-Type':'application/json'}
  if(process.env.CRAW_TOKEN)headers.Authorization='Bearer '+process.env.CRAW_TOKEN
  const res=await fetch(endpoint,{method:'POST',headers,body:JSON.stringify(JSON.parse(args[0])),redirect:'error',signal:AbortSignal.timeout(15000)})
  if(!res.ok)throw Error('API '+res.status)
  return print(await res.json())
 }
 const request=cmd==='run'?JSON.parse(args[0]):cmd==='ask'?{workflow:'noa.ask',input:{prompt:args.join(' ')}}:cmd==='jobs'?{workflow:'unjobbed.run',input:{keywords:args.join(' '),sources:['remoteok','remotive','himalayas'],companyBoards:[],maxResultsPerSource:25}}:cmd==='kirby'?{workflow:'kirby.run',input:{url:args[0]}}:{workflow:'craw.scrape',executorId:args[0],input:{startUrls:args.slice(1)}}
 const result=await execute(request,AbortSignal.timeout(120000))
 print(result)
 if(result.errors.length)process.exitCode=1
}
