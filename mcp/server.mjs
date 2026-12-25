import {createInterface} from 'node:readline'
import {execute,capabilities} from '../src/runtime.mjs'
const tools=[
 {name:'craw_capabilities',description:'List available Craw workflows and configured executors',inputSchema:{type:'object',properties:{}}},
 {name:'craw_scrape',description:'Read up to 20 public URLs via direct HTTP',inputSchema:{type:'object',properties:{startUrls:{type:'array',items:{type:'string'},minItems:1,maxItems:20}},required:['startUrls']}},
 {name:'craw_run',description:'Run an explicitly selected configured workflow. Use memory.add with input.text to persist an explicit note or memory.search with input.query to find notes. Remote runtimes or agents may incur charges.',inputSchema:{type:'object',properties:{workflow:{type:'string',enum:['craw.scrape','unjobbed.run','kirby.run','noa.ask','memory.add','memory.search']},executorId:{type:'string'},input:{type:'object'},shards:{type:'integer',minimum:1}},required:['workflow','input']}}
]
export async function rpc(msg,signal){
 const {id,method,params}=msg||{}
 const result=value=>({jsonrpc:'2.0',id,result:value})
 const error=(code,message)=>({jsonrpc:'2.0',id:id??null,error:{code,message}})
 if(msg?.jsonrpc!=='2.0'||typeof method!=='string')return error(-32600,'Invalid request')
 if(id===undefined)return null
 if(method==='initialize')return result({protocolVersion:['2024-11-05','2025-03-26','2025-06-18','2025-11-25'].includes(params?.protocolVersion)?params.protocolVersion:'2025-06-18',capabilities:{tools:{}},serverInfo:{name:'craw',version:'0.2.1'}})
 if(method==='ping')return result({})
 if(method==='tools/list')return result({tools})
 if(method!=='tools/call')return error(-32601,'Method not found')
 if(!tools.some(t=>t.name===params?.name))return error(-32602,'Unknown tool')
 try{
  const args=params.arguments||{}
  const value=params.name==='craw_capabilities'?await capabilities():await execute(params.name==='craw_scrape'?{workflow:'craw.scrape',input:args}:args,signal)
  return result({content:[{type:'text',text:JSON.stringify(value)}],isError:value.status==='failed'})
 }catch(e){return result({isError:true,content:[{type:'text',text:e.message}]})}
}
export async function stdio(){
 const lines=createInterface({input:process.stdin,crlfDelay:Infinity})
 for await(const line of lines){
  let response
  try{response=await rpc(JSON.parse(line))}catch{response={jsonrpc:'2.0',id:null,error:{code:-32700,message:'Parse error'}}}
  if(response)process.stdout.write(JSON.stringify(response)+'\n')
 }
}
