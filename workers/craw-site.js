const fail=(status,error)=>Response.json({error},{status,headers:{'cache-control':'no-store'}})
export default {
 async fetch(request,env){
  const url=new URL(request.url)
  const path=url.pathname
  if(!path.startsWith('/api/')&&path!=='/mcp')return env.ASSETS.fetch(request)
  const methods=path==='/mcp'||path==='/api/v1/runs'?['POST']:path==='/api/v1/capabilities'?['GET']:/^\/api\/v1\/runs\/[\w-]+$/.test(path)?['GET','DELETE']:[]
  if(!methods.includes(request.method))return fail(405,'Unsupported endpoint or method')
  if(!env.CRAW_ORIGIN||!env.CRAW_TOKEN||!env.CRAW_ORIGIN_TOKEN)return fail(503,'Craw origin is not configured')
  if(request.headers.has('origin')&&request.headers.get('origin')!==url.origin)return fail(403,'Cross-origin request denied')
  const enc=new TextEncoder(),a=enc.encode(request.headers.get('authorization')||''),b=enc.encode('Bearer '+env.CRAW_TOKEN)
  if(a.length!==b.length||!crypto.subtle.timingSafeEqual(a,b))return fail(401,'Bearer token required')
  const upstream=new URL(env.CRAW_ORIGIN)
  if(upstream.protocol!=='https:'||upstream.host===url.host||upstream.username||upstream.password)return fail(503,'Invalid origin')
  const headers=new Headers({'Authorization':'Bearer '+env.CRAW_ORIGIN_TOKEN,'Accept':'application/json, text/event-stream'})
  if(request.method==='POST'){
   if(request.headers.get('content-type')?.split(';')[0]!=='application/json')return fail(415,'Expected JSON')
   if(Number(request.headers.get('content-length'))>65536)return fail(413,'Body too large')
   headers.set('content-type','application/json')
  }
  try{
   const res=await fetch(new URL(path,upstream.origin),{method:request.method,headers,body:request.body,redirect:'manual'})
   if(res.status>=300&&res.status<400)return fail(502,'Unexpected redirect')
   return new Response(res.body,{status:res.status,headers:{'content-type':'application/json','cache-control':'no-store','x-content-type-options':'nosniff'}})
  }catch{return fail(502,'Craw origin unavailable')}
 }
}
