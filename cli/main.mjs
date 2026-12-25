import {existsSync} from 'node:fs'
import {join} from 'node:path'
import {homedir} from 'node:os'
import {spawnSync} from 'node:child_process'
import {fileURLToPath} from 'node:url'
import {execute,capabilities} from '../src/runtime.mjs'
export async function main(cmd,args){
 const print=v=>console.log(JSON.stringify(v,null,2))
 if(cmd==='noa')return (await import('../plugin/adapters.mjs')).interactiveNoa(args)
 if(cmd==='serve')return (await import('../src/http.mjs')).serve()
 if(cmd==='mcp')return (await import('../mcp/server.mjs')).stdio()
 if(cmd==='vms')return print((await capabilities()).executors)
 if(cmd==='companion'){
  const root=fileURLToPath(new URL('./companion/',import.meta.url))
  const binary=fileURLToPath(new URL('../native/'+process.platform+'-'+process.arch+'/craw-companion'+(process.platform==='win32'?'.exe':''),import.meta.url))
  const options={stdio:'inherit',env:{...process.env,CRAW_CLI_JS:fileURLToPath(new URL('../bin/craw.js',import.meta.url)),CRAW_NODE:process.execPath,CARGO_TARGET_DIR:join(homedir(),'.craw','build','0.2.1')}}
  const r=existsSync(binary)?spawnSync(binary,args,options):spawnSync('cargo',['run','--quiet','--release','--locked','--manifest-path',root+'Cargo.toml','--',...args],options)
  if(r.error?.code==='ENOENT')throw Error('No packaged binary for this platform. Install Rust and Cargo, then run craw companion again.')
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
 const request=cmd==='memory'?{workflow:'memory.search',input:{query:args.join(' ')}}:cmd==='remember'?{workflow:'memory.add',input:{text:args.join(' ')}}:cmd==='run'?JSON.parse(args[0]):cmd==='ask'?{workflow:'noa.ask',input:{prompt:args.join(' ')}}:cmd==='jobs'?{workflow:'unjobbed.run',input:{keywords:args.join(' '),sources:['remoteok','remotive','himalayas'],companyBoards:[],maxResultsPerSource:25}}:cmd==='kirby'?{workflow:'kirby.run',input:{url:args[0]}}:{workflow:'craw.scrape',executorId:args[0],input:{startUrls:args.slice(1)}}
 const result=await execute(request,AbortSignal.timeout(120000))
 print(result)
 if(result.errors.length)process.exitCode=1
}
