#!/usr/bin/env node
import {spawnSync} from 'node:child_process'
import {fileURLToPath} from 'node:url'
const [cmd,...args]=process.argv.slice(2)
if(cmd==='direct'||(cmd==='scrape'&&args.length&&!args.some(x=>x.startsWith('-')))){
  const {direct}=await import('../src/direct.mjs')
  const data=await direct({startUrls:args})
  console.log(JSON.stringify(data,null,2))
  if(data.errors.length)process.exitCode=1
}else if(['serve','mcp','ask','jobs','kirby','vm','vms','companion','run','api'].includes(cmd)){
  await (await import('../cli/main.mjs')).main(cmd,args)
}else{
  if(cmd==='help'||cmd==='--help')console.log('craw direct URL... | serve | mcp | ask PROMPT | jobs KEYWORDS | kirby URL | vms | vm ID URL... | companion | run JSON | api JSON')
  const result=spawnSync(process.execPath,['--import','tsx',fileURLToPath(new URL('../src/cli.ts',import.meta.url)),...process.argv.slice(2)],{stdio:'inherit'})
  process.exitCode=result.status??1
}
