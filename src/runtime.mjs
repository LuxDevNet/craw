import {randomUUID} from 'node:crypto'
import {direct} from './direct.mjs'
import {discover,invoke} from '../plugin/adapters.mjs'
import {readFile} from 'node:fs/promises'
const catalog=JSON.parse(await readFile(new URL('../site/plugins.json',import.meta.url),'utf8'))
export async function capabilities(){
 const d=await discover()
 return {version:'1.0',agent:'noa',plugins:catalog.plugins,scrapeRoutes:['direct'],executors:[
 {id:'local',label:'Craw host',kind:'node',available:true,workflows:['craw.scrape',...d.workflows],maxShards:1},...d.executors]}
}
export async function execute(body,signal){
 const {workflow,input,executorId='local',shards=1}=body
 if(!input||typeof input!=='object'||Array.isArray(input))throw Error('input object required')
 const id=executorId==='auto'?'local':executorId
 const ex=(await capabilities()).executors.find(e=>e.id===id&&e.available&&e.workflows.includes(workflow))
 if(!ex)throw Error('Workflow or runtime unavailable')
 if(!Number.isInteger(shards)||shards<1||shards>ex.maxShards)throw Error('Invalid shard count')
 if(input.route&&input.route!=='direct')throw Error('Use the explicit CLI adapter for this route')
 const run=async i=>{
  const part=shards===1?input:{...input,startUrls:input.startUrls.filter((_,n)=>n%shards===i)}
  if(id==='local'&&workflow==='craw.scrape')return direct(part,signal)
  return invoke(workflow,part,id,signal)
 }
 if(shards>1&&(workflow!=='craw.scrape'||!Array.isArray(input.startUrls)||input.startUrls.length<shards||input.startUrls.length>20))throw Error('Invalid URL partition')
 const results=await Promise.all(Array.from({length:shards},(_,i)=>run(i)))
 const records=results.flatMap(x=>x.records),errors=results.flatMap(x=>x.errors)
 return {id:randomUUID(),workflow,executorId:id,status:signal?.aborted?'cancelled':errors.length?records.length?'partial':'failed':'succeeded',records,errors}
}
