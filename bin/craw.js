#!/usr/bin/env node
import { spawnSync } from "node:child_process";
import path from "node:path";
import { fileURLToPath } from "node:url";

const [cmd,...args]=process.argv.slice(2)
if(cmd==='--version'||cmd==='-V'){console.log('0.2.1')}else if(cmd==='direct'){
  const {direct}=await import('../src/direct.mjs')
  const data=await direct({startUrls:args})
  console.log(JSON.stringify(data,null,2))
  process.exitCode=data.errors.length?1:0
}else if(['noa','remember','memory','serve','mcp','ask','jobs','kirby','vm','vms','companion','run','api'].includes(cmd)){
  await (await import('../cli/main.mjs')).main(cmd,args)
}else{
if(cmd==='help'||cmd==='--help')console.log('craw direct URL... | noa | memory QUERY | remember TEXT | serve | mcp | ask PROMPT | jobs KEYWORDS | kirby URL | vms | vm ID URL... | companion | run JSON | api JSON')
const here = path.dirname(fileURLToPath(import.meta.url));
const cli = path.resolve(here, "../src/cli.ts");
const result = spawnSync(process.execPath, ["--import", import.meta.resolve("tsx"), cli, ...process.argv.slice(2)], {
  stdio: "inherit",
});

process.exit(result.status ?? 1);

}
