import {lookup} from 'node:dns/promises'
import http from 'node:http'
import https from 'node:https'
import {createHash} from 'node:crypto'
import {extract, allowed} from './extract.mjs'

export function publicIPv4(ip) {
  const [a,b,c]=ip.split('.').map(Number)
  return /^\d+\.\d+\.\d+\.\d+$/.test(ip) && ![0,10,127].includes(a) && a<224 &&
    !(a===100&&b>=64&&b<=127) && !(a===169&&b===254) &&
    !(a===172&&b>=16&&b<=31) && !(a===192&&(b===168||b===0||b===88)) &&
    !(a===198&&(b===18||b===19||b===51&&c===100)) && !(a===203&&b===0&&c===113)
}
function target(raw){
  const u=new URL(raw)
  if(!['https:','http:'].includes(u.protocol)||u.username||u.password||u.port||u.hostname.includes(':')||u.href.length>4096) throw Error('Expected public HTTP(S) on a standard port')
  u.hash=''
  return u
}
async function get(u,signal,limit){
  const ips=await lookup(u.hostname,{all:true,family:4})
  if(!ips.length||ips.some(x=>!publicIPv4(x.address)))throw Error('Non-public destination')
  const ip=ips[0].address
  return new Promise((resolve,reject)=>{
    const req=(u.protocol==='https:'?https:http).get(u,{agent:false,signal,family:4,
      lookup:(_host,options,cb)=>options.all?cb(null,[{address:ip,family:4}]):cb(null,ip,4),
      headers:{'user-agent':'Craw/1.0 (+https://craw.agnamo.com)','accept-encoding':'identity'}},res=>{
      const {statusCode:status,headers}=res
      const chunks=[]
      let bytes=0
      res.on('error',reject)
      res.on('data',chunk=>{bytes+=chunk.length;if(bytes>limit)res.destroy(Error('Response size limit'));else chunks.push(chunk)})
      res.on('end',()=>resolve({status,headers,body:Buffer.concat(chunks).toString('utf8')}))
    })
    req.on('error',reject)
  })
}
export async function direct(input,signal){
  const {startUrls,maxPages=20,maxRecords=50}=input
  if(!Array.isArray(startUrls)||!startUrls.length||!Number.isInteger(maxPages)||maxPages<1||maxPages>20||!Number.isInteger(maxRecords)||maxRecords<1||maxRecords>50||startUrls.length>maxPages)throw Error('Provide 1–20 URLs within page and record limits')
  const records=[],errors=[],robots=new Map(),seen=new Set()
  const deadline=AbortSignal.timeout(60000)
  const stop=signal?AbortSignal.any([signal,deadline]):deadline
  for(const item of startUrls){
    if(records.length>=maxRecords||stop.aborted)break
    const raw=typeof item==='string'?item:item?.url
    try{
      let u=target(raw)
      if(seen.has(u.href))continue
      seen.add(u.href)
      for(let hop=0;hop<=4;hop++){
        const timer=AbortSignal.any([stop,AbortSignal.timeout(12000)])
        if(!robots.has(u.origin)){
          const r=await get(new URL('/robots.txt',u),timer,512000)
          if(r.status!==404&&r.status!==410&&r.status!==200)throw Error('robots.txt unavailable ('+r.status+')')
          robots.set(u.origin,r.status===200?r.body:'')
        }
        if(!allowed(robots.get(u.origin),u.pathname+u.search))throw Error('Denied by robots.txt')
        const r=await get(u,timer,2000000)
        if([301,302,303,307,308].includes(r.status)&&r.headers.location){
          if(hop===4)throw Error('Redirect limit')
          u=target(new URL(r.headers.location,u));continue
        }
        if(r.status!==200)throw Error('HTTP '+r.status)
        if(!/^(text\/|application\/(xhtml\+xml|json|xml|rss\+xml))/i.test(r.headers['content-type']||''))throw Error('Unsupported content')
        const fields=extract(r.body)
        if(!fields.text)throw Error('No readable text')
        records.push({schemaVersion:1,id:createHash('sha256').update(u.href).digest('hex').slice(0,16),url:u.href,...fields,kind:'page',extractedBy:'excerpt',terms:'public-page',retrievedAt:new Date().toISOString()})
        break
      }
    }catch(err){errors.push({index:startUrls.indexOf(item),message:err.message})}
  }
  if(stop.aborted)errors.push({message:'Run interrupted'})
  return {records,errors}
}
