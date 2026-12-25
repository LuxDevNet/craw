import {createServer} from 'node:http'
import {randomUUID,timingSafeEqual} from 'node:crypto'
import {readFile} from 'node:fs/promises'
import {rpc} from '../mcp/server.mjs'
import {capabilities,execute} from './runtime.mjs'
const assets={'/':'index.html','/index.html':'index.html','/app.js':'app.js','/styles.css':'styles.css','/plugins.json':'plugins.json'}
export function serve(port=Number(process.env.CRAW_PORT||8787)){
 const runs=new Map()
 const token=process.env.CRAW_TOKEN
 const server=createServer(async(req,res)=>{
  res.setHeader('Cache-Control','no-store')
  res.setHeader('X-Content-Type-Options','nosniff')
  const send=(status,body)=>{res.writeHead(status,{'Content-Type':'application/json'});res.end(JSON.stringify(body))}
  try{
   if(!['localhost','127.0.0.1'].some(h=>req.headers.host===h+':'+server.address().port))return send(403,{error:'Host denied'})
   if(req.headers.origin&&req.headers.origin!=='http://'+req.headers.host)return send(403,{error:'Origin denied'})
   const path=new URL(req.url,'http://127.0.0.1').pathname
   const method=req.method
   if(Object.hasOwn(assets,path)&&['GET','HEAD'].includes(method)){
    const data=await readFile(new URL('../site/'+assets[path],import.meta.url))
    res.setHeader('Content-Type',({'js':'text/javascript','css':'text/css','json':'application/json','html':'text/html'})[assets[path].split('.').pop()]+'; charset=utf-8')
    return res.end(data)
   }
   if(token){
    const got=Buffer.from(req.headers.authorization||''),want=Buffer.from('Bearer '+token)
    if(got.length!==want.length||!timingSafeEqual(got,want))return send(401,{error:'Bearer token required'})
   }
   if(path==='/api/v1/capabilities'&&method==='GET')return send(200,await capabilities())
   if(path==='/mcp'&&method!=='POST')return send(405,{error:'Use POST'})
   if(method==='POST'&&['/mcp','/api/v1/runs'].includes(path)){
    if(req.headers['content-type']?.split(';')[0]!=='application/json')return send(415,{error:'Expected JSON'})
    let size=0;const chunks=[]
    for await(const chunk of req){size+=chunk.length;if(size>65536)return send(413,{error:'Body too large'});chunks.push(chunk)}
    const body=JSON.parse(Buffer.concat(chunks).toString())
    if(path==='/mcp'){
     const data=await rpc(body,AbortSignal.timeout(120000))
     return data?send(200,data):send(202)
    }
    if([...runs.values()].filter(x=>x.controller).length>=4)return send(429,{error:'Run limit'})
    for(const [id,item] of runs)if(!item.controller&&runs.size>=32)runs.delete(id)
    const controller=new AbortController(),id=randomUUID()
    const job={controller,data:{id,status:'running',workflow:body.workflow,records:[],errors:[]}}
    runs.set(id,job)
    send(202,job.data)
    execute(body,AbortSignal.any([controller.signal,AbortSignal.timeout(120000)])).then(data=>{
     if(!controller.signal.aborted)job.data={...data,id}
    }).catch(e=>{if(!controller.signal.aborted)job.data={...job.data,status:'failed',errors:[{message:e.message}]}}).finally(()=>{job.controller=null})
    return
   }
   const match=path.match(/^\/api\/v1\/runs\/([\w-]+)$/)
   const item=match&&runs.get(match[1])
   if(item&&['GET','DELETE'].includes(method)){
    if(method==='DELETE'&&item.controller){item.controller.abort();item.data.status='cancelled'}
    return send(200,item.data)
   }
   send(404,{error:'Unknown endpoint or expired run'})
  }catch{send(400,{error:'Invalid request or unavailable service'})}
 })
 return server.listen(port,'127.0.0.1',()=>console.error('Craw http://127.0.0.1:'+server.address().port))
}
